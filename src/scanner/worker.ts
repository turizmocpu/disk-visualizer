import {measure} from './measure'
import {compareSaved} from './changes'
import {run,totals} from './orchestrator'
import {Store} from './snapshot'
import {compact} from '../shared/tree'
import {volume} from './native'
import {benchmark} from '../../bench/bench'
const controller=new AbortController()
const parent=process.parentPort
parent.on('message',async e=>{
 const {type,id,root,opts,db,snapshot}=e.data
 if(type==='abort'){controller.abort();return}
 if(type==='measure'){
 try{await measure(e.data.entries,controller.signal,entry=>parent.postMessage({entry}))}finally{parent.postMessage({end:true})}
 return
 }
 if(type==='diff'){
 try{parent.postMessage({result:await compareSaved(new Store(db),e.data.from,e.data.to,e.data.serial)})}catch(e:any){parent.postMessage({error:e.message})}return
 }
 if(type==='bench'){try{await benchmark(e.data.args,value=>parent.postMessage({type:'bench',value}))}catch(e:any){parent.postMessage({type:'error',message:e.message})}return}
 const port=e.ports[0],store=new Store(db)
 const send=(msg:any)=>{
 if(msg.type==='chunk'){
 const {allocated,fileIds,...visible}=msg.nodes
 port?.postMessage({...msg,nodes:visible})
 const {extIds,newExtensions,...actions}=msg.nodes
 parent.postMessage({...msg,nodes:{...actions,newExtensions:[]}})
 }else if(msg.type==='totals'){
 const {allocated,...visible}=msg.patch
 port?.postMessage({...msg,patch:visible});parent.postMessage(msg)
 }else{port?.postMessage(msg);parent.postMessage(msg)}
 }
 try{
 const v=volume(root)
 let history:any[]=[]
 try{history=(await store.list()).filter(x=>x.version===4&&x.volume.serial===v.serial&&x.rootPath.toLowerCase()===root.toLowerCase())}catch{}
 if(snapshot){
 const {m,t}=await store.load(snapshot,v.serial)
 if(m.rootPath!==root)throw Error("Snapshot does not match the selected path")
 m.cached=true;m.snapshotId=snapshot;m.scanId=id;send({type:'reset',strategy:m.strategy,volume:v,root})
 for(const b of t.blocks)send({type:'chunk',nodes:compact(b),final:true})
 send({type:'done',meta:m})
 }else{
 let old
 const baseline=history.find(x=>x.strategy==='mft')
 if(opts.useMft&&baseline){try{old=await store.load(baseline.scanId,v.serial);if(!old?.m.journal)old=undefined}catch{}}
 const {t,m,streamed}=await run({root,id,opts,send,signal:controller.signal,old,previous:history[0]?.totalAllocated})
 totals(t,send,streamed)
 if(controller.signal.aborted)m.aborted=true
 send({type:m.aborted?'aborted':'done',meta:m})
 if(!m.aborted&&!m.partial&&opts.save)try{await store.save(t,m);send({type:'saved'})}catch(e:any){send({type:'warning',message:"Could not save history. "+e.message})}
 }
 }catch(e:any){send({type:'error',message:e.message})}
 finally{port?.close();parent.postMessage({type:'finished'})}
})
