import {tr,translateMessage} from '../shared/lang'
import React,{useState} from 'react'
import {ArrowDown,ArrowUp,ChevronRight,History,ArrowUpRight,ShieldCheck,Check,Sun,Moon,Monitor,FolderOpen,RefreshCw,BarChart3,Trash2,Database,Download,Info,FileSearch,HardDrive,Search,ShieldAlert,TriangleAlert,Clock3} from 'lucide-react'
import {Report,Summary,date,digits,format,Volume} from '../shared/tree'
import {label,Prefs,dv} from './model'
import {locale,languages} from '../shared/lang'
import {Hero,Drive,tint} from './visual'
type Update=(x:Partial<Prefs>)=>void
export function Toggle({value,change,label}:{value:boolean;change:(x:boolean)=>void;label:string}){
 return <button className={'toggle '+(value?'on':'')} role="switch" aria-label={label} aria-checked={value} onClick={()=>change(!value)}><span/></button>
}
function Row({title,hint,children}:{title:string;hint?:string;children:React.ReactNode}){
 return <div className="setting-row"><div><b>{title}</b>{hint&&<small>{hint}</small>}</div>{children}</div>
}
export function Settings({p,update,clear,filtersOnly=false}:{p:Prefs;update:Update;clear:()=>void;filtersOnly?:boolean}){
 const sw=(name:keyof Prefs,title:string,hint?:string)=><Row title={title} hint={hint}><Toggle label={title} value={!!p[name]} change={v=>update({[name]:v})}/></Row>
 return <div className="settings enter">{!filtersOnly&&<><h1>{tr("Settings")}</h1><h3>{tr("Personalization")}</h3><section>
 <Row title={tr("Language")}><select className="language-select" value={p.language} onChange={e=>update({language:e.target.value})}>{languages.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></Row>
 <Row title={tr("Appearance")}><div className="segment">{[['light',tr("Light"),Sun],['dark',tr("Dark"),Moon],['system',tr("System"),Monitor]].map(([k,title,I]:any)=><button key={k} className={p.theme===k?'active':''} onClick={()=>update({theme:k})}><I size={16}/>{title}</button>)}</div></Row>
 <Row title={tr("Accent color")}><div className="accents">{['#0869cf','#6154d4','#a43cb3','#c33266','#c55416','#07836b','#23798b'].map(c=><button aria-label={c} key={c} onClick={()=>update({accent:c})} style={{background:c}}>{p.accent===c&&<Check size={16}/>}</button>)}</div></Row>
 {sw('animations',tr("Smooth animations"))}
 </section></>}
 <h3>{tr("Display filters")}</h3><section>
 <Row title={tr("Hide extensions")} hint={tr("Separate with commas. Totals stay the same.")}><input value={p.skip} placeholder=".iso, .zip, .rar" onChange={e=>update({skip:e.target.value})}/></Row>
 <Row title={tr("Show only")}><input value={p.only} placeholder={tr("All types")} onChange={e=>update({only:e.target.value})}/></Row>
 <Row title={tr("Group small items")} hint={tr("Click the group on the map to expand it.")}><select value={p.group} onChange={e=>update({group:+e.target.value})}>{[0,1,5,10,25,50,100].map(v=><option value={v} key={v}>{v?tr("Under ")+v+tr(" MB"):tr("Off")}</option>)}</select></Row>
 <Row title={tr("Quick selection")}><div className="flex">{['.iso','.zip','.rar','.mp4'].map(x=><button className={'btn '+(p.only===x?'primary':'')} onClick={()=>update({only:p.only===x?'':x,skip:''})} key={x}>{x}</button>)}<button className="link" onClick={()=>update({only:'',skip:''})}>{tr("Reset")}</button></div></Row>
 </section>
 {!filtersOnly&&<><h3>{tr("Scanning")}</h3><section>
 {sw('auto',tr("Scan automatically at startup"),tr("Refresh local drives in the background. Stop from the system tray."))}
 {sw('onBattery',tr("Allow automatic scans on battery power"))}
 {sw('exact',tr("Check NTFS streams"),tr("Check alternate data streams and compressed files. This takes longer."))}
 {sw('useMft',tr("Read MFT on manual scans"),tr("Only for entire NTFS volumes without exclusions. Windows will ask for permission. Uses the USN journal when a snapshot is available."))}
 <Row title={tr("Exclude folders from scans")} hint={tr("One full path per line. Takes effect on the next scan.")}><textarea placeholder={tr("D:\\Private")} value={p.paths} onChange={e=>update({paths:e.target.value})}/></Row>
 <Row title={tr("Exclude names by pattern")} hint={tr("Comma-separated, case-insensitive.")}><input value={p.masks} onChange={e=>update({masks:e.target.value})} placeholder="*.tmp, node_modules"/></Row>
 </section><h3>{tr("History & storage")}</h3><section>
 {sw('save',tr("Save history"),tr("Keep up to 5 snapshots per volume in your local profile."))}
 <Row title={tr("Drive and folder snapshots")} hint={tr("Clears only the saved app history.")}><button className="btn" onClick={clear}><Trash2 size={16}/>{tr("Clear cache")}</button></Row>
 </section><div className="muted foot">Disk Visualizer 3.5.0 · Windows x64</div></>}
 </div>
}
export function HistoryPage({history,open}:{history:Summary[];open:(r:Summary)=>void}){
 return <div className="enter"><h1>{tr("History")}</h1><p className="muted">{tr("Up to five recent snapshots per connected volume.")}</p>
 {history.some(r=>r.version!==4)&&<p>{tr("Cache is outdated. Rescan required.")}</p>}
 {!history.length?<Blank icon={History} title={tr("No history yet")} note={tr("Completed scans appear here when history is enabled.")}/>:
 <section>{history.filter(r=>r.version===4).map(r=><button className="history" key={r.scanId} onClick={()=>open(r)}><Drive system={r.rootPath.startsWith('C:')}/><span className="grow"><b>{r.rootPath===r.volume.root?label(r.volume):r.rootPath}</b><small>{date(r.scannedAt)} · {r.strategy.toUpperCase()}</small></span><span>{digits(r.files)}{tr(" files")}</span><strong>{format(r.totalAllocated)}</strong><ChevronRight size={18}/></button>)}</section>}</div>
}
export function Stats({rows,current,scan}:{rows:Summary[];current?:Summary;scan:()=>void}){
 const history=rows.filter(r=>r.version===4&&r.rootPath===current?.rootPath&&r.volume.serial===current?.volume.serial&&r.scannedAt<(current?.scannedAt||0))
 const [detail,details]=useState<any>(null)
 const [which,choose]=useState(0);const prev=history[which]||history[0]
 const sign=(n:number,mem=true)=>(n>0?'+':'')+(mem?format(n):digits(n))
 const series=current?[...history.slice(0,4).reverse(),current]:[]
 const before=new Map(prev?.top),now=new Map(current?.top)
 const delta=Array.from(new Set([...before.keys(),...now.keys()])).map(name=>({name,old:before.get(name),value:now.get(name),d:(now.get(name)||0)-(before.get(name)||0)})).filter(a=>a.d!==0).sort((a,b)=>Math.abs(b.d)-Math.abs(a.d))
 return <div className="enter"><div className="line"><h1 className="grow">{tr("Statistics")}</h1><button className="btn" onClick={scan}><RefreshCw size={16}/>{tr("Scan")}</button></div>
 {!current?<Blank icon={BarChart3} title={tr("No data yet")} note={tr("Scan the selected drive or folder.")}/>:<>
 <p className="muted ellipsis">{current.rootPath} · {date(current.scannedAt)}</p>
 <div className="metrics">{[tr("On disk"),tr("Files"),tr("Folders")].map((name,i)=>{
 const key=(['totalAllocated','files','dirs'] as const)[i];const d=current[key]-(prev?.[key]||0)
 return <section key={name}><span>{name}</span><strong>{i?digits(current[key]):format(current[key])}</strong>{prev&&<small className={d>0?'up':'down'}>{sign(d,!i)}</small>}</section>})}</div>
 <h3>{tr("Space usage")}</h3><section className="series">{series.map((r,i)=><div key={r.scanId}><span>{date(r.scannedAt)}</span><div className="meter"><i style={{width:r.totalAllocated/Math.max(1,...series.map(x=>x.totalAllocated))*100+'%',background:i===series.length-1?'var(--accent)':'var(--subaccent)'}}/></div><b>{format(r.totalAllocated)}</b></div>)}</section>
 <div className="line"><h3 className="grow">{tr("What changed")}</h3>{prev&&<select value={which} onChange={e=>{choose(+e.target.value);details(null)}}>{history.map((r,i)=><option key={r.scanId} value={i}>{tr("Compare with ")}{date(r.scannedAt)}</option>)}</select>}</div>
 {!prev?<section className="pad">{tr("Another snapshot of this path is needed. Scan again to compare.")}</section>:<>
 {rows.some(r=>r.scanId===current.scanId)&&<div className="filediff">
 <button className="btn" disabled={detail?.loading} onClick={async()=>{details({loading:true});try{details(await dv.compare(prev.scanId,current.scanId))}catch{details({error:true})}}}><FileSearch size={16}/>{detail?.loading?tr("Comparing snapshots…"):tr("Compare individual files")}</button>
 {detail?.error&&<p>{tr("Could not read both snapshots.")}</p>}
 {detail?.events&&<><p>{tr("Added · ")}{digits(detail.added)}{tr(" · Removed · ")}{digits(detail.removed)}{tr(" · Modified · ")}{digits(detail.changed)}{tr(" · Unavailable · ")}{digits(detail.unknown)}</p>
 {detail.different&&<p className="warning">{tr("Scan scope or method differs. Missing items may have been skipped or excluded.")}</p>}
 <div className="reportlist">{detail.events.map((x:any,i:number)=><div key={i}><b>{x.path}</b><small>{tr(x.kind)} · {format(x.before)} → {format(x.size)} · {sign(x.delta)}</small></div>)}</div>
 {detail.added+detail.removed+detail.changed>1000&&<small>{tr("First 1,000 changes by size.")}</small>}</>}
 </div>}
 <section>{!delta.length&&<div className="pad">{tr("Large items have not changed in size.")}</div>}{delta.map(x=><div className="change" key={x.name}><span className="grow">{x.name}</span><span>{x.old==null?'—':format(x.old)}</span><ChevronRight size={14}/><span>{x.value==null?'—':format(x.value)}</span><b className={x.d>0?'up':'down'}>{x.old==null?tr("Listed"):x.value==null?tr("Not listed"):sign(x.d)}</b></div>)}</section>
 <p className="muted">{tr("Compares the 100 largest top-level items. An item missing from the list may still exist.")}</p></>}
 </>}
 </div>
}
export function Blank({icon:Icon,title,note,children}:{icon:any;title:string;note:string;children?:React.ReactNode}){
 return <div className="blank enter"><Icon size={38} strokeWidth={1.5}/><h2>{title}</h2><p>{note}</p>{children}</div>
}
export function Welcome({disks,go,pick,later,p,update}:{disks:Volume[];go:()=>void;pick:()=>void;later:()=>void;p:Prefs;update:Update}){
 return <div className="welcome enter">
 <Hero/><h1>{tr("Welcome to Disk Visualizer")}</h1>
 <p>{tr("See what takes up disk space. Open folders on the map, find duplicates and compare changes after each scan.")}</p>
 <section>{disks.map(d=><div className="welcome-disk" key={d.root}><Drive system={d.root==='C:\\'}/><div className="grow"><div className="line"><b>{label(d)}</b><span className="muted">{format(d.free)}{tr(" free of ")}{format(d.total)}</span></div><div className="meter"><i style={{width:(1-d.free/d.total)*100+'%'}}/></div></div></div>)}</section>
 <label className="check"><input type="checkbox" checked={p.auto} onChange={e=>update({auto:e.target.checked})}/>{tr("Refresh drives in the background at next startup")}</label>
 <div className="flex"><button className="btn primary" onClick={go} disabled={!disks.length}><Search size={17}/>{tr("Scan drives")}</button><button className="btn" onClick={pick}><FolderOpen size={17}/>{tr("Choose folder")}</button><button className="link" onClick={later}>{tr("Later")}</button></div>
 </div>
}
export function ReportPage({m,admin,save}:{m:Report;admin:()=>void;save:()=>void}){
 const [tab,set]=useState(0)
 const data=[m.skipped,m.excluded,m.errors,m.invariantChecks,m.hardlinkOwners][tab]
 return <><div className="report-info"><div>{m.strategy.toUpperCase()}{m.incremental?' + USN':''} · {digits(m.files)}{tr(" files · ")}{digits(m.dirs)}{tr(" folders · ")}{(m.durationMs/1000).toLocaleString(locale())}{tr(" s")}</div><div className="muted">{tr("On disk ")}{format(m.totalAllocated)}{tr(" · Logical size ")}{format(m.totalLogical)}</div></div>
 {m.warnings.map(x=><p className="warning" key={x}>{translateMessage(x)}</p>)}{m.fallbackChain.map(x=><p className="warning" key={x.strategy}>{x.strategy.toUpperCase()} · {translateMessage(x.reason)}</p>)}
 {m.excluded.length>0&&<p>{tr("Excluded folders · ")}{m.excluded.filter(x=>x.size===null).length}{tr(". Known file size · ")}{format(m.excluded.reduce((sum,x)=>sum+(x.size||0),0))}{tr(". Folders were skipped.")}</p>}
 <div className="segment tabs">{[tr("Skipped items"),tr("Excluded"),tr("Errors"),tr("Checks"),tr("Links")].map((x,i)=><button key={x} className={tab===i?'active':''} onClick={()=>set(i)}>{x} {[m.skipped,m.excluded,m.errors,m.invariantChecks,m.hardlinkOwners][i].length}</button>)}</div>
 <div className="reportlist">{!data.length&&<p>{tr("Nothing to show")}</p>}{data.slice(0,300).map((x:any,i)=><div key={i}><b>{x.path||tr(x.name)}</b><small>{translateMessage(x.message)||x.rule||x.fileId||(x.passed?tr("Passed"):tr("Check this result"))}</small></div>)}{data.length>300&&<p>{tr("Showing the first 300 entries. The report contains the full list.")}</p>}</div>
 <div className="flex end">{m.volume.fs==='NTFS'&&m.rootPath===m.volume.root&&<button className="btn" onClick={admin}><ShieldCheck size={16}/>{tr("Scan as administrator")}</button>}<button className="btn primary" onClick={save}><Download size={16}/>{tr("Export JSON")}</button></div></>
}
