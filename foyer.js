import {title,dark,light,gold,teal,red} from './art/lilita.js'
import {art,pieces,img,hero,rect,grad,label} from './pastry.js'
import {flourish} from './arrival.js'
import {CHEF_HATS,getTotalCareerStars,getDailySeedKey,getUnlockedHats,CHEF_LEVELS} from './bistro/games/ClumsyChefLevels.js'
let day
img('cdn/value.dad92033d14cadf8c6b6b919bacaea6985e5c48b158588c2102fd7413080d4c6.webp').then(b=>day=b)
export function homeLayout(){
 let ratio=canvas.width/canvas.height,tall=ratio<1.1,w=tall?1000:1920,h=tall?Math.max(1390,Math.min(2220,1000/ratio)):1080
 let cards=tall?[0,1,2,3].map(i=>[38+i%2*470,h*.477+Math.floor(i/2)*h*.146,448,h*.125]):[[98,672,475,174],[602,672,383,174],[1014,672,383,174],[1426,672,383,174]]
 let pills=tall?[0,1,2,3].map(i=>[45+i%2*460,h*.785+Math.floor(i/2)*h*.085,430,h*.064]):[0,1,2,3].map(i=>[236+i*370,920,338,81]);return {w,h,tall,cards,pills}
}
export function suggest(career){return (CHEF_LEVELS.find(l=>l.level<=career.highestUnlockedLevel&&!career.stats[l.level]?.completed)?.level??career.highestUnlockedLevel)}
export function hit(p,r){return p.x>=r[0]&&p.x<r[0]+r[2]&&p.y>=r[1]&&p.y<=r[1]+r[3]+7}
export function homePress(p){let l=homeLayout();return [...l.cards,...l.pills].findIndex(r=>hit(p,r))}
export function moveHome(g,n){let {input:i,audio}=g.services,p=i.pointer,s=i.system;if(p.justPressed){g.focus=-1;return n}
 if(g.inputGuard>0)return -1;let step=(s.navRight?1:s.navLeft?-1:s.navDown?1:s.navUp?-1:0)*((s.navDown||s.navUp)?(homeLayout().tall?2:4):1)
 if(step){g.focus=(((g.focus>=0?g.focus:0)+step)+8)%8;audio.play('uiMove',1.01);g.fpx=p.x;g.fpy=p.y}
 if(g.fpx!==p.x||g.fpy!==p.y)g.focus=-1
 if(!p.isDown&&(s.enter.justPressed||s.space.justPressed||i.p1.primary.justPressed||i.p2.primary.justPressed))return g.focus>=0?g.focus:0;return -1}
