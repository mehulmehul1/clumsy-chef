import {recordLevelResult,loadCareerProgress} from './bistro/games/ClumsyChefLevels.js'
// Native shared hands: each guest sends one stick, one grip and rising edges. The cook owns physics.
room.maxPlayers=3
let us=null
export function seat(t){us=t;Object.assign(t.team,{host:null,side:0,x:0,y:0,grip:false,stamp:0,size:0})}
function cook(){for(const t of having('player','team'))if(t!==us&&t.team.side===3)return t;return null}
function partner(h,n){for(const t of having('player','team'))if(t.team.host===h&&t.team.side===n)return t;return null}
export class Link {
 role='local';pendingEmotes=[];latestRemoteP2Flags={}; last=[]; clock=0; recent=-1; state=null; status='local'
 poll(){} reset(){} getLastAckSeqP2(){return 0}
 disconnect(){this.role='local';us.team.side=0;us.team.host=null;this.status='local';this.latestRemoteP2=null;this.latestRemoteP1=null;this.last=[];this.state=null;this.recent=-1;this.played=0}
 startHost(){this.disconnect(); if(!cook()){this.role='host-p1';us.team.side=3; us.team.size=0}}
 menu(g){const {input:i,audio:a}=g.services,p=i.pointer;this.cursor=p;us.team.unlocked=g.career.highestUnlockedLevel;let h=cook();if(!h&&us.team.side!==3)this.startHost();
 const hit=(y)=>p.justPressed&&p.y>=y&&p.y<y+88&&p.x>=574&&p.x<1346
 if(hit(756)||i.p1.secondary.justPressed||i.p2.secondary.justPressed){g.openHomeScreen();return}
 if(hit(640)){open('spawn:invite');return}
 if(!h){if(hit(406)||i.system.enter.justPressed||i.system.space.justPressed){a.play('uiConfirm',1);this.role=partner(us,1)?'tv-host':'host-p1';i.setOnlineRole(this.role);g.openLevelIntro(Math.min(g.selectedLevel,partner(us,1)?.team.unlocked||30,partner(us,2)?.team.unlocked||30))}return}
 const n=hit(522)?1:hit(406)||i.system.enter.justPressed||i.system.space.justPressed?2:0
 if(!n||partner(h,n))return
 if(h.team.shift>us.team.unlocked){a.play('buzz',1);this.blocked=time.now+3;return}
 us.team.side=n;us.team.host=h;this.role=n===2?'guest-p2':'qr-pad-p1';i.setOnlineRole(this.role);i.setTouchMode(pointer.touch?'single-p'+n:'off',false);a.play('uiConfirm',1);g.screen='playing';g.inputGuard=.2
 }
 draw(ctx){lobby(ctx,this.cursor);if(time.now<this.blocked){pill(ctx,490,924,940,93,28,ink);text(ctx,'Join before the host starts to play your next shift.',960,971,32,milk)}}
 sendStateSnapshot(){}
 feed(t,n){if(!t)return null;let p=t.team,l=this.last[n];let d={stickX:p.x,stickY:p.y,grabHeld:p.grip,actionPressed:!!l&&l.a!==p.acts,cheerPressed:!!l&&l.c!==p.cheers};this.last[n]={a:p.acts,c:p.cheers};return d}
 before(i,g){if(this.role==='local'||g.screen==='online_lobby')return
 if(us.team.side===3){let l=partner(us,1),r=partner(us,2);this.role=l?'tv-host':'host-p1';let mode=g.screen!=='playing'?'local':l?'tv-host':r?'host-p1':'local';if(i.onlineRole!==mode)i.setOnlineRole(mode);
 this.latestRemoteP2=this.feed(r,2);this.latestRemoteP1=this.feed(l,1);i.setRemotePlayer2(this.latestRemoteP2);i.setRemotePlayer1(this.latestRemoteP1)} }
 guest(i,g,dt){const p=us.team;if(!p.side||p.side===3)return false;const h=p.host;if(!h||h.team?.side!==3||(partner(h,p.side)&&partner(h,p.side)!==us)||i.system.pause.justPressed||(i.pointer.justPressed&&i.pointer.y<138&&i.pointer.x>1580)){this.disconnect();i.setOnlineRole('local');g.openHomeScreen();return true}
 const c=p.side===1?i.p1:i.p2;p.x=c.rawX;p.y=c.rawY;p.grip=c.primary.pressed;if(c.secondary.justPressed)p.acts++;if(c.taunt.justPressed)p.cheers++;
 g.elapsed+=dt;g.beltScroll=(g.beltScroll+dt*48)%56;const s=h.team;
 if(s.stamp!==this.recent&&s.size){this.recent=s.stamp;let json='';for(let j=0;j<s.size;j++)json+=String.fromCharCode(s.board[j]);try{this.state=JSON.parse(json)}catch{}}
 if(this.state){const snap=this.state;
 if(snap.runMode==='career'&&snap.screen==='playing')this.played=snap.level
 if(snap.screen==='level_complete'&&snap.runMode==='career'&&this.played===snap.level){
  this.played=0
  g.levelPassed=!!snap.passed;g.levelStarsEarned=snap.earned||0
  g.career=recordLevelResult(loadCareerProgress(),snap.level,g.levelStarsEarned,snap.score,g.levelPassed).progress
  us.team.unlocked=g.career.highestUnlockedLevel
 }
 g.applyNetSnapshot(snap);g.rightHand.grabLerp=snap.hands[1].grabLerp;g.rightHand.x=snap.hands[1].x;g.rightHand.y=snap.hands[1].y;g.ordersCompletedCount=snap.ordersCompletedCount;g.syncStreak=snap.syncStreak;g.oilPos=snap.oilPos;g.overlayAnim=1;g.chefLookX=(g.leftHand.x+g.rightHand.x)*.5;g.chefLookY=(g.leftHand.y+g.rightHand.y)*.5}return true}
 broadcast(g,dt,paused){if(us.team.side!==3)return;us.team.unlocked=g.career.highestUnlockedLevel;us.team.shift=g.screen==='online_lobby'?0:g.currentLevel.level;if(!partner(us,1)&&!partner(us,2))return;this.clock-=dt;if(this.clock>0)return;this.clock=1/25;let d=g.exportNetSnapshot();d.passed=g.levelPassed;d.earned=g.levelStarsEarned;d.ordersCompletedCount=g.ordersCompletedCount;d.syncStreak=g.syncStreak;d.oilPos=g.oilPos;d.paused=paused;let str=JSON.stringify(d,(k,v)=>typeof v==='number'?Math.round(v*100)/100:v);let s=us.team;if(str.length>s.board.length)return;for(let j=0;j<str.length;j++)s.board[j]=str.charCodeAt(j);s.size=str.length;s.stamp++}
 note(ctx){if(us.team.side===0||us.team.side>2)return;let waiting=!this.state||this.state.screen!=='playing'||this.state.paused;if(!waiting)return;receipt(ctx,this.state,us.team.side===1)}
}

