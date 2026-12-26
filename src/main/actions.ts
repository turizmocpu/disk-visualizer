import {tr,translateMessage} from '../shared/lang'
import {BrowserWindow,dialog,shell,clipboard,app} from 'electron'
import {execFile} from 'child_process'
import {promisify} from 'util'
import {createReadStream,existsSync,promises as fs} from 'fs'
import {createHash} from 'crypto'
import {dirname,extname,join,basename} from 'path'
import {Tree,F,format,digits} from '../shared/tree'
import {inspect,removeChecked,valid,match,safeParents,State} from './safety'
const exec=promisify(execFile)
const safe=/^\.(?:png|jpe?g|webp|gif|bmp|mp[34]|wav|flac|aac|ogg|mkv|avi|mov|webm|txt|pdf)$/i
async function ask(win:BrowserWindow,message:string,detail:string,label:string){
 const r=await dialog.showMessageBox(win,{type:'warning',message,detail,buttons:[label,tr("Cancel")],defaultId:1,cancelId:1,noLink:true})
 return r.response===0
}
export async function remove(win:BrowserWindow,s:State,i:number,forever:boolean){
 const appDir=dirname(process.execPath)
 const plan=await inspect(s,i,appDir)
 const detail=[plan.p,'',tr("Items · ")+digits(plan.ids.length),
 forever?tr("Estimated space to be freed ")+format(plan.free)+' ('+digits(plan.free)+tr(" bytes). You cannot restore this from the Recycle Bin."):tr("No space freed yet. Emptying the Recycle Bin will free about ")+format(plan.free)+'.',
 plan.cloud?tr("This item may also be deleted from the cloud."):'',s.t.flag(i)&F.Link?tr("Only the link will be deleted."):''].filter((x,i)=>x||i===1).join('\n')
 if(!await ask(win,forever?tr("Delete this item permanently?"):tr("Move to the Recycle Bin?"),detail,forever?tr("Delete permanently"):tr("Move to bin")))return null
 try{return {...await removeChecked(s,i,appDir,forever,p=>shell.trashItem(p),plan),permanent:forever}}
 catch(e:any){if(!forever&&await ask(win,tr("Could not move to the Recycle Bin"),plan.p+'\n'+translateMessage(e.message)+tr("\nRequest permanent deletion separately?"),tr("Continue")))return await remove(win,s,i,true);throw e}
}
export async function fileAction(win:BrowserWindow,s:State,i:number,cmd:string){
 const p=valid(s,i)
 if(cmd==='copy'){clipboard.writeText(p);return tr("Path copied")}
 if(cmd==='show'){shell.showItemInFolder(p);return}
 if(cmd!=='open'&&cmd!=='archive')throw Error(tr("Command unavailable"))
 safeParents(p);match(s,i)
 const ext=extname(p).toLowerCase()
 if(cmd==='archive'){
 if(!/^\.(zip|iso|rar|7z|winrar)$/i.test(ext)||s.t.flag(i)&(F.Cloud|F.Link|F.Dir))throw Error(tr("Preview is available for local archives and disk images."))
 const z=join(process.env.ProgramFiles||'C:\\Program Files','7-Zip','7z.exe')
 try{
 const {stdout}=existsSync(z)?await exec(z,['l','-slt','-ba','-sccUTF-8','-p-','--',p],{encoding:'utf8',windowsHide:true,maxBuffer:24<<20,timeout:18000}):await exec(join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'),['-tf',p],{encoding:'utf8',windowsHide:true,maxBuffer:24<<20,timeout:18000})
 return existsSync(z)?stdout.split(/\r?\n\r?\n/).flatMap(x=>{const n=/^Path = (.+)$/m.exec(x),sz=/^Size = (\d+)/m.exec(x);return n?[{name:n[1],size:sz?+sz[1]:null}]:[]}):stdout.split(/\r?\n/).filter(Boolean).map(name=>({name,size:null}))
 }catch{throw Error(tr("The archive is protected, too large or unsupported by the installed tool."))}
 }
 if(!safe.test(ext)||s.t.flag(i)&(F.Cloud|F.Link)){
 let extra=''
 if(ext==='.lnk')try{extra=tr("\nShortcut target · ")+shell.readShortcutLink(p).target}catch{extra=tr("\nCould not determine target.")}
 if(ext==='.url')extra=tr("\nThis link opens in your browser.")
 if(s.t.flag(i)&F.Cloud)extra+=tr("\nThis file may be downloaded from the cloud.")
 if(!await ask(win,tr("Open this item in Windows?"),p+extra,tr("Open")))return
 }
 match(s,i);const error=await shell.openPath(p);if(error)throw Error(error)
}
