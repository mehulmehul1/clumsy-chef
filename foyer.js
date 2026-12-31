import {title,dark,light,gold,teal,red} from './art/lilita.js'
import {rect,grad,label} from './pastry.js'
import {flourish} from './arrival.js'
import {CHEF_HATS,getTotalCareerStars,getDailySeedKey,getUnlockedHats,CHEF_LEVELS} from './bistro/games/ClumsyChefLevels.js'
export function homeLayout(){
 const ratio=canvas.width/canvas.height,tall=ratio<1.22,w=tall?1000:Math.min(2350,Math.max(1380,1080*ratio)),h=tall?Math.max(1300,Math.min(2170,1000/ratio)):1080
 const panel=tall?w:Math.min(839,w*.456),margin=panel*.084,wide=panel-2*margin,gap=18
 const d=tall?Math.min(138,h*.082):120,cy=tall?h*.613:512
 const cards=[[margin,cy,wide,d],...[0,1,2].map(j=>[margin+j*(wide+gap)/3,cy+d+23,(wide-2*gap)/3,d*.906])]
 const pills=[0,1,2,3].map(i=>[margin+(i%2)*(wide+gap)/2,cy+d*1.906+61+Math.floor(i/2)*d*.704,(wide-gap)/2,d*.58]);return {w,h,tall,panel,cards,pills}
}
export function suggest(career){return (CHEF_LEVELS.find(l=>l.level<=career.highestUnlockedLevel&&!career.stats[l.level]?.completed)?.level??career.highestUnlockedLevel)}
export function hit(p,r){return p.x>=r[0]&&p.x<r[0]+r[2]&&p.y>=r[1]&&p.y<=r[1]+r[3]+7}
export function homePress(p){let l=homeLayout();return [...l.cards,...l.pills].findIndex(r=>hit(p,r))}
export function moveHome(g,n){let {input:i,audio}=g.services,p=i.pointer,s=i.system;if(p.justPressed){g.focus=-1;return n}
 if(g.inputGuard>0)return -1
 let f=g.focus>=0?g.focus:0
 if(s.navLeft||s.navRight||s.navDown||s.navUp){
  g.focus=s.navLeft?(f+7)%8:s.navRight?(f+1)%8:s.navDown?[1,4,4,5,6,7,0,0][f]:[6,0,0,0,1,3,4,5][f]
  audio.play('uiMove',1.01);g.fpx=p.x;g.fpy=p.y
 }
 if(g.fpx!==p.x||g.fpy!==p.y)g.focus=-1
 if(!p.isDown&&(s.enter.justPressed||s.space.justPressed||i.p1.primary.justPressed||i.p2.primary.justPressed))return g.focus>=0?g.focus:0;return -1}
