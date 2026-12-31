import {build,material} from 'lib/mesh'
import {sculpt} from './platterModel.js'
import {printShop} from './platterInk.js'
import {getItemVisualScale,getPlateStackHeight,getStationSurfaceY} from './platterDeck.js'
export {attributes} from 'lib/mesh'
export const schema={kind:'u8'}
export const local=true
export const pointerEvents='none'
export const textures={bistroInk:{source:printShop()}}
const names=['bun','bottom-bun','patty','cheese','cheese-melt','tomato-whole','tomato-sliced','lettuce-whole','lettuce-shredded','fries-raw','fries-cooked','fries-burnt','plate','drink-cola','drink-orange','drink-berry','straw-cola','straw-orange','straw-berry','bottle-ketchup','bottle-mayo','bottle-mustard','sauce-ketchup','sauce-mayo','sauce-mustard','tank','hose']
const ids=Object.fromEntries(names.map((n,i)=>[n,i]))
ids['top-bun']=0;ids['patty-raw']=ids['patty-cooked']=ids['patty-burnt']=2
export function mesh(m,lod,t){build(m,g=>sculpt(g,names[t.platter.kind]))}
export const shader=material({}, {},0,{
 vertex:`c.local=v.at;`,
 fragment:`
 let k=c.thing;
 let which=i32(platter_kind(k));
 let mood=platterLive_mood(k);
 let hover=platterLive_hover(k);
 let cook=platterLive_cook(k);
 let burn=platterLive_burn(k);
 let p=c.local;
 let rim=1.-saturate(dot(normal,normalize(camera.at-c.at)));
 var spot=p.xz/.74;
 if(which==0){
   let toast=smoothstep(.3,.52,p.y);
   s.color*=mix(vec3f(.73,.6,.5),vec3f(1.13,1.28,1.17),toast);
   spot=(p.xz-vec2f(0.,.135))/.76;
 }else if(which==2){
   let cut=sin(p.x*32.+sin(p.z*33.))*sin(p.z*23.+sin(p.x*31.));
   let marble=smoothstep(.21,.68,cut)*.38;
   let rawMeat=mix(vec3f(.85,.147,.17),vec3f(1.,.48,.48),marble);
   let grill=max(smoothstep(.52,.81,sin((p.x+p.z)*32.)),smoothstep(.66,.9,sin((p.x-p.z)*32.)));
   let browning=mix(rawMeat,vec3f(.15,.033,.012),smoothstep(.35,.99,cook));
   let charred=mix(browning,vec3f(.013,.004,.002),grill*smoothstep(.65,.99,cook));
   s.color=mix(charred,vec3f(.011,.007,.006),smoothstep(0.,.85,burn));
   let pulse=sin(camera.time*10.+p.x*12.)*.35+.65;
   s.emissive=s.color*.14+vec3f(1.8,.25,.005)*burn*pulse*(1.-smoothstep(.015,.16,abs(cut)));
   spot=p.xz/.85;
 }else if(which==5){
   spot=(p.xz-vec2f(0.,.219))/vec2f(.605,.46);
 }else if(which==9){
   s.color=mix(s.color,vec3f(1.,.586,.015),cook);
 }else if(which==10||which==11){
   spot=vec2f(p.x/.45,(.306-p.y)/.46);
   if(p.z<.17){spot.x=6.;}
 }else if(which>=13 && which<=15){
   spot=(p.xz-vec2f(0.,.109))/.58;
 }else if(which>=19 && which<=21 && p.y>.225 && p.y<.485){
   let uv=vec2f((f32(which-19)+fract(atan2(p.x,p.z)/3.141593+.5))/3., (129.+(.485-p.y)*238.)/192.);
   s.color=textureSampleLevel(bistroInk,linearSampler,uv,0.).rgb;
 }
 // Espresso ink at the silhouette, warm candy-coloured light just inside it.
 s.color*=1.-.69*smoothstep(.65,.92,rim);
 s.emissive+=s.color*(.055+.21*smoothstep(.39,.66,rim));
 if(hover>0.){s.emissive+=select(vec3f(.01,.7,.97),vec3f(.98,.085,.053),hover>1.)*smoothstep(.38,.74,rim);}
 if(mood>0. && max(abs(spot.x),abs(spot.y))<.47){
   let uv=vec2f((spot.x+mood-.5)/6.,(spot.y+.5)*.6666667);
   let decal=textureSampleLevel(bistroInk,linearSampler,uv,0.);
   var ink=decal.rgb;
   if((which==2 && cook>.5) || (which>=13 && which<=15)){
     let cream=vec3f(1.,.80,.50);
     // Rim the eyes instead of reversing eye and catchlight colors.
     let du=vec2f(.0055,0.);let dv=vec2f(0.,.022);
     let stroke=max(max(textureSampleLevel(bistroInk,linearSampler,uv+du,0.).a,textureSampleLevel(bistroInk,linearSampler,uv-du,0.).a),max(textureSampleLevel(bistroInk,linearSampler,uv+dv,0.).a,textureSampleLevel(bistroInk,linearSampler,uv-dv,0.).a));
     s.color=mix(s.color,cream,stroke*.82);
     s.emissive=mix(s.emissive,cream*.1,stroke);
     if(mood==5.){ink=cream;}
   }
   s.color=mix(s.color,ink*.57,decal.a);
   s.emissive=mix(s.emissive,ink*.5,decal.a);
   s.roughness=mix(s.roughness,.89,decal.a);
 }
 `})

