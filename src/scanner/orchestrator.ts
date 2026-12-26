import {Tree,Report,F,Options,Progress,compact,Volume} from '../shared/tree'
import {native,stat,volume,available} from './native'
import {promises as fs} from 'fs'
import {join,resolve,parse} from 'path'
import {setImmediate as tick,setTimeout as sleep} from 'timers/promises'
import {aggregate} from './aggregate'
import {readMft} from './mft'
const picomatch=require('picomatch')
const codes:Record<string,string>={'5':'EACCES','2':'ENOENT','3':'ENOENT','32':'SHARING','33':'SHARING','206':'ENAMETOOLONG','1921':'ELOOP','1314':'EPERM','995':'CANCELLED'}
export type Send=(event:any)=>void
export type Job={root:string;id:string;opts:Options;signal:AbortSignal;send:Send;previous?:number;old?:{t:Tree;m:Report}}
export function filters(o:Options){
 const paths=o.paths.map(s=>resolve(s).toLowerCase().replace(/\\$/,''))
 const masks=o.masks.map(m=>picomatch(m,{nocase:true,dot:true,noext:true,maxLength:300}))
 return (p:string,name:string)=>{
 if(paths.length){const full=join(p,name).toLowerCase();const i=paths.findIndex(x=>full===x||full.startsWith(x+'\\'));if(i>=0)return o.paths[i]}
 const j=masks.findIndex(m=>m(name));return j<0?'':o.masks[j]
 }
}
export async function run(job:Job){
 const {root,id,opts,signal,send}=job,start=Date.now()
 const v=volume(root),whole=v.root.toLowerCase()===root.toLowerCase(), target=whole?v.total-v.free:job.previous
 let t=new Tree(),last=0,sent=0,bytes=0
 const m:Report={scanId:id,rootPath:root,volume:v,volumeTotal:v.total,volumeFree:v.free,strategy:'native',fallbackChain:[],files:0,dirs:0,skipped:[],excluded:[],errors:[],warnings:[],invariantChecks:[],unaccounted:null,hardlinkOwners:[],extDictionary:[],scannedAt:0,durationMs:0,totalLogical:0,totalAllocated:0,aborted:false,source:opts.exact?'exact':'fast'}
 const ignore=filters(opts)
 function progress(currentPath:string,phase?:string,percent?:number){
 const now=Date.now()
 if(now-last<225&&!phase)return
 last=now
 const n=percent??(target?Math.min(99,Math.floor(bytes/target*100)):undefined)
 const value:Progress={files:m.files,dirs:m.dirs,bytes,currentPath,percent:n,etaSec:n&&n>1?Math.ceil((now-start)*(100/n-1)/1000):undefined,phase}
 send({type:'progress',value})
 }
 function stream(final=false){
 if(!final&&Date.now()-start<275)return
 while(sent<t.blocks.length&&(final||t.blocks[sent].count===8192))send({type:'chunk',nodes:compact(t.blocks[sent++]),final})
 }
 function skip(i:number,p:string,code:string,msg=code){
 const reason=codes[code]||(/^(EPERM|EACCES|ELOOP|ENOENT|ENAMETOOLONG|SHARING)$/.test(code)?code:'OTHER')
 const message=({EACCES:"Access denied",EPERM:"Insufficient permissions",ELOOP:"Skipped link",ENOENT:"Item disappeared",SHARING:"Item in use",ENAMETOOLONG:"Path too long"} as any)[reason]||msg
 m.skipped.push({path:p,reason,message,isDir:t.dir(i),parentId:t.parent(i)})
 if(reason==='OTHER')m.errors.push({path:p,code,message,strategy:m.strategy})
 t.at(i).flags[i&8191]|=reason==='ENOENT'?F.Vanished:F.Inaccessible
 if(['21','55','1167','1117','ENODEV','ENXIO'].includes(code))m.partial=true
 }
 function init(){
 t=new Tree();sent=bytes=0;m.files=m.dirs=0;m.skipped=[];m.errors=[];m.excluded=[];m.partial=false
 const s=stat(root)
 if(!(s.flags&1)||s.flags&2)throw Error("Choose a folder without redirection")
 t.add(-1,root,F.Dir|(s.flags&256),v.fs==='ReFS'?0n:s.id,0,0,s.time)
 send({type:'reset',strategy:m.strategy,root,volume:v});progress(root,"Starting scan")
 }
 function child(parent:number,p:string,name:string,flag:number,fid:bigint,len:number,alloc:number,time:number){
 if(!name||name==='.'||name==='..'||/[\\/\0]/.test(name))throw Error("Invalid name")
 const rule=(opts.paths.length||opts.masks.length)?ignore(p,name):null
 if(rule){m.excluded.push({path:join(p,name),rule,size:flag&1?null:alloc});return -1}
 const i=t.add(parent,name,flag,v.fs==='ReFS'?0n:fid,len,alloc,time)
 if(flag&1)m.dirs++;else{m.files++;bytes+=t.size(i)}
 return i
 }
 async function scanNative(){
 const active=new Map<number,string>(),todo=[0],seen=new Set<bigint>([t.fid(0)])
 const threads=v.kind==='hdd'?2:opts.background?3:v.kind==='ssd'?8:4
 let limit=threads*3
 native('begin',threads,+opts.background,+opts.exact,+(v.fs==='ReFS'))
 let lastYield=Date.now(),idle=0
 try{
 while((todo.length||active.size)&&!signal.aborted&&!m.partial){
 while(todo.length&&active.size<limit){
 const index=todo.pop()!,p=t.path(index);active.set(index,p);native('push',p,index)
 }
 const data=native('poll')
 if(!data.length){if(++idle>1)await sleep(1);else await tick();continue}idle=0
 for(let pos=0;pos<data.length;){
 const end=pos+4+data.readUInt32LE(pos),parent=data.readUInt32LE(pos+4),code=data.readUInt32LE(pos+8),p=active.get(parent)!
 pos+=12
 if(code!==0xffffffff){
 active.delete(parent)
 if(code!==0){if(parent===0&&[1,50,87,124].includes(code))throw Error("File system does not support batch reads ("+code+')')
 skip(parent,p,String(code),'Win32 '+code)}
 continue
 }
 while(pos<end){
 const n=data.readUInt16LE(pos),f=data.readUInt16LE(pos+2),err=data.readUInt32LE(pos+4),fid=data.readBigUInt64LE(pos+8)
 const name=data.toString('utf16le',pos+40,pos+40+n)
 const i=child(parent,p,name,f,fid,Number(data.readBigUInt64LE(pos+16)),Number(data.readBigUInt64LE(pos+24)),Number(data.readBigInt64LE(pos+32)))
 pos+=40+n
 if(i<0)continue
 if(err)m.errors.push({path:join(p,name),code:String(err),message:"Could not check data streams. Used directory information.",strategy:'native'})
 if((f&3)===1){if(fid&&seen.has(fid))skip(i,join(p,name),'ELOOP')
 else{if(fid)seen.add(fid);todo.push(i)}}
 }
 progress(p);stream()
 }
 if(Date.now()-lastYield>12){await tick();lastYield=Date.now()}
 }
 }finally{native('end')}
 }
 async function walk(){
 m.warnings.push("Node.js fallback. Allocated space and link types are estimates.")
 const todo=[0],seen=new Set<bigint>([t.fid(0)])
 while(todo.length&&!signal.aborted&&!m.partial){
 const parent=todo.pop()!,p=t.path(parent);let contents
 try{contents=await fs.readdir(p,{withFileTypes:true})}catch(e:any){skip(parent,p,e.code,e.message);continue}
 for(let a=0;a<contents.length&&!signal.aborted;a+=32){
 await Promise.all(contents.slice(a,a+32).map(async e=>{
 const path=join(p,e.name)
 try{
 const s=await fs.lstat(path,{bigint:true});const f=(s.isDirectory()?1:0)|(s.isSymbolicLink()?2:0)
 const i=child(parent,p,e.name,f,s.ino,Number(s.size),Number(s.blocks)*512||Number(s.size),Number(s.mtimeMs))
 if(i>=0&&f===1){if(s.ino&&seen.has(s.ino))skip(i,path,'ELOOP');else{if(s.ino)seen.add(s.ino);todo.push(i)}}
 }catch(e:any){const i=child(parent,p,e.name,e.isDirectory()?1:0,0n,0,0,0);if(i>=0)skip(i,path,e.code,e.message)}
 }))
 progress(p);stream()
 }
 }
 }
 if(v.fs==='ReFS')m.warnings.push("ReFS. 128-bit IDs unavailable. Hard links are counted separately.")
 let done=false
 if(opts.useMft&&!opts.forceWalk){
 m.strategy='mft';init()
 try{
 if(!whole||v.fs!=='NTFS'||opts.paths.length||opts.masks.length)throw Error("MFT reading requires an entire NTFS volume without exclusions.")
 t=await readMft(job,m,(n)=>progress(root,"Reading MFT",n))
 done=true
 }catch(e:any){if(!signal.aborted)m.fallbackChain.push({strategy:'mft',reason:e.message});else done=true}
 }
 if(!done&&!opts.forceWalk){
 m.strategy='native';m.next=undefined;m.journal=undefined;m.incremental=false;init()
 try{await scanNative();done=true}catch(e:any){m.fallbackChain.push({strategy:'native',reason:e.message})}
 }
 if(!done&&!signal.aborted){m.strategy='walk';init();await walk()}
 if(!t.length){m.strategy='walk';init()}
 try{const after=volume(root);if(after.serial!==v.serial)throw Error();m.volume=v;m.volumeFree=v.free=after.free}catch{m.partial=true;m.warnings.push("Volume disconnected or replaced.")}
 m.aborted=signal.aborted
 if(!m.aborted)progress(root,"Checking sizes and links",99)
 aggregate(t,m,!m.aborted);const streamed=sent;stream(true);m.scannedAt=Date.now();m.durationMs=m.scannedAt-start
 return {m,t,streamed}
}
export function totals(t:Tree,send:Send,streamed=t.blocks.length){
 for(let i=0;i<streamed;i++){
 const b=t.blocks[i]
 const {firstId,logical,allocated,counted,flags,hardlinkOwnerId,mtimes}=compact(b)
 send({type:'totals',patch:{firstId,logical,allocated,counted,flags,hardlinkOwnerId,mtimes}})
 }
}
