use std::{ffi::c_void,io,os::windows::ffi::OsStrExt,path::Path,ptr};
pub type H = *mut c_void;
pub const INVALID:H= -1isize as H;
#[repr(C)] #[derive(Default)]
pub struct Info {
 pub attr:u32,pub created:[u32;2],pub accessed:[u32;2],pub modified:[u32;2],
 pub volume:u32,pub high:u32,pub low:u32,pub links:u32,pub id_high:u32,pub id_low:u32
}
impl Info{
 pub fn id(&self)->u64{(self.id_high as u64)<<32| self.id_low as u64}
 pub fn size(&self)->u64{(self.high as u64)<<32| self.low as u64}
 pub fn mtime(&self)->i64{ticks((self.modified[1] as u64)<<32| self.modified[0] as u64)}
}
#[link(name="kernel32")]
extern "system"{
 pub fn CreateFileW(p:*const u16,access:u32,share:u32,sa:H,mode:u32,flags:u32,t:H)->H;
 pub fn CloseHandle(h:H)->i32;
 pub fn GetFileInformationByHandleEx(h:H,kind:u32,out:H,n:u32)->i32;
 pub fn GetFileInformationByHandle(h:H,info:*mut Info)->i32;
 pub fn SetFileInformationByHandle(h:H,kind:u32,data:H,len:u32)->i32;
 pub fn GetFinalPathNameByHandleW(h:H,p:*mut u16,n:u32,flags:u32)->u32;
 pub fn GetLastError()->u32;
 pub fn SetLastError(n:u32);
 pub fn GetDriveTypeW(p:*const u16)->u32;
 pub fn GetDiskFreeSpaceExW(p:*const u16,av:*mut u64,total:*mut u64,free:*mut u64)->i32;
 pub fn GetVolumeInformationW(p:*const u16,v:*mut u16,n:u32,serial:*mut u32,m:*mut u32,fl:*mut u32,fs:*mut u16,size:u32)->i32;
 pub fn DeviceIoControl(h:H,code:u32,input:H,ilen:u32,output:H,olen:u32,bytes:*mut u32,ov:H)->i32;
 pub fn GetCurrentThread()->H;
 pub fn SetThreadPriority(h:H,prio:i32)->i32;
 pub fn GetCompressedFileSizeW(p:*const u16,high:*mut u32)->u32;
 pub fn FindFirstStreamW(p:*const u16,kind:u32,out:H,flags:u32)->H;
 pub fn FindNextStreamW(h:H,out:H)->i32;
 pub fn FindClose(h:H)->i32;
}
pub fn wide(s:&str)->Vec<u16>{std::ffi::OsStr::new(s).encode_wide().chain(Some(0)).collect()}
pub fn long(s:&str)->String{
 if s.starts_with(r"\\?\")||s.starts_with(r"\\.\"){s.into()}
 else if let Some(x)=s.strip_prefix(r"\\"){format!(r"\\?\UNC\{}",x)}else{format!(r"\\?\{}",s)}
}
pub fn string(u:&[u16])->String{String::from_utf16_lossy(&u[..u.iter().position(|&x|x==0).unwrap_or(u.len())])}
pub struct Handle(pub H);
impl Drop for Handle{fn drop(&mut self){unsafe{CloseHandle(self.0);}}}
impl Handle{
 pub fn open(p:&str,access:u32,share:u32,flags:u32)->Result<Self,u32>{
 let h=unsafe{CreateFileW(wide(&long(p)).as_ptr(),access,share,ptr::null_mut(),3,flags,ptr::null_mut())};
 if h==INVALID{Err(unsafe{GetLastError()})}else{Ok(Self(h))}
 }
 pub fn info(&self)->Result<Info,u32>{
 let mut i=Info::default();
 if unsafe{GetFileInformationByHandle(self.0,&mut i)}==0{Err(unsafe{GetLastError()})}else{Ok(i)}
 }
 pub fn ioctl(&self,code:u32,inp:&[u8],out:&mut[u8])->io::Result<usize>{
 let mut bytes=0;
 if unsafe{DeviceIoControl(self.0,code,inp.as_ptr() as H,inp.len() as u32,out.as_mut_ptr() as H,out.len() as u32,&mut bytes,ptr::null_mut())}==0{Err(io::Error::last_os_error())}else{Ok(bytes as usize)}
 }
 pub fn verify(&self,p:&str)->Result<(),u32>{
 let mut b=vec![0u16;32768];
 let n=unsafe{GetFinalPathNameByHandleW(self.0,b.as_mut_ptr(),b.len() as u32,0)} as usize;
 if n==0||n>=b.len(){return Err(5)}
 if string(&b[..n]).trim_end_matches('\\').to_lowercase()!=long(p).trim_end_matches('\\').to_lowercase(){return Err(1921)}
 Ok(())
 }
}
pub fn u16at(b:&[u8],i:usize)->u16{u16::from_le_bytes(b[i..i+2].try_into().unwrap())}
pub fn u32at(b:&[u8],i:usize)->u32{u32::from_le_bytes(b[i..i+4].try_into().unwrap())}
pub fn u64at(b:&[u8],i:usize)->u64{u64::from_le_bytes(b[i..i+8].try_into().unwrap())}
pub fn ticks(t:u64)->i64{(t/10000) as i64-11644473600000}
pub fn flags(a:u32,tag:u32)->u16{
 let mut f=if a&16!=0{1}else{0};
 if a&0x400!=0 {
   if tag&0xffff0fff==0x9000001a {f|=256}
   else if tag&0x20000000!=0||tag==0{f|=2}
 }
 if a&0x800!=0{f|=16} if a&0x200!=0{f|=32}
 if a&0x401000!=0{f|=256}
 f
}
pub fn volume(p:&str)->String{unsafe{
 let wp=wide(p);let mut serial=0;let mut fs=[0u16;64];let mut label=[0u16;260];let mut total=0;let mut free=0;
 let t=GetDriveTypeW(wp.as_ptr());
 if t<2||t==5||GetDiskFreeSpaceExW(wp.as_ptr(),ptr::null_mut(),&mut total,&mut free)==0{return "".into()}
 GetVolumeInformationW(wp.as_ptr(),label.as_mut_ptr(),260,&mut serial,ptr::null_mut(),ptr::null_mut(),fs.as_mut_ptr(),64);
 let(mut disk,mut kind)=(String::from("local"),"unknown");
 if t==4{kind="network";disk="network".into()}else if p.len()==3{
 if let Ok(h)=Handle::open(&format!(r"\\.\{}",&p[..2]),0,7,0){
   let mut q=[0;12];let mut r=[0;1024];
   if h.ioctl(0x2d1080,&[],&mut r).is_ok(){disk=u32at(&r,4).to_string()}
   q[0]=7;if h.ioctl(0x2d1400,&q,&mut r).is_ok(){kind=if r[8]==0{"ssd"}else{"hdd"}}
   q[0]=0;if h.ioctl(0x2d1400,&q,&mut r).is_ok()&&u32at(&r,28)==7{kind="usb"}
 }}
 format!("{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}",serial,string(&fs),total,free,disk,kind,t,string(&label))
}}
pub fn stat(p:&str)->Result<String,u32>{
 let h=Handle::open(p,0x80,7,0x02200000)?;let i=h.info()?;
 let mut buf=[0u8;24];let mut tag=[0u8;8];
 unsafe{GetFileInformationByHandleEx(h.0,1,buf.as_mut_ptr() as H,24);GetFileInformationByHandleEx(h.0,9,tag.as_mut_ptr() as H,8);}
 Ok(format!("{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}",i.id(),i.size(),i.mtime(),i.links,i.attr,u64at(&buf,0),i.volume,flags(i.attr,u32at(&tag,4))))
}
// Keep every ancestor open without FILE_SHARE_DELETE until the operation finishes.
pub fn lock_parents(p:&str)->Result<Vec<Handle>,u32>{
 let mut held=vec![];let mut dirs=Path::new(p).ancestors().skip(1).collect::<Vec<_>>();dirs.reverse();
 for dir in dirs{let path=dir.to_str().ok_or(87u32)?;
 let h=Handle::open(path,0x80,3,0x02200000)?;
 if h.info()?.attr&0x400!=0{return Err(1921)} h.verify(path)?;held.push(h);}
 Ok(held)
}
pub fn remove(p:&str,id:u64,time:i64,size:u64,dir:bool)->Result<(),u32>{
 let _held=lock_parents(p)?;
 let h=Handle::open(p,0x10080,3,0x02200000)?;let info=h.info()?;h.verify(p)?;
 if id!=0&&id!=info.id()||!dir&&(time!=info.mtime()||size!=info.size())||dir!=(info.attr&16!=0){return Err(1006)}
 let mut flag=1u8;
 if unsafe{SetFileInformationByHandle(h.0,4,&mut flag as *mut _ as H,1)}==0{return Err(unsafe{GetLastError()})}Ok(())
}
