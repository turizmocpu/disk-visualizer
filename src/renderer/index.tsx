import {tr,translateMessage} from '../shared/lang'
import React,{useEffect,useMemo,useRef,useState,useDeferredValue} from 'react'
import {createRoot} from 'react-dom/client'
import {Games} from './Games'
import {Lang,setLang,detectLang,languages} from '../shared/lang'
import {Gamepad2,Check,BarChart3,LayoutDashboard,History,Settings2,FileSearch,HardDrive,Search,FolderOpen,Settings,Sun,Moon,Plus,RotateCw,Copy,FolderSearch,ArrowUpRight,Archive,Trash2,Trash,Files,LoaderCircle,ChevronRight,X,Minus,Square,ExternalLink,Folder,File,CheckCircle2,Network,ScanLine,Activity,Database,ArrowLeft} from 'lucide-react'
import {Summary,Volume,format,digits,F,Tree} from '../shared/tree'
import {dv,empty,sessions,sub,options,Prefs,readPrefs,label,archive,eligible} from './model'
import {Settings as Preferences,Stats,Welcome,HistoryPage,ReportPage,Toggle} from './pages'
import {Drive,ItemIcon} from './visual'
import {Explorer} from './Explorer'
import './style.css'
const nav=()=>[['home',LayoutDashboard,tr("Overview")],['big',FileSearch,tr("Large files")],['games',Gamepad2,tr("Games & launchers")],['stats',BarChart3,tr("Statistics")],['history',History,tr("History")]] as const
type Menu={x:number;y:number;id:number;scanId:string}
function App(){
 const [p,set]=useState<Prefs>(readPrefs),[root,select]=useState(''),[page,go]=useState('home'),[drives,volumes]=useState<Volume[]>([]),[records,history]=useState<Summary[]>([])
 const [text,search]=useState(''),[loaded,load]=useState(false),[,redraw]=useState(0),[menu,context]=useState<Menu|null>(null),[popup,modal]=useState<any>(null),[toast,notify]=useState(''),[drag,overlay]=useState(false)
 const sys=matchMedia('(prefers-color-scheme:dark)'),[isDark,dark]=useState(sys.matches)
 const q=useDeferredValue(text),find=useRef<HTMLInputElement>(null),timer=useRef(0),runToken=useRef(0)
 const session=sessions.get(root)||empty(root),{t,m}=session
 const current=m?.volume||session.volume||drives.find(v=>v.root===root)
 const summary=useMemo(()=>m&&page==='stats'?{...t.summary(m),scanId:m.modified?'live-'+m.scanId:m.snapshotId||m.scanId}:undefined,[page,m,t])
 const night=p.theme==='system'?isDark:p.theme==='dark'
 function msg(v:any){const s=String(v?.message||v).replace(/^Error invoking remote method .*?: Error: /,'');notify(translateMessage(s));clearTimeout(timer.current);timer.current=window.setTimeout(()=>notify(''),4700)}
 const refresh=()=>dv.history().then(history).catch(msg)
 function update(patch:Partial<Prefs>){if(patch.language){setLang(patch.language as Lang);dv.language(patch.language)}set(old=>{const next={...old,...patch};localStorage.setItem('dv2',JSON.stringify(next));return next})}
 function close(){runToken.current++;if(popup?.type==='pending')dv.cancelFind();modal(null);context(null)}
 function dest(page:string){go(page);search('');close();if(p.first)update({first:false})}
 async function run(path:string,background=false,snapshot?:string,admin=false){
 if(!path)return
 try{
 if(!background){select(path);dest('home');update({first:false,last:path})}
 await dv.start(path,{...options(p,background),useMft:admin||p.useMft,...(admin?{paths:[],masks:[]}:null)},snapshot)
 }catch(e){msg(e)}
 }
 const pick=async()=>{try{const path=await dv.select();if(path)run(path)}catch(e){msg(e)}}
 function selectRoot(path:string){dest('home');select(path);update({last:path});if(!sessions.has(path))run(path)}
 function scanAll(ds:Volume[],stay=false){
 const local=ds.filter(d=>d.type===3)
 if(!stay)dest('home');if(local.length){select(local[0].root);update({last:local[0].root,first:false})}
 local.forEach(d=>dv.start(d.root,{...options(p),useMft:false}).catch(msg))
 }
 useEffect(()=>{
 window.addEventListener('dupeProgress',(e:any)=>modal((x:any)=>x?.type==='pending'?{...x,progress:digits(e.detail.done)+' / '+digits(e.detail.total)}:x))
 sub((type,value)=>{
 if(type==='notice')msg(value)
 if(type==='volume')volumes(ds=>ds.map(d=>d.root===value.root?value:d))
 if(type==='saved')refresh()
 redraw(x=>x+1)
 })
 sys.onchange=e=>dark(e.matches)
 dv.init().then(({drives:ds,history:hs,battery}:{drives:Volume[];history:Summary[];battery:boolean})=>{
 volumes(ds);history(hs);load(true)
 const path=ds.find(d=>d.root===p.last)?.root||ds[0]?.root||''
 select(path)
 if(!p.first){
 if(p.auto&&(!battery||p.onBattery)){ds.filter(d=>d.type===3).forEach(d=>run(d.root,true))}
 else{
 if(p.auto&&battery)msg(tr("Auto scan paused on battery power"))
 const row=hs.find(r=>r.version===4&&r.rootPath===path);if(row)run(path,false,row.scanId)
 }
 }
 }).catch(e=>{msg(e);load(true)})
 },[])
 useEffect(()=>{
 const key=(e:KeyboardEvent)=>{
 if(e.key==='Escape'){if(menu||popup)close();else search('')}
 if(e.ctrlKey&&e.code==='KeyF'){e.preventDefault();find.current?.focus()}
 if(e.key==='F5'){e.preventDefault();if(page==='games')window.dispatchEvent(new Event('refreshGames'));else if(!session.busy&&!popup)run(root)}
 }
 document.addEventListener('keydown',key)
 return()=>document.removeEventListener('keydown',key)
 })
 function show(type:string,id?:number){modal({type,id});context(null)}
 function menuAt(e:React.MouseEvent,i:number){
 context({x:Math.max(8,Math.min(e.clientX||innerWidth-300,innerWidth-292)),y:Math.max(10,Math.min(e.clientY||90,innerHeight-405)),id:i,scanId:session.id})
 }
 async function act(cmd:string,id:number){
 const global=cmd==='duplicates'&&id===-1
 context(null)
 const token=++runToken.current
 try{
 if(['trash','erase'].includes(cmd)){
 modal({type:'checking'})
 const result=await dv.remove(session.id,id,cmd==='erase')
 modal(null)
 if(result){
 if(result.deleted.length){
 msg(result.ok?(!result.permanent?tr("Moved to Recycle Bin"):tr("Item deleted")):tr("Partially deleted. ")+translateMessage(result.errors[0]?.message))
 }else if(result.errors.length)msg(result.errors[0].message)
 }
 return
 }
 const list=['duplicates','related','archive'].includes(cmd)
 if(list)modal({type:'pending',cmd})
 const out=global?await dv.allDuplicates():await dv.action(session.id,id,cmd)
 if(token!==runToken.current)return
 if(list)modal({type:cmd,id,out,name:global?tr("All scanned files"):t.name(id)})
 else if(out)msg(out)
 }catch(e){if(token===runToken.current){modal(null);msg(e)}}
 }
 const busy=[...sessions.values()].filter(x=>x.busy).length
 const local=drives.filter(x=>x.type===3)
 const menuId=menu?.id??-1,can=menu&&menu.scanId===session.id&&menuId<t.length
 const disabled=!m||m.cached||m.aborted||m.partial||m.strategy==='walk'
 const toggle=()=>update({theme:night?'light':'dark'})
 const pageTitle=({report:tr("Scan report"),filters:tr("Filters"),disks:tr("Select a drive"),archive:tr("Archive contents"),duplicates:tr("Duplicates"),related:tr("Related items"),pending:tr("Search"),checking:tr("Checking item"),clear:tr("Clear history?"),compare:tr("Compare file contents?")} as any)[popup?.type]
 const linked=popup?.type==='related'||popup?.type==='duplicates'
 return <div className={'window '+(night?'dark ':'')+(!p.animations?'still':'')} style={{'--accent':p.accent} as any} onClick={()=>context(null)}
 onDragOver={e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))overlay(true)}} onDragLeave={e=>{if(!e.relatedTarget)overlay(false)}} onDrop={async e=>{e.preventDefault();overlay(false);if(e.dataTransfer.files[0])try{run(await dv.drop(e.dataTransfer.files[0]))}catch(err){msg(err)}}}>
 <header><div className="brand"><img src="./icon.png"/>Disk Visualizer</div>
 {!p.first&&<div className="search"><Search size={16}/><input ref={find} placeholder={page==='games'?tr("Search games and launchers"):tr("Search by name or path")} value={text} onChange={e=>{search(e.target.value);if(page!=='big'&&page!=='games')go('home')}}/>{text?<button onClick={()=>search('')}><X size={16}/></button>:<kbd>Ctrl + F</kbd>}</div>}
 <div className="winbtn"><button aria-label={tr("Minimize")} onClick={()=>dv.window('min')}><Minus size={16}/></button><button aria-label={tr("Maximize")} onClick={()=>dv.window('max')}><Square size={13}/></button><button aria-label={tr("Close")} onClick={()=>dv.window('close')}><X size={17}/></button></div></header>
 <div className="shell">
 <aside>
 {nav().map(([key,Icon,name])=><button key={key} className={'nav '+(!p.first&&page===key?'chosen':'')} onClick={()=>dest(key)}><Icon size={19}/>{name}</button>)}
 <div className="split"/><div className="line sidecap"><b>{tr("Drives")}</b><button title={tr("Scan all local drives")} className="iconbtn" onClick={()=>scanAll(drives)} disabled={!!busy}><RotateCw size={15}/></button></div>
 <div className="drive-list">{drives.map(dis=>{
 const scan=sessions.get(dis.root),d=scan?.m?.volume||dis,active=root===d.root&&!p.first
 return <button key={d.root} className={'drive '+(active?'chosen':'')} onClick={()=>selectRoot(d.root)} title={label(d)+' · '+d.fs}>
 <Drive system={d.root.startsWith('C:')}/><div className="drive-body"><div className="line"><b className="ellipsis">{d.root.slice(0,2)} <span>{d.label||tr("Local disk")}</span></b>{scan?.busy&&<LoaderCircle size={14} className="spin"/>}</div>
 <div className="meter"><i style={{width:(1-d.free/d.total)*100+'%'}}/></div>
 <small>{scan?.busy?scan.queued?tr("Queued"):scan.progress?.percent!=null?tr("Scanning · ")+scan.progress.percent+' %':tr("Scanning drive…"):format(d.total-d.free,0)+tr(" of ")+format(d.total,0)}</small></div></button>
 })}
 <button className={'nav folder '+(!p.first&&!drives.some(d=>d.root===root)&&root?'chosen':'')} onClick={pick}><FolderOpen size={18}/><span className="ellipsis">{!drives.some(d=>d.root===root)&&root?root.split('\\').at(-1):tr("Choose folder")}</span></button>
 </div>
 <div className="grow"/>{busy>0&&<button className="nav stop" onClick={()=>dv.stopAll()}><LoaderCircle size={17} className="spin"/>{tr("Stop all (")}{busy})</button>}
 <div className="nav toggle-row"><Moon size={18}/><span className="grow">{tr("Dark mode")}</span><Toggle value={night} label={tr("Dark mode")} change={toggle}/></div>
 <button className={'nav '+(page==='settings'?'chosen':'')} onClick={()=>dest('settings')}><Settings size={19}/>{tr("Settings")}</button>
 </aside>
 <main className={p.first?'onboard':''}>
 {!loaded?<div className="center fill"><LoaderCircle className="spin"/></div>:p.first?<Welcome disks={local} p={p} update={update} later={()=>dest('home')} pick={pick} go={()=>scanAll(drives)}/>:page==='settings'?<Preferences p={p} update={update} clear={()=>show('clear')}/>:page==='history'?<HistoryPage history={records} open={r=>run(r.rootPath,false,r.scanId)}/>:page==='games'?<Games p={p} update={update} scan={path=>run(path)} all={()=>scanAll(drives,true)} msg={msg} busy={!!busy} q={q}/>:page==='stats'?<Stats key={root} rows={records} current={summary} scan={()=>run(root)}/>:<Explorer key={session.id||root} s={session} d={current} p={p} update={update} large={page==='big'} q={q} search={search} scan={()=>run(root)} pick={pick} menu={menuAt} act={act} show={show} disks={()=>show('disks')}/>}
 </main>
 </div>
 {can&&<div className="veil" onContextMenu={e=>{e.preventDefault();context(null)}}><div className="context enter" style={{left:menu.x,top:menu.y}} onClick={e=>e.stopPropagation()}>
 <div className="context-title"><ItemIcon t={t} id={menuId}/><b className="ellipsis">{t.name(menuId)}</b></div>
 <button onClick={()=>act('show',menuId)}><FolderOpen/>{tr("Show in File Explorer")}</button>
 <button onClick={()=>act('copy',menuId)}><Copy/>{tr("Copy path")}</button>
 <button onClick={()=>act('open',menuId)}><ArrowUpRight/>{tr("Open in Windows")}</button>
 {!t.dir(menuId)&&archive(t.name(menuId))&&<button onClick={()=>act('archive',menuId)}><Archive/>{tr("View contents")}</button>}
 <div className="split"/>
 <button onClick={()=>act('related',menuId)}><Network/>{tr("Find related items")}</button>
 <button onClick={()=>show('compare',menuId)}><Files/>{tr("Find duplicates")}</button>
 <div className="split"/>
 <button disabled={!!disabled} onClick={()=>act('trash',menuId)}><Trash2/>{tr("Move to Recycle Bin")}</button>
 <button disabled={!!disabled} onClick={()=>act('erase',menuId)} className="danger"><Trash/>{tr("Delete permanently")}</button>
 </div></div>}
 {popup&&<div className="backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}>
 <section role="dialog" aria-modal="true" className={'dialog enter '+(popup.type==='clear'||popup.type==='compare'?'narrow':'')}><div className="line"><h2>{pageTitle}</h2><button aria-label={tr("Close dialog")} className="iconbtn" onClick={close}><X size={19}/></button></div>
 {popup.type==='report'&&m&&<ReportPage m={m} admin={()=>run(root,false,undefined,true)} save={async()=>{try{if(await dv.exportReport(session.id))msg(tr("Report saved"))}catch(e){msg(e)}}}/>}
 {popup.type==='filters'&&<><Preferences filtersOnly p={p} update={update} clear={()=>{}}/><div className="flex end"><button className="btn primary" onClick={close}>{tr("Done")}</button></div></>}
 {popup.type==='disks'&&<>{drives.map(d=><button key={d.root} className="history" onClick={()=>selectRoot(d.root)}><Drive system={d.root.startsWith('C:')}/><b className="grow">{label(d)}</b><span>{format(d.free)}{tr(" free")}</span><ChevronRight size={16}/></button>)}<button className="btn" onClick={pick}><FolderOpen size={16}/>{tr("Choose folder")}</button></>}
 {popup.type==='clear'&&<><p>{tr("All saved snapshots will be deleted. Files on your drives will stay intact.")}</p><div className="flex end"><button className="btn" onClick={close}>{tr("Cancel")}</button><button className="btn primary" onClick={async()=>{close();try{await dv.clear();history([]);for(const [k,x]of sessions)if(x.m?.cached)sessions.delete(k);msg(tr("History cleared"))}catch(e){msg(e)}}}>{tr("Clear")}</button></div></>}
 {popup.type==='compare'&&<><p>{tr("SHA-256 verification may take a while. Files of equal size are compared. Folder structure is also checked. Links and cloud files are skipped.")}</p><p className="path">{popup.id<0?tr("All scanned files"):t.path(popup.id)}</p><div className="flex end"><button className="btn" onClick={close}>{tr("Cancel")}</button><button className="btn primary" onClick={()=>act('duplicates',popup.id)}>{tr("Find duplicates")}</button></div></>}
 {['pending','checking'].includes(popup.type)&&<div className="loading"><LoaderCircle className="spin"/>{popup.type==='pending'?tr("Reading data…"):tr("Checking contents and estimating size…")}{popup.type==='pending'&&<><span>{popup.progress}</span><button className="btn" onClick={close}>{tr("Cancel")}</button></>}</div>}
 {linked&&<><p className="path">{popup.name}</p><p className="muted">{popup.type==='related'?tr("Similar names across scanned items, including AppData. They do not prove a dependency."):tr("Local files are compared by content. Hard links do not count as copies.")}</p>
 <p>{tr("Matches · ")}{digits(popup.out.rows.length)}{tr(" · Skipped · ")}{digits(popup.out.skipped)} {popup.out.truncated?tr(" · First 1,000 shown"):''}</p>
 <div className="reportlist">{popup.out.rows.slice(0,1000).map((x:any,i:number)=><React.Fragment key={x.path}>{x.group&&popup.out.rows[i-1]?.group!==x.group&&<div className="dup-group">{format(x.size)} · SHA-256 {x.group.slice(0,12)}…</div>}<button className="result" onClick={()=>dv.action(x.scanId,x.id,'show').catch(msg)}><div><b>{x.path}</b><small>{translateMessage(x.reason)} · {format(x.size)}</small></div><ExternalLink size={16}/></button></React.Fragment>)}</div>
 {drives.some(d=>d.type===3&&!sessions.get(d.root)?.m)&&<button className="btn" onClick={()=>scanAll(drives)}>{tr("Scan all drives")}</button>}</>}
 {popup.type==='archive'&&<><p>{popup.name} · {digits(popup.out.length)}{tr(" items")}</p><div className="reportlist">{popup.out.slice(0,1500).map((x:any,i:number)=><div className="line" key={i}><b>{x.name}</b><span>{x.size!==null?format(x.size):''}</span><button className="link" title={tr("Search for this name in the current snapshot")} onClick={()=>{dest('home');search(x.name.replaceAll('\\\\','/').split('/').filter(Boolean).at(-1)||'')}}><Search size={15}/>{tr("Find")}</button></div>)}{popup.out.length>1500&&<p>{tr("Showing the first 1,500 rows")}</p>}</div></>}
 </section></div>}
 {toast&&<div className="toast enter" onClick={()=>notify('')}>{toast}<X size={15}/></div>}
 {drag&&<div className="drag"><FolderOpen size={46}/>{tr("Drop a folder to scan it")}</div>}
 </div>
}
function LanguageStart({first,accept}:{first:Lang;accept:(l:Lang)=>void}){
 const [language,choose]=useState(first)
 setLang(language)
 return <div className="window"><header><div className="brand"><img src="./icon.png"/>Disk Visualizer</div><div className="winbtn"><button aria-label={tr("Minimize")} onClick={()=>dv.window('min')}><Minus size={16}/></button><button aria-label={tr("Close")} onClick={()=>dv.window('close')}><X size={17}/></button></div></header>
 <main className="language-start"><section className="language-card enter">
 <img src="./icon.png" width={60} alt=""/><h1>{tr("Choose your language")}</h1><p className="muted">{tr("You can change the language in Settings.")}</p>
 <div className="choices">{languages.map(([code,label])=><button key={code} lang={code} aria-pressed={language===code} className={language===code?'active':''} onClick={()=>choose(code)}>{label}{language===code&&<Check size={17}/>}</button>)}</div>
 <button className="btn primary" onClick={()=>accept(language)}>{tr("Continue")}</button>
 </section></main></div>
}
function Boot(){
 const [initial,choose]=useState<Lang|null>(null),[ready,done]=useState(false)
 useEffect(()=>{dv.language().then((system:string)=>{
 const pref=readPrefs().language
 const saved=languages.find(([code])=>code===pref)?.[0]
 if(saved){setLang(saved);dv.language(saved);done(true)}
 else choose(detectLang(system))
 }).catch(()=>choose('en'))},[])
 if(ready)return <App/>
 if(!initial)return null
 return <LanguageStart first={initial} accept={l=>{
 setLang(l);localStorage.setItem('dv2',JSON.stringify({...readPrefs(),language:l}));dv.language(l);done(true)
 }}/>
}
createRoot(document.getElementById('root')!).render(<Boot/>)
