import {firstOpen} from './bistro/games/ClumsyChefLevels.js'
import {showcase} from './showcase.js'
import {homeLayout} from "./diner.js"
import {ClumsyChef} from './bistro/games/ClumsyChef.js'
import {CLUMSY_CHEF_META} from './bistro/games/IGame.js'
import {AudioEngine} from './bistro/core/AudioEngine.js'
import {JuiceEngine} from './bistro/core/JuiceEngine.js'
import {InputManager} from './bistro/core/InputManager.js'
import {PauseOverlay} from './bistro/ui/PauseOverlay.js'
import {TutorialOverlay} from './bistro/ui/TutorialOverlay.js'
import {TouchOverlayRenderer} from './bistro/ui/TouchOverlay.js'
import {keys} from './controls.js'
import {bind} from './bistro/prefs.js'
import {seat} from './link.js'
import {scene} from './stage.js'
const picture=new OffscreenCanvas(1920,1080),ctx=picture.getContext('2d');
export const textures={orderSlip:{source:picture}}
const menuData=new Float32Array(4)
export const buffers={menuData}
export const shader=`
var<uniform> menuData:vec4f;
fn post(c:vec3f,uv:vec2f)->vec3f{
 let aspect=camera.resolution.x/camera.resolution.y;
 let p=(uv-.5)*max(vec2f(1.),vec2f(aspect*.5625,1.777778/aspect))+.5;
 if(menuData.x>0.){let h=orderSlip(uv);return mix(c,h.rgb,h.a);}
 let margin=max(abs(p.x-.5),abs(p.y-.5))-.5;
 if(margin>0.){
 let cloth=floor(p*vec2f(80.,45.));let grain=sin((p.x+p.y)*4400.)*.001;
 let gingham=.5*(fract(cloth.x*.5)+fract(cloth.y*.5));
 return vec3f(.034,.013,.009)*(1.+gingham)*smoothstep(0.,.03,margin)+grain;
 }
 let hud=orderSlip(p);return mix(c,hud.rgb,hud.a);
}`
const full=g=>["home","career_map","level_intro"].includes(g.screen)
const pad=spawn({controls:{}})
let instance=null,previous=new Set(),machine=null
function setup(t,b){seat(t);bind(b);const input=new InputManager(),audio=new AudioEngine(),juice=new JuiceEngine(),services={input,audio,juice,scene3d:scene,renderMode:'3D'};scene.ctx=ctx;instance=new ClumsyChef(services);instance.init();machine={input,audio,juice,pause:new PauseOverlay(services),tutorial:new TutorialOverlay(services),touch:new TouchOverlayRenderer(),state:'game',back:'game'};pad.shift=instance}
function read(i,a,dt){let active=false;for(const key of keys){let b=pad.controls['b'+key];if(b.held||b.pressed){active=true;i.keysDown.add(key)}else i.keysDown.delete(key)}if(i.keysDown.has('KeyP'))i.keysDown.add('Escape');
 const scale=Math.min(canvas.width/1920,canvas.height/1080);function pos(p){if(full(instance)&&machine.state==="game"){let {w,h}=homeLayout();return {x:p.x*w/canvas.width,y:p.y*h/canvas.height}}return {x:(p.x-canvas.width/2)/scale+960,y:(p.y-canvas.height/2)/scale+540}}
 let p=pos(pointer);i.lastPointerWasTouch=pointer.touch;i.pointer.isInside=p.x>=0&&p.x<=1920&&p.y>=0&&p.y<=1080&&(!pointer.touch||i.touch.menusActive);i.pointer.x=p.x;i.pointer.y=p.y;i.pointerDownCurrent=pointer.down;
 if(pointer.touch){let alive=new Set();for(let k=0;k<10;k++){const f=pointers[k]??(k===0?pointer:null);if(!f?.down)continue;alive.add(k);let {x,y}=pos(f);if(!previous.has(k))i.touch.handlePointerDown(k,x,y,'touch');else i.touch.handlePointerMove(k,x,y)}for(let k of previous)if(!alive.has(k))i.touch.handlePointerUpOrCancel(k);previous=alive}
 if(active||pointer.down){if(!a.ctx||a.ctx.state==='suspended')a.unlock();i.status.anyInputSeen=true}i.status.keyboardActive=active;i.update(dt);if(!a.ctx&&i.status.anyInputSeen)a.unlock()}
