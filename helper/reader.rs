#![allow(dead_code)]
#[path="../native/win.rs"] mod win;
mod mft;
mod usn;
use std::{fs::{File,OpenOptions},io::{Write,BufWriter},os::windows::{io::AsRawHandle,fs::OpenOptionsExt},mem::ManuallyDrop,collections::HashSet};
use mft::{Mft,Record,R};
use usn::{query,changes,Journal};
use win::Handle;
fn open(letter:char)->R<(File,ManuallyDrop<Handle>)>{
 let f=OpenOptions::new().read(true).share_mode(7).open(format!(r"\\.\{}:",letter))?;
 let h=ManuallyDrop::new(Handle(f.as_raw_handle()));Ok((f,h))
}
fn send(w:&mut impl Write,r:&Record)->R<()>{
 if r.id&mft::MASK==5{w.write_all(&[6])?;w.write_all(&r.id.to_le_bytes())?;return Ok(())}
 let f=win::flags(r.attr,r.tag);
 for (parent,name) in &r.names{
 w.write_all(&[1])?;
 for x in [r.id,*parent,r.size,r.alloc,r.time as u64]{w.write_all(&x.to_le_bytes())?}
 w.write_all(&f.to_le_bytes())?;w.write_all(&(name.len()as u16).to_le_bytes())?;w.write_all(name)?
 }Ok(())
}
fn delta(letter:char,ids:HashSet<u64>)->R<Vec<(u64,Option<Record>)>>{
 let (file,h)=open(letter)?;let mut m=Mft::open(file,&h)?;
 let mut out=vec![];for id in ids{out.push((id,m.one(id)?))}Ok(out)
}
fn execute(name:&str,letter:char,old:Journal)->R<()>{
 let pipe=OpenOptions::new().write(true).security_qos_flags(0x10000).open(format!(r"\\.\pipe\{}",name))?;
 let mut out=BufWriter::with_capacity(256*1024,pipe);
 let (file,h)=open(letter)?;
 let before=query(&h).ok();
 let diff=before.and_then(|now|changes(&h,old,now).ok()).and_then(|ids|delta(letter,ids).ok());
 let mut cursor=before;
 if let Some(rows)=diff{
 out.write_all(&[4])?;
 for (id,r) in rows{out.write_all(&[2])?;out.write_all(&id.to_le_bytes())?;if let Some(rec)=r{send(&mut out,&rec)?}}
 }else{
 out.write_all(&[3])?;out.flush()?;
 let mut m=Mft::open(file,&h)?;let mut errors=vec![];
 let mut records=m.all(|n|{out.write_all(&[5,n as u8])?;out.flush()},|no|errors.push(no))?;
 if let Some(from)=before{
 if let Ok(end)=query(&h){
 if let Ok(rows)=changes(&h,from,end).and_then(|ids|delta(letter,ids)){
 for (id,r) in rows{records.remove(&id);if let Some(rec)=r{records.insert(id,rec);}}cursor=Some(end)
 }else{out.write_all(&[8])?}
 }}
 for no in errors{out.write_all(&[7])?;out.write_all(&no.to_le_bytes())?}
 for r in records.into_values(){send(&mut out,&r)?}
 }
 out.write_all(&[0])?;let j=cursor.unwrap_or(Journal{id:0,first:0,next:0});
 out.write_all(&j.id.to_le_bytes())?;out.write_all(&j.next.to_le_bytes())?;out.flush()
}
fn main(){
 let a:Vec<_>=std::env::args().collect();
 if a.len()!=5||a[1].len()!=47||!a[1].starts_with("DiskVisualizer-")||!a[1][15..].bytes().all(|x|x.is_ascii_hexdigit())||a[2].len()!=1||!a[2].as_bytes()[0].is_ascii_alphabetic(){std::process::exit(2)}
 let old=Journal{id:a[3].parse().unwrap_or(0),first:0,next:a[4].parse().unwrap_or(0)};
 if let Err(e)=execute(&a[1],a[2].chars().next().unwrap(),old){std::process::exit(e.raw_os_error().unwrap_or(13))}
}
