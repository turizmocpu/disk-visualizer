import {tr,translateMessage,locale,num} from '../shared/lang'
import React,{useMemo,useState,useRef,useLayoutEffect} from 'react'
import {Files,ArrowUp,ArrowDown,ArrowLeft,ChevronRight,ChevronDown,LayoutGrid,List,HardDrive,Layers,FileSearch,ShieldAlert,Link2,Cloud,Minimize2,FileMinus2,AlertTriangle,FolderOpen,RefreshCw,Clock3,Search,MoreHorizontal,ScanLine,LoaderCircle,SlidersHorizontal,FileBarChart2,CircleStop,X,ChevronUp} from 'lucide-react'
import {Tree,F,format,digits,date,Volume} from '../shared/tree'
import {Prefs,Session,filterTree,findRows,label,eligible,dv} from './model'
import {Mosaic,ItemIcon,tint} from './visual'
import {Blank} from './pages'
type Props={s:Session;d?:Volume;p:Prefs;update:(x:Partial<Prefs>)=>void;large:boolean;q:string;search:(q:string)=>void;scan:()=>void;pick:()=>void;menu:(e:React.MouseEvent,i:number)=>void;show:(name:string,i?:number)=>void;act:(name:string,i:number)=>void;disks:()=>void}
const sysLabel=()=>tr("System & unavailable")
const whyLabel=()=>tr("File system metadata, shadow copies, inaccessible or excluded items and changes during the scan.")
const percent=(n:number)=>n>0&&n<0.001?'<'+num(0.1,1)+' %':num(100*n,1)+' %'
export function Explorer({s,d,p,update,large,q,search,scan,pick,menu,show,act,disks}:Props){
 const sys=sysLabel(),why=whyLabel()
 const t=s.t,m=s.m,busy=s.busy,prog=s.progress
 const [folder,goto]=useState(0),[group,setGroup]=useState(false),[hover,setHover]=useState(-20)
 const [sort,sortBy]=useState({key:'size',desc:true})
 const [scroll,scrollTo]=useState(0),[height,resize]=useState(500)
 const view=useRef<HTMLDivElement>(null)
 const searchMode=!!q.trim()||large
 const dir=searchMode||folder>=t.length||t.flag(folder)&F.Deleted?0:folder
 const filter=useMemo(()=>m?filterTree(t,p):null,[t,m,p.only,p.skip])
 const size=(i:number)=>filter?filter.size[i]:t.size(i)
 const ranked=useMemo(()=>{
 if(!t.length)return []
 const rows=findRows(t,dir,q,large,filter)
 rows.sort((a,b)=>size(b)-size(a)||a-b)
 return rows
 },[t,dir,q,large,filter,m,busy?t.length:0])
 const total=sizeSafe()
 function sizeSafe(){
 if(!t.length)return 0
 return busy?ranked.reduce((n,i)=>n+size(i),0):size(dir)+(!dir&&!filter&&!searchMode&&m&&!m.partial&&!m.aborted?Math.max(0,m.unaccounted||0):0)
 }
 const system=!!(!dir&&!filter&&!searchMode&&!m?.partial&&!m?.aborted&&(m?.unaccounted||0)>0)
 const {items,tail,prefix}=useMemo(()=>{
 let n=0;const primary=[],threshold=p.group*1048576
 const even=ranked.length>0&&size(ranked[0])<threshold
 for(const id of ranked){
 if(n>=16||size(id)<=0||n>=(even?4:1)&&size(id)<threshold)break
 primary.push({id,name:t.name(id),value:size(id),color:tint(n++)})
 }
 const tail=searchMode?[]:ranked.slice(n),prefix=new Map(primary.map(z=>[z.id,z.color]))
 const tiny=tail.reduce((a,i)=>a+size(i),0)
 if(tiny>0)primary.push({id:-1,name:tr("Others · ")+digits(tail.length),value:tiny,color:'#54759c'})
 if(system)primary.push({id:-2,name:sys,value:m!.unaccounted!,color:'#647789'})
 return {items:primary.sort((a,b)=>b.value-a.value),tail,prefix}
 },[ranked,p.group,system,searchMode])
 const grouped=group&&!searchMode&&tail.length>0
 const table=useMemo(()=>{
 const a=grouped?tail:ranked
 if(sort.key==='size'&&sort.desc)return a
 const collator=sort.key==='name'?new Intl.Collator(locale(),{numeric:true}):null
 const compare=(i:number,j:number)=>{
 switch(sort.key){case 'name':return collator!.compare(t.name(i),t.name(j))
 case 'date':return t.time(i)-t.time(j)
 case 'logical':return t.logical(i)-t.logical(j)
 default:return size(i)-size(j)}
 }
 return [...a].sort((a,b)=>sort.desc?compare(b,a):compare(a,b))
 },[ranked,sort,grouped,tail])
 useLayoutEffect(()=>{
 const el=view.current;if(!el)return
 const observer=new ResizeObserver(([e])=>resize(e.contentRect.height))
 observer.observe(el);el.scrollTop=0;scrollTo(0);return()=>observer.disconnect()
 },[dir,q,large,grouped,sort,m,p.mode,p.only,p.skip])
 const descend=(id:number)=>{goto(id);setGroup(false);setHover(-20);search('')}
 function activate(id:number){
 if(id===-2){show('report');return}
 if(id===-1){setGroup(!grouped);return}
 if(busy)return
 if(t.dir(id)&&!(t.flag(id)&F.Link)&&!large)descend(id)
 else if(eligible(t,id))act('show',id)
 else show('report')
 }
 function context(e:React.MouseEvent,id:number){
 e.preventDefault()
 if(!busy&&id>=0&&eligible(t,id))menu(e,id)
 }
 const breadcrumb=[]
 for(let id=dir;id>0;id=t.parent(id))breadcrumb.unshift(id)
 const title=s.root===d?.root?label(d):s.root.split('\\').filter(Boolean).at(-1)||tr("Overview")
 const first=Math.max(0,Math.floor(scroll/44)-5),visible=table.slice(first,first+Math.ceil(height/44)+12)
 const by=(k:string,name:string,cls='')=><button className={'colsort '+cls} onClick={()=>sortBy({key:k,desc:k===sort.key?!sort.desc:k!=='name'})}>{name}{sort.key===k&&(sort.desc?<ArrowDown size={14}/>:<ArrowUp size={14}/>)}</button>
 const mapMode=p.mode==='map'&&!searchMode&&!grouped
 const usage=d?d.total-d.free:0
 const sample=!!m&&!m.aborted&&!m.partial
 return <div className="explorer enter">
 <div className="line head"><button className="titlepick" onClick={disks} title={s.root}><h1>{q?tr("Search results"):large?tr("Large files"):title}</h1><ChevronDown size={19}/></button>
 <div className="flex">
 <>{large&&<button className="btn duplicates" title={tr("Find duplicates")} disabled={!m||busy} onClick={()=>show("compare",-1)}><Files size={16}/><span className="dup-label">{tr("Duplicates")}</span></button>}</><button className={'btn '+(filter?'filter-on':'')} onClick={()=>show('filters')}><SlidersHorizontal size={16}/>{tr("Filters")}</button>
 <button className="btn square" title={tr("Choose folder")} onClick={pick}><FolderOpen size={18}/></button>
 {busy?<button className="btn" onClick={()=>dv.abort(s.id)}><CircleStop size={17}/>{tr("Stop")}</button>:<button className="btn primary" disabled={!s.root} onClick={scan}><RefreshCw size={16}/>{m?tr("Rescan"):tr("Scan")}</button>}
 </div></div>
 <div className="line meta">
 {s.root===d?.root?<><span>{tr("Used ")}<b>{format(usage)}</b>{tr(" of ")}{format(d.total)}</span><i/><span>{tr("Free ")}<b>{format(d.free)}</b></span></>:<span className="ellipsis" title={s.root}>{s.root}</span>}
 {m&&<><i/><span className="hide-narrow">{digits(m.files)}{tr(" files")}</span><span className="grow"/><button onClick={()=>show('report')} className="link"><Clock3 size={14}/>{tr("Scanned ")}{date(m.scannedAt)}</button></>}
 </div>
 {busy&&<section className="progress"><div className="line"><LoaderCircle className="spin" size={17}/><b>{s.queued?tr("Queued"):translateMessage(prog?.phase||'')||tr("Scanning")}</b><span className="ellipsis grow">{prog?.currentPath}</span><span>{digits(prog?.files||0)}{tr(" files · ")}{format(prog?.bytes||0)}</span>{prog?.etaSec!=null&&<span>≈ {prog.etaSec}{tr(" s")}</span>}{prog?.percent!=null&&<b>{prog.percent}%</b>}</div><div className={'meter '+(prog?.percent==null?'indeterminate':'')}><i style={{width:(prog?.percent??28)+'%'}}/></div></section>}
 {s.error&&<div className="warning"><AlertTriangle size={16}/>{translateMessage(s.error)}</div>}
 {m&&(m.aborted||m.partial||m.cached||m.fallbackChain.length>0||m.strategy==='walk')&&<button className="warning" onClick={()=>show('report')}><ShieldAlert size={16}/>{m.aborted?tr("Scan stopped. Results are incomplete."):m.partial?tr("Some results are unavailable"):m.cached?tr("Saved snapshot. Rescan to enable deletion."):m.strategy==='walk'?tr("Estimated sizes in fallback mode."):tr("An alternate scan method was used")}<span className="grow"/><span>{tr("Details")}</span></button>}
 {filter&&<div className="activeFilter">{tr("Showing ")}{digits(filter.count)}{tr(" of ")}{digits(m!.files)}{tr(" files ")}{p.skip&&tr(" · hidden ")+p.skip}{p.only&&tr(" · only ")+p.only}<button className="link" onClick={()=>update({skip:'',only:''})}><X size={14}/>{tr("Reset")}</button></div>}
 {!t.length?<section className="grow center"><Blank icon={busy?ScanLine:HardDrive} title={busy?tr("Building disk map"):tr("See what takes up space")} note={busy?tr("The first blocks will appear during the scan."):tr("Select a drive on the left or open a specific folder.")}>
 {!busy&&<button className="btn" onClick={pick}><FolderOpen size={16}/>{tr("Choose folder")}</button>}</Blank></section>:<>
 {!searchMode&&<section className={'chart '+(mapMode?'expanded':'')}>
 <div className="chart-heading">
 {dir||grouped?<><button title={tr("Back")} className="iconbtn" onClick={()=>grouped?setGroup(false):descend(t.parent(dir))}><ArrowLeft size={18}/></button><div className="crumb">
 <button onClick={()=>descend(0)}>{title}</button>{breadcrumb.slice(-3).map(i=><React.Fragment key={i}><ChevronRight size={14}/><button title={t.path(i)} onClick={()=>descend(i)}>{t.name(i)}</button></React.Fragment>)}
 {grouped&&<><ChevronRight size={14}/>{tr("Other items")}</>}</div></>:<h2>{tr("Disk map")}</h2>}
 <span className="grow"/>
 {!!tail.length&&!grouped&&<button className="chip" onClick={()=>setGroup(true)} title={tr("Expand small items")}><Layers size={15}/>{tr("Others · ")}{digits(tail.length)}</button>}
 {dir>0&&<b>{format(total)}</b>}
 <div className="segment"><button title={tr("Map and table")} className={mapMode?'active':''} onClick={()=>{setGroup(false);update({mode:'map'})}}><LayoutGrid size={16}/></button><button title={tr("Table only")} className={!mapMode?'active':''} onClick={()=>update({mode:'list'})}><List size={17}/></button></div>
 </div>
 {mapMode&&(items.length?<Mosaic items={items} t={t} activate={activate} menu={context} hover={setHover} selected={hover}/>:<div className="grow center muted">{tr("No items with allocated space")}</div>)}
 </section>}
 <section className="table">
 <div className="row cols">{by('name',searchMode?tr("Name and location"):tr("Name"))}{by('size',tr("On disk"),'right')}{by('logical',tr("Size"),'right logical')}<span>{tr("Share")}</span>{by('date',tr("Modified"),'right modified')}<span/></div>
 <div className="listing" ref={view} onScroll={e=>scrollTo(e.currentTarget.scrollTop)} onMouseLeave={()=>setHover(-20)}>
 {table.length===0?<div className="center muted fill">{busy?tr("Scanning…"):filter||q?tr("No matches"):tr("No accessible items in this folder")}</div>:
 <div style={{height:table.length*44,position:'relative'}}><div style={{position:'absolute',top:first*44,left:0,right:0}}>
 {visible.map((i,k)=>{
 const flags=t.flag(i),unknown=flags&(F.Inaccessible|F.Vanished),bytes=size(i),part=total?bytes/total:0
 const tooltip=[t.path(i),unknown?tr("Size unknown"):digits(bytes)+tr(" bytes on disk · ")+digits(t.logical(i))+tr(" logical bytes"),t.owner(i)>=0?tr("Hard link to ")+t.path(t.owner(i)):'',flags&16?tr("Compressed"):'',flags&32?tr("Sparse"):'',flags&256?tr("Cloud"):'',flags&2?tr("Link skipped"):''].filter(Boolean).join('\n')
 const color=prefix.get(i)||tint(k+first)
 return <div tabIndex={0} role="button" key={i} title={tooltip} style={{'--item':color} as any} className={'row entry '+(hover===i?'selected':'')} onMouseEnter={()=>setHover(i)} onClick={()=>activate(i)} onKeyDown={e=>{if(e.key==='Enter')activate(i)}} onContextMenu={e=>context(e,i)}>
 <div className="itemname"><em/><ItemIcon t={t} id={i}/><div className="ellipsis"><b>{t.name(i)}</b>{searchMode&&<small className="ellipsis">{t.path(i)}</small>}</div>
 {!!(flags&F.Hardlink)&&<Link2 size={14}/>}{!!(flags&16)&&<Minimize2 size={14}/>}{!!(flags&32)&&<FileMinus2 size={14}/>}{!!unknown&&<ShieldAlert size={15}/>}</div>
 <b className="right">{unknown?tr("Unknown"):format(bytes)}</b>
 <span className="right logical">{unknown?'—':format(t.logical(i))}</span>
 <div className="share"><div className="meter"><i style={{width:Math.min(100,part*100)+'%',background:color}}/></div><span>{unknown?'—':percent(part)}</span></div>
 <span className="right modified">{t.time(i)>0?date(t.time(i),true):'—'}</span>
 <button className="iconbtn" disabled={busy||!eligible(t,i)} title={tr("Actions")} onClick={e=>{e.stopPropagation();context(e,i)}}><MoreHorizontal size={18}/></button>
 </div>})}</div></div>}
 </div>
 </section>
 {m&&<div className="status">
 <span title={digits(m.totalAllocated)+tr(" bytes on disk")}>{searchMode||grouped?digits(table.length)+tr(" items"):format(m.totalAllocated)+tr(" on disk")}</span>
 {system&&<span className="ellipsis" title={why}>{sys} · {format(m.unaccounted!)}</span>}
 <div className="grow"/>
 <button className="link" onClick={()=>show('report')}><FileBarChart2 size={15}/>{m.skipped.length?tr("Skipped ")+digits(m.skipped.length):tr("Report")}{m.excluded.length?tr(" · Excluded ")+digits(m.excluded.length):''}{m.errors.length?tr(" · Errors ")+m.errors.length:''}</button>
 </div>}
 </>}
 </div>
}
