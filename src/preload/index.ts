import {contextBridge,ipcRenderer,webUtils} from 'electron'
const api={
 language:(code?:string)=>ipcRenderer.invoke('language',code),
 init:()=>ipcRenderer.invoke('init'),select:()=>ipcRenderer.invoke('select'),drop:(file:File)=>ipcRenderer.invoke('drop',webUtils.getPathForFile(file)),
 start:(root:string,opts:unknown,snapshot?:string)=>ipcRenderer.invoke('scan:start',root,opts,snapshot),
 abort:(id:string)=>ipcRenderer.invoke('scan:abort',id),stopAll:()=>ipcRenderer.invoke('stopAll'),
 compare:(from:string,to:string)=>ipcRenderer.invoke('compare',from,to),
 history:()=>ipcRenderer.invoke('history'),clear:()=>ipcRenderer.invoke('clear'),
 action:(scanId:string,id:number,cmd:string)=>ipcRenderer.invoke('action',{scanId,id,cmd}),
 remove:(scanId:string,id:number,permanent:boolean)=>ipcRenderer.invoke('scan:delete',{scanId,ids:[id],permanent}),
 games:(refresh=false)=>ipcRenderer.invoke('games',refresh),gameAction:(path:string,cmd:string)=>ipcRenderer.invoke('gameAction',path,cmd),
 allDuplicates:()=>ipcRenderer.invoke('allDuplicates'),
 cancelFind:()=>ipcRenderer.invoke('cancelFind'),
 exportReport:(id:string)=>ipcRenderer.invoke('export',id),
 window:(action:string)=>ipcRenderer.send('window',action),
 onInfo:(fn:(payload:any)=>void)=>{ipcRenderer.on('info',(_e,payload)=>fn(payload))}
}
export type Api=typeof api
contextBridge.exposeInMainWorld('dv',api)
ipcRenderer.on('port',(e,data)=>window.postMessage({source:'dv-stream',...data},'*',[e.ports[0]]))
