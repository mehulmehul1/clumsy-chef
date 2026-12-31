import {homeLayout,hit,button,star,spark,suggest,message,notice,keycap,pine,deep,cream,lemon,chili} from './foyer.js'
export {moveHome,suggest,notice} from './foyer.js'
import {rect,grad,label} from './pastry.js'
import {dark,title,light,gold,red,teal} from './art/lilita.js'
import {CHEF_CHAPTERS,CHEF_HATS,getLevelConfig,getChapterStars,getTotalLegendStars,getTotalCareerStars} from './bistro/games/ClumsyChefLevels.js'
export function layout(){
 let {tall,h,w}=homeLayout(),tabs=[],nodes=[],area=tall?w*.915:w*.686
 const top=tall?[[37,32,188,79],[37,131,305,74],[358,131,288,74],[662,131,298,74]]:[[60,28,173,70],[w-842,28,248,70],[w-572,28,228,70],[w-322,28,228,70]]
 const bar=tall?Math.max(632,h*.54):876,header=tall?252:186,th=tall?92:119,space=((tall?w:area)-86)/6
 for(let j=0;j<6;j++)tabs.push([43+j*space,bar,space-12,th]);
 // Project the actual 3D plate locations for the selection tags & pointer.
 let aspect=canvas.width/canvas.height,dist=24,tilt=.91,st=Math.sin(tilt),ct=Math.cos(tilt)
 const span=Math.max(14.35,area/w*aspect*h/(bar-header)*6.62),height=span*w/area/aspect
 const cx=(.5-area/w*.5)*aspect*height,cy=((header+(bar-header)*.476)/h-.5)*height
 let cam={tilt,pos:[cx,dist*st+cy*ct,dist*ct-cy*st],fov:2*Math.atan(height/(2*dist))}
 for(let j=0;j<5;j++){
  const z=j%2?1.34:-.91,k=dist/(dist-z*ct)
  nodes.push([w*.5+((j-2)*2.69-cx)*k*w/(height*aspect),h*.5+(cy+z*st)*k*h/height,k*w/(height*aspect)*1.21])
 }
 const slip=tall?[37,bar+th+34,w-74,h-bar-th-81]:[area+17,176,w-area-89,818]
 let [x,y,a,b]=slip,clock=tall?[x+a*.529,y+b*.645,a*.435,b*.255]:[x+32,y+b-168,a-64,105]
 return {h,w,area,tall,top,tabs,nodes,slip,clock,cam,header,bar}
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),idx=(p,nodes)=>nodes.findIndex(([x,y,r])=>Math.abs(p.x-x)<=r+20&&p.y>y-r-26&&p.y<y+r+40)
let lastChoice=0,lastAt=0
export function choose(g){let {input:i,audio:a}=g.services,p=i.pointer,s=i.system,L=layout(),n=g.selectedLevel,chapter=g.selectedChapter,ok=g.inputGuard<=0,clicked=p.justPressed
 if(ok){let jump=i.p1.secondary.justPressed||s.navUp?-1:i.p2.secondary.justPressed||s.navDown?1:0;n=clamp(n+(s.navRight?1:s.navLeft?-1:0),1,30);if(jump)n=5*(clamp(chapter+jump,1,6)-1)+1}
 let begin=ok&&!p.isDown&&!clicked&&(s.space.justPressed||s.enter.justPressed||i.p1.primary.justPressed||i.p2.primary.justPressed)
 if(clicked){let b=L.top.findIndex(r=>hit(p,r)),tab=L.tabs.findIndex(r=>hit(p,r)),node=idx(p,L.nodes)
 if(b===0){g.openHomeScreen();return}if(b===1){g.cycleEquippedHat();notice(g,'hat');return}if(b===2){a.play('uiMove',1.09);g.tutorialRequested=true;return}if(b===3){g.toggleCozyAssist();notice(g,'cozy');return}
 if(tab>=0)n=tab*5+1;if(node>=0){n=(chapter-1)*5+1+node;begin=n===g.selectedLevel}if(hit(p,L.clock))begin=true}
 if(n!==g.selectedLevel){g.selectedLevel=n;g.selectedChapter=Math.ceil(n/5);g.msgFor=0;a.play('uiMove',.92+(n-1)%5*.063);lastChoice=n;lastAt=time.now}
 if(begin){if(n<=g.career.highestUnlockedLevel){g.openLevelIntro(n);return}a.play('buzz',.95);g.menuMsg='Pass shift '+g.career.highestUnlockedLevel+' to keep going';g.msgFor=g.elapsed+2.5}}
