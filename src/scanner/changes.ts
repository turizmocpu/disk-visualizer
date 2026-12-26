import {Tree,Report,F} from '../shared/tree'
import {Store} from './snapshot'
type Detail={path:string;kind:string;delta:number;size:number;before:number}
function index(t:Tree){
 const first=new Int32Array(t.length).fill(-1),next=new Int32Array(t.length).fill(-1)
 for(let i=t.length-1;i>0;i--){const p=t.parent(i);next[i]=first[p];first[p]=i}
 return function* children(i:number){if(i>=0)for(let k=first[i];k>=0;k=next[k])yield k}
}
// Pair siblings by exact names, never by enumeration order or basename across the whole volume.
export function compare(a:Tree,b:Tree){
 const left=index(a),right=index(b)
 let added=0,removed=0,changed=0,unknown=0
 const events:Detail[]=[],pending:[number,number][]=[[0,0]]
 const save=(x:number,y:number,kind:string)=>{
 const before=x>=0?a.size(x):0,size=y>=0?b.size(y):0,delta=size-before
 if(events.length>=2000&&Math.abs(delta)<=Math.abs(events.at(-1)!.delta))return
 events.push({path:y>=0?b.path(y):a.path(x),kind,delta,size,before})
 if(events.length>=2000){events.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));events.length=1000}
 }
 while(pending.length){
 const [i,j]=pending.pop()!
 const map=new Map<string,number>()
 for(const y of right(j))map.set(b.name(y),y)
 for(const x of left(i)){
 const y=map.get(a.name(x))??-1
 if(y!==-1)map.delete(a.name(x))
 if(a.flag(x)&(F.Vanished|F.Inaccessible)||y>=0&&b.flag(y)&(F.Vanished|F.Inaccessible)){unknown++;continue}
 if(y<0){
 if(a.dir(x)){pending.push([x,-1]);continue}
 removed++;save(x,-1,"Missing from snapshot");continue
 }
 if(a.dir(x)&&b.dir(y)){pending.push([x,y]);continue}
 if(a.dir(x)!==b.dir(y)){
 pending.push(a.dir(x)?[x,-1]:[-1,y]);changed++;save(x,y,"Type changed");continue
 }
 if(a.size(x)!==b.size(y)||a.time(x)!==b.time(y)||a.logical(x)!==b.logical(y)||a.fid(x)!==b.fid(y)){
 changed++;save(x,y,"Modified")
 }
 }
 for(const y of map.values()){
 if(b.flag(y)&(F.Vanished|F.Inaccessible)){unknown++;continue}
 if(b.dir(y)){pending.push([-1,y]);continue}
 added++;save(-1,y,"Added")
 }
 }
 return {added,removed,changed,unknown,events:events.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)).slice(0,1000)}
}
export async function compareSaved(store:Store,from:string,to:string,serial:string){
 const a=await store.load(from,serial),b=await store.load(to,serial)
 if(a.m.rootPath!==b.m.rootPath)throw Error("Select snapshots of the same folder")
 return {...compare(a.t,b.t),different:!!(a.m.strategy!==b.m.strategy||a.m.source!==b.m.source||a.m.excluded.length||b.m.excluded.length||a.m.skipped.length||b.m.skipped.length)}
}