// The kitchen's matching pair of high-five stickers, also used on the join receipt.
const ink='#39182a',milk='#fff7da',cherry='#cc1638',gold='#ffce32'
function glaze(c,y,h,a,b){const g=c.createLinearGradient(0,y,0,y+h);g.addColorStop(0,a);g.addColorStop(1,b);return g}
function paint(c,f,s,w){if(f){c.fillStyle=f;c.fill()}if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke()}}
function pill(c,x,y,w,h,r,f,s,d=5){c.beginPath();c.roundRect(x,y,w,h,r);paint(c,f,s,d)}
function dot(c,x,y,w,h,f,s,d=4){c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);paint(c,f,s,d)}
function text(c,t,x,y,size,f=ink,max=880,s=null){c.font=`900 ${size}px system-ui, sans-serif`;c.textBaseline='middle';c.textAlign='center';if(s){c.strokeStyle=s;c.lineWidth=size*.14;c.strokeText(t,x,y+4,max);c.strokeText(t,x,y,max)}c.strokeStyle=f;c.lineWidth=size*(size>=38?.063:.042);c.strokeText(t,x,y,max);c.fillStyle=f;c.fillText(t,x,y,max)}
function line(c,f,w,x,y,...p){c.beginPath();c.moveTo(x,y);for(let j=0;j<p.length;j+=2)c.lineTo(p[j],p[j+1]);paint(c,null,f,w)}
function star(c,x,y,r,f){c.beginPath();c.moveTo(x,y-r);for(let i=0;i<4;i++){let a=i*Math.PI/2;c.quadraticCurveTo(x,y,x+r*Math.cos(a),y+r*Math.sin(a))}paint(c,f)}
function paw(c,x,y,k,left){
 c.save();c.translate(x,y);c.scale(left?k:-k,k);c.rotate(.26)
 const a=left?'#76fff9':'#ff9988',b=left?'#15bbdb':'#ff4255',d=left?'#087392':'#c41342'
 c.beginPath();c.moveTo(-36,43);c.bezierCurveTo(-64,24,-76,-19,-54,-35);c.bezierCurveTo(-59,-58,-33,-76,-18,-56);c.bezierCurveTo(-13,-86,22,-85,24,-54);c.bezierCurveTo(48,-72,65,-43,51,-18);c.bezierCurveTo(78,-36,92,4,40,39);c.lineTo(33,50);c.closePath()
 paint(c,null,milk,19);paint(c,glaze(c,-55,107,'#fffef7','#ffd2a7'),ink,7)
 for(const [u,v,r] of [[-36,-37,12],[3,-50,13],[36,-34,11],[55,0,8]]){dot(c,u,v,r,r+4,b,d,2.5);dot(c,u-2,v-5,4,3,'#ffffffab')}
 c.beginPath();c.moveTo(-6,24);c.bezierCurveTo(-61,42,-29,-22,-6,-19);c.bezierCurveTo(18,-22,51,43,-6,24);paint(c,glaze(c,-12,40,a,b),d,3);dot(c,-14,-6,6,4,'#ffffffa8')
 pill(c,-50,37,97,40,16,d,milk,15);pill(c,-50,37,97,40,16,d,ink,7);pill(c,-46,40,89,27,12,glaze(c,40,27,a,b));line(c,'#fff9e2',4,-34,46,6,46);dot(c,24,55,10,10,gold,ink,3);dot(c,21,52,4,3,milk);c.restore()
}
function paper(c,role,title,small){
 c.save();c.lineJoin='round';c.lineCap='round';c.fillStyle='#210b20bb';c.fillRect(0,0,1920,1080)
 const h=small?518:812,y=small?288:118
 c.translate(960,y);c.save();c.translate(0,h/2+16);c.rotate(-.042);pill(c,-518,-h/2,1036,h,62,'#28102182',ink,12);pill(c,-518,-h/2-12,1036,h,62,'#ffb56d',ink,9);c.restore()
 pill(c,-521,10,1042,h,60,'#dc8653',ink,12);pill(c,-521,0,1042,h,60,glaze(c,138,h,milk,'#ffdfb0'),ink,10)
 c.save();pill(c,-516,5,1032,167,[54,54,0,0],glaze(c,0,170,'#fa4050','#b90d36'));c.clip();c.fillStyle='#ffdfab1f';for(let x=-522;x<516;x+=48)c.fillRect(x,0,24,172);for(let j=0;j<172;j+=48)c.fillRect(-520,j,1040,24);c.restore()
 line(c,ink,7,-516,172,516,172);line(c,'#ffd291',3,-512,161,512,161)
 pill(c,-165,-27,330,65,33,ink,milk,5);text(c,role,0,6,32,'#83f8dc',302)
 text(c,title,0,98,74,milk,575,ink)
 for(let s of [-1,1]){paw(c,406*s,98,1.08,s<0);star(c,s*459,32,20,gold);star(c,s*330,160,15,milk)}
 c.translate(-960,-118)
}
function icon(c,id,x,y,left){c.save();c.translate(x,y)
 if(id==='invite'){pill(c,-27,-18,54,38,7,milk,ink,4);line(c,ink,4,-24,-14,0,4,24,-14);dot(c,23,13,16,16,gold,ink);line(c,ink,4,15,13,31,13);line(c,ink,4,23,5,23,21)}
 if(id==='go'){pill(c,-29,13,58,9,4,'#ff685c',ink,4);dot(c,0,-21,7,7,milk,ink);c.beginPath();c.arc(0,10,24,Math.PI,Math.PI*2);c.closePath();paint(c,milk,ink,4);line(c,'#ffa44c',5,-10,2,-6,-3)}
 if(id==='back'){line(c,ink,7,-19,0,19,0);line(c,ink,7,-4,-15,-19,0,-4,15)}
 if(id==='paw')paw(c,0,0,.36,left)
 c.restore()}