function box(c,x,y,w,h,r=34){rect(c,x,y+14,w,h,r,'#5a221e','#421224',8);rect(c,x,y+7,w,h,r,'#dc9c61');rect(c,x,y,w,h,r,grad(c,y,h,'#fffdf0','#ffebbc'),'#fff9df',7)}
function dash(c,x,y,w){c.save();c.strokeStyle='#b273495e';c.lineWidth=4;c.setLineDash([13,12]);c.beginPath();c.moveTo(x,y);c.lineTo(x+w,y);c.stroke();c.restore()}
function pace(l){return l.kind==='goal'?'Serve '+l.orderGoal+' orders':'Earn $'+l.starThresholds[0]}
function timer(l){return l.kind==='goal'?'No timer':Math.floor(l.durationSec/60)+':'+String(l.durationSec%60).padStart(2,'0')+' rush'}
function targets(c,l,s,x,y,w,size){for(let i=0;i<3;i++){let a=x+w*(i+.5)/3;star(c,a-w*.114,y,size*.55,s?.stars>i);title(c,'$'+l.starThresholds[i],a+w*.033,y,size,w*.198)}}

function card(c,g,L,p){
 const [x,y,w,h]=L.slip,l=getLevelConfig(g.selectedLevel),s=g.career.stats[l.level],cx=x+w/2,tall=L.tall,a=L.clock
 rect(c,x,y+12,w,h,27,deep+'a9');rect(c,x,y,w,h,27,cream,pine,6)
 for(let j=0;j<13;j++){let z=x+(j+.5)*w/13;rect(c,z-8,y+12,16,14,7,'#805039')}
 const tag='SHIFT   '+String(l.level).padStart(2,'0'),best=l.level>g.career.highestUnlockedLevel?'Pass shift '+(l.level-1)+' first':s?.bestScore?'Best  $'+s.bestScore:'Not played'
 if(tall){
  title(c,tag+'    /    '+best,cx,y+h*.148,38,w*.86,chili);title(c,l.title,cx,y+h*.313,65,w*.88,pine)
  title(c,pace(l)+'    /    '+timer(l),cx,y+h*.47,41,w*.85,teal);dash(c,x+32,y+h*.57,w-64);targets(c,l,s,x+23,y+h*.772,w*.47,39)
 }else{
  title(c,tag,cx,y+88,40,w-78,chili);title(c,l.title,cx,y+168,57,w-65,pine);dash(c,x+31,y+232,w-62)
  title(c,pace(l),cx,y+300,53,w-73,teal);title(c,timer(l),cx,y+362,38,w-86,pine);dash(c,x+31,y+426,w-62)
  title(c,best,cx,y+485,32,w-80,chili);targets(c,l,s,x+28,y+558,w-56,35)
 }
 const locked=l.level>g.career.highestUnlockedLevel
 keycap(c,a,hit(p,a),locked?pine:lemon);title(c,locked?'LOCKED':'CLOCK IN   >',a[0]+a[2]/2,a[1]+a[3]/2,49,a[2]-45,locked?light:pine)
 if(!tall)title(c,pointer.touch?'Tap a dish to preview':'SPACE   /   CONFIRM',cx,y+h-25,24,w-40,pine)
}
export function career(g,c){
 const L=layout(),{top,tall,w,h,area,header,bar}=L,p=g.services.input.pointer,ch=CHEF_CHAPTERS[g.selectedChapter-1],hot=idx(p,L.nodes)
 c.save();c.scale(1920/w,1080/h);rect(c,0,0,w,tall?224:127,0,pine);rect(c,0,tall?220:123,w,7,0,lemon)
 const hat=CHEF_HATS.find(o=>o.id===g.career.equippedHat)
 top.forEach((r,j)=>{let [x,y,a,b]=r;keycap(c,r,hit(p,r),j===0?cream:j===3&&g.career.cozyAssist?'#087e71':'#1a5658');title(c,['<  Home',hat.name,'How to play','Cozy: '+(g.career.cozyAssist?'On':'Off')][j],x+a/2,y+b/2,tall?39:34,a-38,j?light:pine)})
 let ax=tall?726:Math.min(744,w-1038),leg=getTotalLegendStars(g.career)
 title(c,'Career Map',tall?470:(251+ax-52)*.5,tall?70:62,tall?66:62,tall?372:ax-347,cream);star(c,ax,tall?70:62,30);title(c,getTotalCareerStars(g.career)+' / 90'+(leg?'   +'+leg:''),ax+118,tall?70:62,38,157,lemon)
 const name=tall?header+39:header+8;rect(c,area*.5-365,name-40,730,80,22,pine);title(c,'CH. 0'+ch.chapter,area*.5-267,name,31,137,lemon);title(c,ch.name,area*.5-5,name,44,348,cream);star(c,area*.5+212,name,23);title(c,getChapterStars(g.career,ch.chapter)+' / 15',area*.5+288,name,33,98,cream)
 L.nodes.forEach(([x,y,r],j)=>{
  let n=(ch.chapter-1)*5+1+j,s=g.career.stats[n],sel=n===g.selectedLevel,b=Math.min(tall?70:91,r*.84),v=y+r*.76-(hot===j?6:0)
  if(sel||hot===j){c.strokeStyle=sel?lemon:cream;c.lineWidth=6;c.beginPath();c.ellipse(x,y-8,r*1.14,r*.92,0,0,Math.PI*2);c.stroke()}
  rect(c,x-b*.96,v-b*.38,b*1.92,b*.79,b*.34,sel?lemon:pine,sel?pine:cream,4);title(c,n,x-b*.534,v,b*.616,b*.61,sel?pine:cream)
  if(n>g.career.highestUnlockedLevel){
   const ink=sel?pine:cream;c.save();c.translate(x+b*.327,v);c.scale(b/80,b/80);c.strokeStyle=ink;c.lineWidth=5;c.beginPath();c.arc(0,-4,10,Math.PI,Math.PI*2);c.stroke();rect(c,-15,-5,30,22,5,ink);rect(c,-2,1,4,10,2,sel?lemon:pine);c.restore()
  }else for(let i=0;i<3;i++)star(c,x+b*(.021+i*.328),v,b*.166,s?.stars>i)
  if(s?.stars===4)star(c,x+r*.77,y-r*.72,b*.29)
 })
 c.fillStyle=grad(c,bar-54,60,'#08272c00',pine);c.fillRect(0,bar-54,area,61);rect(c,0,bar+6,tall?w:area,h-bar,0,pine)
 L.tabs.forEach((r,i)=>{let [x,y,a,b]=r,on=ch.chapter===i+1;keycap(c,r,hit(p,r),on?lemon:cream);title(c,tall?'CH. '+(i+1):CHEF_CHAPTERS[i].name,x+a/2,y+b*.365,tall?35:31,a-22,pine);title(c,(tall?'':i*5>=g.career.highestUnlockedLevel?'LOCKED  ':'SHIFTS  ')+(5*i+1)+' - '+(5*i+5),x+a/2,y+b*.711,tall?28:21,a-17,on?pine:chili)})
 card(c,g,L,p);if(!tall)title(c,pointer.touch?'TAP A PLATE TO PICK YOUR SHIFT':'LEFT / RIGHT    Shift          UP / DOWN    Chapter          ESC    Home',area*.5,1044,27,area*.9,cream);message(g,c,w*.5,header+18,850);c.restore()
}