function updateGame(g,m,dt){const {input:i,audio:a,juice:j}=m;g.net.before(i,g);read(i,a,dt);if(i.system.mute.justPressed)a.toggleMute();if(g.net.guest(i,g,dt))return;
 if((i.system.tutorial.justPressed&&m.state==='game')||g.consumeTutorialRequest()){m.tutorial.open();a.stopAllLoops();m.back=m.state;m.state='tutorial';return}
 if(m.state==='tutorial'){j.step(dt);let action=m.tutorial.update(dt);if(action==='start'||action==='close')m.state=action==='start'?'game':m.back;return}
 if(m.state==='paused'){let r=m.pause.update(dt);if(r==='tutorial'){m.tutorial.open();m.back='paused';m.state='tutorial'}else if(r==='resume'||r==='restart'||r==='career_map'){m.state='game';if(r==='restart')g.restartCurrentLevel();if(r==='career_map')g.returnToCareerMap()}return}
 if(i.system.pause.justPressed&&full(g)){if(g.screen==='career_map')g.openHomeScreen();else if(g.screen==='level_intro')g.openCareerMap();else{g.onPause();m.pause.open();m.state='paused'}return}
 if(i.system.pause.justPressed){g.onPause();m.pause.open();m.state='paused';return}
 let tick=j.step(dt);if(tick>0)g.update(tick)
}
export function step(dt){if(!me)return;if(!instance){let t,b;for(let o of having('team','player'))if(o.player===me)t=o;for(let o of having('account'))b=o;if(!t||!b)return;setup(t,b)}
 const g=instance,m=machine;dt=Math.min(.05,dt);let screen=g.screen,n=g.dishesServed;if(full(g))g.career.highestUnlockedLevel=firstOpen(g.career.stats);updateGame(g,m,dt);m.input.setTouchMenusActive(m.state!=='game'||g.screen!=='playing');g.net.broadcast(g,dt,m.state!=='game');scene.mobile=m.input.touch.touchDetected;
 if(screen==='playing'&&g.screen==='level_complete')page.moment('Dinner rush · '+g.score+' points',10,6);else if(n===0&&g.dishesServed>0)page.moment('First order up!',10,4)
 let home=full(g)&&m.state==="game";for(let t of having('view')){if(showcase(t,g,home?g.screen:''))continue;t.at.space=1;t.at.x=0;t.camera=2*Math.atan(Math.tan(29*Math.PI/360)*(home?1:Math.max(1,16*canvas.height/(9*canvas.width))));t.rotation.x=-Math.atan2(20.847,6.374);t.at.y=20.847*scene.zoom;t.at.z=.15+6.374*scene.zoom}
}
let lastUI='',lastDraw=-1
on('frame',(now,dt)=>{if(!instance)return;let g=instance,m=machine,j=m.juice;let homepage=full(g)&&m.state==="game"?1:0;if(homepage&&(g.screen==='home'||g.screen==='career_map')){
 const id=[g.screen,g.selectedLevel,g.focus,g.career.equippedHat,g.career.cozyAssist,m.audio.isMuted,canvas.width,canvas.height,pointer.x,pointer.y,pointer.down].join('/')
 if(lastUI===id&&now-lastDraw<(g.screen==='home'?.04:.1))return
 lastUI=id;lastDraw=now
 }else lastUI=''
 if(menuData[0]!==homepage){menuData[0]=homepage;gpu.writeBuffer(menuData)}ctx.save();ctx.clearRect(0,0,1920,1080);scene.ctx=ctx;g.services.scene3d=scene;g.services.renderMode="3D";if(!lastUI)scene.sync(g,dt);g.render(ctx);if(m.state!=='tutorial'){j.renderParticles(ctx);j.renderFloatingTexts(ctx)}j.renderScreenFlash(ctx,1920,1080);if(m.state==='game')m.touch.render(ctx,m.input.getTouchOverlayState());if(m.state==='paused')m.pause.render(ctx,CLUMSY_CHEF_META);if(m.state==='tutorial')m.tutorial.render(ctx,CLUMSY_CHEF_META);g.net.note(ctx);ctx.restore();gpu.writeTexture(picture)})
