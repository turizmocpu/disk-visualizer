#![allow(dead_code)]
// Stable Node-API. Electron exports its ABI from the main executable on Windows.
// Copy buffers into the V8 sandbox; no raw pointer crosses the JS boundary.
mod win;mod dir;
use win::*;
use std::{cell::RefCell,ffi::c_void,ptr::null_mut,collections::HashMap};
thread_local!{
 static WORK:RefCell<Option<dir::Pool>>=const{RefCell::new(None)};
 static LOCKS:RefCell<HashMap<String,Vec<Handle>>>=RefCell::new(HashMap::new());
}
fn command(s:&str)->Result<Vec<u8>,u32>{
 let mut it=s.split('\0');let cmd=it.next().unwrap_or("");let p=it.next().unwrap_or("");
 let mut number=||it.next().unwrap_or("0").parse::<u64>().unwrap_or(0);
 let value=match cmd{
 "volume"=>volume(p),
 "stat"=>stat(p)?,
 "lock"=>{let locks=lock_parents(p)?;LOCKS.with(|m|m.borrow_mut().insert(p.into(),locks));"ok".into()},
 "unlock"=>{LOCKS.with(|m|m.borrow_mut().remove(p));"ok".into()},
 "remove"=>{remove(p,number(),number() as i64,number(),number()==1)?;"ok".into()},
 "begin"=>{WORK.with(|w|*w.borrow_mut()=Some(dir::Pool::new(p.parse().unwrap_or(4),number()!=0,number()!=0,number()!=0)));"ok".into()},
 "end"=>{WORK.with(|w|*w.borrow_mut()=None);"ok".into()},
 "push"=>{WORK.with(|w|w.borrow().as_ref().ok_or(6u32)?.input.send((number() as u32,p.to_owned())).map_err(|_|6u32))?;"".into()},
 "poll"=>return WORK.with(|w|{let w=w.borrow();let pool=w.as_ref().ok_or(6u32)?;
 let mut out=Vec::new();while let Ok(x)=pool.output.try_recv(){out.extend((x.len() as u32).to_le_bytes());out.extend(x);if out.len()>524288{break}}
 Ok(out)}),
 _=>return Err(87)
 };
 Ok(value.into_bytes())
}
#[link(name="kernel32")]
extern "system"{fn GetModuleHandleW(name:*const u16)->H;fn GetProcAddress(h:H,name:*const u8)->H;}
macro_rules! api{($name:literal,$t:ty)=>{{let f=GetProcAddress(GetModuleHandleW(std::ptr::null()),concat!($name,"\0").as_ptr());std::mem::transmute::<H,$t>(f)}}}
unsafe extern "C" fn call(env:H,info:H)->H{
 let mut arg=null_mut();let mut n=1usize;
 if api!("napi_get_cb_info",unsafe extern "C" fn(H,H,*mut usize,*mut H,H,H)->i32)(env,info,&mut n,&mut arg,null_mut(),null_mut())!=0||n!=1{return null_mut()}
 let read=api!("napi_get_value_string_utf16",unsafe extern "C" fn(H,H,*mut u16,usize,*mut usize)->i32);
 let mut length=0;if read(env,arg,null_mut(),0,&mut length)!=0||length>70000{return null_mut()}
 let mut raw=vec![0u16;length+1];read(env,arg,raw.as_mut_ptr(),raw.len(),&mut length);
 let bytes=std::panic::catch_unwind(||command(&String::from_utf16_lossy(&raw[..length]))).unwrap_or(Err(13)).unwrap_or_else(|e|format!("!{}",e).into_bytes());
 let mut value=null_mut();api!("napi_create_buffer_copy",unsafe extern "C" fn(H,usize,*const c_void,H,*mut H)->i32)(env,bytes.len(),bytes.as_ptr() as *const _,null_mut(),&mut value);
 value
}
#[no_mangle]pub unsafe extern "C" fn napi_register_module_v1(env:H,exports:H)->H{
 let mut f=null_mut();
 api!("napi_create_function",unsafe extern "C" fn(H,*const u8,usize,H,H,*mut H)->i32)(env,b"disk\0".as_ptr(),4,call as H,null_mut(),&mut f);
 api!("napi_set_named_property",unsafe extern "C" fn(H,H,*const u8,H)->i32)(env,exports,b"disk\0".as_ptr(),f);exports
}
