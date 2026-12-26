import type {Job} from './orchestrator'
import {Report,Tree,F} from '../shared/tree'
import {spawn} from 'child_process'
import {join} from 'path'
import {bin} from './native'
export async function readMft(job:Job,m:Report,progress:(n:number)=>void):Promise<Tree>{
 const old=job.old
 const reader=spawn(join(bin,'Store.exe'),['elevate',job.root[0],old?.m.journal||'0',old?.m.next||'0'],{windowsHide:true,signal:job.signal})
 let err='',exit=new Promise<number|null>(resolve=>{reader.on('error',e=>{err=e.message;resolve(-1)});reader.on('close',resolve)})
 reader.stderr.on('data',b=>err+=b.toString())
 let pending:Buffer=Buffer.alloc(0),root=0n,delta=false,finished=false,journal='',next=''
 const replaced=new Set<bigint>()
 const raw=new Tree(),parents:BigUint64Array[]=[]
 function add(id:bigint,parent:bigint,name:string,f:number,size:number,alloc:number,time:number){
 if(!name||/[\/\\:\0]/.test(name)||name==='.'||name==='..')throw Error("Invalid NTFS name")
 const n=raw.add(-1,name,f,id,size,alloc,time)
 if((n&8191)===0)parents.push(new BigUint64Array(8192));parents[n>>>13][n&8191]=parent
 }
 try{
 for await(const data of reader.stdout){
 const b:Buffer=pending.length?Buffer.concat([pending,data]):data;let p=0
 while(p<b.length){
 const code=b[p]
 const len=code===1?(p+45<=b.length?45+b.readUInt16LE(p+43):45):code===0?17:[2,6,7].includes(code)?9:code===5?2:1
 if(p+len>b.length)break
 switch(code){
 case 0:finished=true;journal=''+b.readBigUInt64LE(p+1);next=''+b.readBigUInt64LE(p+9);break
 case 1:add(b.readBigUInt64LE(p+1),b.readBigUInt64LE(p+9),b.toString('utf16le',p+45,p+len),b.readUInt16LE(p+41),Number(b.readBigUInt64LE(p+17)),Number(b.readBigUInt64LE(p+25)),Number(b.readBigInt64LE(p+33)));break
 case 2:replaced.add(b.readBigUInt64LE(p+1));break
 case 3:if(old)m.warnings.push("Journal unavailable, outdated or too many changes. Ran a full MFT scan.");break
 case 4:delta=true;break
 case 5:progress(b[p+1]);break
 case 6:root=b.readBigUInt64LE(p+1);break
 case 7:m.errors.push({path:job.root,code:'MFT',message:"Damaged record or missing extension "+b.readBigUInt64LE(p+1),strategy:'mft'});break
 case 8:m.warnings.push("Journal changed during the scan. The cursor was saved at the start of the scan.");break
 default:throw Error("Unknown NTFS response")
 }
 p+=len
 }
 pending=b.subarray(p)
 }
 if(await exit!==0||!finished||pending.length)throw Error(err.trim()||"Cannot access MFT or response incomplete")
 }finally{if(reader.exitCode===null)reader.kill()}
 if(delta){
 if(!old)throw Error("Missing baseline for USN update")
 const a=old.t;root||=a.fid(0)
 for(let i=1;i<a.length;i++)if(!replaced.has(a.fid(i)))add(a.fid(i),a.fid(a.parent(i)),a.name(i),a.flag(i)&~F.Hardlink,a.logical(i),a.allocated(i),a.time(i))
 }
 if(!root)throw Error("NTFS root record missing")
 const t=new Tree()
 t.add(-1,job.root,F.Dir,root)
 const list=new Map<bigint,number>(),links=new Int32Array(raw.length).fill(-1),seen=new Uint8Array(raw.length)
 for(let i=0;i<raw.length;i++){const p=parents[i>>>13][i&8191];links[i]=list.get(p)??-1;list.set(p,i)}
 function copy(i:number,p:number){
 seen[i]=1;return t.add(p,raw.name(i),raw.flag(i),raw.fid(i),raw.logical(i),raw.allocated(i),raw.time(i))
 }
 for(let p=0;p<t.length;p++)if(t.dir(p)&&!(t.flag(p)&F.Link)){
 const id=t.fid(p);for(let i=list.get(id)??-1;i>=0;i=links[i])if(!seen[i])copy(i,p)
 list.delete(id)
 }
 let orphans=0
 for(let i=0;i<raw.length;i++)if(!seen[i]){
 if(!orphans)orphans=t.add(0,'Orphans',F.Dir|F.Virtual)
 const k=copy(i,orphans);t.at(k).flags[k&8191]|=F.Virtual
 m.errors.push({path:t.path(k),code:'ORPHAN',message:"Parent missing or changed",strategy:'mft'})
 }
 if(journal!=='0'&&!m.errors.length){m.journal=journal;m.next=next}
 else m.warnings.push("Incremental update unavailable. The next scan will be full.")
 m.incremental=delta;return t
}
