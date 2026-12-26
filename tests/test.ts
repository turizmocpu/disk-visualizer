import {featureTests} from './features'
import {strict as a} from 'node:assert'
import {promises as fs,existsSync} from 'fs'
import {resolve,join,dirname,parse} from 'path'
import {homedir} from 'os'
import {randomUUID} from 'crypto'
import {run} from '../src/scanner/orchestrator'
import {native,stat} from '../src/scanner/native'
import {Store,pack,unpack} from '../src/scanner/snapshot'
import {Tree,Report,F,Options} from '../src/shared/tree'
import {aggregate} from '../src/scanner/aggregate'
import {inspect,removeChecked,protect,valid,State,safeParents} from '../src/main/safety'
const o:Options={exact:false,background:false,save:true,useMft:false,paths:[],masks:[]}
const scan=(root:string,x:Partial<Options>={})=>run({root,id:randomUUID(),opts:{...o,...x},send:()=>{},signal:new AbortController().signal})
const index=(s:State,name:string)=>{for(let i=0;i<s.t.length;i++)if(s.t.name(i)===name)return i;throw Error('Missing: '+name)}
async function main(){
 await fs.mkdir('.work',{recursive:true});const scratch=await fs.mkdtemp(resolve('.work','cases-')),dir=join(scratch,'cases'),program=join(scratch,'program')
 await fs.mkdir(dir);await fs.mkdir(program);await featureTests(scratch)
 const A=join(dir,'a'),Z=join(dir,'z')
 await fs.mkdir(Z);await fs.mkdir(A)
 await fs.mkdir(join(dir,'empty'))
 const file=join(Z,"test-🙂.iso"),second=join(A,'alpha.bin')
 await fs.writeFile(file,Buffer.alloc(8192,1));let realLinks=true
 try{await fs.link(file,second)}catch(e:any){
 if(!['EPERM','EACCES'].includes(e.code))throw e
 realLinks=false;await fs.copyFile(file,second)
 console.log('SKIP creating hardlinks denied. Replay matching file IDs and test existing system hardlinks read-only.')
 }
 await fs.writeFile(join(dir,'empty.txt'),'');await fs.writeFile(join(dir,'data.zip'),Buffer.alloc(4096,9))
 let normal=await scan(dir);if(!realLinks){const i=index(normal,'alpha.bin');normal.t.at(i).fileIds[i&8191]=normal.t.fid(index(normal,"test-🙂.iso"));aggregate(normal.t,normal.m,false)};a.equal(normal.m.strategy,'native');a.equal(normal.m.files,4);a.equal(normal.m.dirs,3)
 a.equal(normal.m.totalAllocated,12288);a.equal(normal.m.totalLogical,20480);a.equal(normal.m.unaccounted,null)
 a.equal(normal.t.owner(index(normal,"test-🙂.iso")),index(normal,'alpha.bin'));a.equal(normal.m.skipped.length,0)
 a(normal.m.invariantChecks.every(v=>v.passed))
 const c=unpack(pack(normal.t),normal.t.dict);a.equal(c.fid(2),normal.t.fid(2));a.equal(c.path(index(normal,"test-🙂.iso")),file)
 const alias=index(normal,'alpha.bin'),other=index(normal,"test-🙂.iso")
 normal.t.at(alias).flags[alias&8191]|=F.Deleted
 aggregate(normal.t,normal.m);a.equal(normal.t.size(other),8192);a.equal(normal.t.size(0),12288)
 normal=await scan(dir)
 console.log('PASS exact bytes, counts, hardlink owner reassignment, Unicode, empty directories, MessagePack')
 const filtered=await scan(dir,{masks:['*.ZIP'],paths:[A.toUpperCase()]})
 a.equal(filtered.m.files,2);a.equal(filtered.m.excluded.length,2);a.equal(filtered.m.totalAllocated,8192)
 const walk=await scan(dir,{forceWalk:true});a.equal(walk.m.files,4);a.equal(walk.m.strategy,'walk');a(walk.m.warnings.length>0)
 const fallback=await scan(dir,{useMft:true});a.equal(fallback.m.strategy,'native');a.equal(fallback.m.fallbackChain[0].strategy,'mft')
 console.log('PASS paths, masks, Walk, MFT fallback for subdirectory')
 const db=new Store(join(scratch,'snapshots.db'))
 for(let n=0;n<6;n++)await db.save(normal.t,{...normal.m,scanId:'sample-'+n,scannedAt:Date.now()+n})
 const history=await db.list();a.equal(history.length,5);a.equal(history[0].scanId,'sample-5')
 const read=await db.load('sample-5',normal.m.volume.serial);a.equal(read.t.fid(2),normal.t.fid(2));a.equal(read.t.size(0),normal.t.size(0))
 await a.rejects(db.load('sample-5','different-volume'))
 await db.save(normal.t,{...normal.m,scanId:'cancel',aborted:true});a.equal((await db.list())[0].scanId,'sample-5')
 await db.clear();a.equal((await db.list()).length,0)
 console.log('PASS SQLite, five snapshots, volume ID, cancelled scan, clear')
 const ads=join(scratch,'ads');await fs.mkdir(ads);const adsFile=join(ads,'data')
 await fs.writeFile(adsFile,Buffer.alloc(4096,21));await fs.writeFile(adsFile+':test',Buffer.alloc(8192,34))
 const adsResult=await scan(ads,{exact:true});a.equal(adsResult.m.totalAllocated,12288);a.equal(adsResult.m.totalLogical,4096)
 const deep=join(scratch,'deep'),leaf=join(deep,...Array.from({length:270},()=> 'd'))
 await fs.mkdir(leaf,{recursive:true});await fs.writeFile(join(leaf,'long.bin'),Buffer.alloc(4096,191))
 const deepResult=await scan(deep);a.equal(deepResult.m.files,1);a.equal(deepResult.m.dirs,270);a.equal(deepResult.m.totalAllocated,4096)
 console.log('PASS ADS, long path and 270 levels')
 for(const p of [parse(dir).root,'C:\\Windows\\system32\\abc','C:\\Program Files\\a','C:\\ProgramData\\a',homedir(),join(program,'abc'),scratch])a.throws(()=>protect(p,program))
 a.throws(()=>valid(normal,-1));a.throws(()=>valid(normal,3.2));a.throws(()=>valid(normal,99))
 await a.rejects(inspect(normal,0,program));await a.rejects(inspect({...normal,m:{...normal.m,aborted:true}},alias,program))
 await a.rejects(inspect({...normal,m:{...normal.m,cached:true}},alias,program))
 a.equal((await inspect(normal,alias,program)).free,realLinks?0:8192)
 a.equal((await inspect(normal,index(normal,'a'),program)).free,realLinks?0:8192)
 const z=index(normal,'data.zip'),plan=await inspect(normal,z,program);a.equal(plan.free,4096)
 await fs.appendFile(plan.p,'x')
 await a.rejects(removeChecked(normal,z,program,true,async()=>{},plan))
 a(existsSync(plan.p))
 console.log('PASS protected paths, invalid IDs, stale snapshot, change after confirmation, hardlink reclaim estimate')
 const outside=join(scratch,'outside');await fs.mkdir(outside)
 await fs.writeFile(join(outside,'keep.bin'),'must survive')
 const fake=join(dir,'swap');await fs.mkdir(fake);await fs.writeFile(join(fake,'keep.bin'),'must survive')
 const pre=await scan(dir),target=index(pre,'keep.bin'),before=await inspect(pre,target,program)
 await fs.rename(fake,fake+'-old');let realJunction=true
 try{await fs.symlink(outside,fake,'junction')}catch(e:any){
 if(!['EPERM','EACCES'].includes(e.code))throw e
 realJunction=false
 console.log('SKIP creating junction denied. Check existing junction and regular directory replacement instead.')
 a.equal(stat('C:\\Documents and Settings').flags&3,3)
 a.throws(()=>safeParents('C:\\Documents and Settings\\example'))
 a.throws(()=>native('lock','C:\\Documents and Settings\\example'))
 const st=stat('C:\\Windows\\System32\\notepad.exe')
 a(st.links>1)
 const otherPath='C:\\Windows\\notepad.exe'
 if(existsSync(otherPath)){const twin=stat(otherPath);console.log('Windows file IDs match:',twin.id===st.id)}
 await fs.mkdir(fake);await fs.copyFile(join(outside,'keep.bin'),join(fake,'keep.bin'))
 await a.rejects(removeChecked(pre,target,program,true,async()=>{},before))
 a(existsSync(join(fake,'keep.bin')))
 }
 if(realJunction){
 await fs.symlink(dir,join(dir,'cycle'),'junction')
 await a.rejects(removeChecked(pre,target,program,true,async()=>{},before))
 const after=await scan(dir);const swapped=index(after,'swap')
 a(after.t.flag(swapped)&F.Link);a.equal(after.t.size(swapped),0);a.equal(after.m.files,5)
 const linkPlan=await inspect(after,swapped,program)
 const deleted=await removeChecked(after,swapped,program,true,async()=>{},linkPlan)
 a(deleted.ok,JSON.stringify(deleted.errors));a.equal(await fs.readFile(join(outside,'keep.bin'),'utf8'),'must survive')
 await fs.unlink(join(dir,'cycle'))
 console.log('PASS junction replacement blocked, loop skipped, only link deleted')}
 const dirState=await scan(dir),folder=index(dirState,'swap-old')
 const plan2=await inspect(dirState,folder,program)
 let called=false
 await removeChecked(dirState,folder,program,false,async p=>{a.equal(p,plan2.p);called=true},plan2)
 a(called);a(existsSync(plan2.p))
 const d=await removeChecked(dirState,folder,program,true,async()=>{throw Error('unexpected')},plan2)
 a(d.ok,JSON.stringify(d.errors));a(!existsSync(plan2.p));a(existsSync(outside))
 console.log('PASS trash dispatch (test double), actual permanent test-directory removal')
 const controller=new AbortController()
 const start=performance.now()
 const cancel=await run({root:deep,id:'cancel',opts:o,signal:controller.signal,send:msg=>{if(msg.type==='progress')setTimeout(()=>controller.abort(),1)}})
 a(cancel.m.aborted);a(performance.now()-start<1000)
 console.log('PASS cancel in',Math.round(performance.now()-start),'ms')
}
main().catch(e=>{console.error(e);process.exitCode=1})
