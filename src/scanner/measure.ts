import type {Entry} from '../main/games'
import {join,parse} from 'node:path'
import {setImmediate as tick,setTimeout as sleep} from 'node:timers/promises'
import {native,stat} from './native'
import {F} from '../shared/tree'

// Metadata only. Drop each directory batch as soon as its sizes have been counted.
export async function measure(entries:Entry[],signal:AbortSignal,emit:(x:Entry)=>void){
 const ids=new Map<string,Set<bigint>>()
 native('begin',2,1,0,0)
 try{
 for(const x of entries){
  signal.throwIfAborted()
  const disk=parse(x.path).root.toLowerCase(),seen=ids.get(disk)||new Set<bigint>();ids.set(disk,seen)
  const excluded=new Set(x.exclude.map(p=>p.toLowerCase()))
  const dirs=[x.path],active=new Map<number,string>()
  let counter=0,total=0
  try{
   if(stat(x.path).attr&1024)throw Error('reparse')
   while(dirs.length||active.size){
    signal.throwIfAborted()
    while(dirs.length&&active.size<6){
     const dir=dirs.pop()!;active.set(++counter,dir);native('push',dir,counter)
    }
    const data=native('poll')
    if(!data.length){await sleep(2);continue}
    for(let i=0;i<data.length;){
     const end=i+4+data.readUInt32LE(i),parent=data.readUInt32LE(i+4),code=data.readUInt32LE(i+8),p=active.get(parent)!
     i+=12
     if(code!==0xffffffff){active.delete(parent);if(code)x.partial=true;continue}
     while(i<end){
      const n=data.readUInt16LE(i),flag=data.readUInt16LE(i+2),id=data.readBigUInt64LE(i+8)
      if(!(flag&(F.Link|F.Cloud))&&(!id||!seen.has(id))){
       if(flag&F.Dir){
        const path=join(p,data.toString('utf16le',i+40,i+40+n))
        if(!excluded.has(path.toLowerCase())){dirs.push(path);if(id)seen.add(id)}
       }else{if(id)seen.add(id);total+=Number(data.readBigUInt64LE(i+24))}
      }else if(flag&F.Cloud)x.partial=true
      i+=40+n
     }
    }
    await tick()
   }
   x.size=total
  }catch{signal.throwIfAborted();x.partial=true}
  emit(x)
 }
 }finally{native('end')}
}
