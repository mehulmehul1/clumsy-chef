// Native shared hands: each guest sends one stick, one grip and rising edges. The cook owns physics.
room.maxPlayers=3
let us=null
export function seat(t){us=t;Object.assign(t.team,{host:null,side:0,x:0,y:0,grip:false,stamp:0,size:0})}
function cook(){for(const t of having('player','team'))if(t!==us&&t.team.side===3)return t;return null}
function partner(h,n){for(const t of having('player','team'))if(t.team.host===h&&t.team.side===n)return t;return null}
export class Link {
 role='local';pendingEmotes=[];latestRemoteP2Flags={}; last=[]; clock=0; recent=-1; state=null; status='local'
 poll(){} reset(){} getLastAckSeqP2(){return 0}
 disconnect(){this.role='local';us.team.side=0;us.team.host=null;this.status='local';this.latestRemoteP2=null;this.latestRemoteP1=null;this.last=[];this.state=null;this.recent=-1}
 startHost(){this.disconnect(); if(!cook()){this.role='host-p1';us.team.side=3; us.team.size=0}}
 menu(g){const {input:i,audio:a}=g.services,p=i.pointer;let h=cook();if(!h&&us.team.side!==3)this.startHost();
 const hit=(y)=>p.justPressed&&p.y>=y&&p.y<y+88&&p.x>=574&&p.x<1346
 if(hit(756)||i.p1.secondary.justPressed||i.p2.secondary.justPressed){g.openHomeScreen();return}
 if(hit(640)){open('spawn:invite');return}
 if(!h){if(hit(406)||i.system.enter.justPressed||i.system.space.justPressed){a.play('uiConfirm',1);this.role=partner(us,1)?'tv-host':'host-p1';i.setOnlineRole(this.role);g.openLevelIntro(g.selectedLevel)}return}
 const n=hit(522)?1:hit(406)||i.system.enter.justPressed||i.system.space.justPressed?2:0
 if(!n||partner(h,n))return
 us.team.side=n;us.team.host=h;this.role=n===2?'guest-p2':'qr-pad-p1';i.setOnlineRole(this.role);i.setTouchMode(pointer.touch?'single-p'+n:'off',false);a.play('uiConfirm',1);g.screen='playing';g.inputGuard=.2
 }
 draw(ctx){let h=cook(),host=h||us;ctx.save();ctx.fillStyle='rgba(23,12,15,.72)';ctx.fillRect(0,0,1920,1080);ctx.fillStyle='#291813';ctx.strokeStyle='#ffce63';ctx.lineWidth=5;ctx.beginPath();ctx.roundRect(464,188,992,710,47);ctx.fill();ctx.stroke();ctx.textBaseline='middle';ctx.textAlign='center';ctx.font='900 55px sans-serif';ctx.fillStyle='#fff3d7';ctx.fillText('TWO HANDS, ONE CHEF',960,276);ctx.font='bold 25px sans-serif';ctx.fillText(h?'Pick a free paw to join the kitchen':'Invite friends, then clock in. You steer any free paw.',960,350)
 function key(y,title,c){ctx.fillStyle=c;ctx.beginPath();ctx.roundRect(574,y,772,88,22);ctx.fill();ctx.fillStyle='#28151b';ctx.font='900 32px sans-serif';ctx.fillText(title,960,y+45,738)}
 key(406,h?(partner(host,2)?'RIGHT PAW TAKEN':'TAKE RIGHT PAW'):'CLOCK IN TOGETHER','#ffce54');const l=partner(host,1),r=partner(host,2);key(522,h?(l?'LEFT PAW TAKEN':'TAKE LEFT PAW'):`LEFT: ${l?'JOINED':'LOCAL'}      RIGHT: ${r?'JOINED':'LOCAL'}`,'#75deef');key(640,'INVITE FRIENDS','#ff93a1');key(756,'BACK','#f3e3c4');ctx.restore()}
 sendStateSnapshot(){}
 feed(t,n){if(!t)return null;let p=t.team,l=this.last[n];let d={stickX:p.x,stickY:p.y,grabHeld:p.grip,actionPressed:!!l&&l.a!==p.acts,cheerPressed:!!l&&l.c!==p.cheers};this.last[n]={a:p.acts,c:p.cheers};return d}
 before(i,g){if(this.role==='local'||g.screen==='online_lobby')return
 if(us.team.side===3){let l=partner(us,1),r=partner(us,2);this.role=l?'tv-host':'host-p1';let mode=g.screen!=='playing'?'local':l?'tv-host':r?'host-p1':'local';if(i.onlineRole!==mode)i.setOnlineRole(mode);
 this.latestRemoteP2=this.feed(r,2);this.latestRemoteP1=this.feed(l,1);i.setRemotePlayer2(this.latestRemoteP2);i.setRemotePlayer1(this.latestRemoteP1)} }
 guest(i,g,dt){const p=us.team;if(!p.side||p.side===3)return false;const h=p.host;if(!h||h.team?.side!==3||(partner(h,p.side)&&partner(h,p.side)!==us)||i.system.pause.justPressed||(i.pointer.justPressed&&i.pointer.y<138&&i.pointer.x>1580)){this.disconnect();i.setOnlineRole('local');g.openHomeScreen();return true}
 const c=p.side===1?i.p1:i.p2;p.x=c.rawX;p.y=c.rawY;p.grip=c.primary.pressed;if(c.secondary.justPressed)p.acts++;if(c.taunt.justPressed)p.cheers++;
 g.elapsed+=dt;g.beltScroll=(g.beltScroll+dt*48)%56;const s=h.team;
 if(s.stamp!==this.recent&&s.size){this.recent=s.stamp;let json='';for(let j=0;j<s.size;j++)json+=String.fromCharCode(s.board[j]);try{this.state=JSON.parse(json)}catch{}}
 if(this.state){const snap=this.state;g.applyNetSnapshot(snap);g.rightHand.grabLerp=snap.hands[1].grabLerp;g.rightHand.x=snap.hands[1].x;g.rightHand.y=snap.hands[1].y;g.ordersCompletedCount=snap.ordersCompletedCount;g.syncStreak=snap.syncStreak;g.oilPos=snap.oilPos;g.overlayAnim=1;g.chefLookX=(g.leftHand.x+g.rightHand.x)*.5;g.chefLookY=(g.leftHand.y+g.rightHand.y)*.5}return true}
 broadcast(g,dt,paused){if(us.team.side!==3||(!partner(us,1)&&!partner(us,2)))return;this.clock-=dt;if(this.clock>0)return;this.clock=1/25;let d=g.exportNetSnapshot();d.ordersCompletedCount=g.ordersCompletedCount;d.syncStreak=g.syncStreak;d.oilPos=g.oilPos;d.paused=paused;let str=JSON.stringify(d,(k,v)=>typeof v==='number'?Math.round(v*100)/100:v);let s=us.team;if(str.length>s.board.length)return;for(let j=0;j<str.length;j++)s.board[j]=str.charCodeAt(j);s.size=str.length;s.stamp++}
 note(ctx){if(us.team.side===0||us.team.side>2)return;let waiting=!this.state||this.state.screen!=='playing'||this.state.paused;if(!waiting)return;ctx.fillStyle='#25141edb';ctx.fillRect(0,0,1920,1080);ctx.textAlign='center';ctx.font='900 50px sans-serif';ctx.fillStyle='#ffdf79';ctx.fillText(this.state?.screen==='level_complete'?`Shift over  ·  ${this.state.score} points`:'Waiting for the chef',960,514);ctx.font='bold 28px sans-serif';ctx.fillText(`You have the ${us.team.side===1?'left':'right'} paw`,960,580);ctx.fillText('Leave',1764,82)}
}
