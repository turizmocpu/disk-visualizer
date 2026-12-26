import {run} from '../src/scanner/orchestrator'
import {resolve} from 'path'
import {randomUUID} from 'crypto'
import {mkdirSync,writeFileSync,mkdtempSync} from 'fs'
export function generate(dir:string,n:number){
 const root=mkdtempSync(resolve(dir,'dv-bench-')),payload=Buffer.alloc(4096,65)
 for(let i=0;i<n;i++){
 const p=resolve(root,'files-'+Math.floor(i/1000));if(!(i%1000))mkdirSync(p)
 writeFileSync(resolve(p,'data-'+i+'.bin'),payload,{flag:'wx'})
 }
 return root
}
export async function benchmark(args:string[],log=console.log){
 const f=args.indexOf('--files'),s=args.indexOf('--bench')
 let root=resolve(args[s+1]);if(f>=0){const n=Number(args[f+1]);if(!Number.isInteger(n)||n<=0||n>1000000)throw Error("Invalid file count");root=generate(root,n)}
 const ctl=new AbortController()
 let peak=process.memoryUsage().rss;const check=()=>peak=Math.max(peak,process.memoryUsage().rss)
 const {m}=await run({root,id:randomUUID(),opts:{exact:args.includes('--exact'),background:false,useMft:args.includes('--mft'),save:false,paths:[],masks:[],forceWalk:args.includes('--walk')},signal:ctl.signal,send:check})
 check()
 const result={root,files:m.files,dirs:m.dirs,durationMs:m.durationMs,filesPerSecond:Math.round(m.files/Math.max(m.durationMs,1)*1000),rssMiB:Math.ceil(peak/1048576),errors:m.errors.length,skipped:m.skipped.length,allocated:m.totalAllocated,logical:m.totalLogical,strategy:m.strategy,fallback:m.fallbackChain,checks:m.invariantChecks}
 log(JSON.stringify(result,null,args.includes('--json')?0:2))
 return result
}
if(require.main===module&&process.argv.includes('--bench'))benchmark(process.argv).catch(e=>{console.error(e);process.exitCode=1})
