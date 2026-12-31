import {sync as paws} from "./paws.js"
import {sync as galley} from "./galley.js"
import {sync as platter} from "./platter.js"
import {getStationSurfaceY} from './bistro/render3d/Render3DTypes.js'

const D=Math.hypot(20.847,6.374),s=20.847/D,c=6.374/D,F=540/Math.tan(29*Math.PI/360)
const sparks=[]
function spray(style,tint,count){return (at,b,n)=>{
 let size=Math.min(56,Math.floor((typeof n==='number'?n:count)*detail*detail));const tone=typeof b==='string'?b:tint;
 for(let i=0;i<size&&sparks.length<380;i++){
 const a=Math.random()*Math.PI*2,spd=(.3+Math.random()*2.7),steam=style==='steam';
 sparks.push({style,tone,x:at.x,y:at.y,z:at.z,dx:Math.cos(a)*spd*(steam?.2:1),dz:Math.sin(a)*spd*(steam?.3:1),dy:steam?1.4:1.2+Math.random()*2,t:0,end:(steam?.85:style==='paper'?1.1:.44)*(.75+Math.random()*.5),r:steam?8:3+Math.random()*4,angle:a})
 }}}
function ring(at,color='#ffe567'){sparks.push({style:'ring',tone:typeof color==='string'?color:'#ffe567',x:at.x,y:at.y,z:at.z,t:0,end:.46,dx:0,dy:0,dz:0,r:1,angle:0})}
const vfx={spawnZenPulse:ring,spawnCatchStarburst:spray('star','#fff484',12),spawnSodaFizz:spray('dot','#fff1e1',5),spawnSauceSquirt:spray('dot','#eb5026',9),spawnThrowRing:ring,spawnChopSplash:spray('dot','#e2482a',9),spawnHandSlapStarburst:spray('star','#fff492',15),spawnAlleyOopStar:spray('star','#feae38',2),spawnTrashPoof:spray('steam','#c5cbda',10),spawnFryerBoil:spray('dot','#fff9af',3),spawnSteamRibbon:spray('steam','#fff6e9',1),spawnEmberBurst:spray('dot','#ffa425',6),spawnGreaseSizzle:spray('dot','#ffb14a',2),spawnSizzleBubbles:spray('dot','#fff3b4',2),spawnBurnSmoke:spray('steam','#443842',2),spawnStackRing:ring,spawnBellWaves:ring,spawnOrderConfetti:spray('paper','#fc4986',32),spawnExtinguisherFoam:spray('steam','#ffffff',5)}
export const scene={vfx,mobile:false,get zoom(){return this.mobile?1.06:1},
 projectToScreen(x,y,z){const k=F/(D*this.zoom-s*y-c*(z-.15));return {x:960+k*x,y:540+k*(s*(z-.15)-c*y)}},
 screenToCounterLogical(x,y,h){let q=(y-540)/F,k=(s*D*this.zoom-h)/(s+q*c);return {x:960+(x-960)*k/F*100,y:555+100*(c*D*this.zoom+k*(s*q-c))}},
 drawUiIcon3D(){return false},updateScene(dt,state){this.kitchen=state},getHudContext(){return this.ctx},
 sync(g,dt){this.dt=dt;paws(g,dt);galley(g,dt);platter(g,dt);},
 garnish(g){let ctx=this.ctx;if(g.screen!=='playing')return;ctx.save();if(g.oilTimer>0)g.renderOliveOilSlick(ctx);if(g.fireLevel>0)g.renderGrillFire(ctx);if(g.highFiveActive)g.renderHighFiveZone(ctx);g.renderFoamPuffs(ctx);g.renderSlapBursts(ctx);
 for(let it of g.items){if(it.heldBy)continue;let p=this.projectToScreen((it.x-960)*.01,getStationSurfaceY(it.x,it.y)+.34,(it.y-540)*.01);if(it.cookProgress>0&&it.cookProgress<1)g.drawProgressRing(ctx,p.x,p.y-40,it.cookProgress,'#ffb335','#42f598');else if(it.burnProgress>0)g.drawProgressRing(ctx,p.x,p.y-40,it.burnProgress,'#faba27','#ff452b')}
 const dt=Math.min(.06,this.dt);for(let i=sparks.length-1;i>=0;i--){let a=sparks[i];a.t+=dt;if(a.t>a.end){sparks.splice(i,1);continue}let f=a.t/a.end;let p=this.projectToScreen(a.x+a.dx*a.t,a.y+a.dy*a.t-(a.style==='steam'?0:2*a.t*a.t),a.z+a.dz*a.t);ctx.save();ctx.translate(p.x,p.y);ctx.globalAlpha=1-f;ctx.fillStyle=a.tone;let r=a.r;
 if(a.style==='ring'){ctx.strokeStyle=a.tone;ctx.lineWidth=6*(1-f);ctx.beginPath();ctx.ellipse(0,0,35+88*f,29+76*f,0,0,Math.PI*2);ctx.stroke()}
 else if(a.style==='paper'){ctx.rotate(a.angle+f*10);ctx.fillStyle=['#45dbea','#ff487a','#ffdc63','#fcfaf4'][i%4];ctx.fillRect(-r*.6,-r,r*1.2,r*2)}
 else if(a.style==='star'){ctx.rotate(a.angle+f);ctx.beginPath();for(let j=0;j<8;j++){let l=r*(j%2?.58:2);ctx.lineTo(Math.sin(j*Math.PI/4)*l,Math.cos(j*Math.PI/4)*l)}ctx.fill()}
 else{if(a.style==='steam'){ctx.globalAlpha*=.22;r*=1+f*2}ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill()}ctx.restore()}
 ctx.restore()}}
