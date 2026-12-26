import {lang,num,localDate,byteUnits} from './lang'
export const B=8192
export enum F {Dir=1,Link=2,Hardlink=4,Inaccessible=8,Compressed=16,Sparse=32,Excluded=64,Vanished=128,Cloud=256,Deleted=512,Virtual=1024}
export function block(firstId:number,n=B){
 return {firstId,count:0,names:[] as string[],parentIds:new Int32Array(n),logical:new Float64Array(n),allocated:new Float64Array(n),
 counted:new Float64Array(n),flags:new Uint16Array(n),fileIds:new BigUint64Array(n),mtimes:new Float64Array(n),
 hardlinkOwnerId:new Int32Array(n).fill(-1),extIds:new Uint16Array(n),newExtensions:[] as string[]}
}
export type Block=ReturnType<typeof block>
export const arrays=['parentIds','logical','allocated','counted','flags','fileIds','mtimes','hardlinkOwnerId','extIds'] as const
export function compact(b:Block){
 if(b.count===B)return b
 const c=block(b.firstId,b.count); c.count=b.count;c.names=b.names;c.newExtensions=b.newExtensions
 for(const k of arrays)(c[k] as any).set(b[k].subarray(0,b.count))
 return c
}
export interface Volume {root:string;label:string;kind:string;total:number;free:number;disk:string;fs:string;serial:string;type:number}
export type Strategy='native'|'walk'|'mft'
export interface Options {exact:boolean;useMft:boolean;save:boolean;paths:string[];masks:string[];background:boolean;forceWalk?:boolean}
export interface Report {
 scanId:string;rootPath:string;volume:Volume;strategy:Strategy;scannedAt:number;durationMs:number;files:number;dirs:number
 totalLogical:number;totalAllocated:number;volumeTotal:number;volumeFree:number;unaccounted:number|null;aborted:boolean
 skipped:{path:string;reason:string;message:string;isDir:boolean;parentId:number}[]
 excluded:{path:string;rule:string;size:number|null}[]
 errors:{path:string;code:string;message:string;strategy:Strategy}[]
 fallbackChain:{strategy:Strategy;reason:string}[]
 invariantChecks:{name:string;passed:boolean;severity:string;detail?:string}[]
 hardlinkOwners:{fileId:string;nodeId:number;path:string}[];extDictionary:string[]
 warnings:string[];journal?:string;next?:string;incremental?:boolean;modified?:boolean;partial?:boolean;cached?:boolean;snapshotId?:string;source?:string
}
export type Progress={files:number;dirs:number;bytes:number;currentPath:string;percent?:number;etaSec?:number;phase?:string}
export type Summary=Pick<Report,'rootPath'|'scanId'|'scannedAt'|'files'|'dirs'|'totalAllocated'|'totalLogical'|'strategy'|'volume'>&{top:[string,number][];version:number}
export class Tree{
 blocks:Block[]=[];length=0
 private ext=new Map<string,number>();dict=['']
 at(i:number){return this.blocks[i>>>13]}
 name(i:number){return this.at(i).names[i&8191]}
 size(i:number){return this.at(i).counted[i&8191]}
 allocated(i:number){return this.at(i).allocated[i&8191]}
 logical(i:number){return this.at(i).logical[i&8191]}
 time(i:number){return this.at(i).mtimes[i&8191]}
 flag(i:number){return this.at(i).flags[i&8191]}
 parent(i:number){return this.at(i).parentIds[i&8191]}
 fid(i:number){return this.at(i).fileIds[i&8191]}
 owner(i:number){return this.at(i).hardlinkOwnerId[i&8191]}
 dir(i:number){return !!(this.flag(i)&F.Dir)}
 path(i:number){
 const names:string[]=[]
 while(i>0){names.push(this.name(i));i=this.parent(i)}
 const root=this.name(0);return names.length?root.replace(/\\$/,'')+'\\'+names.reverse().join('\\'):root
 }
 *children(p:number){for(let i=p+1;i<this.length;i++)if(this.parent(i)===p&&!(this.flag(i)&F.Deleted))yield i}
 add(p:number,name:string,flags:number,id=0n,len=0,alloc=0,time=0){
 const i=this.length++,j=i&8191
 if(!j)this.blocks.push(block(i))
 const b=this.at(i);b.count++;b.parentIds[j]=p;b.names.push(name);b.flags[j]=flags;b.fileIds[j]=id;b.mtimes[j]=time
 if(!(flags&3)){
 b.logical[j]=len;b.allocated[j]=b.counted[j]=alloc
 const pos=name.lastIndexOf('.')
 if(pos>0&&pos<name.length-1){
 const e=name.slice(pos+1).toLowerCase();let k=this.ext.get(e)
 if(!k&&this.dict.length<65536){k=this.dict.length;this.dict.push(e);this.ext.set(e,k);b.newExtensions.push(e)}
 b.extIds[j]=k||0
 }}
 return i
 }
 ingest(b:Block){if(b.firstId!==this.length||b.count>B)throw Error("Unexpected block sequence")
 this.blocks.push(b);this.length+=b.count;this.dict.push(...b.newExtensions)}
 patch(p:any){const b=this.at(p.firstId);for(const key of ['logical','allocated','counted','flags','hardlinkOwnerId','mtimes'] as const)if(p[key])b[key].set(p[key])}
 summary(m:Report):Summary{
 const {rootPath,scanId,scannedAt,files,dirs,totalAllocated,totalLogical,strategy,volume}=m
 return {rootPath,scanId:m.snapshotId||scanId,scannedAt,files,dirs,totalAllocated,totalLogical,strategy,volume,version:4,
 top:Array.from(this.children(0)).sort((a,b)=>this.size(b)-this.size(a)).slice(0,100).map(i=>[this.name(i),this.size(i)])}
 }
}
export const format=(v:number,d=1)=>{
 if(!Number.isFinite(v))return '—'
 let a=Math.abs(v),i=0;while(a>=1024&&i<5){a/=1024;i++}
 return (v<0?'−':'')+num(a,i?d:0)+' '+byteUnits()[i]
}
export const digits=(v:number)=>num(v)
export const date=localDate