export function notice(g,type){let hats=getUnlockedHats(g.career),next=CHEF_HATS.find(h=>!hats.includes(h.id));g.menuMsg=type==='cozy'?(g.career.cozyAssist?'Cozy on: no burning, pests or ticket expiry':'Cozy off: standard kitchen rules'):CHEF_HATS.find(h=>h.id===g.career.equippedHat).name+(next?'   /   Next: '+next.unlockHint:'   /   All hats unlocked!');g.msgFor=g.elapsed+3.2}
export function message(g,c,x,y,w){if(g.elapsed<g.msgFor&&g.msgFor-g.elapsed<=3.2){c.save();c.globalAlpha=Math.min(1,(g.msgFor-g.elapsed)*4);rect(c,x-w/2,y-38,w,76,38,'#351326fa','#fff0bf',4);title(c,g.menuMsg,x,y,34,w-40,light);c.restore()}}
export function star(c,x,y,r,on=true){c.save();c.translate(x,y);c.lineJoin='round';c.beginPath();for(let j=0;j<10;j++){let a=j*Math.PI/5,s=j%2?.54*r:r;c.lineTo(Math.sin(a)*s,-Math.cos(a)*s)}c.closePath();c.strokeStyle=on?'#9f4715':'#9c6855';c.lineWidth=r*.24;c.stroke();c.fillStyle=grad(c,-r,r*2,on?'#ffffac':'#a97964',on?'#ff9800':'#dbae8b');c.fill();if(on){c.fillStyle='#fff9ca';c.beginPath();c.ellipse(-r*.19,-r*.28,r*.1,r*.2,.55,0,Math.PI*2);c.fill()}c.restore()}
export function spark(c,x,y,r){if(r<=0)return;c.fillStyle='#fff9d9';c.beginPath();for(let j=0;j<8;j++){let a=j*Math.PI/4,s=j%2?.25*r:r;c.lineTo(x+Math.sin(a)*s,y-Math.cos(a)*s*1.25)}c.fill()}
export function button(c,r,over=false,kind=0){const [a,b,d]=[['#ffec78','#ffae0c','#b54b17'],['#ff8960','#ef392f','#a91820'],['#d7a3ff','#8142dd','#51218e'],['#73fafb','#039eca','#075781'],['#fff9e4','#ffd998','#a35430'],['#713938','#42182b','#2b1022'],['#37dfb9','#019480','#065a51']][kind];let [x,y,w,h]=r,v=Math.min(38,h*.45);rect(c,x,y+12,w,h+5,v,'#38112669','#38112648',8);rect(c,x,y+7,w,h+3,v,d,'#532021',6);rect(c,x,y,w,h,v,grad(c,y,h,a,b),over?'white':'#fff2c6',over?9:5);rect(c,x+8,y+7,w-16,h*.44,v*.81,grad(c,y,h*.43,'#ffffff5e','#ffffff00'));if(over){c.save();c.beginPath();c.roundRect(x+2,y+2,w-4,h-4,v);c.clip();let xx=x-130+(w+260)*((time.now*.75)%1);c.fillStyle='#ffffff30';c.beginPath();c.moveTo(xx,y);c.lineTo(xx+51,y);c.lineTo(xx-25,y+h);c.lineTo(xx-76,y+h);c.fill();c.restore()}}
export function home(g,c){let {w,h,tall,cards,pills}=homeLayout();let t=me?.reduceMotion?0:g.elapsed,p=g.services.input.pointer,cy=tall?h*.262:345,sz=tall?Math.min(720,h*.366):590
 c.save();c.scale(1920/w,1080/h);c.fillStyle='#6ecaff';c.fillRect(0,0,w,h)
 if(day){let x=tall?w*.36:w*.008;c.drawImage(day,-x+(tall?16:8)*Math.sin(t*.35),-4,w+2*x,h+8)}
 c.fillStyle=grad(c,h*.49,h*.58,'#41122800','#451023b8');c.fillRect(0,h*.49,w,h*.51)
 const z=sz*(1-.2*Math.pow(1-g.overlayAnim,3)),cx=w/2-8;c.save();c.translate(cx,cy+Math.sin(t*2.7)*6);c.rotate(Math.sin(t*1.6)*.012);if(art){c.shadowBlur=18;c.shadowOffsetY=10;c.shadowColor='#4a1a2288';c.drawImage(art,-z*.75,-z*.5,1.5*z,z)}else title(c,'CLUMSY CHEF',0,0,112,w*.79);c.restore();flourish(c,cx,cy,sz/550)
 for(let i=0;i<18;i++){let a=i*2.4;spark(c,cx+sz*.62*Math.cos(a),cy+sz*.45*Math.sin(a),Math.max(0,Math.sin(t*2+i*9)-.67)*41)}
 let count=Object.values(g.career.stats).filter(s=>s.completed).length
 for(let i=0;i<2;i++){let x=i?w-314:54,y=tall?72:50;rect(c,x,y,260,76,38,'#351326ed','#ffe696',4);if(!i){star(c,x+40,y+36,32);title(c,getTotalCareerStars(g.career)+' / 90',x+151,y+38,41,157,light)}else{title(c,count+' / 30  SHIFTS',x+130,y+38,32,219,light)}}
 const themes=[['CAREER',count&&count<30?'NEXT  /  '+suggest(g.career):'PLAY MAP'],['ENDLESS',g.career.endlessBestScore?'BEST  $'+g.career.endlessBestScore:'SURVIVAL'],['DAILY',getDailySeedKey().slice(5).replace('-',' / ')],['CO-OP','ONLINE']];let focus=g.focus>=0?g.focus:homePress(p)
 for(let i=0;i<4;i++){let [x,y,b,d]=cards[i],on=i===focus;c.save();c.translate(x+b/2,y+d/2+(on?p.isDown?7:-9:0));if(on)c.scale(1.035,1.035);let l=-b/2,v=-d/2;button(c,[l,v,b,d],on,i);let iw=Math.min(b*.405,d*1.05),xx=l+iw*.5-1,ty=iw*.435,tw=b-iw-13;c.save();c.translate(xx,-10+(on?Math.sin(9*t)*6:0));c.rotate(on?-.09:0);if(pieces)hero(c,i,0,0,iw*1.084);else g.drawHandcrafted3DIcon(c,['cloche','flame','calendar','coop'][i],0,0,1.55);c.restore();title(c,themes[i][0],ty,-d*.135,i?53:65,tw,i?light:dark,i?4:0);rect(c,ty-tw*.44,d*.095,tw*.88,d*.255,d*.12,i?'#2f103770':'#783411');title(c,themes[i][1],ty,d*.22,tall?33:28,tw*.75,light);c.restore()}
 const hat=CHEF_HATS.find(x=>x.id===g.career.equippedHat),muted=g.services.audio.isMuted
 for(let i=0;i<4;i++){let [x,y,b,d]=pills[i],on=i+4===focus;y+=on?-5:0;button(c,[x,y,b,d],on,i===1&&g.career.cozyAssist?6:5);g.drawHandcrafted3DIcon(c,['hat','cozy','gamepad',muted?'sound_muted':'sound'][i],x+52,y+d/2,Math.min(1.6,d/63));title(c,[hat.name,'Cozy: '+(g.career.cozyAssist?'On':'Off'),'How to play',muted?'Sound off':'Sound on'][i],x+b*.57,y+d*.48,tall?44:36,b-114,light)}
 if(!tall&&!pointer.touch)title(c,'ARROWS   /   CHOOSE          SPACE   /   CONFIRM',w/2,1049,25,680,light,2)
 message(g,c,w/2,cards[0][1]-56,Math.min(882,w-80));c.restore()
}
