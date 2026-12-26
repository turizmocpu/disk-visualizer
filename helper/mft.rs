use crate::win::*;
use std::{collections::{HashSet,HashMap},io::{self,Read,Seek,SeekFrom},fs::File};
pub const MASK:u64=0x0000ffffffffffff;
pub type R<T>=io::Result<T>;
pub fn bad()->io::Error{io::Error::new(io::ErrorKind::InvalidData,"NTFS metadata")}
fn ensure(ok:bool)->R<()>{if ok{Ok(())}else{Err(bad())}}
pub fn fix(b:&mut [u8])->R<()>{
 ensure(b.len()>=512&&b.len()%512==0&&&b[..4]==b"FILE")?;
 let pos=u16at(b,4) as usize;let count=u16at(b,6) as usize;
 ensure(count==b.len()/512+1&&pos>=8&&pos+count*2<=b.len())?;
 let check=u16at(b,pos);
 for i in 1..count{let p=i*512-2;ensure(u16at(b,p)==check)?;b.copy_within(pos+i*2..pos+i*2+2,p)}
 Ok(())
}
pub fn runs(b:&[u8])->R<Vec<(u64,u64)>>{
 let mut v=vec![];let mut p=0;let mut lcn=0i64;
 while p<b.len()&&b[p]!=0{
 let n=(b[p]&15)as usize;let z=(b[p]>>4)as usize;p+=1;
 ensure(n>0&&z>0&&n<=8&&z<=8&&p+n+z<=b.len())?;
 let mut len=[0;8];len[..n].copy_from_slice(&b[p..p+n]);p+=n;
 let mut off=[if b[p+z-1]&128!=0{255}else{0};8];off[..z].copy_from_slice(&b[p..p+z]);p+=z;
 lcn=lcn.checked_add(i64::from_le_bytes(off)).ok_or_else(bad)?;
 ensure(lcn>=0&&u64::from_le_bytes(len)>0)?;v.push((lcn as u64,u64::from_le_bytes(len)))
 }Ok(v)
}
fn attrs(b:&[u8])->R<Vec<&[u8]>>{
 let mut a=vec![];let mut p=u16at(b,20)as usize;let end=u32at(b,24) as usize;
 ensure(p>=42&&end<=b.len())?;
 while p+4<=end{
 if u32at(b,p)==u32::MAX{return Ok(a)}
 ensure(p+16<=end)?;let len=u32at(b,p+4)as usize;
 ensure(len>=if b[p+8]==0{24}else{64}&&p+len<=end)?;
 a.push(&b[p..p+len]);p+=len
 }Err(bad())
}
fn value(a:&[u8])->R<&[u8]>{
 let p=u16at(a,20)as usize;let n=u32at(a,16)as usize;ensure(p>=24&&p+n<=a.len())?;
 Ok(&a[p..p+n])
}
fn mapping(a:&[u8])->R<Vec<(u64,u64)>>{let off=u16at(a,32)as usize;ensure(off>=64&&off<a.len())?;runs(&a[off..])}
#[derive(Default)]
pub struct Record{
 pub id:u64,pub base:u64,pub attr:u32,pub tag:u32,pub size:u64,pub alloc:u64,pub time:i64,
 pub names:Vec<(u64,Vec<u8>)>,pub more:Vec<u64>,pub complex:bool
}
pub fn parse(no:u64,b:&mut[u8])->R<Option<Record>>{
 fix(b)?;let f=u16at(b,22);if f&1==0{return Ok(None)}
 let mut r=Record{id:no|((u16at(b,16)as u64)<<48),base:u64at(b,32),attr:if f&2!=0{16}else{0},..Default::default()};
 for a in attrs(b)?{
 let non=a[8]!=0;
 match u32at(a,0){
 0x10 if !non=>{let v=value(a)?;ensure(v.len()>=36)?;r.attr|=u32at(v,32);r.time=ticks(u64at(v,8));}
 0x20=>{r.complex=true;if !non{
 let v=value(a)?;let mut p=0;
 while p+26<=v.len(){let n=u16at(v,p+4)as usize;ensure(n>=26&&p+n<=v.len())?;let ext=u64at(v,p+16);if ext!=r.id&&!r.more.contains(&ext){r.more.push(ext)}p+=n}
 }}
 0x30 if !non=>{let v=value(a)?;ensure(v.len()>=66)?;let n=2*v[64]as usize;
 if v[65]!=2&&n>0{ensure(66+n<=v.len())?;r.names.push((u64at(v,0),v[66..66+n].to_vec()))}}
 0x80=>{
 if non{
 if u64at(a,16)!=0{continue}
 let compressed=u16at(a,12)&0x8001!=0;
 if compressed{ensure(a.len()>=72)?}
 r.alloc=r.alloc.checked_add(u64at(a,if compressed{64}else{40})).ok_or_else(bad)?;
 if a[9]==0{r.size=u64at(a,48)}
 }else if a[9]==0{r.size=value(a)?.len()as u64}
 }
 0xc0 if !non=>{let v=value(a)?;if v.len()>=4{r.tag=u32at(v,0)}}
 _=>{}
 }}
 Ok(Some(r))
}
pub struct Mft{pub file:File,pub sector:usize,pub cluster:u64,pub record:usize,pub valid:u64,pub pieces:Vec<(u64,u64)>,pub bitmap:Vec<u8>}
impl Mft{
 fn read(&mut self,offset:u64,len:usize)->R<Vec<u8>>{
 let sector=self.sector;let skip=offset as usize%sector;let n=(len+skip).div_ceil(sector)*sector;
 let mut b=vec![0;n+sector];let align=(sector-b.as_ptr()as usize%sector)%sector;
 self.file.seek(SeekFrom::Start(offset-skip as u64))?;self.file.read_exact(&mut b[align..align+n])?;
 b.copy_within(align+skip..align+skip+len,0);b.truncate(len);Ok(b)
 }
 fn mapped(&mut self,mut pos:u64,len:usize)->R<Vec<u8>>{
 let mut result=Vec::new();
 for i in 0..self.pieces.len(){
 let (lcn,clusters)=self.pieces[i];let length=clusters.checked_mul(self.cluster).ok_or_else(bad)?;
 if pos>=length{pos-=length;continue}
 let n=((length-pos)as usize).min(len-result.len());
 let chunk=self.read(lcn.checked_mul(self.cluster).and_then(|x|x.checked_add(pos)).ok_or_else(bad)?,n)?;
 if n==len{return Ok(chunk)}
 result.extend(chunk);pos=0;if result.len()==len{return Ok(result)}
 }Err(bad())
 }
 pub fn open(file:File,h:&Handle)->R<Self>{
 let mut b=[0;128];ensure(h.ioctl(0x90064,&[],&mut b)?>=96)?;
 let mut m=Mft{file,sector:u32at(&b,40)as usize,cluster:u32at(&b,44)as u64,record:u32at(&b,48)as usize,valid:u64at(&b,56),pieces:vec![],bitmap:vec![]};
 ensure((512..=65536).contains(&m.sector)&&(512..=65536).contains(&m.record)&&m.cluster>=512&&m.valid>=m.record as u64*6&&m.valid/m.record as u64<=500000000)?;
 let mut zero=m.read(u64at(&b,64).checked_mul(m.cluster).ok_or_else(bad)?,m.record)?;fix(&mut zero)?;
 for a in attrs(&zero)?{
 if a[9]!=0{continue}
 match u32at(a,0){
 0x80 if a[8]!=0&&u64at(a,16)==0=>m.pieces=mapping(a)?,
 0xb0=>{if a[8]==0{m.bitmap=value(a)?.to_vec()}
 else{
 let len=u64at(a,48)as usize;ensure(len<=128*1024*1024)?;
 for (l,n) in mapping(a)?{let amount=(len-m.bitmap.len()).min(n.checked_mul(m.cluster).ok_or_else(bad)? as usize);
 let d=m.read(l.checked_mul(m.cluster).ok_or_else(bad)?,amount)?;m.bitmap.extend(d);if m.bitmap.len()==len{break}}
 }}
 _=>{}
 }}
 let span:u128=m.pieces.iter().map(|x|x.1 as u128*m.cluster as u128).sum();
 ensure(span>=m.valid as u128&&m.bitmap.len()as u64*8>=m.valid/m.record as u64)?;Ok(m)
 }
 fn used(&self,i:u64)->bool{self.bitmap.get(i as usize/8).is_some_and(|n|n&(1<<(i%8))!=0)}
 pub fn one(&mut self,id:u64)->R<Option<Record>>{
 let no=id&MASK;let p=no*self.record as u64;
 if p>=self.valid||!self.used(no){return Ok(None)}
 let mut b=self.mapped(p,self.record)?;let r=parse(no,&mut b)?;
 if let Some(v)=&r{ensure(v.base==0&&!v.complex)?;if v.id!=id{return Ok(None)}}
 Ok(r)
 }
 pub fn all(&mut self,mut progress:impl FnMut(u64)->R<()>,mut issue:impl FnMut(u64))->R<HashMap<u64,Record>>{
 let mut entries=HashMap::new();let mut extensions=vec![];let mut pos=0;let mut last=std::time::Instant::now();
 while pos<self.valid{
 let n=(self.valid-pos).min(2*1024*1024)as usize;let mut b=self.mapped(pos,n)?;
 for (i,raw) in b.chunks_exact_mut(self.record).enumerate(){
 let no=pos/self.record as u64+i as u64;if !self.used(no){continue}
 match parse(no,raw){Ok(Some(r))=>if r.base==0{entries.insert(r.id,r);}else{extensions.push(r)},Ok(None)=>{},Err(_)=>issue(no)}
 }
 pos+=n as u64;if last.elapsed().as_millis()>240{progress(pos*95/self.valid)?;last=std::time::Instant::now()}
 }
 let mut merged=HashSet::new();
 for mut r in extensions{
 if let Some(base)=entries.get_mut(&r.base){
 base.alloc=base.alloc.saturating_add(r.alloc);base.size=base.size.max(r.size);base.names.append(&mut r.names);if r.tag!=0{base.tag=r.tag}merged.insert(r.id);
 }else{issue(r.id&MASK)}
 }
 for r in entries.values(){for id in &r.more{if !merged.contains(id)&&!entries.contains_key(id){issue(*id&MASK)}}}
 Ok(entries)
 }
}
#[cfg(test)]mod tests{
 use super::*;
 #[test]fn negative_runs(){assert_eq!(runs(&[0x11,2,10,0x11,3,254,0]).unwrap(),vec![(10,2),(8,3)]);assert!(runs(&[0x91,2,3]).is_err())}
 #[test]fn fixup(){let mut r=[0u8;1024];r[..4].copy_from_slice(b"FILE");r[4]=48;r[6]=3;r[48]=13;r[50]=15;r[52]=7;r[510]=13;r[1022]=13;fix(&mut r).unwrap();assert_eq!(r[510],15);assert_eq!(r[1022],7);assert!(fix(&mut r).is_err())}
}
