const fs=require('fs'),z=require('zlib')
function n32(i){let b=Buffer.alloc(4);b.writeUInt32BE(i);return b}
function chunk(name,b){let v=Buffer.concat([Buffer.from(name),b]);let c=~0;for(const a of v){c^=a;for(let k=0;k<8;k++)c=c&1?(c>>>1)^0xedb88320:c>>>1}return Buffer.concat([n32(b.length),v,n32((~c)>>>0)])}
function png(n){
 const data=Buffer.alloc(n*(4*n+1))
 const blend=(a,b,t)=>a.map((x,i)=>x*(1-t)+b[i]*t)
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
 let sum=[0,0,0],samples=0
 for(let sx=0;sx<4;sx++)for(let sy=0;sy<4;sy++){
 const u=(x+sx/4)*100/n,v=(y+sy/4)*100/n
 const round=(l,t,w,h,r)=>Math.hypot(Math.max(0,Math.abs(u-l-w/2)-w/2+r),Math.max(0,Math.abs(v-t-h/2)-h/2+r))<=r
 let color
 if(round(4,4,92,92,24))color=blend([42,175,255],[21,63,202],(u+v)/186)
 if(round(18,18,31,64,7))color=blend([255,255,255],[160,225,255],v/100)
 if(round(55,18,27,27,7))color=blend([199,255,244],[65,243,197],u/100)
 if(round(55,51,27,31,7))color=blend([79,222,253],[35,171,255],v/100)
 if(color){samples++;sum=sum.map((s,i)=>s+color[i])}
 }
 const p=y*(4*n+1)+1+x*4;for(let k=0;k<3;k++)data[p+k]=Math.round(sum[k]/(samples||1));data[p+3]=Math.round(samples*255/16)
 }
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',Buffer.concat([n32(n),n32(n),Buffer.from([8,6,0,0,0])])),chunk('IDAT',z.deflateSync(data)),chunk('IEND',Buffer.alloc(0))])
}
const sizes=[16,24,32,48,64,128,256],headers=Buffer.alloc(6+sizes.length*16);headers[2]=1;headers[4]=sizes.length
let offset=headers.length
const images=sizes.map((s,i)=>{const b=png(s),p=6+16*i;headers[p]=headers[p+1]=s&255;headers[p+4]=1;headers[p+6]=32;headers.writeUInt32LE(b.length,p+8);headers.writeUInt32LE(offset,p+12);offset+=b.length;return b})
fs.writeFileSync('out/icon.ico',Buffer.concat([headers,...images]))
fs.writeFileSync('out/icon.png',images.at(-1))
