import {Tree,F,Report} from '../shared/tree'
import {stat} from './native'
// Open addressing keeps a 64-bit file ID intact without allocating a JS Map entry per file.
export function aggregate(t:Tree,m:Report,refresh=true){
 const index=new Uint32Array(2**Math.ceil(Math.log2(Math.max(8,t.length*1.6))))
 const groups=new Map<bigint,number[]>()
 let files=0,dirs=0,ordered=t.length>0
 m.hardlinkOwners=[]
 for(let i=0;i<t.length;i++){
 const f=t.flag(i),b=t.at(i),j=i&8191,p=t.parent(i)
 ordered&&=i===0?p===-1:p>=0&&p<i&&t.dir(p)
 b.hardlinkOwnerId[j]=-1;b.flags[j]&=~F.Hardlink
 if(f&F.Deleted){b.counted[j]=0;continue}
 if(f&F.Dir){b.counted[j]=b.allocated[j]=b.logical[j]=0;if(i)dirs++;continue}
 files++;b.counted[j]=t.allocated(i)
 const id=t.fid(i)
 if(!id||f&F.Link)continue
 let slot=Math.imul(Number(id&0xffffffffn),0x9e3779b1)&(index.length-1)
 while(index[slot]&&t.fid(index[slot])!==id)slot=(slot+1)&(index.length-1)
 if(!index[slot])index[slot]=i
 else{let a=groups.get(id);if(!a){a=[index[slot]];groups.set(id,a)}a.push(i)}
 }
 let unique=true
 for(const [id,a] of groups){
 const paths=a.map(i=>({i,key:t.path(i)})).sort((x,y)=>{const l=x.key.toLowerCase(),r=y.key.toLowerCase();return l<r?-1:l>r?1:x.key<y.key?-1:1})
 const {i:owner,key}=paths[0]
 m.hardlinkOwners.push({fileId:String(id),nodeId:owner,path:key})
 let s
 if(refresh&&m.strategy==='native'&&!(t.flag(owner)&F.Cloud)){
 try{s=stat(key);if(s.id!==id)s=undefined}catch{}
 }
 for(const i of a){
 const b=t.at(i),j=i&8191;b.flags[j]|=F.Hardlink
 if(s){b.logical[j]=s.size;b.mtimes[j]=s.time;if(m.source!=='exact')b.allocated[j]=s.allocated}
 b.counted[j]=i===owner?b.allocated[j]:0;b.hardlinkOwnerId[j]=i===owner?-1:owner
 }
 unique&&=a.filter(i=>t.size(i)>0).length<=1
 }
 if(!ordered)throw Error("Invalid tree structure")
 for(let i=t.length-1;i>0;i--){
 if(t.flag(i)&F.Deleted)continue
 const p=t.parent(i),b=t.at(p),j=p&8191
 b.counted[j]+=t.size(i);b.allocated[j]+=t.allocated(i);b.logical[j]+=t.logical(i)
 }
 const sums=new Float64Array(t.length)
 for(let i=1;i<t.length;i++)sums[t.parent(i)]+=t.size(i)
 let consistent=true
 for(let i=0;i<t.length;i++)if(t.dir(i)&&sums[i]!==t.size(i)){consistent=false;break}
 const used=m.volumeTotal-m.volumeFree
 m.totalAllocated=t.size(0);m.totalLogical=t.logical(0);m.files=files;m.dirs=dirs;m.extDictionary=t.dict
 m.unaccounted=m.rootPath.toLowerCase()===m.volume.root.toLowerCase()?used-t.size(0):null
 m.invariantChecks=[
 {name:"Single root, parent links and node order",passed:ordered,severity:'error'},
 {name:"All folder totals",passed:consistent,severity:'error'},
 {name:"Space counted only once",passed:unique,severity:'error'},
 {name:"File and folder counts",passed:files+dirs+1===t.length-t.blocks.reduce((n,b)=>n+b.flags.subarray(0,b.count).filter(f=>f&F.Deleted).length,0),severity:'error'},
 {name:"Within the used space on the volume",passed:!used||t.size(0)<=used,severity:'warning'}]
 if(m.invariantChecks.some(x=>!x.passed&&x.severity==='error'))m.partial=true
}
