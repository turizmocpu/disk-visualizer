import {tr,translateMessage} from '../shared/lang'
import {Tree,Block,F,Report,Summary,Volume,Progress} from '../shared/tree'
import type {Api} from '../preload'
declare global{interface Window{dv:Api}}
export const dv=window.dv
export const defaults={language:'',gameChart:'bars',gameGroup:'title',theme:'light',accent:'#0869cf',skip:'',only:'',masks:'',paths:'',auto:true,onBattery:false,useMft:false,exact:false,save:true,group:5,animations:true,first:true,mode:'map',last:''}
export type Prefs=typeof defaults
export function readPrefs():Prefs{
 try{return {...defaults,...JSON.parse(localStorage.getItem('dv2')||'{}')}}catch{return {...defaults}}
}
export const split=(s:string)=>s.split(/[,;\n]/).map(x=>x.trim()).filter(Boolean)
export const extensions=(s:string)=>new Set(split(s.toLowerCase()).map(x=>x.replace(/^\*?\.?/,'')))
export const label=(d:Volume)=>(d.label||({2:tr("Removable drive"),4:tr("Network drive")} as any)[d.type]||tr("Local disk"))+' ('+d.root.slice(0,2)+')'
export const options=(p:Prefs,background=false)=>({background,onBattery:p.onBattery,save:p.save,useMft:p.useMft,exact:p.exact,paths:p.paths.split('\n').map(x=>x.trim()).filter(Boolean),masks:split(p.masks)})
export type Session={id:string;root:string;t:Tree;m?:Report;progress?:Progress;busy:boolean;queued?:boolean;error?:string;volume?:Volume;tops:Int32Array[]}
export const sessions=new Map<string,Session>()
export const empty=(root:string,id=''):Session=>({id,root,t:new Tree(),busy:false,tops:[]})
export const sub=(fn:(type:string,p?:any)=>void)=>{
 let pending=false
 const update=()=>{if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;fn('paint')})}}
 dv.onInfo(e=>{
 if(['game','catalogChanged','dupeProgress'].includes(e.type)){window.dispatchEvent(new CustomEvent(e.type,{detail:e}));return}
 if(e.type==='evict'){if(sessions.get(e.root)?.id===e.id)sessions.delete(e.root)}else if(e.type==='edited'){
 const s=sessions.get(e.root)
 if(!s||s.id!==e.id||!s.m)return
 for(const id of e.deleted){const b=s.t.at(id);b.flags[id&8191]|=F.Deleted;b.counted[id&8191]=0}
 for(const [id,size,logical,flags,owner,time] of e.rows){const b=s.t.at(id),k=id&8191;b.counted[k]=size;b.logical[k]=logical;b.flags[k]=flags;b.hardlinkOwnerId[k]=owner;b.mtimes[k]=time}
 s.m={...s.m,...e.meta};fn('volume',s.m!.volume)
 }else if(e.type==='queued'){
 const session=empty(e.root,e.id);session.busy=session.queued=true;sessions.set(e.root,session)
 }else if(e.type==='failed'||e.type==='cancelled'){
 const s=sessions.get(e.root)
 if(s?.id===e.id){s!.busy=false;s!.error=e.message||tr("Scan cancelled")}
 }
 update()
 })
 window.addEventListener('message',e=>{
 if(e.source!==window||e.data?.source!=='dv-stream'||!e.ports[0])return
 const {id,root}=e.data,port=e.ports[0]
 const s=empty(root,id);s.busy=true;sessions.set(root,s)
 port.onmessage=({data:d})=>{
 if(sessions.get(root)!==s)return
 switch(d.type){ 
 case 'reset':s.t=new Tree();s.tops=[];s.volume=d.volume;break
 case 'progress':s.progress=d.value;break
 case 'chunk':{
 const b=d.nodes as Block,t=s.t;t.ingest(b)
 if(d.final)return
 const roots=new Int32Array(b.count);s.tops.push(roots)
 for(let j=0;j<b.count;j++){
 const p=b.parentIds[j],i=b.firstId+j
 roots[j]=p<=0?i:s.tops[p>>>13][p&8191]
 if(p>0&&!t.dir(i)){const k=roots[j];t.at(k).counted[k&8191]+=t.size(i)}
 }
 break}
 case 'totals':s.t.patch(d.patch);return
 case 'done':case 'aborted':s.busy=false;s.m=d.meta;s.tops=[];s.t.dict=d.meta.extDictionary;break
 case 'error':s.busy=false;s.error=d.message;fn('notice',d.message);break
 case 'warning':fn('notice',d.message);break
 case 'saved':fn('saved');break
 }
 if(d.type!=='chunk')update()
 }
 })
}
export const eligible=(t:Tree,i:number)=>!(t.flag(i)&(F.Virtual|F.Deleted|F.Inaccessible|F.Vanished))
export function filterTree(t:Tree,p:Prefs){
 const excluded=extensions(p.skip),only=extensions(p.only)
 if(!excluded.size&&!only.size)return null
 const size=new Float64Array(t.length),seen=new Uint8Array(t.length)
 let count=0
 for(let i=t.length-1;i>0;i--){
 if(t.flag(i)&F.Deleted)continue
 if(!t.dir(i)){
 const x=t.dict[t.at(i).extIds[i&8191]]||''
 if(excluded.has(x)||only.size&&!only.has(x))continue
 seen[i]=1;count++;size[i]=t.size(i)
 }
 if(seen[i]){seen[t.parent(i)]=1;size[t.parent(i)]+=size[i]}
 }
 return {size,seen,count}
}
export const ext=(s:string)=>s.slice(s.lastIndexOf('.')+1).toLowerCase()
export const archive=(s:string)=>/\.(zip|iso|rar|7z|winrar)$/i.test(s)
export function findRows(t:Tree,p:number,q:string,big:boolean,filter:ReturnType<typeof filterTree>){
 const result:number[]=[]
 const term=q.trim().toLowerCase().replaceAll('/','\\'),path=term.includes('\\')||term.includes(':')
 const start=big||term?1:p+1
 for(let i=start;i<t.length;i++){
 if(!big&&!term&&t.parent(i)!==p||filter&&!filter.seen[i]||t.flag(i)&F.Deleted)continue
 if(big&&t.dir(i))continue
 if(term&&!(path?t.path(i):t.name(i)).toLowerCase().includes(term))continue
 result.push(i)
 }
 return result
}
