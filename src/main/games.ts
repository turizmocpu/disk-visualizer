import {promises as fs} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {basename,dirname,join,normalize,parse} from 'node:path'
import {setImmediate as tick} from 'node:timers/promises'
import {Tree,F} from '../shared/tree'
import {bin,stat} from '../scanner/native'
import {safeParents,type State} from './safety'
import {pathKey as key} from './live'

export type Entry={path:string;name:string;launcher:string;appId?:string;kind:'game'|'launcher';source:'acf'|'item'|'registry'|'folder'|'engine'|'cache';exclude:string[];size?:number;partial?:boolean}
export type Hint={clients:[string,string][];knownGames:[string,string][];steam:string[];epic:string[];indie:string[]}
const local=(p:string)=>/^[a-z]:[\\/]/i.test(p)&&!/[<>"|?*\x00-\x1f:]/.test(p.slice(2))&&!/(?:^|[\\/])\.\.?(?:[\\/]|$)/.test(p)&&key(p)!==key(parse(p).root)
const title=(p:string)=>basename(p).replace(/[\x00-\x1f]/g,'').trim()
const inside=(base:string,p:string)=>key(p).startsWith(key(base)+'\\')
function validPath(p:string,file=false){
 if(!local(p))return false
 try{const a=stat(p);if((a.flags&(F.Link|F.Cloud))||a.attr&1024||!!(a.flags&1)===file)return false
 safeParents(p);return true}catch{return false}
}
async function text(p:string){
 if(!validPath(p,true)||stat(p).size>4*1024*1024)return ''
 return (await fs.readFile(p,'utf8')).replace(/^\uFEFF/,'')
}
async function files(dir:string){
 if(!validPath(dir))return []
 try{return await fs.readdir(dir)}catch{return []}
}

// Valve KeyValues: modern nested records and legacy numeric path entries.
export function vdf(input:string){
 const root:any=Object.create(null),stack=[root]
 let pending:string|undefined
 for(const m of input.matchAll(/\/\/[^\r\n]*|"(?:\\.|[^"\\])*"|[{}]|[^\s{}"]+/g)){
  if(m[0].startsWith('//'))continue
  const obj=stack.at(-1)
  if(m[0]==='{'){
   if(!pending||stack.length>32)throw Error('VDF')
   const child=Object.create(null);obj[pending]=child;stack.push(child);pending=undefined
  }else if(m[0]==='}'){
   if(stack.length===1||pending!=null)throw Error('VDF')
   stack.pop()
  }else{
   const token=m[0][0]==='"'?m[0].slice(1,-1).replace(/\\(["\\])/g,'$1'):m[0]
   if(pending==null)pending=token.toLowerCase();else{obj[pending]=token;pending=undefined}
  }
 }
 if(stack.length!==1||pending!=null)throw Error('VDF')
 return root
}
export function identify(branch:string,sub:string,name:string,publisher:string,path:string){
 const full=[branch,sub,name,publisher,path].join(' ')
 if(/ubisoft|uplay/i.test(full))return 'Ubisoft Connect'
 if(/battle\.net|blizzard entertainment|\\blizzard\\/i.test(full))return 'Battle.net'
 if(/riot games|riot client|league of legends|valorant/i.test(full))return 'Riot'
 if(/electronic arts|ea games|ea app|\\origin games\\/i.test(full))return 'EA App'
 if(/gog\.com|gog galaxy|\\gog games\\|_is1\b.*gog\b/i.test(full))return 'GOG'
 if(/epic games launcher/i.test(name))return 'Epic Games'
 if(/^steam$/i.test(name))return 'Steam'
 return ''
}

const memo=new WeakMap<Tree,Hint>()
export function clearHints(t:Tree){memo.delete(t)}
export async function hints(t:Tree){
 const known=memo.get(t);if(known)return known
 const steam=new Set<string>(),epic=new Set<string>(),indie:string[]=[]
 const knownGames:[string,string][]=[],clients:[string,string][]=[]
 const bits=new Map<number,number>()
 const mark=(id:number,mask:number)=>{if(id>=0)bits.set(id,(bits.get(id)||0)|mask)}
 for(let i=0;i<t.length;i++){
  if(!(i&32767))await tick()
  const f=t.flag(i)
  if(f&(F.Deleted|F.Link|F.Cloud|F.Vanished|F.Inaccessible|F.Virtual))continue
  const parent=t.parent(i),name=i?t.name(i):basename(t.name(0))
  if(f&F.Dir){
   if(/^steamapps$/i.test(name))steam.add(dirname(t.path(i)))
   if(/^manifests$/i.test(name)&&/\\EpicGamesLauncher\\Data\\Manifests$/i.test(t.path(i)))epic.add(t.path(i))
   if(/_Data$/i.test(name))mark(parent,1)
   if(/^Binaries$/i.test(name)&&parent>=0&&/^engine$/i.test(t.name(parent)))mark(t.parent(parent),2)
   if(/^REDengine$/i.test(name))mark(parent,4)
   if(/^(bin|x64|win64)$/i.test(name))mark(parent,8)
   if(/^(content|assets|paks|levels|gamedata|redist|audio)$/i.test(name))mark(parent,16)
  }else{
   if(/^RiotClientServices\.exe$/i.test(name))clients.push(['Riot',t.path(parent)])
   if(/^Battle\.net(?: Launcher)?\.exe$/i.test(name))clients.push(['Battle.net',t.path(parent)])
   if(/^GalaxyClient\.exe$/i.test(name))clients.push(['GOG',t.path(parent)])
   if(/^EADesktop\.exe$/i.test(name))clients.push(['EA App',t.path(parent)])
   if(/^UbisoftConnect\.exe$/i.test(name))clients.push(['Ubisoft Connect',t.path(parent)])
   if(/^\.build\.info$/i.test(name))mark(parent,512)
   if(/^\.product\.db$/i.test(name))mark(parent,1024)
   if(/^goggame-\d+\.info$/i.test(name))mark(parent,2048)
   if(/^GameInfo\.txt$/i.test(name)&&parent>0&&/^__Installer$/i.test(t.name(parent)))mark(t.parent(parent),4096)
   if(/^installerdata\.xml$/i.test(name)&&parent>0&&/^__Installer$/i.test(t.name(parent)))mark(t.parent(parent),4096)
   if(/^UnityPlayer\.dll$/i.test(name))mark(parent,32)
   if(/\.exe$/i.test(name)&&!/(?:unins|setup|install|crash|update|helper|launcher|redist|service)/i.test(name)){
    if(t.logical(i)>=1048576)mark(parent,64)
    if(t.logical(i)>=65536)mark(parent,128)
    if(t.logical(i)>=1048576&&parent>0&&/^(bin|x64|win64)$/i.test(t.name(parent)))mark(t.parent(parent),64)
   }
   if(/^(?:steam_api(?:64)?\.dll|Galaxy(?:64)?\.dll|EOSSDK.*\.dll|.*\.pak|.*\.rpf|.*\.uproject)$/i.test(name))mark(parent,16)
   if(/^(?:chrome_.*\.pak|app\.asar|electron\.exe|uninstall\.dat|libcef\.dll)$/i.test(name))mark(parent,256)
  }
 }
 for(const [i,n] of bits){
  const path=t.path(i)
  if(!local(path)||/\\(Windows|WindowsApps|ProgramData|AppData|\$Recycle\.Bin|System Volume Information|node_modules|Steamworks Shared|_CommonRedist|Microsoft|Unreal Engine|Engine|SDK|Unity Hub|Unity Editor)(\\|$)/i.test(path))continue
  if(n&2048)knownGames.push(['GOG',path])
  else if((n&1536)===1536)knownGames.push(['Battle.net',path])
  else if(n&4096)knownGames.push(['EA App',path])
  else if(!(n&256)&&((n&128)&&((n&33)===33||n&2)||(n&64)&&(n&4||(n&24)===24)))indie.push(path)
 }
 const value={clients,knownGames,steam:[...steam],epic:[...epic],indie};memo.set(t,value);return value
}

type Input={knownGames?:[string,string][];registry:string;steam:string[];epic:string[];indie:string[];launchers:[string,string][]}
export async function discover(input:Input){
 const out=new Map<string,Entry>(),libraries=new Set<string>(),clients=new Set<string>()
 const add=(path:string,name:string,launcher:string,kind:Entry['kind'],source:Entry['source'],appId?:string,exclude:string[]=[])=>{
  if(typeof path!=='string'||!path||typeof name!=='string'||!name.trim())return
  path=normalize(path).replace(/\\+$/,'')
  if(!validPath(path)||/^[a-z]:\\(?:program files(?: \(x86\))?|users|windows|programdata|games|steamapps|games\\steamapps)$/i.test(path))return
  const id=key(path),prior=out.get(id)
  if(prior&&!(prior.source==='registry'&&['acf','item','cache'].includes(source)))return
  out.set(id,{path,name:name.trim(),launcher,kind,source,appId,exclude})
 }
 const steam=(p:string,client=false)=>{
  if(!p||typeof p!=='string')return
  const path=normalize(p).replace(/\\+$/,'')
  if(!/^[a-z]:\\/i.test(normalize(p)))return
  libraries.add(path)
  if(client||validPath(join(path,'steam.exe'),true))clients.add(key(path))
 }
 input.steam.forEach(p=>steam(p))
 for(const [name,path] of input.launchers)add(path,name,name,'launcher','cache')
 for(const line of input.registry.split(/\r?\n/)){
  const [branch,sub,name,pub,path]=line.split('\t')
  if(!path)continue
  if(branch==='Valve\\Steam'||/^Steam$/i.test(name)){steam(path,true);continue}
  if(/^Steam App \d+/i.test(sub))continue
  const launcher=identify(branch,sub,name,pub,path);if(!launcher)continue
  const isClient=branch==='Ubisoft\\Launcher'||/^(?:GOG Galaxy|Battle\.net|Blizzard Battle\.net|Riot Client|Ubisoft Connect|Uplay|EA app|EA Desktop|Origin|Epic Games Launcher)(?:\s+[\d.]+)?$/i.test(name||basename(path))
  if(!isClient&&/redist|anticheat|vanguard|webview|support service|updater|SDK|plugin/i.test(name))continue
  add(path,isClient?launcher:name||title(path),launcher,isClient?'launcher':'game','registry',/^\d+$/.test(sub)?sub:undefined)
 }
 for(const path of [...libraries]){
  try{
   const obj=vdf(await text(join(path,'steamapps','libraryfolders.vdf'))).libraryfolders||{}
   for(const [n,val] of Object.entries(obj))if(/^\d+$/.test(n))steam(typeof val==='string'?val:(val as any)?.path)
  }catch{}
 }
 for(const root of libraries){
  const apps=join(root,'steamapps'),common=join(apps,'common')
  if(!validPath(apps))continue
  add(clients.has(key(root))?root:apps,'Steam','Steam','launcher','cache',undefined,[common])
  for(const name of await files(apps)){
   const id=/^appmanifest_(\d+)\.acf$/i.exec(name)?.[1];if(!id)continue
   try{
    const app=vdf(await text(join(apps,name))).appstate
    if(!app?.installdir||!app.name||app.appid&&app.appid!==id||/[\\/:]/.test(app.installdir)||/^\.\.?$/.test(app.installdir))continue
    if(app.stateflags!=null&&!(Number(app.stateflags)&4))continue
    if(/^(228980|250820|1070560)$/.test(id)||/redistributables|dedicated server|steamworks shared/i.test(app.name))continue
    add(join(common,app.installdir),app.name,'Steam','game','acf',id)
   }catch{}
  }
 }
 for(const folder of new Set(input.epic)){
  for(const name of await files(folder))if(/\.item$/i.test(name))try{
   const m=JSON.parse(await text(join(folder,name)))
   if(m.bIsIncompleteInstall||m.bIsDLC||m.bIsApplication===false&&!m.LaunchExecutable||m.MainGameAppName&&m.MainGameAppName!==m.AppName||/^UE_|^UnrealEngine/i.test(m.AppName))continue
   add(m.InstallLocation,m.DisplayName,'Epic Games','game','item',m.AppName)
  }catch{}
 }
 for(const [launcher,path] of input.knownGames||[]){
  if(![...out.values()].some(e=>e.kind==='game'&&(inside(e.path,path)||inside(path,e.path))))add(path,title(path),launcher,'game','folder')
 }
 for(const path of input.indie){
  if([...out.values()].some(e=>e.kind==='game'&&(inside(e.path,path)||inside(path,e.path)))||/\\steamapps\\(?:downloading|shadercache|workshop|temp)\\/i.test(path))continue
  const known=/\\steamapps\\common\\/i.test(path)?'Steam':'Standalone'
  add(path,title(path),known,'game','engine')
 }
 const result=[...out.values()]
 for(const entry of result){
  for(const child of result)if(inside(entry.path,child.path)&&!entry.exclude.some(p=>key(child.path)===key(p)||inside(p,child.path)))entry.exclude.push(child.path)
  entry.exclude=entry.exclude.filter(p=>!entry.exclude.some(q=>key(q)!==key(p)&&inside(q,p)))
 }
 return result
}
export async function catalog(states:State[],refresh=false){
 const e=process.env,pf=e.ProgramFiles||'C:\\Program Files',pf86=e['ProgramFiles(x86)']||'C:\\Program Files (x86)',pd=e.ProgramData||'C:\\ProgramData',la=e.LOCALAPPDATA||''
 const input:Input={registry:'',steam:[join(pf86,'Steam'),join(pf,'Steam')],epic:[join(pd,'Epic','EpicGamesLauncher','Data','Manifests')],indie:[],
 launchers:[['Epic Games',join(pf86,'Epic Games','Launcher')],['Epic Games',join(pf,'Epic Games','Launcher')],['Epic Games',join(la,'EpicGamesLauncher')],['EA App',join(pf,'Electronic Arts','EA Desktop')],['Battle.net',join(pf86,'Battle.net')],['Riot',join(pf.slice(0,3),'Riot Games','Riot Client')],['GOG',join(pf86,'GOG Galaxy')]]}
 try{input.registry=(await promisify(execFile)(join(bin,'Store.exe'),['games'],{encoding:'utf8',windowsHide:true,maxBuffer:6<<20,timeout:12000})).stdout}catch{}
 for(const {t,m} of states){
  if(m.cached||m.aborted)continue
  const h=await hints(t)
  input.launchers.push(...h.clients);(input.knownGames??=[]).push(...h.knownGames)
  input.epic.push(...h.epic);input.steam.push(...h.steam);input.indie.push(...h.indie)
 }
 const entries=await discover(input)
 if(refresh)return entries
 const targets=new Set(entries.flatMap(e=>[e.path,...e.exclude]).map(p=>basename(p).toLowerCase()))
 for(const {t,m} of states){
  if(m.cached||m.aborted||m.partial||m.excluded.length)continue
  const sizes=new Map<string,number>()
  for(let i=0;i<t.length;i++){
   if(!(i&65535))await tick()
   if(!t.dir(i)||t.flag(i)&(F.Link|F.Deleted|F.Inaccessible|F.Cloud|F.Virtual))continue
   if(!i||targets.has(t.name(i).toLowerCase()))sizes.set(key(t.path(i)),t.size(i))
  }
  for(const x of entries){
   const sum=sizes.get(key(x.path))
   if(sum==null)continue
   x.size=Math.max(0,sum-x.exclude.reduce((s,p)=>s+(sizes.get(key(p))||0),0))
   x.partial=m.skipped.some(y=>inside(x.path,y.path)&&!x.exclude.some(d=>inside(d,y.path)))
  }
 }
 return entries
}
