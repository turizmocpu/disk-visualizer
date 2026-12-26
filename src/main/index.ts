import {tr,translateMessage} from '../shared/lang'
import {languages,setLang,Lang,detectLang} from '../shared/lang'
import {catalog,clearHints,Entry} from './games'
import {app,clipboard,shell,BrowserWindow,dialog,ipcMain,Menu,nativeImage,Tray,powerMonitor,utilityProcess,MessageChannelMain} from 'electron'
import {ActionTree,updateTree,subtree,pathKey,locate} from './live'
import {randomUUID} from 'crypto'
import {join,dirname,resolve,parse} from 'path'
import {existsSync,promises as fs,mkdirSync,appendFile,writeFileSync} from 'fs'
import {Tree,Report,Options,Volume} from '../shared/tree'
import {Store} from '../scanner/snapshot'
import {volume,stat,bin} from '../scanner/native'
import {allDuplicates,related} from './duplicates'
import {fileAction,remove} from './actions'
import {State,valid} from './safety'
type Task={root:string;id:string;opts:Options;disk:string;snapshot?:string;proc?:Electron.UtilityProcess;last?:any;done?:boolean;cancelled?:boolean}
let win:BrowserWindow,tray:Tray|undefined,drives:Volume[]=[],closing=false,find:AbortController|undefined,removing=false
const allowed=new Set<string>(),jobs=new Map<string,Task>(),states=new Map<string,State>()
const override=app.isPackaged&&app.commandLine.getSwitchValue('user-data-dir')
const profile=override?resolve(override):join(app.getPath('appData'),'Disk Visualizer 2')
app.setPath('userData',profile)
const db=join(profile,'snapshots.db'),store=new Store(db),logs=join(profile,'logs')
mkdirSync(logs,{recursive:true})
const log=(level:string,obj:unknown)=>appendFile(join(logs,new Date().toISOString().slice(0,10)+'.log'),new Date().toISOString()+' '+level+' '+JSON.stringify(obj)+'\n',()=>{})
fs.readdir(logs).then(files=>files.filter(x=>/^\d{4}-\d\d-\d\d\.log$/.test(x)&&Date.now()-Date.parse(x.slice(0,10))>7*86400000).forEach(x=>fs.unlink(join(logs,x)).catch(()=>{}))).catch(()=>{})
function info(x:any){if(win&&!win.isDestroyed())win.webContents.send('info',x)}
function enumerate(){
 const list:Volume[]=[]
 for(const c of 'CDEFGHIJKLMNOPQRSTUVWXYZAB')try{
 const d=volume(c+':\\');if(d.total>0){list.push(d);allowed.add(d.root)}
 }catch{}
 return list
}
async function history(){
 const list=await store.list()
 return list.filter(x=>x.version!==4||drives.some(v=>v.serial===x.volume.serial&&v.root===x.volume.root))
}
function respond(channel:string,fn:(...args:any[])=>unknown){
 ipcMain.handle(channel,async(e,...args)=>{
 if(!win||e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error(tr("Invalid request"))
 try{return await fn(...args)}catch(e:any){log('warn',[channel,e.message]);throw Error(translateMessage(e.message))}
 })
}
function byId(id:string){
 const s=states.get(id);if(!s?.m)throw Error(tr("Data is outdated. Scan again."));return s
}
function status(){
 const busy=Array.from(jobs.values()).filter(x=>!x.done)
 if(!win||win.isDestroyed())return
 win.setProgressBar(!busy.length?-1:busy[0]?.last?.percent?busy[0].last.percent/100:2)
 if(tray){
 tray.setToolTip(busy.length?tr("Disk Visualizer · Scanning ")+busy.map(x=>x.root).join(', ').slice(0,80):'Disk Visualizer')
 tray.setContextMenu(Menu.buildFromTemplate([{label:tr("Open Disk Visualizer"),click:()=>{win.show();win.focus()}},{label:tr("Stop scanning"),enabled:!!busy.length,click:stopAll},{type:'separator'},{label:tr("Quit"),click:()=>app.quit()}]))
 }
}
function stop(id:string){
 const job=jobs.get(id);if(!job||job.done)return
 job.cancelled=true
 if(job.proc){job.proc.postMessage({type:'abort'})}
 else{jobs.delete(id);info({type:'cancelled',id,root:job.root});pump()}
 status()
}
function stopAll(){for(const id of Array.from(jobs.keys()).reverse())stop(id)}
function fork(){
 return utilityProcess.fork(join(__dirname,'worker.js'),[],{serviceName:'Disk Visualizer Scan',env:{...process.env,UV_THREADPOOL_SIZE:'8'},stdio:'pipe'})
}
function launch(job:Task){
 if(gamesProcess)invalidateGames()
 const {id,root}=job
 const proc=job.proc=fork()
 const {port1,port2}=new MessageChannelMain()
 win.webContents.postMessage('port',{id,root},[port1])
 const state:State={t:new ActionTree(),m:null as any}
 let finished=false
 proc.stderr?.on('data',b=>log('debug',b.toString().slice(0,500)))
 proc.on('message',(msg:any)=>{
 switch(msg.type){
 case 'reset':state.t=new ActionTree();break
 case 'chunk':state.t.ingest(msg.nodes);break
 case 'totals':state.t.patch(msg.patch);break
 case 'progress':job.last=msg.value;win?.setProgressBar(msg.value.percent!=null?msg.value.percent/100:2);break
 case 'done':case 'aborted':{
 const m=state.m=msg.meta as Report
 job.done=true
 for(const [k,s] of states)if(s.m.rootPath===root)states.delete(k)
 states.set(id,state);invalidateGames();info({type:"catalogChanged"})
 while(states.size>8){const key=states.keys().next().value!,old=states.get(key)!;states.delete(key);info({type:'evict',id:key,root:old.m.rootPath})}
 log('info',{id,strategy:m.strategy,files:m.files,ms:m.durationMs,aborted:m.aborted})
 for(const row of [...m.fallbackChain,...m.errors,...m.skipped])log('debug',row)
 status();break
 }
 case 'error':job.done=true;log('error',msg.message);break
 case 'finished':finished=true;jobs.delete(id);proc.kill();status();pump();if(!win.isVisible()&&!jobs.size&&job.opts.background)app.quit();break
 }
 })
 proc.on('exit',code=>{
 if(!finished&&!closing){
 if(!job.done)info({type:'failed',root,id,message:tr("Scanner stopped with code ")+code})
 log('error',{id,code});jobs.delete(id);status();pump()
 }
 })
 proc.postMessage({type:'scan',...{id,root,opts:job.opts,db,snapshot:job.snapshot}},[port2])
}
function pump(){
 if(closing)return
 const busy=new Set(Array.from(jobs.values()).filter(j=>j.proc).map(j=>j.disk))
 for(const j of jobs.values())if(busy.size<(j.opts.background?1:2)&&!j.proc&&!busy.has(j.disk)){busy.add(j.disk);launch(j)}
 status()
}
function settings(input:any):Options{
 const arr=(s:unknown,len:number)=>Array.isArray(s)?s.filter(x=>typeof x==='string'&&x.length>0&&x.length<len&&!x.includes('\0')).slice(0,128):[]
 return {background:!!input?.background,save:input?.save!==false,exact:!!input?.exact,useMft:!!input?.useMft,paths:arr(input?.paths,32768),masks:arr(input?.masks,300)}
}
async function start(root:string,input:any,snapshot?:string){
 if(typeof root!=='string')throw Error(tr("Choose a drive"))
 if(snapshot){
 const row=(await history()).find(x=>x.scanId===snapshot&&x.rootPath===root)
 if(!row)throw Error(tr("Snapshot unavailable"));allowed.add(root)
 }
 if(!allowed.has(root)||removing)throw Error(tr("Choose a folder in the Windows dialog or wait for the operation to finish."))
 for(const j of jobs.values())if(j.root===root&&!j.done)return j.id
 const v=volume(root),opts=settings(input)
 if(opts.background&&powerMonitor.isOnBatteryPower()&&!input.onBattery)throw Error(tr("Automatic scan paused on battery power."))
 if(!snapshot&&opts.useMft&&v.fs==='NTFS'&&root===v.root&&!opts.paths.length&&!opts.masks.length&&!opts.background){
 const r=await dialog.showMessageBox(win,{type:'question',message:tr("Read the MFT using a separate Windows module?"),detail:tr("For ")+root+tr(" Windows will request administrator privileges. Results may include file names from other users. The app itself will keep standard permissions."),buttons:[tr("Continue"),tr("Standard scan"),tr("Cancel")],cancelId:2,defaultId:1,checkboxLabel:tr("Save snapshot to the history of this profile"),checkboxChecked:false})
 if(r.response===2)throw Error(tr("Scan cancelled"))
 opts.useMft=r.response===0;if(opts.useMft)opts.save=r.checkboxChecked
 }else if(opts.background)opts.useMft=false
 const id=randomUUID(),job={root,id,disk:v.disk,opts,snapshot}
 for(const [k,s] of states)if(s.m.rootPath===root)states.delete(k)
 jobs.set(id,job);info({type:'queued',id,root});pump();return id
}
let gameIndex=new Map<string,Entry>(),gameRevision=0,gamesProcess:Electron.UtilityProcess|undefined
function invalidateGames(){
 gameRevision++;gamesProcess?.kill();gamesProcess=undefined;gameIndex.clear()
}
async function loadGames(refresh:boolean){
 if(!refresh&&gameIndex.size)return [...gameIndex.values()]
 invalidateGames()
 const generation=gameRevision,rows=await catalog([...states.values()],refresh)
 if(generation!==gameRevision)return []
 gameIndex=new Map(rows.map(r=>[r.path,r]))
 const missing=rows.filter(x=>x.size==null)
 if(missing.length){
  const child=gamesProcess=fork()
  child.on('message',({entry}:any)=>{
   if(generation!==gameRevision)return
   if(entry&&gameIndex.has(entry.path)){gameIndex.set(entry.path,entry);info({type:'game',entry})}
   else child.kill()
  })
  child.once('exit',()=>{
   if(generation!==gameRevision)return
   gamesProcess=undefined
   for(const x of gameIndex.values())if(x.size==null){x.partial=true;info({type:'game',entry:x})}
  })
  child.postMessage({type:'measure',entries:missing})
 }
 return rows
}
function ipc(){
 respond('language',(value?:string)=>{if(languages.some(([code])=>code===value)){setLang(value as Lang);status()}return app.getPreferredSystemLanguages()[0]||app.getSystemLocale()})
 respond('games',loadGames)
 respond('gameAction',(path:string,cmd:string)=>{
  if(!gameIndex.has(path))throw Error(tr("Command unavailable"))
  if(cmd==='copy'){clipboard.writeText(path);return}
  if(cmd==='show'){shell.showItemInFolder(path);return}
  if(cmd==='scan'){allowed.add(path);return path}
  throw Error(tr("Command unavailable"))
 })
 respond('allDuplicates',async()=>{
  find?.abort();find=new AbortController()
  return allDuplicates([...states.values()],find.signal,(done,total)=>info({type:'dupeProgress',done,total}))
 })
 respond('init',async()=>{drives=enumerate();return {drives,history:await history().catch(()=>[]),battery:powerMonitor.isOnBatteryPower()}})
 respond('history',history)
 respond('compare',async(from:string,to:string)=>{
 const rows=await history(),a=rows.find(r=>r.scanId===from),b=rows.find(r=>r.scanId===to)
 if(!a||!b||a.rootPath!==b.rootPath||a.volume.serial!==b.volume.serial)throw Error(tr("Snapshots unavailable"))
 return new Promise((resolve,reject)=>{
 const child=fork();const timeout=setTimeout(()=>{child.kill();reject(Error(tr("Comparison timed out")))},90000)
 child.once('message',d=>{clearTimeout(timeout);if(d.error)reject(Error(d.error));else resolve(d.result);child.kill()})
 child.once('exit',()=>{clearTimeout(timeout);reject(Error(tr("Comparison interrupted")))})
 child.postMessage({type:'diff',db,from,to,serial:a.volume.serial})
 })
 })
 respond('clear',async()=>{if(jobs.size)throw Error(tr("Wait for the results to be saved"));await store.clear();for(const [k,s]of states)if(s.m.cached)states.delete(k)})
 respond('select',async()=>{const r=await dialog.showOpenDialog(win,{title:tr("Scan folder"),properties:['openDirectory']});if(r.canceled)return null
 const p=r.filePaths[0];allowed.add(p);return p})
 respond('drop',async(p:string)=>{if(!p||typeof p!=='string'||p.includes('\0'))throw Error(tr("Could not determine the path"));const root=(await fs.lstat(p)).isDirectory()?p:dirname(p);allowed.add(root);return root})
 respond('scan:start',start);respond('scan:abort',stop);respond('stopAll',stopAll)
 respond('scan:delete',async({scanId,ids,permanent})=>{
 if(removing||!Array.isArray(ids)||ids.length!==1)throw Error(tr("Select one item"))
 const s=byId(scanId)
 if([...jobs.values()].some(j=>!j.done&&parse(j.root).root.toLowerCase()===s.m.volume.root.toLowerCase()))throw Error(tr("Wait for the scan to finish"))
 find?.abort();removing=true
 try{const r=await remove(win,s,ids[0],permanent===true)
 if(r?.deleted.length){
 const path=s.t.path(ids[0]),key=pathKey(path)
 let v:Volume|undefined
 try{v=volume(path)}catch{}
 const removed=r.permanent?r.deleted:subtree(s.t,ids[0])
 info(updateTree(s,removed,v))
 for(const [sid,x] of states)if(x!==s&&!x.m.cached&&x.m.volume.serial===s.m.volume.serial&&pathKey(x.m.volume.root)===pathKey(s.m.volume.root)){
  const root=pathKey(x.m.rootPath)
  if(r.ok&&(root===key||root.startsWith(key+'\\'))){states.delete(sid);info({type:'evict',id:sid,root:x.m.rootPath});continue}
  if(!key.startsWith(root+'\\')&&!root.startsWith(key+'\\'))continue
  if(r.ok){const target=locate(x.t,path);if(target>0)info(updateTree(x,subtree(x.t,target),v))}
  else{
   const paths=new Set(r.deleted.map(i=>pathKey(s.t.path(i)))),affected:number[]=[]
   for(let i=1;i<x.t.length;i++)if(paths.has(pathKey(x.t.path(i))))affected.push(i)
   if(affected.length)info(updateTree(x,affected,v))
  }
 }
 for(const x of states.values())clearHints(x.t)
 invalidateGames();info({type:'catalogChanged'})
 return {...r,deleted:[ids[0]]}
 }
 return r}finally{removing=false}
 })
 respond('cancelFind',()=>find?.abort())
 respond('action',async({scanId,id,cmd})=>{
 const s=byId(scanId);valid(s,id)
 if(cmd==='related'||cmd==='duplicates'){
 find?.abort();find=new AbortController()
 return related(s,id,[s,...[...states.values()].filter(x=>x!==s)],cmd==='duplicates',find.signal)
 }
 return fileAction(win,s,id,cmd)
 })
 respond('export',async(id:string)=>{
 const {m}=byId(id);const r=await dialog.showSaveDialog(win,{defaultPath:'Disk-Visualizer-'+new Date(m.scannedAt).toISOString().slice(0,10)+'.json',filters:[{name:tr("JSON report"),extensions:['json']}]})
 if(r.canceled||!r.filePath)return false
 await fs.writeFile(r.filePath,JSON.stringify(m,null,2));return true
 })
 ipcMain.on('window',(e,cmd)=>{if(e.sender!==win.webContents)return
 if(cmd==='min')win.minimize();if(cmd==='max')win.isMaximized()?win.unmaximize():win.maximize();if(cmd==='close')win.close()})
}
async function open(){
 setLang(detectLang(app.getPreferredSystemLanguages()[0]||app.getSystemLocale()))
 const icon=join(bin,'icon.png')
 win=new BrowserWindow({width:1360,height:870,minWidth:950,minHeight:640,title:'Disk Visualizer',show:false,frame:false,backgroundColor:'#f5f8fc',icon,
 webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,preload:join(__dirname,'preload.js'),devTools:!app.isPackaged}})
 Menu.setApplicationMenu(null)
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',e=>e.preventDefault())
 win.webContents.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false))
 win.webContents.on('render-process-gone',(_,details)=>log('error',details.reason))
 win.on('close',e=>{if(!closing&&tray&&[...jobs.values()].some(j=>j.opts.background&&!j.done)){e.preventDefault();win.hide()}})
 win.once('ready-to-show',()=>win.show())
 try{if(existsSync(icon)){tray=new Tray(nativeImage.createFromPath(icon).resize({width:20,height:20}));tray.on('click',()=>win.show());status()}}catch{}
 ipc()
 await win.loadFile(join(__dirname,'index.html'))
 if(app.isPackaged&&existsSync(join(process.resourcesPath,'app-update.yml'))){
 try{require('electron-updater').autoUpdater.checkForUpdatesAndNotify().catch((e:any)=>log('warn',e.message))}catch(e:any){log('warn',e.message)}
 }
}
app.on('before-quit',()=>{closing=true;invalidateGames();for(const job of jobs.values())job.proc?.kill();tray?.destroy()})
app.on('window-all-closed',()=>app.quit())
if(process.argv.includes('--bench'))app.whenReady().then(()=>{
 const proc=fork()
 proc.once('exit',()=>app.exit(1))
 proc.on('message',msg=>{
 try{
 if(msg.type==='bench'){
 const idx=process.argv.indexOf('--output')
 if(idx>=0){
 const file=process.argv[idx+1];if(!file||!file.endsWith('.json'))throw Error(tr("Specify a new .json file"))
 writeFileSync(file,msg.value+'\n',{flag:'wx'})
 }
 try{require('fs').writeSync(1,msg.value+'\n')}catch{}
 app.exit(0)
 }else{console.error(msg.message);app.exit(1)}
 }catch(e:any){console.error(e.message);app.exit(1)}
 })
 proc.postMessage({type:'bench',args:process.argv})
})
else if(!app.requestSingleInstanceLock())app.quit()
else{app.on('second-instance',()=>{if(win){win.show();win.focus()}});app.whenReady().then(open).catch(e=>{log('error',e.message);app.quit()})}
