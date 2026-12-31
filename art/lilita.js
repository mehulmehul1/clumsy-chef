// Lilita One by Juan Montoreano. License in art/OFL.md
let font=null
const widths=[17.3, 26.4, 42.3, 76.6, 48.9, 73.4, 61.4, 27.7, 39.6, 38.8, 51.2, 55.4, 28.1, 48.3, 21.1, 52.7, 58.8, 37.4, 48.3, 48.6, 55.0, 48.2, 52.9, 46.0, 52.4, 52.0, 25.5, 25.5, 44.5, 53.4, 41.4, 53.7, 79.8, 60.3, 54.6, 51.6, 56.7, 45.4, 43.4, 57.1, 59.2, 39.5, 42.5, 57.0, 40.0, 83.4, 59.6, 64.0, 52.4, 65.0, 54.3, 48.9, 46.2, 57.8, 60.8, 87.7, 62.8, 56.6, 51.8, 35.4, 54.0, 35.4, 63.2, 58.5, 32.2, 47.6, 47.8, 39.0, 52.0, 44.7, 34.5, 47.5, 46.1, 25.1, 24.9, 48.9, 25.0, 72.5, 50.7, 47.2, 51.1, 47.0, 36.4, 41.4, 33.9, 50.0, 47.9, 69.2, 51.2, 49.4, 41.8, 33.3, 57.8, 33.3, 42.2]
files.bytes("cdn/value.a1b9b42d813a468889b68e099f1e0d8c5a12c76eb3541d32ac546b14acb1a802.webp").then(b=>createImageBitmap(new Blob([b],{type:'image/webp'}))).then(i=>font=i)
const cache=new Map()
export const dark='#501e20',light='#fff9e4',gold='#ffce44',teal='#08635f',red='#c02e37'
export function title(c,t,x,y,s,w,col=dark,shadow=0){
 t=String(t);c.save();if(!font){c.textBaseline='middle';c.textAlign='center';c.font=`900 ${s}px system-ui`;c.fillStyle=col;c.fillText(t,x,y,w);c.restore();return}
 const key=col+':'+t
 let strip=cache.get(key)
 if(!strip){
  const indices=Array.from(t,a=>Math.min(94,Math.max(0,a.charCodeAt(0)-32))),len=indices.reduce((n,i)=>n+widths[i]+1,0)
  const factor=Math.min(1,1950/(len+16)),r=new OffscreenCanvas(Math.ceil((len+16)*factor),Math.ceil(134*factor)),a=r.getContext('2d')
  a.scale(factor,factor);let pos=2
  for(let i of indices){if(i)a.drawImage(font,i%12*120+2,Math.floor(i/12)*142+4,116,134,pos,0,116,134);pos+=widths[i]+1}
  a.globalCompositeOperation='source-in';a.fillStyle=col;a.fillRect(0,0,len+16,134)
  strip={r,len};if(cache.size>180)cache.delete(cache.keys().next().value);cache.set(key,strip)
 }
 const {len,r}=strip,k=s/92,dx=Math.min(k,w/Math.max(1,len));if(shadow){c.shadowColor='#340c21a6';c.shadowOffsetY=shadow}
 c.drawImage(r,x-dx*(len+16)/2,y-64*k,(len+16)*dx,134*k);c.restore()
}
