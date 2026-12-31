// Back of house, seen through the pass. The work surface is the zero datum.
import {build,material} from 'lib/mesh'
export {attributes} from 'lib/mesh'
export const schema='bool', local=true
export const pointerEvents='none'
export const shader=material({}, {}, 0, {fragment:`
 let p=c.local;
 if (p.z < -2.) {
   // Warm pool under the spun enamel shade; keep the centre bay in shade.
   let delta=vec3f(4.54,3.39,-2.94)-p;
   let glow=max(0.,delta.y+.25)/(1.+dot(delta,delta));
   let bay=smoothstep(1.1,3.7,abs(p.x));
   var occlusion=.53+.27*bay;
   if (p.z < -4.37) {
     let shelf=min(abs(p.y-1.17),abs(p.y+.12));
     occlusion*=.52+.48*smoothstep(.0,.41,shelf);
     occlusion*=1.-.24*smoothstep(4.,5.,p.y);
   }
   s.color*=occlusion;
   s.emissive+=s.color*vec3f(2.5,1.25,.44)*glow*glow*2.;
 } else if (p.y>-.03 && p.z>.89 && p.z<5.85) {
   // Long flame grain along each slab of maple.
   let row=floor((p.z-.9)*3.2);
   let f=p.x*1.95+row*17.;
   let v=p.z*100.+1.85*sin(f)+.8*sin(2.4*f+p.z*14.);
   let grain=.05*sin(v)+.032*sin(v*2.25)+.025*sin(v*.33);
   s.color*=.95+grain;
 }
`})
const ink='#252132',petrol='#13434b',jade='#327979',oak='#8d492d',red='#bf2630',lip='#f34a37',cream='#f2d6a3',brass='#e7a446',bronze='#996035',copper='#dc6a36',steel='#acbfb9'
export function mesh(m){build(m,g=>{
 const paint=(col,rough=.5,metal=0)=>g.color(col).roughness(rough).metalness(metal)
 const box=(col,x,y,z,w,h,d,b=0,r=.5,t=0)=>paint(col,r,t).box([x-w/2,y-h/2,z-d/2],[x+w/2,y+h/2,z+d/2],b)
 const rod=(col,a,b,r,R=r,n=10)=>paint(col,.32,.36).cylinder(a,b,r,R,n)
 const lathe=(col,points,n=18,t=.1)=>paint(col,.32,t).lathe(points,n)
 const at=(x,y,z,fn)=>{g.save().translate(x,y,z);fn();g.restore()}
 // Maple strips with staggered finger joints and a double rolled red nosing.
 box('#692330',0,-.23,3.35,29,.40,5.3,.06)
 for(let j=0;j<16;j++){
  let x=-15
  for(let i=0;x<14;i++){
   let w=3.1+((j*11+i*7)%13)*.155
   box(['#c47b46','#b3693b','#d1854a','#c77841','#d18a55','#bb713a','#cf8448'][(i+3*j)%7],x+w/2,-.071,1.05625+j*.3125,w-.003,.142,.311,.006,.47)
   x+=w
  }
 }
 for(let z of [.8,5.94]){
  box(red,0,-.128,z,29,.256,.21,.038,.26)
  box(lip,0,-.01,z,29,.02,.07,.008,.28)
  box(cream,0,-.115,z+.104,29,.03,.01,.004)
 }
 // Tile field in running bond. Only the front bevel and face need drawing.
 box('#14363c',0,2.6,-4.565,31,13,.10)
 const glazes=['#307879','#377f7d','#367978','#2e716f','#377875','#2e7375','#317a78']
 for(let j=0;j<21;j++)for(let i=0;i<34;i++){
  const x=(i-16.5+(j%2)*.5)*.89,y=.44*j-.75
  paint(glazes[(i*7+j*13+i*i+3*j*i+j*j)%7],.32,.06).flat()
  const corners=(w,h,z)=>[[x-w,y-h,z],[x+w,y-h,z],[x+w,y+h,z],[x-w,y+h,z]]
  let a=corners(.438,.213,-4.516),b=corners(.413,.188,-4.493)
  g.quad(...b)
  for(let k=0;k<4;k++){let l=(k+1)%4;g.quad(a[k],a[l],b[l],b[k])}
 }
 g.smooth(.7)
 for(let y of [4.59,5.09]){
  box(petrol,0,y,-4.42,30,.23,.22,.042)
  box(brass,0,y-.038,-4.306,30,.021,.023,.009,.3,.4)
 }
 // Blackened iron shelf knees and brass screw heads.
 for(let y of [.06,1.37]){
  box(ink,0,y-.146,-3.93,30,.144,1.12,.034)
  box(oak,0,y-.082,-3.89,30,.164,1.18,.032)
  box('#bb7240',0,y-.053,-3.305,30,.043,.026,.011)
  box(bronze,0,y-.152,-3.30,30,.032,.026,.009,.34,.32)
  for(let x of [-9,-5.75,-2.2,2.2,5.75,9]){
   box(ink,x,y-.39,-4.42,.16,.63,.13,.02)
   rod(petrol,[x,y-.65,-4.38],[x,y-.17,-3.44],.066)
   rod(brass,[x,y-.083,-3.316],[x,y-.083,-3.27],.043)
  }
 }
 // Tool bar and collars
 rod(brass,[-11,3.95,-4],[11,3.95,-4],.059,.059,16)
 for(let x of [-7,-4.6,-1.22,1.22,4.19,7]){
  rod(bronze,[x,3.95,-4.5],[x,3.95,-4],.072)
  rod(brass,[x,3.95,-4.49],[x,3.95,-4.41],.156,.111,16)
  rod(bronze,[x-.062,3.95,-4],[x+.062,3.95,-4],.098)
 }
 function hook(x,angle,fn){at(x,3.95,-3.88,()=>{
  paint(brass,.31,.38).torus([0,0,-.12],[1,0,0],.097,.024,12)
  rod(brass,[0,-.045,-.038],[0,-.23,0],.021)
  g.translate(0,-.18,0).rotate(0,angle,.045)
  fn()
 })}
 function pan(x,r,len,angle){hook(x,angle,()=>{
  rod(ink,[0,0,0],[0,-len+r*.86,0],.071,.054)
  rod(brass,[0,-len+r+.12,0],[0,-len+r*.79,0],.067,.094)
  rod(brass,[0,-.05,.061],[0,-.05,.079],.036)
  g.translate(0,-len,0).rotate(Math.PI/2,0,0).scale(r,r,r)
  lathe(copper,[[0,-.29],[1,-.29],[.99,.07],[.93,.25],[.79,.34],[0,.34]],28,.48)
  lathe('#f3a360',[[1,-.22],[1.04,-.23],[1.04,-.31],[1,-.33]],28,.4)
  lathe('#a4432a',[[0,.341],[.73,.341],[.72,.373],[0,.373]],26,.33)
  lathe('#df7d45',[[.55,.374],[.594,.374]],26,.32)
  for(let d of [-1,1])rod(brass,[.125*d,.18,-.83],[.125*d,.25,-.83],.054)
 })}
 pan(3.59,.503,1.18,-.28);pan(2.57,.401,.93,.36)
 pan(-3.95,.47,1.23,.26);pan(-2.85,.535,1.02,-.31)
 for(let [x,n] of [[1.58,0],[1.99,1],[-2.1,1],[-1.59,0],[-4.94,0],[5.38,1]])hook(x,n?.24:-.23,()=>{
  rod(oak,[0,0,0],[0,-.52,0],.063,.047)
  rod(brass,[0,-.48,0],[0,-.56,0],.063)
  rod(steel,[0,-.54,0],[0,-1.08,0],.029,.046)
  if(n){
   box(steel,0,-1.24,0,.30,.47,.083,.039,.31,.4)
   for(let k=-1;k<=1;k++)box(ink,k*.074,-1.244,.042,.034,.292,.011,.005)
  }else{
   paint(steel,.3,.43).sphere([0,-1.21,0],[.155,.248,.079],14)
   for(let k=-1;k<=1;k++)paint(ink).sphere([k*.066,-1.21,k===0?.073:.065],[.018,k===0?.16:.124,.013],8)
  }
 })
 // Foot rings with layered contact shadows. Every stack sits on one shelf.
 function crock(x,y,r,fn){at(x,y,-3.864,()=>{
  lathe('#723d2d',[[0,.003],[r*1.19,.003]],18,0)
  lathe('#47272a',[[0,.006],[r*.96,.006]],18,0)
  fn()
 })}
 function bowls(x,y,r,n,col){crock(x,y,r,()=>{
  g.scale(r,r,r)
  for(let k=0;k<n;k++){
   lathe(col,[[.47,0],[.49,.13],[.73,.23],[.94,.55],[1,.79],[.99,.86],[.89,.86],[.78,.56],[0,.37]])
   lathe(cream,[[.987,.71],[1.016,.8],[1,.855]])
   g.translate(0,.26,0)
  }
 })}
 function plates(x,y,n){crock(x,y,.46,()=>{
  for(let i=0;i<n;i++){
   lathe('#e4d6bd',[[.29,0],[.29,.044],[.455,.085],[.48,.115],[.47,.132],[0,.087]])
   lathe(jade,[[.469,.097],[.481,.111]])
   g.translate(i%2?.012:-.012,.098,0)
  }
 })}
 function sauce(x,y,h,col){crock(x,y,.162,()=>{
  g.scale(1,h,1)
  lathe(col,[[.12,0],[.164,.049],[.164,.55],[.149,.63],[.093,.68],[.091,.71]],14)
  lathe(cream,[[.094,.67],[.11,.7],[.11,.765],[.05,.78],[.022,.987],[0,.99]],14)
  lathe(cream,[[.165,.18],[.165,.43]],14)
  lathe(col,[[.166,.25],[.166,.36]],14)
 })}
 function dutch(x,y,col){crock(x,y,.46,()=>{
  lathe(col,[[.34,0],[.441,.06],[.492,.17],[.507,.534],[.532,.56],[.524,.598],[0,.598]],22)
  lathe(ink,[[.53,.565],[.536,.62],[.49,.63]],22)
  lathe(col,[[.52,.62],[.46,.69],[.23,.755],[0,.76]],22)
  rod(brass,[0,.739,0],[0,.825,0],.05,.115)
  rod(ink,[0,.8,0],[0,.865,0],.117,.101)
  for(let d of [-1,1])paint(bronze,.27,.38).torus([.55*d,.439,0],[0,1,0],.135,.044,12)
 })}
 const gold='#e9a536',sage='#6eafa2'
 bowls(2.46,1.37,.37,3,sage);plates(3.49,1.37,6)
 sauce(4.31,1.37,.88,red);sauce(4.71,1.37,.72,gold);sauce(5.11,1.37,.92,petrol)
 dutch(6.04,1.37,red);dutch(4.34,.06,jade);plates(2.01,.06,4);bowls(3,.06,.45,2,gold)
 plates(-2.06,1.37,4);dutch(-3.35,1.37,red);bowls(-4.62,1.37,.44,4,jade);plates(-5.77,1.37,7)
 dutch(-2.6,.06,petrol);bowls(-3.85,.06,.37,2,cream);plates(-4.87,.06,5)
 for(let side of [-1,1]){
  for(let i=0;i<3;i++)sauce(side*(5.5+i*.42),.06,[.83,.73,.92][i],[red,gold,jade][i])
  plates(side*7.4,1.37,5);dutch(side*7.55,.06,red);pan(side*6.36,.55,1.29,-.22)
 }
 // Turned brass socket, spun red enamel bell, milk glass globe.
 at(4.54,3.52,-2.94,()=>{
  rod(ink,[0,.55,0],[0,5,0],.031)
  lathe( bronze,[[.154,.44],[.164,.62],[.132,.65],[.105,.747],[.047,.8]],18,.45)
  for(let h of [.58,.645])rod(brass,[0,h,0],[0,h+.027,0],.174,.174,16)
  lathe(red,[[.704,0],[.696,.066],[.494,.219],[.317,.428],[.26,.517],[.21,.541],[0,.541]],32,.14)
  lathe(lip,[[.687,.088],[.737,.034],[.74,-.024],[.714,-.062],[.654,-.062]],32)
  lathe(brass,[[.313,.442],[.291,.48]],28,.32)
  g.save().emissive('#ff9c32',1.34)
  lathe('#ffd566',[[.679,-.06],[.48,.115],[0,.22]],32,0)
  paint('#fff6c9').emissive('#ffda84',3.5).sphere([0,-.027,0],[.245,.207,.245],24)
  g.restore()
 })
})}
