// Electron integration test. Clicks only the two disposable .bin fixtures in a new temporary directory.
const {app,dialog,BrowserWindow,ipcMain}=require('electron'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const work=path.resolve('.work')
fs.mkdirSync(work,{recursive:true})
const profile=fs.mkdtempSync(path.join(work,'ui35-')),root=path.join(profile,'Library')
const logFile=path.join(work,'ui35.log')
fs.writeFileSync(logFile,'')
const log=(...s)=>fs.appendFileSync(logFile,s.join(' ')+'\n')
const put=(name,data)=>{const file=path.join(root,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data,{flag:'wx'})}
put('first.bin',Buffer.alloc(40960,66));put('second.bin',Buffer.alloc(40960,66))
put('Steam/steam.exe','test')
for(const [id,title,mb] of [[271590,'Grand Theft Auto V',26],[730,'Counter-Strike 2',13],[620,'Portal 2',6]]){
 put('Steam/steamapps/appmanifest_'+id+'.acf','"AppState" { "name" "'+title+'" "installdir" "demo'+id+'" "appid" "'+id+'" }')
 put('Steam/steamapps/common/demo'+id+'/test.bin',Buffer.alloc(mb*1048576,23))
}
put('Steam/steamapps/shadercache/123/data',Buffer.alloc(3*1048576,10))
put('Orbital/Orbital.exe',Buffer.alloc(400000,5));put('Orbital/UnityPlayer.dll',Buffer.alloc(80000,5))
put('Orbital/Orbital_Data/level',Buffer.alloc(9*1048576,5))
put('Epic/EpicGamesLauncher/Data/Manifests/test.item',JSON.stringify({InstallLocation:path.join(root,'Horizon'),DisplayName:'Horizon',AppName:'test-007'}))
put('Horizon/data',Buffer.alloc(17*1048576,10))
app.setPath('appData',profile);app.setPath('userData',profile);app.disableHardwareAcceleration()
app.getPreferredSystemLanguages=()=>['fr-FR','ru-RU']
let scans=0,confirmations=0
const handle=ipcMain.handle.bind(ipcMain)
ipcMain.handle=(channel,callback)=>handle(channel,async(...args)=>{
 if(channel==='scan:start'){assert.equal(args[1],root);scans++}
 if(channel==='init'){const res=await callback(...args);res.drives=res.drives.map(d=>({...d,label:''}));return res}
 if(channel==='games')return (await callback(...args)).filter(x=>x.path.startsWith(root+path.sep))
 return callback(...args)
})
dialog.showOpenDialog=async()=>({canceled:false,filePaths:[root]})
dialog.showMessageBox=async(_,opts)=>{
 const file=opts.detail.split('\n')[0]
 assert([path.join(root,'first.bin'),path.join(root,'second.bin')].includes(file))
 assert.equal(opts.message,'Delete this item permanently?')
 confirmations++;return {response:0}
}
BrowserWindow.prototype.show=function(){this.setOpacity(0);this.showInactive()}
const wait=n=>new Promise(r=>setTimeout(r,n))
async function test(w){
 const wc=w.webContents,js=code=>wc.executeJavaScript(code)
 const ready=async code=>{for(let n=0;n<170;n++){if(await js('!!('+code+')'))return;await wait(60)}throw Error('Timeout '+code)}
 const click=(selector,k=0)=>js("document.querySelectorAll("+JSON.stringify(selector)+")["+k+"].click()")
 const select=(query,value)=>js("(()=>{let el=document.querySelector("+JSON.stringify(query)+"); el.value="+JSON.stringify(value)+";el.dispatchEvent(new Event('change',{bubbles:true}))})()")
 const shot=async(name,sel)=>{
  await wait(450);wc.invalidate();await wc.capturePage();await wait(100)
  const rect=await js("(()=>{let {x,y,width,height}=document.querySelector("+JSON.stringify(sel)+").getBoundingClientRect();return {x:Math.ceil(x),y:Math.ceil(y),width:Math.floor(width),height:Math.floor(height)}})()")
  fs.writeFileSync(path.join(work,name+'.png'),(await wc.capturePage(rect)).toPNG())
 }
 await ready("document.querySelector('.language-card')")
 assert.equal(await js("document.querySelector('.choices .active').innerText"),'English')
 await shot('language35','.language-card')
 for(const [index,code] of ['ru','es','zh-CN','en'].entries()){
  await click('.choices button',[0,2,3,1][index]);await ready("document.documentElement.lang==="+JSON.stringify(code))
 }
 await click('.language-start .primary');await ready("document.querySelector('.welcome')")
 await click('.welcome input');await click('.welcome .btn',1)
 await ready("document.querySelector('.status')")
 await click('.nav',1);await ready("document.querySelector('.duplicates')")
 await click('.duplicates');await ready("document.querySelector('.dialog .primary')")
 await click('.dialog .primary');await ready("document.querySelectorAll('.result').length===2")
 await click('.dialog .iconbtn')
 for(const file of ['first.bin','second.bin']){
  await js("Array.from(document.querySelectorAll('.entry')).find(n=>n.innerText.includes("+JSON.stringify(file)+")).querySelector('button').click()")
  await ready("document.querySelector('.context .danger')")
  await click('.context .danger')
  await ready("!document.querySelector('.dialog')&&!document.querySelector('.listing').innerText.includes("+JSON.stringify(file)+")")
  assert(!fs.existsSync(path.join(root,file)));assert.equal(scans,1)
  assert.equal(await js("document.querySelectorAll('.progress').length"),0)
 }
 assert.equal(confirmations,2)
 log('PASS unsupported system language -> English, four choices, global duplicate results and two UI deletions without rescan')
 await click('.nav',2);await ready("document.querySelector('.gbody')?.innerText.includes('Grand Theft Auto V')")
 await ready("document.querySelectorAll('.game-row').length>=6")
 await js("document.querySelector('.toast')?.click()");await shot('games35','main')
 await click('.game-row .iconbtn');await ready("document.querySelector('.game-menu')?.innerText.includes('steamapps')")
 await click('.games .veil')
 await click('.game-chart .segment button',1)
 await ready("document.querySelector('.donut')")
 await select('.game-chart select','launcher');await shot('ring35','main')
 await click('.game-chart .segment button',2);await ready("document.querySelector('.stacked')")
 await select('.gfilters select','launcher');await ready("document.querySelectorAll('.game-row').length===1")
 await select('.gfilters select','')
 await click('aside>.nav:last-child')
 await ready("document.querySelector('.language-select')")
 assert((await js("document.querySelector('.foot').innerText")).includes('3.5.0'))
 w.setSize(960,650)
 for(const code of ['ru','zh-CN','es','en']){
  await select('.language-select',code);await ready("document.documentElement.lang==="+JSON.stringify(code))
  await click('.nav',2)
  await ready("document.querySelector('.game-row')")
  const overflow=await js("Array.from(document.querySelectorAll('.games .line,.games>.game-chart,.games,.nav')).filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>x.className)")
  log('language',code,'overflow',JSON.stringify(overflow))
  if(code==='es'||code==='zh-CN')await shot('games35-'+code,'main')
  if(code!=='ru')assert(!await js("/\\p{Script=Cyrillic}/u.test(document.querySelector('main').innerText.replace(document.querySelector('option[value=ru]')?.textContent||'',''))"))
  await click('aside>.nav:last-child')
  await ready("document.querySelector('.settings')")
  if(code!=='ru')assert(!await js("/\\p{Script=Cyrillic}/u.test(document.querySelector('main').innerText.replace(document.querySelector('option[value=ru]')?.textContent||'',''))"))
 }
 log('PASS games, path menu, filters, bars/donut/stack, settings and live language changes')
 await select('.language-select','es')
 await ready("document.documentElement.lang==='es'")
 await js("location.reload();true")
 await wait(850)
 await ready("document.querySelector('aside')&&document.documentElement.lang==='es'")
 assert(!await js("!!document.querySelector('.language-start')"))
 log('PASS language persisted after reload')
}
app.on('browser-window-created',(_,w)=>{
 const wc=w.webContents;wc.setBackgroundThrottling(false)
 wc.on('console-message',(_,level,message)=>{if(level>1)log(message.slice(0,200))})
 wc.once('did-finish-load',()=>test(w).then(()=>{log('UI 3.5 PASS');app.exit(0)}).catch(async e=>{log(e.stack);try{log(await wc.executeJavaScript('document.querySelector("main")?.innerText.slice(0,500)'))}catch{}app.exit(1)}))
})
setTimeout(()=>{log('timeout');app.exit(2)},55000)
require(path.resolve(process.env.TEST_MAIN||'out/main.js'))
