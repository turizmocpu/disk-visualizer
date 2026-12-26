import {createHash} from 'crypto'
import {createReadStream,promises as fs} from 'fs'
import {basename,extname} from 'path'
import {Tree,F} from '../shared/tree'
import {State,match,valid,safeParents} from './safety'
import {available,stat} from '../scanner/native'
async function hash(s:State,i:number,signal:AbortSignal){
 const p=valid(s,i);safeParents(p);const before=match(s,i)
 if(before.flags&(F.Link|F.Dir|F.Cloud)||before.attr&1024)throw Error("Skipped a link or cloud file")
 const h=createHash('sha256');for await(const chunk of createReadStream(p,{signal,highWaterMark:512*1024}))h.update(chunk)
 match(s,i);return h.digest('hex')
}
// Directory timestamps in an enumeration can lag behind handle metadata.
// For read-only comparisons, verify the directory identity, the full name set
// and the live timestamp before and after hashing. Deletion uses strict match().
function directoryStamp(s:State,i:number){
 const p=valid(s,i)
 safeParents(p)
 const a=stat(p)
 if(!(a.flags&F.Dir)||a.flags&(F.Link|F.Cloud)||a.attr&1024||
    a.serial!==s.m.volume.serial||(s.t.fid(i)!==0n&&s.t.fid(i)!==a.id))
  throw Error("Incomplete or changed folder")
 return a
}
const directoryIndices=new WeakMap<Tree,{first:Int32Array;next:Int32Array}>()
async function fingerprint(s:State,i:number,signal:AbortSignal){
 if(!s.t.dir(i))return hash(s,i,signal)
 let index=directoryIndices.get(s.t)
 if(!index){
 index={first:new Int32Array(s.t.length),next:new Int32Array(s.t.length)}
 for(let j=1;j<s.t.length;j++){
 if((j&32767)===0){await new Promise(r=>setImmediate(r));signal.throwIfAborted()}
 const p=s.t.parent(j);index.next[j]=index.first[p];index.first[p]=j
 }
 directoryIndices.set(s.t,index)
 }
 const h=createHash('sha256'),stack=[i],base=valid(s,i)
 const stamps=new Map<number,ReturnType<typeof directoryStamp>>()
 while(stack.length){
 signal.throwIfAborted()
 const j=stack.pop()!,p=valid(s,j)
 if(s.t.flag(j)&(F.Link|F.Cloud|F.Inaccessible|F.Virtual|F.Vanished))throw Error("Some items in this folder cannot be checked.")
 h.update(JSON.stringify([s.t.dir(j),p.slice(base.length)]))
 if(s.t.dir(j)){
 stamps.set(j,directoryStamp(s,j))
 const children:number[]=[]
 for(let k=index.first[j];k;k=index.next[k])if(!(s.t.flag(k)&F.Deleted))children.push(k)
 children.sort((a,b)=>s.t.name(a)<s.t.name(b)?1:-1)
 const names=new Set(await fs.readdir(p))
 if(names.size!==children.length||children.some(k=>!names.has(s.t.name(k))))throw Error("Incomplete or changed folder")
 for(const k of children)stack.push(k)
 }else h.update(await hash(s,j,signal))
 }
 for(const [id,before] of stamps){
 signal.throwIfAborted()
 const after=directoryStamp(s,id)
 if(before.id!==after.id||before.time!==after.time)throw Error("Incomplete or changed folder")
 }
 return h.digest('hex')
}
export async function related(s:State,i:number,all:State[],duplicate:boolean,signal:AbortSignal){
 const t=s.t,base=valid(s,i),isDir=t.dir(i),needle=t.name(i).toLowerCase()
 const canon=(x:string)=>basename(x,extname(x)).toLowerCase().replace(/(?:[\s._-]+(?:x64|x86|64|32|setup|launcher|v?\d+(?:\.\d+)*))+$|[ _.-]+/g,'')
 const stem=canon(needle),rows:any[]=[],candidates:{s:State;i:number}[]=[],seen=new Set([base.toLowerCase()])
 if(duplicate&&!available)throw Error("Native scanning is required to compare contents.")
 let skipped=0,truncated=false
 for(const a of all){
 if(!a?.m||truncated)continue
 for(let j=1;j<a.t.length;j++){
 if((j&32767)===0){await new Promise(r=>setImmediate(r));signal.throwIfAborted()}
 const u=a.t
 if(u.flag(j)&(F.Link|F.Deleted|F.Vanished|F.Virtual|F.Inaccessible))continue
 if(duplicate){
 if(u.dir(j)!==isDir||t.logical(i)!==u.logical(j)||s.m.volume.root===a.m.volume.root&&s.m.volume.serial===a.m.volume.serial&&t.fid(i)&&t.fid(i)===u.fid(j))continue
 }else{
 const name=u.name(j).toLowerCase()
 if(needle!==name&&!(stem.length>=3&&canon(name)===stem))continue
 }
 const path=u.path(j);if(seen.has(path.toLowerCase()))continue
 seen.add(path.toLowerCase())
 if(duplicate){if(u.flag(j)&F.Cloud)skipped++;else candidates.push({s:a,i:j})}
 else rows.push({path,id:j,scanId:a.m.scanId,size:u.size(j),reason:/\\AppData\\/i.test(path)?"Match in AppData":a.m.volume.serial!==s.m.volume.serial?"Another drive":"Similar name"})
 if(rows.length>=1000){truncated=true;break}
 }
 }
 if(duplicate&&candidates.length){
 const sampleKey=!isDir&&t.logical(i)>262144?await sample(s,i,signal):''
 const physical=new Set<string>()
 let target=''
 for(const c of candidates){
 signal.throwIfAborted()
 const key=c.s.m.volume.root+':'+c.s.t.fid(c.i)
 if(c.s.t.fid(c.i)&&physical.has(key))continue
 if(sampleKey)try{if(await sample(c.s,c.i,signal)!==sampleKey)continue}catch{signal.throwIfAborted();skipped++;continue}
 target||=await fingerprint(s,i,signal)
 try{if(await fingerprint(c.s,c.i,signal)===target){physical.add(key);rows.push({path:c.s.t.path(c.i),id:c.i,scanId:c.s.m.scanId,size:c.s.t.logical(c.i),reason:"SHA-256 match"})
 if(rows.length>=1000){truncated=true;break}
 }}
 catch{signal.throwIfAborted();skipped++}
 }}
 if(duplicate){if(isDir)directoryStamp(s,i);else match(s,i)}
 return {rows,skipped,truncated}
}