const styles=[['#ffe575','#ffb409','#d97113'],['#80ffeb','#30dabd','#159793'],['#fffdf0','#ffebc6','#dda267'],['#e6d6c2','#dac5ac','#ab8269']]
function button(c,p,y,t,id,theme,key=false,left=false,x=574,w=772){
 const off=theme===3,hot=!off&&p&&p.x>=x&&p.x<x+w&&p.y>=y&&p.y<y+88,[a,b,d]=styles[theme]
 c.save();c.translate(x,y+(hot?p.isDown?6:-4:0));if(hot)pill(c,-8,-8,w+16,114,39,milk)
 pill(c,0,11,w,88,31,'#892c3633');pill(c,0,8,w,88,31,d,ink,7);pill(c,0,0,w,86,31,glaze(c,0,86,a,b),ink,6)
 if(!off){pill(c,9,7,w-18,34,22,glaze(c,7,34,hot?'#ffffffc2':'#ffffff88','#ffffff10'));line(c,milk,5,33,10,81,10)}
 icon(c,id,52,43,left);text(c,t,w/2,44,w<400?32:39,off?'#765450':ink,w<400?w-162:w-206)
 if(key&&!pointer.touch){pill(c,w-109,21,91,45,13,ink);text(c,'ENTER',w-64,44,21,milk,77)}
 else if(!off&&id!=='back'){line(c,ink,6,w-53,31,w-40,43,w-53,55)}
 c.restore()
}
function lobby(c,p){
 const h=cook(),l=partner(h||us,1),r=partner(h||us,2)
 paper(c,h?'GUEST':'HOST','CO-OP KITCHEN',false)
 text(c,h?l&&r?'Both paws are taken.':'Choose an open paw to join the chef.':l&&r?'Both friends are in! You start the shift.':(l||r)?'A friend joined! Clock in when ready.':'Invite friends. You control any free paw.',960,353,34)
 if(h){button(c,p,406,r?'RIGHT PAW TAKEN':'TAKE RIGHT PAW','paw',r?3:0,!r);button(c,p,522,l?'LEFT PAW TAKEN':'TAKE LEFT PAW','paw',l?3:0,false,true)}
 else {
 button(c,p,406,'CLOCK IN TOGETHER','go',0,true)
 for(let i=0;i<2;i++){
 const x=574+400*i,taken=i?r:l
 pill(c,x,525,372,86,25,i?'#ffd2bf':'#c3f7f0',i?'#eb7867':'#41c3ca',3);paw(c,x+48,568,.4,!i);text(c,i?'RIGHT':'LEFT',x+147,569,30,ink,112);pill(c,x+214,545,145,46,23,taken?'#07584c':milk);text(c,taken?'JOINED':'YOU',x+286,569,25,taken?milk:ink)
 }
 }
 button(c,p,640,'INVITE FRIENDS','invite',1);button(c,p,756,'BACK','back',2);c.restore()
}
function receipt(c,state,left){
 const done=state?.screen==='level_complete'
 paper(c,'GUEST',done?'SHIFT OVER':state?.paused?'PAUSED':'WAITING FOR HOST',true)
 text(c,done?`${state.score} points`:state?.paused?'The chef paused the shift.':'The chef starts the shift.',960,365,38)
 paw(c,754,481,.64,left);text(c,left?'LEFT PAW':'RIGHT PAW',1018,480,57,ink,388)
 c.restore();c.save();c.lineJoin='round';c.lineCap='round';button(c,pointer.touch?null:{x:(pointer.x-canvas.width/2)/Math.min(canvas.width/1920,canvas.height/1080)+960,y:(pointer.y-canvas.height/2)/Math.min(canvas.width/1920,canvas.height/1080)+540},30,'LEAVE','back',2,false,false,1595,302);c.restore()
}
