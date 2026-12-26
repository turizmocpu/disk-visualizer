import {Tree,Block,F,Volume} from '../shared/tree'
import {stat} from '../scanner/native'
import type {State} from './safety'

// In the main process only names on the current action path are usually needed.
// Store one string per block instead of keeping a second heap of individual names.
export class ActionTree extends Tree {
 private tables:{text:string;offset:Uint32Array}[]=[]
 ingest(b:Block){
  const offset=new Uint32Array(b.count+1)
  for(let i=0;i<b.count;i++)offset[i+1]=offset[i]+b.names[i].length
  this.tables.push({text:b.names.join(''),offset})
  b.names=[];b.extIds=new Uint16Array(0)
  super.ingest(b)
 }
 name(i:number){const {text,offset}=this.tables[i>>>13],k=i&8191;return text.slice(offset[k],offset[k+1])}
}
export const pathKey=(p:string)=>p.replace(/\\+$/,'').toLowerCase()
export function locate(t:Tree,path:string){
 const key=pathKey(path),root=pathKey(t.name(0))
 if(key===root)return 0
 if(!key.startsWith(root+'\\'))return -1
 let parent=0
 for(const part of key.slice(root.length+1).split('\\')){
  let found=-1
  for(const id of t.children(parent))if(t.name(id).toLowerCase()===part){found=id;break}
  if(found<0)return -1
  parent=found
 }
 return parent
}
// A recycle operation returns only the top item. Expand it from the in-memory tree.
// For a failed batch we apply only the entries that Windows actually removed.
export function subtree(t:Tree,id:number){
 const result=[id]
 if(!t.dir(id)||t.flag(id)&F.Link)return result
 const dirs=new Set([id])
 for(let i=id+1;i<t.length;i++)if(dirs.has(t.parent(i))&&!(t.flag(i)&F.Deleted)){
  result.push(i);if(t.dir(i))dirs.add(i)
 }
 return result
}
export function updateTree(s:State,ids:number[],v?:Volume){
 const {t,m}=s,deleted=new Set(ids),changed=new Set<number>(),links=new Set<bigint>(),parents=new Set<number>()
 function adjust(i:number,size:number,logical:number,allocated:number){
  for(let p=t.parent(i);p>=0;p=t.parent(p)){
   if(deleted.has(p))continue
   const b=t.at(p),k=p&8191
   b.counted[k]+=size;b.logical[k]+=logical;b.allocated[k]+=allocated;changed.add(p)
  }
 }
 for(const i of deleted){
  if(t.flag(i)&F.Deleted)continue
  if(t.flag(i)&F.Hardlink)links.add(t.fid(i))
  if(t.dir(i))m.dirs--;else m.files--
  if(!deleted.has(t.parent(i))){
   adjust(i,-t.size(i),-t.logical(i),-t.allocated(i))
   parents.add(t.parent(i))
  }
  const b=t.at(i),k=i&8191
  b.flags[k]|=F.Deleted;b.counted[k]=0
 }
 if(links.size){
  const remaining=new Map<bigint,number[]>()
  for(let i=1;i<t.length;i++)if((t.flag(i)&(F.Hardlink|F.Deleted))===F.Hardlink&&links.has(t.fid(i))){
   const id=t.fid(i),group=remaining.get(id)||[];group.push(i);remaining.set(id,group)
  }
  m.hardlinkOwners=m.hardlinkOwners.filter(x=>!links.has(BigInt(x.fileId)))
  for(const [id,group] of remaining){
   group.sort((a,b)=>{const x=pathKey(t.path(a)),y=pathKey(t.path(b));return x<y?-1:x>y?1:a-b})
   const owner=group[0]
   if(group.length>1)m.hardlinkOwners.push({fileId:String(id),nodeId:owner,path:t.path(owner)})
   for(const i of group){
    const b=t.at(i),k=i&8191,value=i===owner?t.allocated(i):0
    adjust(i,value-t.size(i),0,0);b.counted[k]=value;b.hardlinkOwnerId[k]=i===owner?-1:owner
    if(group.length===1)b.flags[k]&=~F.Hardlink
    changed.add(i)
   }
  }
 }
 for(const id of parents)if(id>=0)try{
  const fresh=stat(t.path(id));if(fresh.id===t.fid(id))t.at(id).mtimes[id&8191]=fresh.time
 }catch{}
 m.totalAllocated=t.size(0);m.totalLogical=t.logical(0)
 if(v&&v.serial===m.volume.serial){m.volume=v;m.volumeFree=v.free;m.volumeTotal=v.total}
 m.unaccounted=m.unaccounted===null?null:m.volumeTotal-m.volumeFree-m.totalAllocated
 m.modified=true
 return {type:'edited',root:m.rootPath,id:m.scanId,deleted:Uint32Array.from(ids),
  rows:[...changed].map(i=>[i,t.size(i),t.logical(i),t.flag(i),t.owner(i),t.time(i)]),
  meta:{volume:m.volume,volumeTotal:m.volumeTotal,volumeFree:m.volumeFree,totalAllocated:m.totalAllocated,totalLogical:m.totalLogical,files:m.files,dirs:m.dirs,unaccounted:m.unaccounted,modified:true,...(links.size?{hardlinkOwners:m.hardlinkOwners}:{})}}
}
