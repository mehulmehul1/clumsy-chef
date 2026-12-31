// The same puppet parts and food actors that work the line. Two local camera sets.
import {homeLayout} from './foyer.js'
import {layout} from './route.js'
const {sin,cos,atan2,hypot,PI,min,max}=Math
const actors=new Map()
let stage=0,stamp=0
function piece(key,prop,id,parent,x,y,z,p=0,a=0,b=0,s=1,h=s,d=s){
 let t=actors.get(key)
 if(!t||t[prop]===undefined){
  let fields=prop==='platter'?{platter:{kind:id},platterLive:{cook:1}}:{[prop]:id}
  t=spawn({...fields,at:[parent,x,y,z],size:[s,h,d],rotation:[p,a,b],passable:true});actors.set(key,t)
 }else{
  if(prop==='platter'){if(t.platter.kind!==id)t.platter.kind=id}else if(t[prop]!==id)t[prop]=id
  if(t.at.x!==x||t.at.y!==y||t.at.z!==z||t.at.space!==parent)t.at=[parent,x,y,z]
  if(t.rotation.x!==p||t.rotation.y!==a||t.rotation.z!==b)t.rotation=[p,a,b]
  if(t.size.x!==s||t.size.y!==h||t.size.z!==d)t.size=[s,h,d]
 }
 t.showTick=stamp;return t
}
const body=(key,id,...args)=>piece(key,'paws',id,...args)
function food(key,id,x,y,z,s=1,a=0,p=0,b=0){return piece(key,'platter',id,stage,x,y,z,p,a,b,s)}
function burger(key,x,y,z,s,layers,t=0){
 let h=0,i=0
 for(let id of [1,...layers,0]){let tilt=sin(i*3.3+t)*.028;food(key+(i++),id,x+tilt*s,y+h*s,z,s,tilt*4+i*.59,0,tilt);h+=[.51,.171,.187,.049,.045,.68,.066,.52,.108][id]}
}
function drink(k,i,x,y,z,s){food(k,i,x,y,z,s);food(k+'straw',i+3,x+.13*s,y+.94*s,z+.04*s,s)}
function arm(key,id,u,v){let x=v[0]-u[0],y=v[1]-u[1],z=v[2]-u[2];body(key,id,2,...u,-atan2(y,hypot(x,z)),atan2(x,z),0,1,1,hypot(x,y,z))}
function hand(side,x,y,z,angle,curl){
 let i=side<0?0:1,k='hand'+i,scale=1.65
 const t=body(k,27+i,2,x,y,z,PI*.5,0,angle,scale)
 let wrist=[x+sin(angle)*.4,y-cos(angle)*.4,z],elbow=[side*1.54,.21,.35],shoulder=[side*.8,.63,.03]
 arm(k+'s',21,shoulder,elbow);arm(k+'a',25,elbow,wrist);body(k+'e',23+i,2,...elbow);body(k+'c',19+i,2,...shoulder)
 for(let j=0;j<5;j++){
  let root=body(k+'d'+j,29+i,t,-side*(.204-.096*j)*scale,0,[-.012,-.171,-.196,-.186,-.157][j]*scale,-curl,side*[.8,.18,.05,-.08,-.21][j],0,scale)
  body(k+'f'+j,31+i,root,0,0,-.099*scale,-curl*.99,0,0,scale)
 }
}
function mascot(g,t){
 const cycle=(t+1.6)%3.55, f=min(1,max(0,(cycle-.52)/1.06)), lift=4*f*(1-f)
 let nod=.045+.068*sin(t*2.8)+.19*lift,side=.055+.285*lift+.1*sin(t*1.1),roll=.11*sin(t*1.76)
 body('coat',1,2,0,.15,0,0,PI)
 let head=body('face',2,2,0,1.38+.042*sin(t*3),.04,nod,PI+side,roll)
 body('nose',4,head,0,.157+sin(t*15)*.014,-1.006);body('mouth',8,head,0,-.083,-.972)
 let blink=1-.95*Math.pow(max(0,cos(t*2.21+2.1)),175)
 for(let s of [-1,1]){
  body('ear'+s,3,head,s*.894,.72+.056*sin(t*4.7+s),.073,.154,-s*.25,-s*(.3+.08*sin(t*3.5)))
  body('white'+s,5,head,.289*s,.366,-.703,0,0,0,1,blink,1)
  body('iris'+s,6,head,.268*s-.028*lift,.35+.062*lift,-.846,0,0,0,1,blink,1)
  body('brow'+s,7,head,.31*s,.638+.047*lift,-.727,0,0,s*(-.14-.11*lift))
 }
 const hat=['classic','spicy-bandana','michelin-beret','bandit-cap','gold-crown'].indexOf(g.career.equippedHat)
 body('hat',13+max(0,hat),head,0,.847,.06,-.045,0,-.1+.04*sin(t*3),1,1+lift*.12,1)
 hand(-1,-1.53,1.25+.1*sin(t*3.3),1.04,.34+.26*sin(t*4),.14)
 // Compress, snap, release and give under the catch. Both contacts at neutral.
 const pulse=(a,b)=>cycle<a||cycle>b?0:sin(PI*(cycle-a)/(b-a))
 const dip=pulse(.04,.52)+.78*pulse(1.58,1.94),snap=pulse(.52,.84),idle=pulse(1.94,3.55)
 const a=.144*snap-.16*dip+.041*idle,x=1.105,y=1.026+.095*snap-.119*dip+.033*idle,z=1.14
 arm('hand1s',21,[.8,.63,.03],[1.49,.23,.34]);body('hand1e',24,2,1.49,.23,.34);body('hand1c',20,2,.8,.63,.03)
 arm('hand1a',25,[1.49,.23,.34],[x+.31*sin(a),y-.31*cos(a),z-.223])
 piece('turner','souvenir',1,2,x,y,z,0,0,a)
 const airborne=f>0&&f<1, spin=2*PI*f, lean=airborne?0:a
 const cx=x+.78*cos(lean)-.72*sin(lean)-.143*lift,cy=(airborne?1.026:y)+.78*sin(lean)+.72*cos(lean)+1.27*lift
 food('flip',2,cx+.09*sin(lean),cy-.09*cos(spin)*cos(lean),z-.09*sin(spin),.9,0,spin,lean)
 food('plate',12,-.52,0,1.96,.97);burger('b',-.52,.103,1.96,.96,[2,4,6,8],t)
 food('fry',10,.76,0,2.1,.87,-.21);drink('shake',13,-1.74,0,1.85,.86)
 for(let i=0;i<3;i++)food('sauce'+i,19+i,2.26+i*.51,0,1.95-.24*i,1.16,-.46)
 food('tom',5,1.65,0,2.35,.81,.26)
}
function sets(g,t){
 const chapter=g.selectedChapter,selected=(g.selectedLevel-1)%5
 piece('board','souvenir',2,3,0,0,0)
 for(let i=0;i<5;i++){
  const x=(i-2)*2.69,z=i%2?1.34:-.91,k='stop'+i,sel=i===selected,s=sel?1.32:1.14
  const rise=sel?.09+.055*sin(3*t):0,y=.02+rise,v=y+s*.108
  food(k,12,x,y,z,s)
  if(sel)piece('halo','souvenir',3,3,x,.022,z,0,t*.55,0,1.42)
  const rot=.25*sin(t*1.5+i)
  switch(chapter){
   case 1: if(i===3)food(k+'t',5,x,v,z,1.43,rot);else if(i===2)food(k+'l',7,x,v,z,1.37,rot);else burger(k+'b',x,v,z,s,i===0?[2]:i===1?[2,4]:[2,4,6,8]);break
   case 2: if(i<3)food(k+'s',19+i,x,v,z,1.46,rot);else if(i===3)for(let j=0;j<3;j++)food(k+'a'+j,19+j,x+.55*(j-1),v,z,.96,rot);else burger(k+'d',x,v,z,s,[2,4,2,4]);break
   case 3: if(i===1)burger(k+'b',x,v,z,s,[2,4,8]);else if(i===4)for(let j=0;j<3;j++)drink(k+'c'+j,j+13,x+.525*(j-1),v,z+.42*(j%2-.5),.83);else drink(k+'s',13+max(0,i-1),x,v,z,s);break
   case 4: if(i%2===0)food(k+'f',10,x,v,z,1.49,rot);else if(i===1)burger(k+'b',x,v,z,s,[2,4]);else drink(k+'s',15,x,v,z,s);break
   case 5: for(let j=0;j<2;j++)burger(k+'p'+j,x+.91*(j-.5),v,z+.44*(j-.5),.79,[2,4,j?8:6,...(i>1?[2]:[])]);break
   case 6: if(i===4)body(k+'c',17,3,x,v,z,0,rot,0,1.37);else if(i===1)drink(k+'s',14,x,v,z,s);else if(i===3)food(k+'f',10,x,v,z,1.52,rot);else burger(k+'b',x,v,z,s,[2,4,2,4,2,8]);break
  }
 }
 for(let i=0;i<3;i++)food('edge'+i,19+i,6.57-i*.68,.02,-3.5-.48*(i%2),1.35,-.6)
 food('tomato',5,-6.44,.02,3.78,1.62);food('slice',6,-5.28,.02,3.78,1.24)
}
export function showcase(view,g,mode){
 stamp++;stage=mode==='home'?2:mode==='career_map'?3:0
 const t=me?.reduceMotion?0:time.now,aspect=canvas.width/canvas.height
 if(stage===2){
  let {w,h,tall,panel}=homeLayout(),height=tall?6.22/aspect:max(5.22,6.52/(aspect*(1-panel/w)))
  let y=1.39+(tall?(.342-.5)*height:0),x=tall?.18:.145-.5*height*aspect*panel/w
  view.at=[2,x,y+1,9.9];view.rotation=[-.10067,0,0];view.camera=2*atan2(height,19.9)
  piece('kitchen','backdrop',true,2,0,0,0);mascot(g,t)
 }else if(stage===3){
  const {cam}=layout();view.at=[3,...cam.pos];view.rotation=[-cam.tilt,0,0];view.camera=cam.fov;sets(g,t)
 }
 for(let [key,item] of actors)if(item.showTick!==stamp){destroy(item);actors.delete(key)}
 return stage!==0
}