async function sample(s:State,i:number,signal:AbortSignal){
 signal.throwIfAborted()
 const p=valid(s,i);safeParents(p);const st=match(s,i)
 if(st.attr&1024||st.flags&(F.Cloud|F.Link|F.Dir))throw Error("Skipped a link or cloud file")
 const handle=await fs.open(p,'r')
 try{
  const bytes=Buffer.allocUnsafe(2*16384)
  for(const k of [0,1]){
   const {bytesRead}=await handle.read(bytes,k*16384,16384,k?st.size-16384:0)
   if(bytesRead!==16384)throw Error("Item changed")
  }
  match(s,i)
  return createHash('sha256').update(bytes).digest('hex')
 }finally{await handle.close()}
}

// Sort compact numeric references, then hash one equal-size bucket at a time.
// The quick sample can only reject mismatches. Every positive result uses full SHA-256.
export async function allDuplicates(all:State[],signal:AbortSignal,progress:(done:number,total:number)=>void){
 if(!available)throw Error("Native scanning is required to compare contents.")
 const rows:any[]=[]
 let skipped=0,total=0,truncated=false
 const bases=all.map(s=>{const base=total;total+=s.t.length;return base})
 const refs=new Uint32Array(total),sizes=new Float64Array(total)
 let count=0
 for(const [a,s] of all.entries()){
  const t=s.t
  for(let i=1;i<t.length;i++){
   if(!(i&32767)){await new Promise(r=>setImmediate(r));signal.throwIfAborted()}
   if(t.dir(i)||!t.logical(i)||t.flag(i)&(F.Deleted|F.Virtual|F.Vanished|F.Link))continue
   if(t.flag(i)&(F.Inaccessible|F.Cloud)){skipped++;continue}
   const id=bases[a]+i;sizes[id]=t.logical(i);refs[count++]=id
  }
 }
 const sorted=refs.subarray(0,count).sort((a,b)=>sizes[b]-sizes[a])
 let last=0
 outer:for(let start=0,end=0;start<count;start=end){
  end=start+1
  while(end<count&&sizes[sorted[end]]===sizes[sorted[start]])end++
  if(end===start+1)continue
  type Candidate={s:State;i:number;path:string}
  const keys=new Set<string>(),samples=new Map<string,Candidate|null>(),first=new Map<string,Candidate>(),shown=new Set<string>()
  const push=(c:Candidate,id:string)=>rows.push({path:c.path,id:c.i,scanId:c.s.m.scanId,size:c.s.t.logical(c.i),reason:"SHA-256 match",group:id})
  for(let n=start;n<end;n++){
   signal.throwIfAborted()
   if(Date.now()-last>250){last=Date.now();progress(n,count);await new Promise(r=>setImmediate(r))}
   const ref=sorted[n];let a=bases.length-1;while(bases[a]>ref)a--
   const s=all[a],i=ref-bases[a],path=s.t.path(i),fid=s.t.fid(i)
   const key=fid?s.m.volume.root+':'+s.m.volume.serial+':'+fid:path.toLowerCase()
   if(keys.has(key))continue
   const c={s,i,path}
   try{
    if(sizes[ref]>262144){
     const piece=await sample(s,i,signal),prior=samples.get(piece)
     if(!samples.has(piece)){samples.set(piece,c);keys.add(key);continue}
     if(prior){
      samples.set(piece,null)
      try{first.set(await hash(prior.s,prior.i,signal),prior)}catch{signal.throwIfAborted();skipped++}
     }
    }
    const digest=await hash(s,i,signal);keys.add(key)
    const prior=first.get(digest)
    if(!prior){first.set(digest,c);continue}
    if(!shown.has(digest)){match(prior.s,prior.i);push(prior,digest);shown.add(digest)}
    push(c,digest)
    if(rows.length>=1000){truncated=true;break outer}
   }catch{signal.throwIfAborted();skipped++}
  }
 }
 rows.sort((a,b)=>b.size-a.size||a.group.localeCompare(b.group))
 return {rows,skipped,truncated}
}
