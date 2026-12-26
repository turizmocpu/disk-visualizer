import {strict as assert} from 'node:assert'
import {join,resolve,dirname,basename} from 'node:path'
import {promises as fs} from 'node:fs'
import {detectLang,languages,setLang,tr} from '../src/shared/lang'
import {phrases} from '../src/shared/phrases'
import {format,F,Tree,compact} from '../src/shared/tree'
import {State,inspect,removeChecked} from '../src/main/safety'
import {ActionTree,updateTree,subtree,locate} from '../src/main/live'
import {allDuplicates,related} from '../src/main/duplicates'
import {discover,hints,vdf,identify,Entry} from '../src/main/games'
import {measure} from '../src/scanner/measure'
import {run} from '../src/scanner/orchestrator'
import {aggregate} from '../src/scanner/aggregate'

export async function featureTests(scratch:string){
 for(const [input,expected] of Object.entries({'de-DE':'en','fr':'en','ru-UA':'ru',ru:'ru','es-419':'es','es_MX':'es','zh-Hans-CN':'zh-CN','zh-SG':'zh-CN','zh-TW':'en','zh-Hant-HK':'en','en-GB':'en','':'en'}))assert.equal(detectLang(input),expected)
 for(const [lang] of languages){
  setLang(lang)
  for(const key of Object.keys(phrases)){
   const value=tr(key);assert(value?.trim())
   if(lang!=='ru')assert(!/\p{Script=Cyrillic}/u.test(value),key)
  }
  assert(format(123456).includes(lang==='ru'?'\u041a\u0411':'KB'))
 }
 setLang('ru')
 console.log('PASS locale selection and fallback,',Object.keys(phrases).length,'strings in 4 languages')
 const signal=new AbortController().signal
 const scan=async(root:string,walk=false)=>{
  const {t,m}=await run({root,id:basename(root),signal,opts:{exact:false,background:false,save:false,paths:[],masks:[],useMft:false,forceWalk:walk},send:()=>{}})
  const copy=new ActionTree()
  for(const b of t.blocks)copy.ingest(structuredClone(compact(b)))
  return {t:copy,m}
 }
 const put=async(p:string,data:Buffer|string=Buffer.alloc(4096,7))=>{await fs.mkdir(dirname(p),{recursive:true});await fs.writeFile(p,data)}
 const dup=join(scratch,'duplicates'),src=join(dup,'first.bin'),equal=join(dup,'sub','renamed.dat')
 const payload=Buffer.alloc(512*1024,44)
 await put(src,payload);await put(equal,payload)
 const other=Buffer.from(payload);other[128000]=9
 await put(join(dup,'mismatch.bin'),other)
 await put(join(dup,'same-size.bin'),Buffer.alloc(payload.length,1))
 await put(join(dup,'empty.bin'),'')
 const s=await scan(dup),i=locate(s.t,src)
 assert.equal(s.t.path(i),src)
 const sub=await scan(join(dup,'sub'))
 const found=await related(s,i,[s,sub],true,signal)
 assert.deepEqual(found.rows.map(x=>x.path),[equal])
 const global=await allDuplicates([s,sub],signal,()=>{})
 assert.deepEqual(global.rows.map(r=>r.path).sort(),[equal,src].sort())
 const walk=await scan(dup,true)
 assert.equal((await related(walk,locate(walk.t,src),[walk],true,signal)).rows.length,1)
 const abort=new AbortController();abort.abort()
 await assert.rejects(related(s,i,[s],true,abort.signal))
 console.log('PASS full-content SHA-256, renamed file, overlapping scans, same head/tail but different middle, walk, cancellation')
 const folders=join(scratch,'folder-compare')
 for(const d of ['a','b'])await put(join(folders,d,'demo.txt'),'same content')
 const pair=await scan(folders)
 const left=locate(pair.t,join(folders,'a')),right=locate(pair.t,join(folders,'b'))
 pair.t.at(right).mtimes[right&8191]-=10
 assert.equal((await related(pair,left,[pair],true,signal)).rows.length,1)
 await fs.rename(join(folders,'b','demo.txt'),join(folders,'b','changed.txt'))
 assert.equal((await related(pair,left,[pair],true,signal)).rows.length,0)
 console.log('PASS directory timestamp drift and changed folder contents')
 const fakeApp=join(scratch,'not-my-app')
 async function erase(j:number){
  const plan=await inspect(s,j,fakeApp)
  const result=await removeChecked(s,j,fakeApp,true,async()=>{},plan)
  assert(result.ok);return updateTree(s,result.deleted)
 }
 const prev=s.m.totalAllocated
 await erase(locate(s.t,equal))
 assert.equal(s.m.totalAllocated,prev-payload.length)
 assert.equal(s.t.size(locate(s.t,join(dup,'sub'))),0)
 assert.equal((await related(s,i,[s],true,signal)).rows.length,0)
 await erase(locate(s.t,join(dup,'sub')))
 await erase(i)
 const reference=await scan(dup)
 assert.equal(s.m.totalAllocated,reference.m.totalAllocated);assert.equal(s.m.totalLogical,reference.m.totalLogical)
 assert.equal(s.m.files,reference.m.files);assert.equal(s.m.dirs,0);assert(!s.m.cached)
 const test=new Tree()
 test.add(-1,dup,F.Dir)
 const one=test.add(0,'sub',F.Dir)
 test.add(one,'a.bin',0,12n,100,4096);test.add(0,'z.bin',0,12n,100,4096)
 const sim:State={m:structuredClone(s.m),t:test};aggregate(test,sim.m,false)
 updateTree(sim,subtree(test,one))
 assert.equal(sim.m.totalAllocated,4096);assert.equal(test.owner(3),-1);assert.equal(test.size(3),4096);assert.equal(sim.m.totalLogical,100)
 console.log('PASS repeated deletion, parent times, totals vs clean scan, folder trash model, hard link ownership')
 const lib=join(scratch,'library'),steam=join(lib,'Steam'),drive=join(lib,'第二个库')
 await put(join(steam,'steam.exe'));await put(join(steam,'appcache','cache'))
 await put(join(steam,'steamapps','libraryfolders.vdf'),'"libraryfolders" { // test\n "1" { "path" "'+drive.replaceAll('\\','\\\\')+'" "apps" {"123" "0"} } }')
 assert.equal(vdf('"LibraryFolders" { "0" "D:\\\\Steam" }').libraryfolders[0],'D:\\Steam')
 for(const [root,id,name] of [[steam,'271590','Grand Theft Auto V'],[drive,'123','游戏']] as const){
  await put(join(root,'steamapps','appmanifest_'+id+'.acf'),'"AppState" { "name" "'+name+'" "appid" "'+id+'" "installdir" "MyGame" "StateFlags" "4" }')
  await put(join(root,'steamapps','common','MyGame','Game.exe'),Buffer.alloc(8192))
  await put(join(root,'steamapps','shadercache',id,'cache.bin'))
  await put(join(root,'steamapps','downloading','temp.bin'))
 }
 await put(join(steam,'steamapps','appmanifest_5.acf'),'"AppState" { "name" "Bad" "installdir" ".." }')
 const epic=join(lib,'Epic','EpicGamesLauncher','Data','Manifests'),epicgame=join(lib,'EpicGame')
 await put(join(epic,'sample.item'),'\ufeff'+JSON.stringify({DisplayName:'Sample',AppName:'demo',InstallLocation:epicgame}))
 await put(join(epic,'broken.item'),'{')
 await put(join(epic,'incomplete.item'),JSON.stringify({DisplayName:'Partial',InstallLocation:lib,bIsIncompleteInstall:true}))
 await put(join(epicgame,'Play.exe'));await put(join(lib,'GOG','Play.exe'))
 const unity=join(lib,'Indie')
 await put(join(unity,'Run.exe'),Buffer.alloc(200000));await put(join(unity,'UnityPlayer.dll'))
 await put(join(unity,'Run_Data','level'))
 const ue=join(lib,'Adventure')
 await put(join(ue,'Play.exe'),Buffer.alloc(1048576));await put(join(ue,'Engine','Binaries','exe'))
 await put(join(lib,'Editor','edit.exe'),Buffer.alloc(1500000));await put(join(lib,'Editor','x64','x'))
 const g=await scan(lib),e=await hints(g.t)
 assert(e.indie.includes(unity)&&e.indie.includes(ue)&&e.indie.length===2);assert(e.epic.includes(epic))
 const registry=['GOG.com\\Games','777','Test','GOG',join(lib,'GOG')].join('\t')
 const items=await discover({registry,steam:[steam],epic:e.epic,indie:e.indie,launchers:[]})
 assert.equal(items.filter(x=>x.kind==='game').length,6)
 assert(items.some(x=>x.name==='Grand Theft Auto V'&&x.appId==='271590'))
 assert(items.some(x=>x.name==='游戏'));assert(items.some(x=>x.name==='Sample'));assert(items.some(x=>x.appId==='777'))
 for(const [a,b] of [['Riot Games','Riot'],['Blizzard Entertainment','Battle.net'],['Ubisoft\\Launcher\\Installs','Ubisoft Connect'],['Electronic Arts','EA App'],['GOG.com\\Games','GOG']])assert.equal(identify(a,'','','',''),b)
 const measured:Entry[]=[]
 await measure(items,signal,x=>measured.push(x))
 assert.equal(measured.length,items.length)
 const client=measured.find(x=>x.path===steam)!
 const expected=g.t.size(locate(g.t,steam))-g.t.size(locate(g.t,join(steam,'steamapps','common')))
 assert.equal(client.size,expected);assert(expected>0);assert.equal(measured.find(x=>x.appId==='123')?.size,8192)
 assert.equal(measured.find(x=>x.name==='Sample')?.size,4096)
 console.log('PASS Steam multiple libraries, VDF, ACF, cache separation, Epic item, registry, Unreal, Unity, false positive rejection')
}
