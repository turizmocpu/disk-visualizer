import {join,parse} from 'node:path'
import {existsSync,statfsSync,lstatSync} from 'node:fs'
import {Volume} from '../shared/tree'
export const bin=__dirname.toLowerCase().includes('app.asar')?join(__dirname,'..','..'):__dirname
let fn:((command:string)=>Buffer)|null=null
try{fn=require(join(bin,'disk.node')).disk}catch{}
export const available=!!fn
export function native(...args:unknown[]){
 if(!fn)throw Error("Win32 module unavailable")
 const r=fn(args.join('\0'))
 if(!r||r.length<10&&r[0]===33)throw Error('Win32 '+r?.toString().slice(1))
 return r
}
export function volume(path:string):Volume{
 const root=parse(path).root
 if(!available){
 const s=statfsSync(root)
 return {root,label:'',kind:'unknown',total:s.blocks*s.bsize,free:s.bfree*s.bsize,disk:'local',fs:'',serial:'',type:3}
 }
 const [serial,fs,total,free,disk,kind,type,...label]=native('volume',root).toString().split('\t')
 if(!total)throw Error("Volume unavailable")
 return {root,label:label.join(' '),kind,total:+total,free:+free,disk,fs,serial,type:+type}
}
export function stat(path:string){
 if(!available){
 const s=lstatSync(path,{bigint:true})
 return {id:s.ino,size:Number(s.size),time:Number(s.mtimeMs),links:Number(s.nlink),attr:s.isSymbolicLink()?1024:0,allocated:Number(s.blocks)*512,serial:'',flags:(s.isDirectory()?1:0)|(s.isSymbolicLink()?2:0)}
 }
 const [id,size,time,links,attr,allocated,serial,flags]=native('stat',path).toString().split('\t')
 return {id:BigInt(id),size:+size,time:+time,links:+links,attr:+attr,allocated:+allocated,serial,flags:+flags}
}
