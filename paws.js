// Clumsy Chef's two local articulated puppets. One geometry key per rigid piece;
// the grab point is the centre of the broken circle, ahead of the stitched cuff.
import {build,material} from 'lib/mesh'
export {attributes} from 'lib/mesh'
import {paint} from './pawsArt.js'
import {getStationSurfaceY as deck,getItemHeight,getPlateStackHeight,toWorldX as X,toWorldZ as Z} from './bistro/render3d/Render3DTypes.js'
export const schema='u8'
export const local=true
export const pointerEvents='none'
export const shader=material({}, {}, 0, {fragment:`
 let rimPaw = abs(dot(normalize(camera.at-s.at), s.normal));
 s.color *= mix(vec3f(0.29,0.22,0.33),vec3f(1.),smoothstep(.075,.34,rimPaw));
`})
export function mesh(m,lod,t){build(m,g=>paint(g,t.paws))}

const {sin,cos,abs,hypot,PI,atan2,min,max}=Math
const clamp=(a,b,c)=>min(c,max(b,a)), mix=(a,b,u)=>a+(b-a)*min(1,u)
const cast={}, springs={}
let frame=0,clock=0,chefX=0,turn=0,lookX=0,lookZ=0,blink=3.2,dt=0
function part(name,id,parent,x,y,z,pitch=0,yaw=0,roll=0,w=1,h=w,d=w){
 let t=cast[name]
 if(!t||t.paws===undefined)t=cast[name]=spawn({paws:id,passable:true,at:[parent,x,y,z],rotation:[pitch,yaw,roll],size:[w,h,d]})
 else {
  if(t.paws!==id)t.paws=id
  t.at=[parent,x,y,z];t.rotation=[pitch,yaw,roll]
  if(w!==t.pw||h!==t.ph||d!==t.pd)t.size=[w,h,d]
 }
 t.pw=w;t.ph=h;t.pd=d;t.pframe=frame
 return t
}
function spring(name,target,k=180,c=14){
 const a=springs[name]??(springs[name]={x:target,v:0})
 a.v+=(k*(target-a.x)-c*a.v)*dt
 return a.x+=a.v*dt
}
const hats=['classic','spicy-bandana','michelin-beret','bandit-cap','gold-crown']
function chef(g,left,right){
 const mood=g.chefMood||'happy',dizzy=mood==='dizzy',sweat=mood==='sweat',star=mood==='star'
 const sum=X(left.x)+X(right.x), z=(Z(left.y)+Z(right.y))*.5, bob=.025*sin(clock*2.8), lean=clamp(.08*(4.5-z),0,.55)
 chefX=mix(chefX,clamp(sum*.42,-4.4,4.4),8*dt)
 // Favor the working paw. A tossed ingredient draws the chef’s attention.
 const pull=l=>1+min(3,hypot(l.vx,l.vy)/125)+2*l.grabLerp
 const favor=pull(right)/(pull(left)+pull(right))
 let speed=1200,tx=mix(X(left.x),X(right.x),favor),tz=mix(Z(left.y),Z(right.y),favor)
 for(const item of g.items){const n=item.vx**2+item.vy**2;if(n>speed){speed=n;tx=X(item.x);tz=Z(item.y)}}
 lookX=mix(lookX,tx,dt*8);lookZ=mix(lookZ,tz,dt*8)
 // The snout points along local -Z. Keep its target on the prep surface.
 const neckZ=4.50-lean*.20, neckY=1.19+bob
 const toward=max(1.25,neckZ-lookZ), side=chefX-lookX
 const bearing=atan2(side,toward)
 turn=mix(turn,clamp(bearing,-.84,.84),9*dt)
 const drop=neckY+.32-deck(960+lookX*100,540+lookZ*100)
 const nod=-clamp(atan2(drop,hypot(side,toward)),.18,.59)
 const aimX=clamp((turn-bearing)*.095,-.046,.046),aimY=-.018
 const coatYaw=clamp((left.y-right.y)*.0008,-.32,.32)
 part('coat',1,1,chefX,.033+bob*.5,4.67-lean*.2,0,coatYaw)
 const head=part('face',2,1,chefX,neckY,neckZ,spring('nod',nod,132,22),turn,dizzy?.13*sin(clock*8):0)
 part('nose',4,head,0,.157+spring('twitch',.014*sin(clock*15),260,15),-1.006)
 part('mouth',sweat||dizzy?9:8,head,0,-.083,-.972)
 blink-=dt
 if(blink<0)blink=3.6+.76*sin(clock*11)
 let lid=blink<.15?1-.907*sin(blink/.15*PI):1
 for(let s=-1;s<=1;s+=2){
  const ear=spring('ear'+s,sweat?.77-.05*sin(clock*22):star?.135-.08*sin(clock*14):dizzy?(s<0?.85:.25)-sin(clock*5)*.14:.3-.04*sin(clock*3.5),140,10)
  part('ear'+s,3,head,.877*s,.842-.375*ear,.073,-.57,-s*.25,-s*ear,.996,.987,1)
  part('white'+s,5,head,.289*s,.366,-.703,0,0,0,1,lid,1)
  const moodEye=star||dizzy
  part('pupil'+s,star?10:dizzy?11:6,head,.289*s+(moodEye?0:aimX),.366+(moodEye?0:(aimY-.009)*lid),-.846,0,0,moodEye?-s*clock*(star?5:7):0,1,lid,1)
  part('brow'+s,7,head,.31*s,star?.677:sweat?.573:.626,-.727,0,0,s*(star?-.25:sweat?.3:dizzy?.2:-.12))
 }
 for(let i=0;i<3;i++){
  if(sweat){const c=(clock*2.2+i*.333)%1;part('drop'+i,12,head,i===1?.654:-.72+i*.064,.954-c*.754,-.611,0,0,0,max(.005,sin(PI*c)))}
  if(dizzy){const a=clock*4.2+i*2*PI/3;part('star'+i,10,head,.905*cos(a),1.075+.165*sin(a),-.63+.127*cos(a),0,0,clock*6)}
 }
 const busy=(hypot(left.vx,left.vy)+hypot(right.vx,right.vy))*.0005
 const stretch=clamp(1+spring('toque',star||g.feverActive?.215:0,95,9.5),.78,1.33), thin=1/Math.sqrt(stretch)
 part('hat',13+max(0,hats.indexOf(g.career?.equippedHat)),head,0,.826,.20,.115,0,spring('flop',clamp(-busy*.13,-.126,0),95,9.5),thin,stretch,thin)
}

