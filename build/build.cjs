const esbuild=require('esbuild'),path=require('path'),fs=require('fs'),cp=require('child_process')
const run=(exe,args)=>cp.execFileSync(exe,args,{stdio:'inherit'})
fs.mkdirSync('out',{recursive:true})
fs.mkdirSync('dist',{recursive:true})
if(!process.argv.includes('--js'))require('./icon.cjs')
const bundle=(opts,name)=>{const result=esbuild.buildSync({...opts,metafile:true});fs.writeFileSync('dist/'+name+'-inputs.json',JSON.stringify(result.metafile.inputs))}
const base={bundle:true,minify:true,platform:'node',target:'node20',external:['electron','./disk.node'],logLevel:'warning',nodePaths:process.env.NODE_PATH?[process.env.NODE_PATH]:[],define:{'process.env.NODE_ENV':'"production"'}}
for(const [src,dest] of [['src/main/index.ts','main'],['src/scanner/worker.ts','worker'],['src/preload/index.ts','preload'],['tests/test.ts','test'],['bench/bench.ts','bench']]){
 if(fs.existsSync(src))bundle({...base,entryPoints:[src],outfile:'out/'+dest+'.js'},dest)
}
if(fs.existsSync('src/renderer/index.tsx')){
 bundle({...base,platform:'browser',target:'chrome130',jsx:'automatic',minify:true,entryPoints:['src/renderer/index.tsx'],outfile:'out/ui.js'},'ui')
 fs.copyFileSync('src/renderer/index.html','out/index.html')
}
if(!process.argv.includes('--js')){
 const flags=['--edition=2021','-O','-C','strip=symbols']
 if(process.env.DV_RUST_HOME){
 const rust=path.resolve(process.env.DV_RUST_HOME)
 process.env.PATH=rust+'/bin;'+rust+'/lib/rustlib/x86_64-pc-windows-gnu/bin;'+process.env.PATH
 flags.push('-C','linker=rust-lld.exe','-C','linker-flavor=ld.lld','-C','link-self-contained=yes')
 }
 run('rustc',[...flags,'--crate-type','cdylib','native/lib.rs','-o','out/disk.node'])
 if(fs.existsSync('helper/reader.rs'))run('rustc',[...flags,'helper/reader.rs','-o','out/VolumeReader.exe'])
 run(process.env.WINDIR+'\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',['/nologo','/optimize+','/codepage:65001','/platform:x64','/out:'+path.resolve('out/Store.exe'),path.resolve('helper/Store.cs')])
}
