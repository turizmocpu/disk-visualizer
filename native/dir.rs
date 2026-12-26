use crate::win::*;
use std::{sync::{mpsc::{sync_channel,channel,Sender,Receiver,SyncSender},Arc,Mutex,atomic::{AtomicBool,Ordering}},thread};
pub struct Pool{pub input:Sender<(u32,String)>,pub output:Receiver<Vec<u8>>,cancel:Arc<AtomicBool>}
impl Drop for Pool{fn drop(&mut self){self.cancel.store(true,Ordering::Relaxed);}}
impl Pool{
 pub fn new(n:usize,background:bool,exact:bool,refs:bool)->Self{
 let (input,requests)=channel::<(u32,String)>();let requests=Arc::new(Mutex::new(requests));
 let (results,output)=sync_channel(64);let cancel=Arc::new(AtomicBool::new(false));
 for _ in 0..n.clamp(1,32){
 let tx=results.clone();let rx=requests.clone();let abort=cancel.clone();
 thread::spawn(move||{
 if background{unsafe{SetThreadPriority(GetCurrentThread(),0x10000);}}
 let mut buf=vec![0;65536];
 loop{
 let req=rx.lock().unwrap().recv();let Ok((id,path))=req else{break};
 if abort.load(Ordering::Relaxed){break}
 let code=list(id,&path,&mut buf,&tx,&abort,exact,refs).err().unwrap_or(0);
 if tx.send([id.to_le_bytes(),code.to_le_bytes()].concat()).is_err(){break}
 }
 });
 }
 Self{input,output,cancel}
 }
}
fn compressed(p:&str)->Result<u64,u32>{unsafe{
 let mut hi=0;SetLastError(0);let lo=GetCompressedFileSizeW(wide(p).as_ptr(),&mut hi);let e=GetLastError();
 if lo==u32::MAX&&e!=0{return Err(e)}Ok((hi as u64)<<32|lo as u64)
}}
#[repr(C)]struct Stream{size:u64,name:[u16;296]}
fn streams(p:&str,a:u32,tag:u32,alloc:u64)->Result<u64,u32>{unsafe{
 let mut sum=if a&0xa00!=0||tag==0x80000017{compressed(p)?}else{alloc};
 let mut s=Stream{size:0,name:[0;296]};let h=FindFirstStreamW(wide(p).as_ptr(),0,&mut s as *mut _ as H,0);
 if h==INVALID{let e=GetLastError();return if matches!(e,38|1|50|87){Ok(sum)}else{Err(e)}}
 let mut error=0;
 loop{let name=string(&s.name); if name!="::$DATA"{
 let stream=format!("{}{}",p,name.trim_end_matches(":$DATA"));
 let value=Handle::open(&stream,0x80,7,0x02200000).and_then(|handle|{
 let mut b=[0;24];if GetFileInformationByHandleEx(handle.0,1,b.as_mut_ptr() as H,24)==0{Err(GetLastError())}else{Ok(u64at(&b,0))}});
 match value{Ok(v)=>sum+=v,Err(e)=>error=e}
 }
 if FindNextStreamW(h,&mut s as *mut _ as H)==0{let e=GetLastError();if e!=38{error=e}break}
 }
 FindClose(h);if error!=0{Err(error)}else{Ok(sum)}
}}
fn list(id:u32,p:&str,buf:&mut Vec<u8>,tx:&SyncSender<Vec<u8>>,cancel:&AtomicBool,exact:bool,refs:bool)->Result<(),u32>{
 let h=Handle::open(p,1|0x80,7,0x02200000)?;
 let a=h.info()?.attr;
 if a&0x400!=0{let mut t=[0u8;8];unsafe{GetFileInformationByHandleEx(h.0,9,t.as_mut_ptr() as H,8);}
 if flags(a,u32at(&t,4))&2!=0{return Err(1921)}}
 h.verify(p)?;
 let mut first=true;let offset=if refs{88}else{104};
 loop{
 if cancel.load(Ordering::Relaxed){return Err(995)}
 let kind=if refs{19}else{10}+first as u32;
 if unsafe{GetFileInformationByHandleEx(h.0,kind,buf.as_mut_ptr() as H,buf.len() as u32)}==0{
 let e=unsafe{GetLastError()};if e==18{return Ok(())}
 if (e==234||e==122)&&buf.len()<1048576{buf.resize(buf.len()*2,0);continue}
 return Err(e)
 }
 first=false;
 let mut out=Vec::with_capacity(8192);out.extend(id.to_le_bytes());out.extend(u32::MAX.to_le_bytes());
 let mut pos=0;
 loop{
 if cancel.load(Ordering::Relaxed){return Err(995)}
 let b=&buf[pos..];if b.len()<offset{return Err(13)}
 let next=u32at(b,0)as usize;let len=u32at(b,60)as usize;
 if len%2!=0||len>65534||len+offset>b.len(){return Err(13)}
 let name=&b[offset..offset+len];
 if name!=b".\0"&&name!=b".\0.\0" {
 let a=u32at(b,56);let tag=if a&0x400==0{0}else{u32at(b,if refs{68}else{64})};
 let f=flags(a,tag);let mut alloc=u64at(b,48);let mut warning=0u32;
 if f&259!=0&&f&3!=0{alloc=0}
 if exact&&f&259==0{
 let file=String::from_utf16_lossy(&name.chunks_exact(2).map(|z|u16at(z,0)).collect::<Vec<_>>());
 match streams(&long(&format!("{}\\{}",p.trim_end_matches('\\'),file)),a,tag,alloc){Ok(n)=>alloc=n,Err(e)=>warning=e}
 }
 out.extend((len as u16).to_le_bytes());out.extend(f.to_le_bytes());out.extend(warning.to_le_bytes());
 out.extend(if refs{0u64}else{u64at(b,96)}.to_le_bytes());out.extend(u64at(b,40).to_le_bytes());out.extend(alloc.to_le_bytes());
 out.extend(ticks(u64at(b,24)).to_le_bytes());out.extend(name);
 }
 if next==0{break} if next<offset||next>b.len(){return Err(13)} pos+=next;
 }
 if out.len()>8&&tx.send(out).is_err(){return Err(995)}
 }
}
