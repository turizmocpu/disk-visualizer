use crate::{win::*,mft::{R,bad}};
use std::collections::HashSet;
#[derive(Clone,Copy)]
pub struct Journal{pub id:u64,pub first:u64,pub next:u64}
pub fn query(h:&Handle)->R<Journal>{
 let mut buf=[0;128];if h.ioctl(0x900f4,&[],&mut buf)?<24{return Err(bad())}
 Ok(Journal{id:u64at(&buf,0),first:u64at(&buf,8),next:u64at(&buf,16)})
}
pub fn changes(h:&Handle,old:Journal,end:Journal)->R<HashSet<u64>>{
 if old.id!=end.id||old.next<end.first||old.next>end.next{return Err(bad())}
 let mut pos=old.next;let mut refs=HashSet::new();
 let mut out=vec![0;1024*1024];let mut input=[0u8;40];
 input[8..12].copy_from_slice(&u32::MAX.to_le_bytes());input[32..].copy_from_slice(&end.id.to_le_bytes());
 while pos<end.next{
 input[..8].copy_from_slice(&pos.to_le_bytes());
 let len=h.ioctl(0x900bb,&input,&mut out)?;if len<8||u64at(&out,0)<=pos{return Err(bad())}
 pos=u64at(&out,0);let mut p=8;
 while p<len{
 if p+60>len||u16at(&out,p+4)!=2{return Err(bad())}
 let n=u32at(&out,p)as usize;if n<60||p+n>len{return Err(bad())}
 if u64at(&out,p+24)<end.next{
 refs.insert(u64at(&out,p+8));refs.insert(u64at(&out,p+16));
 if refs.len()>25000{return Err(bad())}}
 p+=n
 }
 }Ok(refs)
}
