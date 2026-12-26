const fs=require('fs'),path=require('path'),cp=require('child_process'),asar=require('@electron/asar')
const electron=process.env.DV_ELECTRON||path.resolve('node_modules/electron/dist')
const dst=path.resolve('dist/win-unpacked'),res=path.join(dst,'resources'),staging=fs.mkdtempSync(path.resolve('dist','stage-'))
const exe=path.join(dst,'Disk Visualizer.exe')
const copy=(a,b)=>fs.copyFileSync(a,b)
async function pack(){
 if(fs.existsSync(dst)){
 if(fs.lstatSync(dst).isSymbolicLink())throw Error('Invalid dist directory')
 }
 for(const dir of [res,path.join(dst,'locales'),path.join(staging,'out')])fs.mkdirSync(dir,{recursive:true})
 const allowed=['electron.exe','chrome_100_percent.pak','chrome_200_percent.pak','d3dcompiler_47.dll','ffmpeg.dll','icudtl.dat','libEGL.dll','libGLESv2.dll','LICENSE','LICENSES.chromium.html','resources.pak','snapshot_blob.bin','v8_context_snapshot.bin','vk_swiftshader_icd.json','vk_swiftshader.dll','vulkan-1.dll']
 for(const n of allowed)copy(path.join(electron,n),n==='electron.exe'?exe:path.join(dst,n==='LICENSE'?'LICENSE.electron.txt':n))
 for(const name of ['ru.pak','en-US.pak','es.pak','es-419.pak','zh-CN.pak'])copy(path.join(electron,'locales',name),path.join(dst,'locales',name))
 const R=require('resedit')
 const pe=R.NtExecutable.from(fs.readFileSync(exe),{ignoreCert:true})
 const resource=R.NtExecutableResource.from(pe)
 const icons=R.Data.IconFile.from(fs.readFileSync('out/icon.ico'))
 R.Resource.IconGroupEntry.replaceIconsForResource(resource.entries,1,1033,icons.icons.map(i=>i.data))
 const ver=R.Resource.VersionInfo.fromEntries(resource.entries)[0]
 const numbers=require('../package.json').version.split('.').map(Number)
 ver.setFileVersion(...numbers,0,1033);ver.setProductVersion(...numbers,0,1033)
 ver.setStringValues({lang:1033,codepage:1200},{FileDescription:'Disk Visualizer',ProductName:'Disk Visualizer',CompanyName:'Disk Visualizer Contributors',LegalCopyright:'Copyright 2026 Disk Visualizer Contributors',OriginalFilename:'Disk Visualizer.exe',InternalName:'Disk Visualizer'})
 ver.outputToResourceEntries(resource.entries);resource.outputResource(pe)
 fs.writeFileSync(exe,Buffer.from(pe.generate()))
 for(const name of ['disk.node','Store.exe','VolumeReader.exe','icon.png'])copy(path.join('out',name),path.join(res,name))
 for(const name of ['main.js','worker.js','preload.js','ui.js','ui.css','index.html','icon.png'])copy(path.join('out',name),path.join(staging,'out',name))
 const {name,productName,version,main,license,author}=require('../package.json')
 fs.writeFileSync(path.join(staging,'package.json'),JSON.stringify({name,productName,version,main,license,author}))
 copy('LICENSE',path.join(dst,'LICENSE.txt'))
 const licenses=new Set(['react','react-dom','scheduler','lucide-react','picomatch'])
 for(const meta of ['main','ui','worker']){
 for(const pkg of Object.keys(JSON.parse(fs.readFileSync('dist/'+meta+'-inputs.json')))){
 const name=pkg.split('node_modules/').at(-1).match(/^(@[^/]+\/)?[^/]+/)[0]
 if(pkg.includes('node_modules/'))licenses.add(name)
 }}
 let text=''
 for(const module of licenses){
 try{
 const base=path.dirname(require.resolve(module+'/package.json'))
 const file=fs.readdirSync(base).find(n=>/^licen[cs]e(?:\.md|\.txt)?$/i.test(n))
 if(file)text+=module+'\n'+fs.readFileSync(path.join(base,file),'utf8')+'\n\n'
 }catch{}
 }
 fs.writeFileSync(path.join(dst,'ThirdPartyNotices.txt'),text)
 await asar.createPackage(staging,path.join(res,'app.asar'))
 const files=fs.readdirSync(dst,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>path.relative(dst,path.join(f.parentPath,f.name)))
 if(files.some(f=>!/^[-\w .\\]+$/.test(f)))throw Error('Invalid distribution manifest')
 fs.writeFileSync('dist/remove.nsh',files.map(f=>'Delete "$INSTDIR\\'+f+'"').join('\r\n')+'\r\n')
 console.log('Packed',files.length,'files')
}
pack().catch(e=>{console.error(e);process.exitCode=1})
