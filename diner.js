import {flourish} from './arrival.js'
import {CHEF_HATS,getTotalCareerStars,getDailySeedKey,getUnlockedHats} from './bistro/games/ClumsyChefLevels.js'
let art=null,pieces=null
async function img(file){const bytes=await files.bytes(file);return bytes?createImageBitmap(new Blob([bytes],{type:'image/webp'})):null}
img('cdn/value.97050b03206eef2ec437d95ca5267c10c3675f94733ca4d553abaeda20ea08eb.webp').then(b=>art=b)
img('cdn/value.351baaa253423c4cf9711aaf970f7687ae49e590e3eaa75ae07a354b9fbccfa8.webp').then(b=>pieces=b)
const cocoa='#461c19',ink='#311520',milk='#fff5d4',honey='#ffcc43',mint='#69ffce',rim='#ffc36e'
function grad(ctx,y,h,a,b){let z=ctx.createLinearGradient(0,y,0,y+h);z.addColorStop(0,a);z.addColorStop(1,b);return z}
function rect(c,x,y,w,h,r,fill,stroke,line=2){c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke()}}
function label(c,t,x,y,size,col,width,stroke=false,align='center'){
 c.save();c.textBaseline='middle';c.textAlign=align;c.font=`900 ${size}px "Arial Rounded MT Bold", "Arial Black", system-ui, sans-serif`;c.lineJoin='round';if(stroke){c.lineWidth=size*.19;c.strokeStyle=stroke;c.strokeText(t,x,y+size*.06,width);c.strokeText(t,x,y,width)}c.fillStyle=col;c.fillText(t,x,y,width);c.restore()
}
function hero(c,i,x,y,w){if(!pieces)return;let a=[0,290,586,851,1152];let h=a[i+1]-a[i];c.drawImage(pieces,a[i],20,h,324,x-w/2,y-w*.56,w,1.12*w)}
export function homeLayout(){const ratio=canvas.width/canvas.height;let tall=ratio<1.05,w=tall?1000:1920,h=tall?Math.max(1270,Math.min(2040,1000/ratio)):1080
 let cards=tall?[0,1,2,3].map(i=>[42+i%2*466,h*.492+Math.floor(i/2)*h*.142,448,h*.122]):[[96,675,460,182],[584,675,390,182],[1002,675,390,182],[1420,675,390,182]]
 let pills=tall?[0,1,2,3].map(i=>[54+i%2*460,h*.788+Math.floor(i/2)*h*.085,430,h*.069]):[0,1,2,3].map(i=>[124+i*426,908,390,83]);return {tall,w,h,cards,pills}}