// Reuse stable IDs even if the network interval replaces the game arrays.
const actors=new Map()
let frame=0,seconds=0
function model(id,name,x,y,z,scale=1,height=scale,yaw=0,pitch=0,roll=0,mood=0,cook=0,burn=0,hover=0){
  let r=actors.get(id)
  const kind=ids[name]??0
  if(!r){
    const t=spawn({platter:{kind},platterLive:{mood,cook,burn,hover},passable:true,at:[1,x,y,z],size:[scale,height,scale],rotation:[pitch,yaw,roll]})
    r={t,s:0,v:0,x,z,dx:0,dz:0};actors.set(id,r)
  }else{
    const t=r.t
    if(t.platter.kind!==kind)t.platter.kind=kind
    if(t.at.x!==x||t.at.y!==y||t.at.z!==z)t.at=[1,x,y,z]
    if(t.size.x!==scale||t.size.y!==height)t.size=[scale,height,scale]
    if(t.rotation.y!==yaw||t.rotation.x!==pitch||t.rotation.z!==roll)t.rotation=[pitch,yaw,roll]
    const fx=t.platterLive
    if(fx.mood!==mood)fx.mood=mood
    if(fx.cook!==cook)fx.cook=cook
    if(fx.burn!==burn)fx.burn=burn
    if(fx.hover!==hover)fx.hover=hover
  }
  r.frame=frame
  return r
}
function shade(id,x,y,z,radius,elev,hover=0){
  const key=id+'s',d=radius*2*Math.min(1.5,1+elev*.56)
  const alpha=Math.max(.08,.46-elev*.31)
  const at=[1,x+.034+elev*.078,y+.009,z+.026+elev*.06]
  let r=actors.get(key)
  if(!r){
    const t=spawn({platterShade:{alpha,hover},passable:true,at,size:[d,1,d]})
    r={t};actors.set(key,r)
  }else{
    r.t.at=at;r.t.size=[d,1,d];r.t.platterShade.alpha=alpha;r.t.platterShade.hover=hover
  }
  r.frame=frame
}
const clamp=x=>Math.max(-.09,Math.min(.09,x))
const depths=Object.fromEntries([...names,'top-bun','patty-cooked','patty-burnt'].map(k=>[k,getPlateStackHeight([k])]))
function dishes(p,dt){
  const id='p'+p.id,x=(p.x-960)*.01,z=(p.y-540)*.01,base=getStationSurfaceY(p.x,p.y),lift=p.heldBy?.5:0,y=base+lift
  const bounce=p.bounce||0,w=1+bounce*.15,h=1-bounce*.2
  const r=model(id,'plate',x,y,z,w,h)
  shade(id,x,base,z,1.22*w,lift)
  const speed=dt>.0001?-.012/dt:0,lag=Math.min(1,dt*12)
  r.dx+=(clamp((x-r.x)*speed)-r.dx)*lag;r.dz+=(clamp((z-r.z)*speed)-r.dz)*lag
  r.x=x;r.z=z
  if(!p.layers.length)return
  shade(id+'c',x,y+.104*h,z,.534*w,0)
  let offset=.109
  for(let i=0;i<p.layers.length;i++){
    const name=p.layers[i],cover=i===p.layers.length-1,melt=name==='cheese'&&i>0&&p.layers[i-1]==='patty-cooked'
    const sway=i*.22,top=name==='top-bun',meat=name.startsWith('patty'),burnt=name==='patty-burnt'
    model(id+'/'+i,melt?'cheese-melt':name,x+Math.sin(i*2.3)*.03+r.dx*sway,y+offset*h,z+r.dz*sway,w*.72,h*.72,top?.035:i*.25,0,0,cover&&(meat||top)?burnt?5:1:0,meat?1:0,burnt?1:0)
    offset+=depths[name]||.072
  }
}
function ingredient(a,dt,left,right){
  const id='i'+a.id,name=a.kind,held=!!a.heldBy
  const x=(a.x-960)*.01,z=(a.y-540)*.01,base=getStationSurfaceY(a.x,a.y)
  const t=seconds,meat=name.startsWith('patty'),soda=name.startsWith('drink'),boxed=name==='fries-cooked'||name==='fries-burnt'
  const oil=name==='fries-raw'&&!held&&a.z<12&&a.x>=256&&a.x<=526&&a.y>=194&&a.y<=406
  let hover=0
  if(!held&&!a.delivering){
    const l=left?Math.hypot(a.x-left.x,a.y-left.y):9999,r=right?Math.hypot(a.x-right.x,a.y-right.y):9999
    if(Math.min(l,r)<135)hover=l<=r?1:2
  }
  const elev=held?.5:Math.max(0,a.z||0)*.018+(hover?.03+.03*Math.sin(t*14):0)
  const y=base+elev-(oil?.075+Math.sin(t*16+a.id)*.015:0)
  const old=actors.get(id),v=old?.v||0,s=old?.s||0
  const nextV=v+(-280*((a.squish||0)*.35+s)-14*v)*dt
  const sy=Math.max(.45,Math.min(1.65,1+s+nextV*dt)),fac=getItemVisualScale(name)*(hover?1.08:1)
  const w=fac/Math.sqrt(sy),h=fac*sy
  const yaw=held?0:(a.rotation||0),pitch=meat&&a.z>6?yaw*.6:boxed?-.34:0,roll=oil?Math.sin(t*13+a.id)*.04:0
  const burn=name==='patty-burnt'?1:(a.burnProgress||0),cook=meat&&name!=='patty-raw'?1:(a.cookProgress||0)
  const faced=meat||soda||boxed||name==='bun'||name==='tomato-whole'
  const mood=!faced?0:burn>.35?5:held?3:a.z>40||Math.abs(a.vz)>50?4:a.squish>.62?2:meat&&cook<.45?3:1
  const r=model(id,name,x,y,z,w,h,yaw,pitch,roll,mood,cook,burn,hover)
  r.s=sy-1;r.v=nextV
  if(soda){
    const angle=Math.sin(9*t+a.id)*(held?.14:Math.min(.22,.02+Math.hypot(a.vx,a.vy)*.00036))
    model(id+'a','straw-'+name.slice(6),x+(.08*Math.cos(yaw)-.04*Math.sin(yaw))*w,y+.902*h,z-(.04*Math.cos(yaw)+.08*Math.sin(yaw))*w,w,h,yaw,0,angle)
  }
  if(!oil)shade(id,x,base,z,.568*w/fac,elev,hover)
}
function tool(a,isTank){
  const x=(a.x-960)*.01,z=(a.y-540)*.01,base=getStationSurfaceY(a.x,a.y),lift=a.heldBy?.5:0,y=base+lift
  if(isTank){
    model('ext','tank',x,y,z)
    model('horn','hose',x,y,z,1,1,Math.PI-(a.nozzleAngle??Math.PI))
    shade('ext',x,base,z,.484,lift)
  }else{
    const k='bottle-'+a.kind,s=Math.sin((a.squirtAnim||0)*Math.PI),q=.28*s
    model(k,k,x,y,z,1-q,1+q*.5,0,a.heldBy?-.14-1.84*s:0)
    shade(k,x,base,z,.367,lift)
  }
}
export function sync(game,dt){
  dt=Math.max(0,Math.min(dt||0,.05));seconds+=dt;frame++
  const {plates=[],items=[],sauceBottles=[],extinguisher}=game
  let busy=0
  for(const p of plates){dishes(p,dt);busy|=p.heldBy}
  for(const b of sauceBottles){tool(b,false);busy|=b.heldBy}
  if(extinguisher&&game.isFireEnabled()){tool(extinguisher,true);busy|=extinguisher.heldBy}
  for(const a of items)busy|=a.heldBy
  for(const a of items)ingredient(a,dt,busy&1?null:game.leftHand,busy&2?null:game.rightHand)
  for(const [key,r] of actors)if(r.frame!==frame){destroy(r.t);actors.delete(key)}
}