export function notice(g,type){let hats=getUnlockedHats(g.career),next=CHEF_HATS.find(h=>!hats.includes(h.id));g.menuMsg=type==='cozy'?(g.career.cozyAssist?'Cozy on: no burning, pests or ticket expiry':'Cozy off: standard kitchen rules'):CHEF_HATS.find(h=>h.id===g.career.equippedHat).name+(next?'   /   Next: '+next.unlockHint:'   /   All hats unlocked!');g.msgFor=g.elapsed+3.2}
export function message(g,c,x,y,w){if(g.elapsed<g.msgFor&&g.msgFor-g.elapsed<=3.2){c.save();c.globalAlpha=Math.min(1,(g.msgFor-g.elapsed)*4);rect(c,x-w/2,y-38,w,76,38,'#351326fa','#fff0bf',4);title(c,g.menuMsg,x,y,34,w-40,light);c.restore()}}
export function star(c,x,y,r,on=true){c.save();c.translate(x,y);c.lineJoin='round';c.beginPath();for(let j=0;j<10;j++){let a=j*Math.PI/5,s=j%2?.54*r:r;c.lineTo(Math.sin(a)*s,-Math.cos(a)*s)}c.closePath();c.strokeStyle=on?'#9f4715':'#9c6855';c.lineWidth=r*.24;c.stroke();c.fillStyle=grad(c,-r,r*2,on?'#ffffac':'#a97964',on?'#ff9800':'#dbae8b');c.fill();if(on){c.fillStyle='#fff9ca';c.beginPath();c.ellipse(-r*.19,-r*.28,r*.1,r*.2,.55,0,Math.PI*2);c.fill()}c.restore()}
export function spark(c,x,y,r){if(r<=0)return;c.fillStyle='#fff9d9';c.beginPath();for(let j=0;j<8;j++){let a=j*Math.PI/4,s=j%2?.25*r:r;c.lineTo(x+Math.sin(a)*s,y-Math.cos(a)*s*1.25)}c.fill()}
export function button(c,r,over=false,kind=0){const [a,b,d]=[['#ffec78','#ffae0c','#b54b17'],['#ff8960','#ef392f','#a91820'],['#d7a3ff','#8142dd','#51218e'],['#73fafb','#039eca','#075781'],['#fff9e4','#ffd998','#a35430'],['#713938','#42182b','#2b1022'],['#37dfb9','#019480','#065a51']][kind];let [x,y,w,h]=r,v=Math.min(38,h*.45);rect(c,x,y+12,w,h+5,v,'#38112669','#38112648',8);rect(c,x,y+7,w,h+3,v,d,'#532021',6);rect(c,x,y,w,h,v,grad(c,y,h,a,b),over?'white':'#fff2c6',over?9:5);rect(c,x+8,y+7,w-16,h*.44,v*.81,grad(c,y,h*.43,'#ffffff5e','#ffffff00'));if(over){c.save();c.beginPath();c.roundRect(x+2,y+2,w-4,h-4,v);c.clip();let xx=x-130+(w+260)*((time.now*.75)%1);c.fillStyle='#ffffff30';c.beginPath();c.moveTo(xx,y);c.lineTo(xx+51,y);c.lineTo(xx-25,y+h);c.lineTo(xx-76,y+h);c.fill();c.restore()}}
// A two-ink diner print with a stitched check trim. No painted backdrop.
export const pine='#10383d',deep='#08272c',cream='#fff1cf',lemon='#ffcc47',chili='#dc423c'
export function keycap(c,r,on,color=pine,edge=deep){let [x,y,w,h]=r
 rect(c,x,y+7,w,h,Math.min(h*.31,26),edge,edge,5)
 rect(c,x,y-(on?4:0),w,h,Math.min(h*.31,26),color,on?'#fffbe3':edge,on?6:4)
}
function icon(c,i,x,y,s,col){
 c.save();c.translate(x,y);c.scale(s,s);c.strokeStyle=col;c.lineWidth=4;c.lineCap='round';c.lineJoin='round'
 const path=d=>c.stroke(new Path2D(d))
 path([
 'M-21 12H21 M-18 6A18 17 0 0 1 18 6Z M0 -12V-17 M-3 -17H3',
 'M0 0C-27 -35 -27 35 0 0C27 -35 27 35 0 0Z',
 'M-16 -13H16V16H-16Z M-16 -4H16 M-8 -17V-9M8 -17V-9 M-6 5L-1 10L7 1',
 'M-13 -4A6 6 0 1 1 -1 -4A6 6 0 1 1 -13 -4M-19 13C-19 1 4 1 4 13 M7 -10Q18 -5 7 1 M10 5Q18 6 19 13',
 'M-12 6C-28 6 -21 -15 -10 -10Q0 -23 10 -10C21 -15 28 6 12 6V15H-12Z M-12 7H12',
 'M0 16L-15 1C-26 -9 -8 -22 0 -9C8 -22 26 -9 15 1Z',
 'M-16 -14Q-6 -17 0 -11Q7 -17 16 -14V12Q6 9 0 15Q-6 9 -16 12ZM0 -11V14',
 'M-18 -6H-11L0 -16V16L-11 6H-18ZM8 -6Q13 0 8 6M14 -12Q24 0 14 12',
 'M-18 -6H-11L0 -16V16L-11 6H-18ZM8 -6L20 6M8 6L20 -6'][i]);c.restore()
}
function badge(c,x,y,w,h,t){
 c.save();c.translate(x,y);c.scale(w/700,h/377);c.rotate(-.055)
 function print(txt,y,s,w,col){
  for(let j=0;j<6;j++)title(c,txt,0,y+16-j*3,s,w,j===5?col:j===0?'#081e27':'#b53b32')
 }
 title(c,'T W O   H A N D S ,   O N E',0,-160,31,425,cream)
 for(let s of [-1,1]){c.save();c.scale(s,1);for(let j=-1;j<=1;j++){c.save();c.translate(258,-161);c.rotate(j*.39);rect(c,0,-3,j===0?50:33,7,3,lemon);c.restore()}c.restore()}
 print('CLUMSY',-62,165,671,cream);print('CHEF',90,195,460,lemon)
 for(let s of [-1,1]){spark(c,274*s,93+10*Math.sin(3*t),25);spark(c,305*s,61,11)}c.restore()
}
export function home(g,c){let {w,h,tall,panel,cards,pills}=homeLayout(),p=g.services.input.pointer,t=me?.reduceMotion?0:g.elapsed
 c.save();c.scale(1920/w,1080/h)
 if(tall){c.fillStyle=grad(c,0,h*.24,'#08232cfa','#08232c00');c.fillRect(0,0,w,h*.24)}
 c.save();if(tall){c.translate(0,h*.54)}else c.translate(panel,0)
 c.fillStyle=pine;c.fillRect(-panel,0,panel*2*(tall?1:.5),h)
 if(tall){c.translate(w,0);c.rotate(Math.PI/2)}
 c.fillStyle=lemon;c.fillRect(-6,0,8,h);c.fillStyle='#1d595a';c.fillRect(-41,0,35,h)
 c.fillStyle='#307171';for(let i=0;i<h/18;i++)c.fillRect(-41+i%2*17,18*i,17,18)
 c.restore()
 const x=panel*.48;badge(c,x,tall?h*.109:204,tall?515:panel*.77,tall?h*.184:328,t)
 flourish(c,x,tall?h*.11:230,tall?.59:.89)
 // A single pad shared by the two paw colours
 c.save();c.translate(panel*.5,tall?h*.576:433);let sc=tall?Math.min(1.21,h/1380):panel/820;c.scale(sc,sc)
 c.translate(-266,0)
 for(let side of [-1,1]){c.save();c.scale(side,1);c.fillStyle=side<0?'#56e4f4':'#ff759b';c.fill(new Path2D('M1 -26H30Q46 -26 49 -10L57 21Q59 41 42 35L23 17H1Z'));c.fillStyle=deep;c.beginPath();c.arc(22,-5,11,0,Math.PI*2);c.fill();c.restore()}
 c.fillStyle=cream;c.fill(new Path2D('M0 7L-8 -2C-13 -11 -3 -14 0 -8C3 -14 13 -11 8 -2Z'))
 title(c,'Scoot closer. Share one controller.',323,-19,35,507,cream)
 title(c,'2 players',134,19,28,137,'#72ecff');title(c,'One stick each',313,19,28,186,lemon);title(c,'One paw each',508,19,28,182,'#ff90ad');c.restore()
 const count=Object.values(g.career.stats).filter(a=>a.completed).length
 const focus=g.focus>=0?g.focus:homePress(p),hat=CHEF_HATS.find(a=>a.id===g.career.equippedHat),muted=g.services.audio.isMuted
 const tags=['Career','Endless','Daily','Online',hat.name,'Cozy: '+(g.career.cozyAssist?'On':'Off'),'How to play',muted?'Sound off':'Sound on']
 for(let [i,r] of [...cards,...pills].entries()){
  let [a,b,d,e]=r,on=focus===i,active=on&&p.isDown,base=i===0,cx=a+d*.5,cy=b+e*.5+(active?4:on?-4:0)
  if(i<4){let color=base?lemon:on?'#ffcf66':cream;c.save();c.translate(0,active?6:0);keycap(c,r,on&&!active,color);c.restore()
   icon(c,i,base?a+e*.53:cx,base?cy:cy-e*.18,base?1.39:.94,base?pine:chili)
   if(base){title(c,'CAREER',a+d*.367,cy,62,d*.38,pine);title(c,count&&count<30?'Shift '+suggest(g.career):'Play map',a+d*.742,cy,36,d*.25,pine);c.strokeStyle=pine;c.lineWidth=8;c.lineJoin='round';c.beginPath();c.moveTo(a+d-44,cy-14);c.lineTo(a+d-30,cy);c.lineTo(a+d-44,cy+14);c.stroke()}
   else title(c,tags[i],cx,cy+e*.219,40,d-21,pine)
  }else{rect(c,a,b,d,e,18,on?'#287375':'#164e51',on?lemon:'#327173',3);icon(c,muted&&i===7?8:i,a+d*.14,cy,.82,lemon);title(c,tags[i],a+d*.57,cy,35,d*.72,cream)}
 }
 if(!tall&&!pointer.touch)title(c,'ARROWS   /   CHOOSE       SPACE   /   PLAY',x,1022,23,panel*.77,'#9ed5c9')
 if(!tall){let a=w-457;rect(c,a,43,389,66,33,deep+'ed');star(c,a+42,75,23);title(c,getTotalCareerStars(g.career)+' / 90',a+117,76,32,110,cream);title(c,count+' / 30 SHIFTS',a+277,76,28,174,cream)}
 message(g,c,tall?w*.5:(panel+w)/2,h*(tall?.49:.885),tall?909:Math.min(w-panel-50,825));c.restore()
}