function hit(p,r){return p.x>=r[0]-6&&p.x<r[0]+r[2]+6&&p.y>=r[1]-5&&p.y<r[1]+r[3]+12}
export function homePress(p){let l=homeLayout();return [...l.cards,...l.pills].findIndex(r=>hit(p,r))}
export function home(g,c){let {w,h,tall,cards,pills}=homeLayout();let t=g.elapsed,p=g.services.input.pointer,cy=tall?h*.242:333,sz=tall?Math.min(703,h*.41):568
 c.save();c.scale(1920/w,1080/h);let sh=c.createRadialGradient(w/2,cy,45,w/2,cy,w*.71);sh.addColorStop(0,'#3e0f034d');sh.addColorStop(.52,'#27111e9e');sh.addColorStop(1,'#1e0815ed');c.fillStyle=sh;c.fillRect(0,0,w,h);c.fillStyle=grad(c,h*.48,h*.52,'#220a1400','#1c0c14eb');c.fillRect(0,h*.48,w,h*.52)
 c.save();c.translate(w/2,cy);c.rotate(t*.04);c.fillStyle='#ffbf4a12';for(let i=0;i<22;i++){c.rotate(Math.PI/11);c.beginPath();c.moveTo(0,0);c.lineTo(1280,-64);c.lineTo(1280,64);c.fill()}c.restore()
 const stripe=w/(tall?14:26);for(let j=0;j<(tall?14:26);j++){let x=j*stripe;rect(c,x,-50,stripe+.7,99,stripe/2,'#45121d73');rect(c,x,-55,stripe+.7,98,stripe/2,grad(c,0,44,j%2?'#fff8d8':'#ff4b32',j%2?'#f2c07c':'#ab1724'));c.fillStyle=j%2?'#fff9dc':'#ff7867';c.fillRect(x,10,stripe,3)}
 for(let j=0;j<27;j++){let a=j*12.34,x=w*(.5+.48*Math.cos(a)),y=50+((123*j+Math.sin(a*33)*24+25*t)%(cy*1.64));let k=3+Math.sin(j+t*2.4)*2;c.fillStyle='#ffdc7899';c.beginPath();c.arc(x,y,k,0,Math.PI*2);c.fill()}
 const ease=1-.27*Math.pow(1-g.overlayAnim,3);let z=sz*ease,cx=w/2-(tall?16:10);c.save();c.translate(cx,cy+Math.sin(t*2.7)*6);c.rotate(Math.sin(t*1.6)*.012);if(art){c.drawImage(art,-z*.75,-z*.5,1.5*z,z)}else{label(c,'CLUMSY',0,-70,142,milk,840,cocoa);label(c,'CHEF',0,70,174,honey,820,cocoa)}c.restore();flourish(c,cx,cy,sz/550)
 if(!tall){rect(c,79,80,235,67,35,'#361923ee','#f4b165',3);g.drawTinyStar(c,120,114,24,'#ffc532');label(c,getTotalCareerStars(g.career)+' / 90',212,115,34,milk,137);rect(c,1598,80,245,67,35,'#361923ee','#f4b165',3);label(c,'TWO HANDS',1720,114,27,milk,218)}
 const themes=[['PLAY CAREER','30 SHIFTS','#fffca4','#ffaf11','#ae4106'],['ENDLESS','RUSH','#ffae49','#ee4921','#a01c20'],['DAILY','SEED  '+getDailySeedKey().slice(5),'#cc91ff','#7740d3','#421f91'],['CO-OP','ONLINE','#58f3f8','#0797c8','#154277']]
 for(let i=0;i<4;i++){
 let [x,y,b,d]=cards[i],focus=hit(p,cards[i]),[title,line,top,end,low]=themes[i];c.save();c.translate(x+b/2,y+d/2+(focus?p.isDown?8:-10:0));if(focus)c.scale(1.04,1.04);let l=-b/2,v=-d/2;
 rect(c,l-4,v+8,b+8,d+12,38,'#260b13a8','#2c111d',8);rect(c,l,v+9,b,d,35,low,low,7);rect(c,l,v,b,d,35,grad(c,v,d,top,end),focus?'white':'#fff4ca',5);
 rect(c,l+9,v+9,b-18,d*.40,26,grad(c,v,d*.45,'#ffffff70','#ffffff00'));
 let iw=Math.min(b*.405,d*.91),xx=l+iw*.52+5,ty=iw*.47,tw=b-iw-14;
 c.save();c.translate(xx,-5+(focus?Math.sin(9*t)*5:0));c.rotate(focus?-.11:0);if(pieces)hero(c,i,0,0,iw*1.015);else g.drawHandcrafted3DIcon(c,['cloche','flame','calendar','coop'][i],0,0,1.55);c.restore();
 label(c,title,ty,-d*.119,i?42:39,i?'#fffcf2':'#572313',tw-4,i?low:false);rect(c,ty-tw*.45,d*.075,tw*.9,d*.26,d*.13,i?'#220e29a8':'#74280c');label(c,line,ty,d*.205,Math.min(24,d*.165),'#fff7d1',tw*.8);c.restore()}
 const hat=CHEF_HATS.find(x=>x.id===g.career.equippedHat);const muted=g.services.audio.isMuted
 for(let i=0;i<4;i++){let [x,y,b,d]=pills[i],hover=hit(p,pills[i]);y+=hover?-4:0;rect(c,x,y+6,b,d,34,'#200e17');rect(c,x,y,b,d,34,grad(c,y,d,hover?'#904a31':'#58302a','#311724'),hover?'#ffda6f':'#b47654',3);
 let name=[hat.name.toUpperCase(),'COZY: '+(g.career.cozyAssist?'ON':'OFF'),'CONTROLS',muted?'SOUND OFF':'SOUND ON'][i];g.drawHandcrafted3DIcon(c,['hat','cozy','gamepad',muted?'sound_muted':'sound'][i],x+55,y+d/2,Math.min(1,d/75));label(c,name,x+b*.565,y+d*.51,tall?34:28,milk,b-106)}
 if(!tall&&!pointer.touch)label(c,'SPACE   /   PLAY CAREER',w/2,1037,21,'#ffd79c',510)
 c.restore()
}
export function counter(g,c){let i=g.services.input;const lvl=g.currentLevel;const n=g.net.role;
 if(g.screen!=='playing')return
 c.save()
 if(!pointer.touch&&!i.isTouchActive()){
 for(let j=0;j<2;j++){
 let x=j?1320:58,y=955,clr=j?'#ff82b0':'#63ecff',keys=i.getButtonLabels(),grab=j?keys.p2Primary:keys.p1Primary,action=j?keys.p2Secondary:keys.p1Secondary,hand=j?i.p2:i.p1
 const lead=i.status.connected?(j?'R STICK':'L STICK'):(j?'ARROWS':'WASD');rect(c,x,y,544,80,25,'#29121bea',clr,3);rect(c,x+9,y+9,76,62,18,clr);label(c,'P'+(j+1),x+47,y+42,32,ink,69);label(c,lead,x+159,y+42,23,clr,120)
 for(let q=0;q<2;q++){let tap=q?hand.secondary.pressed:hand.primary.pressed,bx=x+225+q*155;rect(c,bx,y+17,146,46,13,tap?clr:'#fff9dd25');label(c,(q?action:grab).toUpperCase()+' '+(q?'ACT':'GRAB'),bx+73,y+41,22,tap?ink:milk,132)}
 }}
 if(lvl.level===1&&g.dishesServed<1&&g.tickets.length===1){let layer=g.plates[0]?.layers?.length||0;let hint=layer>=3?'Ring the bell with '+(pointer.touch?'ACT':i.getButtonLabels().p2Secondary):['Grill a patty  +  plate a bun','Stack the cooked patty','Finish with another bun'][layer];rect(c,785,67,598,80,36,'#31121aed','#ffd58b',4);label(c,hint,1084,108,31,'#fff4d2',552)}
 c.restore()
}
export function ticket(c,x,y,w,h,burger,g){let many=burger.fillings.length,sz=Math.min(84,h-10);c.save();rect(c,x,y,w,h,14,'#fff2d0','#deb589',2);if(w>370){g.drawSpotlightPreview(c,'classic',x+74,y+h*.55,1.05);x+=124;w-=124}let items=['BUN',...burger.fillings.map(f=>f.split('-').pop()==='cooked'?'PATTY':f.replace('sauce-','').split('-')[0].toUpperCase()),'BUN'];let cols=items.length>4?Math.ceil(items.length/2):items.length;let bh=items.length>4?h/2-9:h*.59;let bw=(w-12)/cols;for(let k=0;k<items.length;k++){let name=items[k],z=x+6+bw*(k%cols),a=y+(items.length>4?6+Math.floor(k/cols)*(bh+5):h*.195),ch=['BUN','PATTY','LETTUCE','CHEESE','TOMATO','KETCHUP','MAYO','MUSTARD'].indexOf(name);rect(c,z+2,a,bw-5,bh,12,['#f6bc62','#853627','#167858','#ffc42d','#db3838','#b41828','#ffedbf','#ebab0b'][ch]||'#713721');label(c,name,z+bw*.5,a+bh*.53,Math.min(bh*.62,25),[0,3,6,7].includes(ch)?cocoa:'#ffffff',bw-14)}c.restore()}
