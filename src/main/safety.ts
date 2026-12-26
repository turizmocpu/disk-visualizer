import {join,parse,relative,resolve,sep,isAbsolute,dirname} from 'path'
import {homedir} from 'os'
import {promises as fs} from 'fs'
import {F,Tree,Report} from '../shared/tree'
import {available,stat,native,volume} from '../scanner/native'
export type State={t:Tree;m:Report}
export function valid(s:State,i:number){
 if(!s?.m||!Number.isSafeInteger(i)||i<0||i>=s.t.length||s.t.flag(i)&(F.Deleted|F.Virtual|F.Vanished))throw Error("Item missing. Scan again.")
 const p=s.t.path(i)
 if(!isAbsolute(p)||p.includes('\0')||p.startsWith('\\\\.\\')||p.startsWith('\\\\?\\')||resolve(p).toLowerCase()!==p.toLowerCase())throw Error("Invalid path")
 return p
}
function inside(dir:string,p:string){
 const part=relative(resolve(dir),resolve(p)).toLowerCase()
 return part===''||part!=='..'&&!part.startsWith('..'+sep)&&!isAbsolute(part)
}
export function protect(p:string,appDir:string,profile=homedir()){
 const root=parse(p).root
 if(!/^[a-z]:\\$/i.test(root)||root===p||p.slice(root.length).split('\\').some(k=>/[.: ]$|[:\0]/.test(k)||/^(?:CON|NUL|AUX|PRN|COM\d|LPT\d)(\.|$)/i.test(k)))throw Error("Protected or unsupported path")
 const system=[process.env.SystemRoot,process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.ProgramData,
 ...['Windows','Program Files','Program Files (x86)','ProgramData','$Recycle.Bin','System Volume Information','Recovery'].map(n=>join(root,n)),appDir]
 if(inside(p,profile)||inside(p,appDir)||system.some(d=>d&&inside(d,p))||/^([a-z]:\\)(pagefile\.sys|hiberfil\.sys|swapfile\.sys|bootmgr|\$[^\\]*)$/i.test(p))throw Error("Action blocked to protect Windows, the user profile or the app.")
}
export function match(s:State,i:number){
 const path=valid(s,i),t=s.t
 const a=stat(path)
 if(a.serial!==s.m.volume.serial||t.fid(i)!==0n&&t.fid(i)!==a.id||a.time!==t.time(i)||!t.dir(i)&&!(t.flag(i)&F.Link)&&a.size!==t.logical(i)||(a.flags&3)!==(t.flag(i)&3))throw Error("This item changed after the scan. Refresh the data.\n"+path)
 return a
}
export function safeParents(p:string){
 for(let q=dirname(p);;q=dirname(q)){
 if(stat(q).attr&1024)throw Error("A parent folder is a reparse point. Operation cancelled.")
 if(q===dirname(q))break
 }
}
export async function inspect(s:State,i:number,appDir:string){
 const t=s.t,m=s.m,p=valid(s,i)
 if(!available||m.partial||m.aborted||m.cached||m.strategy==='walk'||i===0)throw Error("Deletion requires a complete, up-to-date scan.")
 if(volume(p).serial!==m.volume.serial)throw Error("Drive replaced")
 protect(p,appDir);safeParents(p)
 const ids=[i],set=new Set(ids),children=new Map<number,number>()
 if(t.dir(i)&&!(t.flag(i)&2))for(let k=i+1;k<t.length;k++)if(!(t.flag(k)&F.Deleted)&&set.has(t.parent(k))){set.add(k);ids.push(k);children.set(t.parent(k),(children.get(t.parent(k))||0)+1)}
 let free=0,cloud=false
 const links=new Map<bigint,{links:number;count:number;size:number}>()
 for(let j=0;j<ids.length;j++){
 const k=ids[j],path=valid(s,k),flags=t.flag(k)
 protect(path,appDir)
 if(flags&(F.Inaccessible|F.Virtual|F.Vanished))throw Error("Part of the folder is inaccessible. Deletion cancelled.")
 const a=match(s,k)
 if(flags&F.Cloud)cloud=true
 if(flags&F.Link)continue
 if(t.dir(k)){
 if(a.attr&1024)throw Error("Recursive deletion of redirected folders is disabled.")
 const names=await fs.readdir(path)
 if(names.length!==(children.get(k)||0))throw Error("Folder changed or contains excluded files. Rescan without exclusions.")
 }else if(a.links>1){
 const x=links.get(a.id)||{links:a.links,count:0,size:t.allocated(k)};x.count++;links.set(a.id,x)
 }else free+=t.allocated(k)
 if(j%256===255)await new Promise(r=>setImmediate(r))
 }
 for(const x of links.values())if(x.links===x.count)free+=x.size
 return {p,ids,cloud,free}
}
export async function removeChecked(s:State,i:number,appDir:string,permanent:boolean,trash:(p:string)=>Promise<void>,previous:Awaited<ReturnType<typeof inspect>>){
 const p=valid(s,i)
 native('lock',p)
 const deleted:number[]=[],errors:{id:number;message:string}[]=[]
 try{
 const plan=await inspect(s,i,appDir)
 if(plan.free!==previous.free||plan.ids.length!==previous.ids.length||plan.cloud!==previous.cloud)throw Error("Contents changed. Confirm deletion again.")
 if(!permanent){await trash(p);return {deleted:[i],errors,ok:true,scanId:s.m.scanId}}
 for(const k of plan.ids.reverse()){
 try{
 const path=valid(s,k),a=stat(path)
 if(s.t.fid(k)&&a.id!==s.t.fid(k)||a.serial!==s.m.volume.serial||(a.flags&3)!==(s.t.flag(k)&3))throw Error("Item replaced")
 if(!s.t.dir(k))match(s,k)
 native('remove',path,s.t.fid(k)||a.id,s.t.time(k),s.t.flag(k)&2?a.size:s.t.logical(k),+s.t.dir(k))
 deleted.push(k)
 }catch(e:any){errors.push({id:k,message:e.message});break}
 if(deleted.length%256===0)await new Promise(r=>setImmediate(r))
 }
 return {deleted,errors,ok:!errors.length,scanId:s.m.scanId}
 }finally{native('unlock',p)}
}
