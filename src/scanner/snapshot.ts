import {spawn} from 'child_process'
import {join} from 'path'
import {deflate,inflate} from 'zlib'
import {promisify} from 'util'
import {arrays,B,block,Report,Tree,Summary} from '../shared/tree'
import {bin} from './native'
const zip=promisify(deflate),unzip=promisify(inflate)
function frame(b:Buffer){const h=Buffer.alloc(4);h.writeUInt32LE(b.length);return [h,b]}
export function pack(t:Tree){
 // MessagePack array32 of arrays: UTF-16LE name table followed by little-endian typed columns (bin32).
 const head=Buffer.alloc(5);head[0]=0xdd;head.writeUInt32BE(t.blocks.length,1);const chunks=[head]
 for(const b of t.blocks){
 chunks.push(Buffer.from([0x90+arrays.length+1]))
 for(const item of [Buffer.from(b.names.join('\0'),'utf16le'),...arrays.map(k=>Buffer.from(b[k].buffer,0,b.count*b[k].BYTES_PER_ELEMENT))]){
 const h=Buffer.alloc(5);h[0]=0xc6;h.writeUInt32BE(item.length,1);chunks.push(h,item)
 }}
 return Buffer.concat(chunks)
}
export function unpack(buf:Buffer,dict:string[]){
 const t=new Tree(),n=buf.readUInt32BE(1);let i=5
 if(buf[0]!==0xdd||n>100000)throw Error("Invalid snapshot")
 function read(){if(buf[i++]!==0xc6)throw Error("Corrupt snapshot")
 const len=buf.readUInt32BE(i);i+=4;const bytes=buf.subarray(i,i+len);if(bytes.length!==len)throw Error("Truncated snapshot")
 i+=len;return bytes}
 for(let j=0;j<n;j++){
 if(buf[i++]!==0x90+arrays.length+1)throw Error("Cache outdated. Rescan required")
 const names=read().toString('utf16le').split('\0')
 if(names.length>B||j<n-1&&names.length!==B)throw Error("Corrupt block")
 const b=block(j*B,names.length);b.names=names;b.count=names.length
 for(const a of arrays){const col=read();if(b[a].byteLength!==col.length)throw Error("Invalid column")
 new Uint8Array(b[a].buffer).set(col)}
 t.ingest(b)
 }
 t.dict=dict
 for(let j=0;j<t.length;j++)if(j===0?t.parent(0)!==-1:t.parent(j)>=j||t.parent(j)<0||/[\\/:]/.test(t.name(j))||/^\.\.?$/.test(t.name(j)))throw Error("Invalid path in snapshot")
 return t
}
export class Store{
 constructor(public db:string){}
 private command(cmd:string,args:string[]=[],stdin:Buffer[]=[]){
 return new Promise<Buffer>((resolve,reject)=>{
 const c=spawn(join(bin,'Store.exe'),[cmd,this.db,...args],{windowsHide:true})
 const data:Buffer[]=[],error:Buffer[]=[]
 c.on('error',reject);c.stdout.on('data',b=>data.push(b));c.stderr.on('data',b=>error.push(b))
 c.on('close',n=>n?reject(Error(Buffer.concat(error).toString()||"SQLite error")):resolve(Buffer.concat(data)))
 c.stdin.on('error',()=>{});for(const b of stdin)c.stdin.write(b);c.stdin.end()
 })
 }
 async list():Promise<Summary[]>{const s=await this.command('list');return s.toString().trim().split(/\r?\n/).filter(Boolean).map(str=>JSON.parse(str))}
 async clear(){await this.command('clear')}
 async load(id:string,serial:string){
 const data=await this.command('load',[id,serial]);if(!data.length)throw Error("Snapshot unavailable or outdated")
 const n=data.readUInt32LE(0)
 const m:Report=JSON.parse(data.toString('utf8',4,4+n))
 if(m.volume.serial!==serial)throw Error("Volume changed")
 const t=unpack(await unzip(data.subarray(4+n),{maxOutputLength:1024*1024*1024}),m.extDictionary)
 if(t.name(0)!==m.rootPath)throw Error("Invalid snapshot root")
 return {m,t}
 }
 async save(t:Tree,m:Report){
 if(!m.volume.serial||m.aborted||m.partial)return
 const blob=await zip(pack(t),{level:1})
 if(blob.length>200*1024*1024)throw Error("Snapshot exceeds 200 MB and was not saved.")
 await this.command('save',[m.scanId,m.volume.serial,m.rootPath,String(m.scannedAt),m.journal||'',m.next||''],
 [Buffer.from(JSON.stringify(m)),Buffer.from(JSON.stringify(t.summary(m))),blob].flatMap(frame))
 }
}