function briefing(){let {tall,w,h}=homeLayout(),frame=tall?[43,(h-Math.min(h*.85,1370))/2,897,Math.min(h*.85,1370)]:[366,72,1188,930],[x,y,a,b]=frame, gap=27,aw=(a-96-gap)/2,ax=x+48,top=y+b*.692,z=y+b*.819;return {tall,w,h,frame,rs:[[ax,top,aw,b*.087],[ax+aw+gap,top,aw,b*.087],[ax,z,aw*.74,b*.126],[ax+aw*.74+gap,z,aw*1.26,b*.126]]}}
export function briefHit(p){return briefing().rs.findIndex(r=>hit(p,r))}
function wrap(c,t,x,y,w,s){let lines=[],str='';c.save();c.font=`700 ${s}px system-ui,sans-serif`;c.textAlign='center';c.textBaseline='middle';c.fillStyle='#562835';for(let word of t.split(' ')){if(str&&c.measureText(str+' '+word).width>w){lines.push(str);str=''}str+=(str?' ':'')+word}lines.push(str);lines.forEach((a,i)=>c.fillText(a,x,y+s*1.16*(i-(lines.length-1)*.5),w));c.restore()}
export function brief(g,c){let {w,h,tall,frame,rs}=briefing(),[x,y,a,b]=frame,l=g.currentLevel,t=g.services.input.touch,keys=g.services.input.getButtonLabels(),cx=x+a/2,ch=CHEF_CHAPTERS[l.chapter-1];c.save();c.scale(1920/w,1080/h);c.fillStyle='#280e1ec9';c.fillRect(0,0,w,h);box(c,...frame);rect(c,x+21,y+20,a-42,b*.19,28,grad(c,y,b*.21,'#fb5d43','#b72034'));title(c,ch.name.toUpperCase()+'    /    SHIFT '+l.level,cx,y+b*.076,34,a-95,gold,2);title(c,l.title,cx,y+b*.15,70,a-103,light,4)
 title(c,pace(l)+'    /    '+timer(l),cx,y+b*.272,tall?52:48,a-80,teal);dash(c,x+47,y+b*.33,a-94);let artx=x+a*.164,txt=x+a*(tall?.582:.616),cy=y+b*.452;c.save();c.translate(artx,cy);c.rotate(-.07);rect(c,-88,-83,176,166,22,pine);title(c,'SHIFT',0,-41,32,121,cream);title(c,String(l.level).padStart(2,'0'),0,20,89,131,lemon);c.restore();title(c,l.unlockBadge||l.title,txt,cy-b*.077,38,a*.63,red)
 let tip=l.level===1?'Wait for the patty to cook. Stack bun, cooked patty and bun on a plate. Ring the bell to serve!':l.unlockTip||l.subtitle;tip=tip.replaceAll('LB/RB',pointer.touch?'Act':keys.p1Secondary+'/'+keys.p2Secondary).replaceAll('RT/RB',pointer.touch?'Grab or Act':keys.p2Primary+'/'+keys.p2Secondary);wrap(c,tip,txt,cy+b*.025,a*.645,tall?32:28);dash(c,x+47,y+b*.573,a-94)
 let rules=[g.isBurnEnabled()?'Hot grill':'No burning',l.plateCount+(l.plateCount>1?' plates':' plate'),g.career.cozyAssist?'Cozy assist':(g.isRatEnabled()?'Rat':'')];if(g.isOilEnabled())rules.push('Oil');if(g.isFireEnabled())rules.push('Fire');title(c,rules.filter(Boolean).join('   /   '),cx,y+b*.621,33,a-110)
 let split=t.mode==='split-tabletop',off=t.mode==='off';let labels=[off?'Touch: Off':split?'Touch: Split':t.mode==='single-p1'?'Touch: Left':'Touch: Right',split?(t.grabMode==='tap-toggle'?'Grab: Tap':'Grab: Trigger'):off?'Enable split touch':(t.mirrored?'Mirrored':'Standard'),'<   Map','Start shift  '+l.level+'   >'];rs.forEach((r,i)=>{let [xx,yy,ww,hh]=r,over=hit(g.services.input.pointer,r);button(c,r,over,i===3?0:i===2?5:4);title(c,labels[i],xx+ww/2,yy+hh/2,i===3?55:i===2?43:35,ww-30,i===2?light:dark)});if(!pointer.touch)title(c,'SPACE   /   START',cx,y+b+47,27,a,light);c.restore()}
