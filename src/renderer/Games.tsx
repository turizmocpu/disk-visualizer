import {tr,translateMessage} from '../shared/lang'
import React,{useEffect,useMemo,useRef,useState} from 'react'
import {Gamepad2,Layers,Ellipsis,Copy,FolderOpen,RefreshCw,LoaderCircle,Search,ScanLine,ArrowDown,ArrowUp,AppWindow,HardDrive,SlidersHorizontal,Check,ChartNoAxesColumn,ChartPie,ChartBar} from 'lucide-react'
import type {Entry} from '../main/games'
import {format,digits} from '../shared/tree'
import {dv,Prefs} from './model'
import {tint} from './visual'
import {Blank} from './pages'

type Props={p:Prefs;update:(x:Partial<Prefs>)=>void;scan:(path:string)=>void;all:()=>void;msg:(x:any)=>void;busy:boolean;q:string}
const label=(e:Entry)=>e.launcher==='Standalone'?tr("Standalone"):e.launcher
const legend=(e:Entry)=>e.kind==='launcher'?tr("Launcher & cache"):e.source==='engine'?tr("Possible game"):tr("Game")
function Plot({rows,mode,group}:{rows:Entry[];mode:string;group:string}){
 const {items,total,gradient}=useMemo(()=>{
  const by=new Map<string,number>()
  for(const x of rows)if(x.size){
   const key=group==='launcher'?label(x):group==='disk'?x.path.slice(0,2):x.kind==='game'?x.name:x.name+' · '+tr("Launcher & cache")
   by.set(key,(by.get(key)||0)+x.size)
  }
  const sorted=[...by].sort((a,b)=>b[1]-a[1])
  const total=sorted.reduce((sum,z)=>sum+z[1],0)
  if(sorted.length>6)sorted.push([tr("Others"),sorted.splice(5).reduce((sum,z)=>sum+z[1],0)])
  let at=0
  const items=sorted.map(([name,size],i)=>{const start=at;at+=size/total*100;return {name,size,color:tint(i),start,end:at}})
  const gradient='conic-gradient('+items.map(x=>x.color+' '+x.start+'% '+x.end+'%').join(',')+')'
  return {items,total,gradient}
 },[rows,mode,group])
 if(!items.length)return <div className="game-empty muted">{tr("No size data")}</div>
 return <div className={'plot '+mode}>
 {mode==='ring'&&<div className="donut" style={{background:gradient}}><strong>{format(total)}</strong></div>}
 {mode==='stack'&&<div className="stacked">{items.map(x=><i key={x.name} title={x.name+' · '+format(x.size)} style={{width:x.end-x.start+'%',background:x.color}}/>)}</div>}
 <div className="glegend">{items.map(x=><div key={x.name} title={x.name+' · '+format(x.size)}>
 <i style={{background:x.color}}/><span className="ellipsis">{x.name}</span>
 {mode==='bars'&&<div className="meter"><i style={{background:x.color,width:100*x.size/items[0].size+'%'}}/></div>}
 <b>{format(x.size)}</b></div>)}</div></div>
}
export function Games({p,update,scan,all,msg,busy,q}:Props){
 const [rows,set]=useState<Entry[]>([]),[loading,load]=useState(true),[store,choose]=useState(''),[kind,filter]=useState(''),[drive,disk]=useState('')
 const [sort,order]=useState('size'),[reverse,flip]=useState(true)
 const [menu,pop]=useState<{entry:Entry;x:number;y:number}|null>(null)
 const request=useRef(0)
 const reload=async(force=false)=>{
  if(busy)return
  const token=++request.current;load(true);pop(null)
  try{const x=await dv.games(force);if(token===request.current)set(x)}
  catch(e){msg(e)}finally{if(token===request.current)load(false)}
 }
 useEffect(()=>{
  let delay=0,paint=0
  const pending=new Map<string,Entry>()
  const refresh=()=>reload(true)
  const changed=()=>{clearTimeout(delay);delay=window.setTimeout(()=>reload(),180)}
  const receive=(e:any)=>{
   const x=e.detail.entry;pending.set(x.path,x)
   if(!paint)paint=window.setTimeout(()=>{
    const patch=new Map(pending);set(old=>old.map(r=>patch.get(r.path)||r));pending.clear();paint=0
   },100)
  }
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')pop(null)}
  window.addEventListener('refreshGames',refresh);window.addEventListener('game',receive);window.addEventListener('catalogChanged',changed);window.addEventListener('keydown',escape);reload()
  return()=>{clearTimeout(delay);clearTimeout(paint);request.current++;window.removeEventListener('refreshGames',refresh);window.removeEventListener('game',receive);window.removeEventListener('catalogChanged',changed);window.removeEventListener('keydown',escape)}
 },[busy])
 const visible=useMemo(()=>{
  const term=q.trim().toLowerCase()
  return rows.filter(x=>(!store||x.launcher===store)&&(!kind||x.kind===kind)&&(!drive||x.path.slice(0,2)===drive)&&(!term||[x.name,label(x),x.path,x.appId].join(' ').toLowerCase().includes(term)))
   .sort((a,b)=>(reverse?-1:1)*(sort==='size'?(a.size??-1)-(b.size??-1):sort==='name'?a.name.localeCompare(b.name):label(a).localeCompare(label(b))))
 },[rows,q,store,kind,drive,sort,reverse])
 const head=(key:string,name:string)=><button onClick={()=>{flip(sort===key?!reverse:key==='size');order(key)}}>{name}{key===sort&&(reverse?<ArrowDown size={14}/>:<ArrowUp size={14}/>)}</button>
 const open=(e:React.MouseEvent,entry:Entry)=>{e.preventDefault();e.stopPropagation();pop({entry,x:Math.max(10,Math.min(innerWidth-338,e.clientX)),y:Math.max(10,Math.min(innerHeight-248,e.clientY))})}
 async function action(e:Entry,cmd:string){
  pop(null)
  try{const path=await dv.gameAction(e.path,cmd);if(cmd==='copy')msg(tr("Path copied"));if(cmd==='scan')scan(path)}catch(err){msg(err)}
 }
 const measuring=busy||rows.some(x=>x.size==null&&!x.partial)
 const stores=[...new Set(rows.map(x=>x.launcher))].sort(),disks=[...new Set(rows.map(x=>x.path.slice(0,2)))].sort()
 const count=visible.filter(x=>x.kind==='game').length
 const bytes=visible.reduce((a,x)=>a+(x.size||0),0)
 return <div className="games enter" onClick={()=>pop(null)}>
 <div className="line"><h1>{tr("Games & launchers")}</h1><div className="grow"/>
 <button className="btn" onClick={()=>reload(true)} disabled={busy||loading||measuring}><RefreshCw size={16}/>{tr("Refresh")}</button>
 <button className="btn primary" disabled={busy} onClick={all}><ScanLine size={17}/>{tr("Scan drives")}</button></div>
 <section className="game-chart">
 <div className="line"><h2>{tr("Space used")}</h2><strong>{(measuring||visible.some(x=>x.partial))?'≈ ':''}{format(bytes)}</strong><span className="grow"/>
 <select aria-label={tr("Group by")} value={p.gameGroup} onChange={e=>update({gameGroup:e.target.value})}><option value="title">{tr("By name")}</option><option value="launcher">{tr("By launcher")}</option><option value="disk">{tr("By drive")}</option></select>
 <div className="segment">{([['bars',ChartBar,tr("Bars")],['ring',ChartPie,tr("Doughnut")],['stack',ChartNoAxesColumn,tr("Breakdown")]] as const).map(([v,I,title])=><button key={v} title={title} aria-label={title} className={p.gameChart===v?'active':''} onClick={()=>update({gameChart:v})}><I size={17}/></button>)}</div>
 </div>
 <Plot rows={visible} mode={p.gameChart} group={p.gameGroup}/>
 </section>
 <div className="line gfilters"><SlidersHorizontal size={16}/>
 <select aria-label={tr("Type")} value={kind} onChange={e=>filter(e.target.value)}><option value="">{tr("All types")}</option><option value="game">{tr("Games")}</option><option value="launcher">{tr("Launchers & cache")}</option></select>
 <select aria-label={tr("Launcher")} value={store} onChange={e=>choose(e.target.value)}><option value="">{tr("All launchers")}</option>{stores.map(k=><option key={k} value={k}>{k==='Standalone'?tr("Standalone"):k}</option>)}</select>
 <select aria-label={tr("Drive")} value={drive} onChange={e=>disk(e.target.value)}><option value="">{tr("All drives")}</option>{disks.map(k=><option key={k}>{k}</option>)}</select>
 <span className="grow"/>{(measuring||loading)&&<LoaderCircle className="spin" size={16}/>}<span className="muted">{tr("Games · ")}{digits(count)}</span></div>
 <section className="gtable">
 <div className="growline ghead">{head('name',tr("Name"))}{head('store',tr("Launcher"))}<span>{tr("Drive")}</span>{head('size',tr("On disk"))}<span/></div>
 <div className="gbody">
 {!visible.length?<Blank icon={loading?Search:Gamepad2} title={loading?tr("Finding games…"):rows.length?tr("No matches"):tr("No games found yet")} note={busy?tr("Scanning drive…"):loading?tr("Reading manifests and the Windows registry."):tr("Scan a drive or game folder to find standalone games.")}/>:
 visible.map((r,i)=><div className="growline game-row" key={r.path} onContextMenu={e=>open(e,r)} onDoubleClick={()=>action(r,'show')} title={r.path}>
 <div className="gamename"><div className="gicon" style={{color:r.kind==='game'?'var(--blue)':'#0a9c87'}}>{r.kind==='game'?<Gamepad2 size={21}/>:<AppWindow size={19}/>}</div>
 <div className="ellipsis"><b>{r.name}</b><small>{legend(r)}{r.appId?' · ID '+r.appId:''}</small></div></div><span className="ellipsis">{label(r)}</span>
 <span>{r.path.slice(0,2)}</span><b title={r.partial?tr("Some results are unavailable"):r.path}>{r.size!=null?(r.partial?'≈ ':'')+format(r.size):r.partial?'—':'…'}</b>
 <button className="iconbtn" title={tr("Actions")} onClick={e=>open(e,r)}><Ellipsis size={18}/></button>
 </div>)}</div></section>
 <small className="muted">{tr("Scan a drive or game folder to find standalone games.")}</small>
 {menu&&<div className="veil" onContextMenu={e=>{e.preventDefault();pop(null)}}><div className="context game-menu enter" style={{top:menu.y,left:menu.x}}><b className="path">{menu.entry.path}</b>
 <button onClick={()=>action(menu.entry,'show')}><FolderOpen/>{tr("Show in File Explorer")}</button><button onClick={()=>action(menu.entry,'copy')}><Copy/>{tr("Copy path")}</button>
 <button onClick={()=>action(menu.entry,'scan')}><ScanLine/>{tr("Scan folder")}</button>
 </div></div>}
 </div>
}
