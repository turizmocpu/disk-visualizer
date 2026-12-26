import {phrases} from './phrases'
export const languages=[['ru','Русский'],['en','English'],['es','Español'],['zh-CN','简体中文']] as const
export type Lang=typeof languages[number][0]
let current:Lang='en'
const region={ru:'ru-RU',en:'en-US',es:'es-ES','zh-CN':'zh-CN'}
const numbers=new Map<number,Intl.NumberFormat>()
let dateFormat:Intl.DateTimeFormat|undefined,shortDateFormat:Intl.DateTimeFormat|undefined
export function detectLang(raw:string):Lang{
 const code=(raw||'').trim().toLowerCase().replace(/_/g,'-')
 if(/^ru(-|$)/.test(code))return 'ru'
 if(/^es(-|$)/.test(code))return 'es'
 if(/^zh(-|$)/.test(code)&&!/^zh-hant/.test(code)&&(!/^zh-(tw|hk|mo)(-|$)/.test(code)||code.includes('hans')))return 'zh-CN'
 return 'en'
}
export function setLang(value:Lang){
 if(typeof document!=='undefined')document.documentElement.lang=value
 if(current!==value){current=value;numbers.clear();dateFormat=shortDateFormat=undefined}
}
export const lang=()=>current
export const locale=()=>region[current]
export function num(v:number,d=0){
 if(!numbers.has(d))numbers.set(d,new Intl.NumberFormat(locale(),{maximumFractionDigits:d}))
 return numbers.get(d)!.format(v)
}
export function localDate(v:number,short=false){
 const opts={day:'2-digit',month:'short'} as const
 if(short)return (shortDateFormat??=new Intl.DateTimeFormat(locale(),opts)).format(v)
 return (dateFormat??=new Intl.DateTimeFormat(locale(),{...opts,hour:'2-digit',minute:'2-digit',second:'2-digit'})).format(v)
}
export const byteUnits=()=>current==='ru'?['Б','КБ','МБ','ГБ','ТБ','ПБ']:['B','KB','MB','GB','TB','PB']

// Preserve compatibility with diagnostic messages in snapshots from earlier releases.
const legacy=new Map(Object.entries(phrases).map(([key,row])=>[row[0],key]))
export function tr(source:string):string{
 if(!source)return source
 const value=source.trim(),key=legacy.get(value)??value
 if(!Object.prototype.hasOwnProperty.call(phrases,key))return source
 const result=current==='en'?key:phrases[key][current==='ru'?0:current==='es'?1:2]
 return source.replace(value,()=>result)
}
const prefixes=[...Object.keys(phrases),...legacy.keys()].filter(x=>x.length>14).sort((a,b)=>b.length-a.length)
export function translateMessage(source:string):string{
 if(!source)return source
 const translated=tr(source)
 if(translated!==source)return translated
 const key=prefixes.find(k=>source.startsWith(k)&&/^[\s\d(]/.test(source.slice(k.length)))
 return key?tr(key)+source.slice(key.length):source
}