const sizes=[1.15,1,1.06,.953,.865], roots=[[.216,-.015,-.012],[.168,.011,-.171],[.055,.018,-.196],[-.064,.012,-.186],[-.169,.005,-.157]], stiff=[270,240,210,185,160]
const open=[.038,.062,.064,.062,.058], victory=[-.85,1.05,1.05,1.05,1.05], barrel=[.62,.8,.84,.82,.78], cradle=[.28,.44,.46,.44,.4], cupped=[.186,.208,.218,.208,.19], pinch=[.3,.312,.288,.2,.14], fan=[.74,.18,.057,-.078,-.205]
function limb(name,id,a,b){
 const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2]
 part(name,id,1,...a,-atan2(y,hypot(x,z)),atan2(x,z),0,1,1,max(.002,hypot(x,y,z)))
}
function arm(g,l,r,i,props){
 const s=i*2-1,key=i?'right':'left',id=i+1,x=X(l.x),z=Z(l.y),grip=l.grabLerp,hit=l.slapFlash
 let kind=g.items.find(t=>t.heldBy===id)?.kind
 if(!kind&&g.plates.some(t=>t.heldBy===id))kind='plate'
 if(!kind&&g.sauceBottles.some(t=>t.heldBy===id))kind='bottle'
 if(!kind&&g.extinguisher?.heldBy===id)kind='fire-extinguisher'
 const tall=kind==='bottle'||kind==='fire-extinguisher'||kind==='cup'||kind?.startsWith('drink'), plate=kind==='plate',round=kind&&/bun|tomato-whole|fries/.test(kind)
 const cheer=!kind&&grip<.35&&l.celebrateTimer>0, anticipating=!kind&&grip>.02&&grip<.25
 const angles=cheer?victory:tall?barrel:plate?cradle:round?cupped:kind?pinch:open
 const surface=deck(l.x,l.y),y0=surface+(tall?1:plate?.744:kind?.879:.51-grip*.104)
 const start=[chefX+.826*s,.358,4.4-clamp((4.32-z)*.15,0,.94)]
 const reach=min(1,hypot(start[0]-x,start[2]-z)/4.8),ex=(x+start[0])*.5+s*(1-.45*reach)*1.18,ez=(start[2]+z)*.5-s*.14*(1-reach)
 const yaw=clamp(atan2(ex-x,max(.85,ez-z))*.76,-.83,.83)
 const handSize=1.34, offset=plate?1.087:tall?.78:kind?.83:.57
 const px=x+sin(yaw)*offset,pz=z+cos(yaw)*offset
 let floor=y0,target=surface+.027, arch=0
 // Cylinder clearance at both hand sockets and along the swept forearm.
 for(const [ox,oz,rad,top] of props){
  const dist=hypot(ox-x,oz-z),delta=min(dist,hypot(ox-px,oz-pz))
  const u=clamp((rad+.29-delta)/.32,0,1)
  floor=max(floor,mix(y0,top+.32,u*u*(3-2*u)))
  if(dist<rad+.24)target=max(target,top+.069)
  const t=clamp(((ox-ex)*(px-ex)+(oz-ez)*(pz-ez))/max(.001,(px-ex)**2+(pz-ez)**2),0,1)
  const near=hypot(ex+(px-ex)*t-ox,ez+(pz-ez)*t-oz)
  arch=max(arch,(top+.18)*clamp((rad+.19-near)*5,0,1))
 }
 // Let a hand pass in front of the chef at the near lip.
 const across=clamp((1.86-hypot(px-chefX,pz-4.18))/.64,0,1)
 floor=max(floor,across*2.49)
 const crossing=i?max(0,1-hypot(l.x-r.x,l.y-r.y)/120)*.42:0
 const py=max(floor-.1,spring(key+'lift',floor,372,30))+crossing+.45*hit+(cheer?.25:0)
 const roll=spring(key+'roll',-s*(tall?.82:cheer?1.21:.057),200,19)+sin(l.wobblePhase*(l.dizzyTimer?1.8:1))*(l.dizzyTimer?.234:kind?0:.04)
 const tilt=anticipating?.034:plate?-.045:kind?-.157:-.09
 const squash=clamp(1+spring(key+'slap',hit*.23,280,14),.65,1.4),scale=handSize/Math.sqrt(squash)
 const wrist=[px+sin(yaw)*scale*.27,py+scale*(.028-.27*sin(tilt)),pz+cos(yaw)*scale*.27]
 const elbow=[ex,max(arch,py+.196,(py+start[1])*.5+1.046-.17*reach),ez+.248]
 part(key+'root',19+i,1,...start)
 limb(key+'upper',21,start,elbow)
 part(key+'elbow',23+i,1,...elbow,0,atan2(ex-wrist[0],elbow[2]-wrist[2]))
 limb(key+'lower',25,elbow,wrist)
 const hand=part(key,27+i,1,px,py,pz,tilt,yaw,roll,scale,handSize*squash,scale)
 if(!kind)part(key+'focus',33+i,1,x,target,z,0,0,0,1-.2*grip)
 for(let j=0;j<5;j++){
  const label=key+j,[dx,dy,dz]=roots[j],curl=spring(label,angles[j]+(angles===open?grip*.328:0),stiff[j],16)
  const spread=spring(label+'fan',s*fan[j]*(cheer?(j===0?1.75:.32):anticipating?1.62:kind?.618:1),stiff[j]*.8,14)
  const f=scale*sizes[j]
  const root=part(label,29+i,hand,-s*dx*scale,dy*scale,dz*scale,-curl,spread,0,f)
  part(label+'tip',31+i,root,0,0,-.098*f,-curl*(j?1.38:cheer?.29:1.08),0,0,f,f,j?f:f*.644)
 }
}
let impact=null,elapsed=0,wasSlapped=false
function thief(r){
 if(r?.active&&r.slapped&&!wasSlapped){impact=[X(r.x),deck(r.x,r.y)+.42,Z(r.y)];elapsed=0}
 wasSlapped=!!(r?.active&&r.slapped)
 if(impact){
  elapsed+=dt;const t=elapsed,u=t/.75,[x,y,z]=impact
  if(u<1){
   part('pop',47,1,x,y,z,0,t*5,0,max(.005,u<.25?.1+5.4*u:1.935*(1-u)))
   part('wave',48,1,x,y,z,0,0,0,.163+u*3,.92-.89*u,.163+u*3)
   for(let j=0;j<10;j++){
    const a=j*.628+.13*sin(j*21),v=3.12+.84*cos(j*7)
    part('spark'+j,49,1,x+sin(a)*t*v,y+t*(2.5+sin(4*j)-5*t),z+cos(a)*t*v,0,a,0,max(.003,1-u))
   }
  }
  if(t>1.04)impact=null
 }
 if(!r?.active||r.slapped&&!impact)return
 const b=r.slapped,t=b?elapsed:0,q=r.scurryPhase||0,w=.07*sin(2.5*q),a=-(r.angle||0)-PI*.5
 let x=X(r.x),y=deck(r.x,r.y)+.045+.042*abs(sin(q*2.6)),z=Z(r.y)
 if(b){x=impact[0]+(impact[0]<0?-4:4)*t;y=impact[1]+t*(5.6-6.75*t);z=impact[2]-3.4*t}
 const k=1.62,body=part('thief',42,1,x,y+.18*k,z,-.14+t*24,a+t*18,t*32,k)
 part('mask',b?41:40,body,0,.145*k,-.05*k,.896+.051*sin(q*5.2),0,w,k*1.18)
 part('loot',44,body,.095*k,.011*k,.084*k,.25+.142*sin(5.2*q),0,-.35,k)
 part('tail',43,body,0,-.061*k,.083*k,.14*cos(15*clock),.38*sin(19*clock),0,k)
 for(let s=-1;s<=1;s+=2)part('boot'+s,45,body,.054*k*s,-.08*k,0,-s*.92*sin(q*2.8),0,0,k)
 if(r.stolenItemId==null)part('fry',46,body,.5*w*k,.278*k+abs(w)*.35+t*1.8,.073*k,.18+t*12,.35,w,k)
}
export function sync(game,seconds){
 const l=game.leftHand,r=game.rightHand
 if(!l||!r)return
 frame++;dt=clamp(seconds||0,0,.05);clock+=dt*(game.currentLevel?.kind==='rush'&&game.timeRemaining<=30?1.18:1)
 chef(game,l,r)
 const props=[[7.78,2.5,.64,.94],[7.78,-.72,.5,.64]]
 for(let i=-1;i<=1;i++)props.push([5.28+i*.82,-.81,.83,1.88])
 function add(t,rad,height){if(t&&!t.heldBy&&!t.delivering)props.push([X(t.x),Z(t.y),rad,deck(t.x,t.y)+height])}
 for(const p of game.plates)add(p,.82,.094+getPlateStackHeight(p.layers))
 for(const p of game.items)add(p,.46,getItemHeight(p.kind)+min(.85,max(0,p.z)*.018))
 for(const p of game.sauceBottles)add(p,.34,1.04)
 if(game.isFireEnabled?.())add(game.extinguisher,.42,1.46)
 arm(game,l,r,0,props);arm(game,r,l,1,props);thief(game.rat)
 for(const name in cast)if(cast[name].pframe!==frame){destroy(cast[name]);delete cast[name]}
}
