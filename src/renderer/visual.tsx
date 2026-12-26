import {tr,translateMessage} from '../shared/lang'
import React,{useLayoutEffect,useRef,useState} from 'react'
import {Archive,File,FileText,Folder,Film,FileMusic,Image,Layers,Shield,AppWindow,Disc3,Link2,Cloud,HardDrive,FolderOpen} from 'lucide-react'
import {Tree,F,format,digits} from '../shared/tree'
import {archive} from './model'
export const palette=['#1477d8','#139e89','#8258cf','#db8034','#d05472','#318ead','#576ac7','#9f609f','#4e9977','#88744f','#56718c']
export const tint=(i:number)=>palette[i%palette.length]
export function Drive({system=false}:{system?:boolean}){return <svg width="39" height="34" viewBox="0 0 44 36" fill="none" aria-hidden="true">
 <path d="M7.5 10c.6-1.7 2-2.5 3.5-2.5h22c1.8 0 3.1.8 3.6 2.5l4.3 13H3.1Z" fill="#a7bacd" stroke="#879fb8"/>
 <path d="m8.5 10 26 .1L38 21H5Z" fill="#dbe5ef"/>
 <rect x="2" y="20" width="40" height="12" rx="3.5" fill="#637c93"/><rect x="3" y="20" width="38" height="9.5" rx="3" fill="#e5eef6"/>
 <path d="M7 25h18" stroke="#829bad" strokeWidth="2.5" strokeLinecap="round"/><circle cx="35" cy="25" r="2" fill="#20b889"/>
 {system&&<path d="m3 3 8-1v8H3zm9-1 10-1v9H12zm-9 9h8v8l-8-1zm9 0h10v9l-10-1z" fill="#0789e5" stroke="#eff7ff" strokeWidth=".7"/>}
 </svg>}
export function ItemIcon({t,id,map=false,size=20}:{t:Tree;id:number;map?:boolean;size?:number}){
 const name=id<0?'':t.name(id),flags=id<0?0:t.flag(id)
 const [Icon,color]=id===-2?[Shield,'#6a829b']:id===-1?[Layers,'#517ecb']:flags&F.Link?[Link2,'#4091c5']:flags&F.Cloud?[Cloud,'#008add']:flags&F.Dir?[Folder,'#e5a632']:/\.iso$/i.test(name)?[Disc3,'#328ccb']:archive(name)?[Archive,'#b46ac1']:/\.(jpg|jpeg|png|webp|svg|bmp|gif|tif)$/i.test(name)?[Image,'#2d9790']:/\.(mp4|mkv|mov|webm|avi|wmv)$/i.test(name)?[Film,'#9554ce']:/\.(mp3|flac|wav|aac)$/i.test(name)?[FileMusic,'#db5984']:/\.(exe|msi)$/i.test(name)?[AppWindow,'#357bd7']:/\.(txt|pdf|docx?|md|xlsx?)$/i.test(name)?[FileText,'#357bd7']:[File,'#8192a6']
 if(Icon===Folder&&!map)return <svg width={size+2} height={size} viewBox="0 0 24 20"><path d="M1 3a2 2 0 0 1 2-2h6l2.5 2.3H21a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2Z" fill="#ea9f1a"/><path d="M2 6h20v5H2z" fill="#fff3c9"/><path d="M1 7h22v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2Z" fill="#ffce50"/><path d="M1 10h22v7a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2Z" fill="#ffbf32" opacity=".55"/></svg>
 return <Icon size={size} strokeWidth={1.85} color={map?'currentColor':color} fill={map&&Icon===Folder?'#ffffff38':'none'}/>
}
type Tile={id:number;name:string;value:number;color:string}
type Box=Tile&{x:number;y:number;w:number;h:number}
// Area-preserving, balanced treemap. Recompute physical coordinates on resize.
export function layout(items:Tile[],width:number,height:number){
 const boxes:Box[]=[]
 const place=(a:Tile[],x:number,y:number,w:number,h:number)=>{
 if(!a.length)return
 if(a.length===1){boxes.push({...a[0],x,y,w,h});return}
 const sum=a.reduce((s,z)=>s+z.value,0)
 let n=1,v=a[0].value
 while(n<a.length-1&&Math.abs(v+a[n].value-sum/2)<Math.abs(v-sum/2))v+=a[n++].value
 const share=v/sum
 if(w>=h){place(a.slice(0,n),x,y,w*share,h);place(a.slice(n),x+w*share,y,w*(1-share),h)}
 else {place(a.slice(0,n),x,y,w,h*share);place(a.slice(n),x,y+h*share,w,h*(1-share))}
 }
 place(items.filter(x=>x.value>0),0,0,width,height);return boxes
}
export function Mosaic({items,t,activate,menu,hover,selected}:{items:Tile[];t:Tree;activate:(id:number)=>void;menu:(e:React.MouseEvent,id:number)=>void;hover:(i:number)=>void;selected:number}){
 const node=useRef<HTMLDivElement>(null)
 const [[w,h],resize]=useState([0,0])
 useLayoutEffect(()=>{const r=new ResizeObserver(([e])=>resize([e.contentRect.width,e.contentRect.height]));r.observe(node.current!);return()=>r.disconnect()},[])
 return <div className="mosaic" ref={node} onMouseLeave={()=>hover(-20)}>{layout(items,w+5,h+5).map((b,k)=>{
 const lg=b.w>188&&b.h>105,mid=b.w>128&&b.h>70,small=b.w<76||b.h<33
 return <button key={b.id} className={'tile '+(b.id===-1?'stripe ':'')+(selected===b.id?'lit':'')} style={{left:b.x,top:b.y,width:Math.max(0,b.w-5),height:Math.max(0,b.h-5),padding:small?0:lg?18:mid?12:7,backgroundColor:b.color,fontSize:lg?19:mid?15:12,animationDelay:k*12+'ms'}} title={b.name+' · '+digits(b.value)+tr(" bytes")} onClick={()=>activate(b.id)} onContextMenu={e=>menu(e,b.id)} onMouseEnter={()=>hover(b.id)}>
 {small&&b.w>=22&&b.h>=22&&<span style={{margin:'auto'}}><ItemIcon map t={t} id={b.id} size={15}/></span>}{!small&&<><span className="tilehead">{b.w>104&&<ItemIcon map t={t} id={b.id} size={lg?24:mid?19:15}/>}<b>{b.id===-1&&b.w<176?tr("Others"):b.name}</b></span>
 {b.h>55&&<span className="tilevalue">{format(b.value)}</span>}</>}
 </button>
 })}</div>
}
export function Hero(){return <div className="hero" aria-hidden="true"><div className="hero-drive"><Drive system/></div><div className="hero-map"><i/><i/><i/><i/></div><div className="hero-folder"><FolderOpen size={56} strokeWidth={1.6} fill="#ffcb53" color="#e5a135"/></div></div>}
