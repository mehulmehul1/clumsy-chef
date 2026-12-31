// The service line. Coordinates are in the metre space of KitchenSetBuilder;
// elevated surfaces match the original pick-up and landing heights.
import {build,material} from 'lib/mesh'
export {attributes} from 'lib/mesh'
export const local=true
export const schema='u8'
export const pointerEvents='none'
const kinds=['bun','patty-raw','tomato-whole','cheese','lettuce-shredded','fries-raw']
const colors=['#ff7a2f','#ef3b4a','#d91e36','#ffb800','#1db954','#f59e0b']
const sauces=['#e82132','#0284c7','#ffd000'], pops=['#d91620','#ff6a00','#e61c82']
const steel='#dce6f2',slate='#94a3b8',iron='#3e4552',ink='#241823',brass='#f8ac32',gold='#ffc552',milk='#fff7e8',oak='#6e4226',mint='#6fb3a3'
const PI=Math.PI, {sin,cos}=Math
const binsZ=i=>i===5?2.76:-2.85+i*1.12
const zones=[[-5.68,-2.4,2.5,1.92],[-5.68,-.23,2.48,2.06],[-5.68,2.13,2.48,2.3],[-2.03,-2.08,4.38,2.62],[2.06,-2.08,3.4,2.56],[-.21,1.37,7.94,3.82],[6.42,-2.48,4.76,1.76],[5.28,-.94,2.66,1.05],[5.28,.46,2.58,1.24],[7.78,-.72,1.13,1.13,.56],[7.78,2.5,1.12,1.12,.56]]
// One baked paint sheet: oiled butcher block with soft ambient shadow skirts,
// diner enamel badges, glazed tile and a pale limestone insert.
function paint(){
 const a=new OffscreenCanvas(2048,1024),c=a.getContext('2d')
 let seed=731
 function rand(){seed=(seed*16807)%2147483647;return seed/2147483647}
 function rect(x,y,w,h,r,col){c.fillStyle=col;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}
 c.fillStyle='#874b2c';c.fillRect(0,0,2048,1024)
 for(let i=0;i<14;i++){
  let y=i*56
  c.fillStyle=['#aa7447','#b98051','#a56a42','#b47544','#b47a4d'][i%5];c.fillRect(0,y,2048,53)
  c.fillStyle='#ffdda966';c.fillRect(0,y,2048,2)
  for(let j=0;j<110;j++){
   let x=rand()*2200-200,b=y+6+rand()*40,w=12+rand()*250
   c.fillStyle=j%3?'#54261723':'#ffe39e30';c.beginPath();c.moveTo(x,b);c.quadraticCurveTo(x+.4*w,b+rand()*8-4,x+w,b);c.quadraticCurveTo(x+.6*w,b+rand()*8-4,x,b);c.fill()
  }
  for(let j=0;j<6;j++){
   let x=rand()*2048,b=y+12+rand()*30
   for(let k=1;k<4;k++){c.strokeStyle='#65241630';c.lineWidth=1.7;c.beginPath();c.ellipse(x,b,k*9,k*2.5,0,0,PI*2);c.stroke()}
  }
 }
 c.save();c.scale(2048/18.12,784/6.94);c.translate(9.06,3.5)
 function shade(x,z,w,d,r=.19){
  for(let j=9;j>=0;j--){let p=j*.022;rect(x-w/2-p+.03,z-d/2-p+.025,w+2*p,d+2*p,r+p,`rgba(38,11,31,${.143-.015*j})`)}
 }
 for(let zone of zones)shade(...zone)
 for(let i=0;i<6;i++)shade(-8.01,binsZ(i),1.74,1.02,.14)
 c.restore()
 const signs=['SPREADS','KETCHUP','MAYO','MUSTARD','⇄ PASS','COLA','ORANGE','BERRY']
 const bg=['#5c3216',...sauces,'#54836c',...pops]
 for(let i=0;i<8;i++){
  let x=256*i
  rect(x,792,256,88,0,bg[i]);c.fillStyle=i===3?'#291507':'#ffffff';c.textBaseline='middle';c.textAlign='center';c.font='900 55px sans-serif';c.fillText(signs[i],x+128,839,241)
 }
 rect(0,888,1024,136,0,'#d1bda6')
 for(let y=0;y<4;y++)for(let x=-1;x<16;x++){
  let u=x*64+(y%2)*32,v=888+y*34
  rect(u+1,v+1,62,32,3,'#fff8ec');rect(u+1,v+3,62,30,3,(x+2*y)%3?'#f6eedf':'#f2e9d9')
 }
 rect(1024,888,1024,136,0,'#eee2cd')
 for(let j=0;j<4200;j++){
  c.fillStyle=j%3?'#aa633119':'#ffffff77';c.fillRect(1024+rand()*1024,888+rand()*136,rand()*2+.5,1)
 }
 return a
}
export const textures={galleyPrint:{source:paint()}}
export const shader=material({},textures,0,{fragment:`
 let unitId = galley(c.thing);
 if (unitId==20.) {
   let slide=(c.at.x-4.22)/4.4-camera.time*0.65;
   let x=fract(slide*12.);
   let y=abs(c.at.z+2.48)/1.48;
   let slat=mix(vec3f(.024,.026,.034),vec3f(.046,.049,.064),step(.5,fract(slide*6.)));
   let v=x+1.12*y;
   let arrow=(1.-smoothstep(.088,.13,abs(v-.61)))*(1.-smoothstep(.235,.258,y));
   s.color=mix(slat,vec3f(.009,.008,.012),smoothstep(.865,.94,x))+vec3f(.048)*step(x,.05);
   s.color=mix(s.color,vec3f(.025,.52,.27),arrow);
   s.emissive=vec3f(.02,.34,.19)*arrow;
 } else if (unitId==21.) {
   let uv=(c.at.xz+vec2f(5.68,2.4))/vec2f(2.16,1.60);
   let t=camera.time;
   let rim=max(abs(uv.x),abs(uv.y))*2.;
   let wall=smoothstep(.58,.98,rim);
   var oil=mix(vec3f(.40,.077,.003),vec3f(.99,.52,.025),wall);
   oil+=vec3f(.26,.081,.004)*smoothstep(.74,.97,abs(sin(uv.y*18.+.25*sin(6.*t+uv.x*12.))));
   let p=uv*vec2f(14.,10.)+.09*sin(uv.yx*21.+t*4.);
   let h=hash(u32(floor(p.x)+16.),u32(floor(p.y)+16.)).x;
   let life=fract(h+t*(.65+h));
   let v=fract(p)-.5+.13*vec2f(sin(h*43.),cos(h*109.));
   let dist=length(v)-.285*life;
   let fizz=(1.-smoothstep(.01,.081,abs(dist)))*smoothstep(.12,.5,life);
   oil=mix(oil,vec3f(1.,.85,.32),.82*fizz);
   oil+=vec3f(.74,.54,.19)*max(fizz*step(v.x+v.y,0.),smoothstep(.966,1.,rim));
   s.color=oil*.6; s.emissive=oil*.52;
 } else if (unitId==8.) {
   s.emissive*=2.*color_l(c.thing)*(.8+.25*sin(8.*camera.time));
 }
`})
// Radiused outlines in XZ, bevel on the two horizontal rims.
function rounded(w,d,r){
 const path=[]; r=Math.min(w/2-.0001,d/2-.0001,r)
 for(let i=0;i<4;i++)for(let j=0;j<=5;j++){
  let t=(i+j/5)*PI/2
  path.push([(i===0||i===3?1:-1)*(w/2-r)+r*cos(t),(i<2?1:-1)*(d/2-r)+r*sin(t)])
 }
 return path
}
function model(g,id){
 const pair=[-1,1]
 function coat(c,r=.58,m=0){return g.color(c).roughness(r).metalness(m)}
 function slab(c,x,y,z,w,h,d,r=.1,b=.018,wall=0,m=0){
  coat(c,m?.32:.55,m).save().translate(x,y-h/2,z).rotate(-PI/2,0,0).extrude(rounded(w,d,r),h,b,wall?[rounded(w-wall*2,d-wall*2,Math.max(.042,r-wall*.72))]:[]).restore()
 }
 function box(c,x,y,z,w,h,d,b=.008){coat(c).box([x-w/2,y-h/2,z-d/2],[x+w/2,y+h/2,z+d/2],b)}
 function disc(c,x,y,z,r,h,m=0,n=24,rt=r){coat(c,m?.28:.52,m).cylinder([x,y-h/2,z],[x,y+h/2,z],r,rt,n)}
 function bar(c,a,b,r,m=.25,n=10){coat(c,.33,m).cylinder(a,b,r,r,n)}
 function ball(c,x,y,z,a,b,d,n=10){coat(c,.34).sphere([x,y,z],[a,b,d],n)}
 function band(c,x,y,z,r,b=.02,m=.25,n=32){coat(c,.27,m).torus([x,y,z],[0,1,0],r,b,n,6)}
 function shine(c,p,fn){g.save().emissive(c,p);fn();g.restore()}
 function at(x,y,z,f,rot=0){g.save().translate(x,y,z).rotate(0,rot,0);f();g.restore()}
 function print(x,y,z,w,d,u,v,a,b){
  coat('#fff',.76).save().texture('galleyPrint').quad([x-w/2,y,z+d/2,u/2048,b/1024],[x+w/2,y,z+d/2,a/2048,b/1024],[x+w/2,y,z-d/2,a/2048,v/1024],[x-w/2,y,z-d/2,u/2048,v/1024]).restore()
 }
 function sign(i,x,y,z,w,d){
  slab([oak,'#831620','#085381','#87420b','#345348','#7f1d1d','#9a3412','#831843'][i],x,y,z,w,.027,d,.053,.006)
  print(x,y+.016,z,w-.044,d-.044,256*i+2,795,256*i+254,877)
 }
 function screw(x,y,z,r){
  disc('#643718',x,y,z,r,.034,0,12);disc(gold,x,y+.018,z,.9*r,.026,.29,6);at(x,y+.033,z,()=>box('#9d5220',0,0,0,r,.006,r*.24,0),-.68)
 }
 function station(i,fn){at(zones[i][0],0,zones[i][1],fn)}
 if(id===20||id===21){let w=id===20?2.20:1.115,d=id===20?.74:.845;coat(iron,.53).quad([-w,0,d],[w,0,d],[w,0,-d],[-w,0,-d]);return}
 if(id===0){
  // Floor, butcher block, walnut bullnose and brass end caps
  box('#411e22',0,-2.47,0,34,.08,24,0)
  for(let i=-7;i<7;i++)for(let j=-4;j<4;j++){
   const x=(i+.5)*2.12,z=(j+.5)*2.12
   if(Math.abs(z)<3.6&&Math.abs(x)<8.8)continue
   box((i+j)%2?'#753428':'#642b22',x,-2.45,z,2.06,.1,2.06,.027)
  }
  slab('#7d4c29',0,-.4,-.03,18.24,.8,7.06,.24,.047)
  print(0,.004,-.03,18.12,6.94,1,2,2047,782)
  slab('#361d1b',0,-.125,-.03,18.55,.17,7.37,.34,.025,.21)
  slab(oak,0,0,-.03,18.52,.14,7.34,.3,.029,.2)
  slab('#b97b47',0,.067,-.03,18.4,.014,7.22,.25,.004,.026)
  for(let sx of pair)for(let sz of pair){
   disc('#e29e3b',sx*9.09,.008,-.03+sz*3.49,.167,.15,.26);screw(sx*9.09,.09,-.03+sz*3.49,.094)
  }
  for(let [x,z,t] of [[-6.99,-2.55,.4],[-6.97,-2.35,1.1],[-6.99,-2.18,2.2],[-7.03,-2.72,.8],[-7.04,-2.92,1.8]])at(x,.015,z,()=>ball('#fff6d6',0,0,0,.04,.017,.024,6),t)
  // Tiled backsplash and diner pass
  box('#f6eedf',0,2.2,-3.87,22,4.6,.35,.03)
  coat('#fff').save().texture('galleyPrint')
  for(let i=0;i<2;i++)for(let j=0;j<3;j++){
   let x=-11+i*11,y=-.1+j*1.53
   g.quad([x,y,-3.69,.001,.999],[x+11,y,-3.69,.499,.999],[x+11,y+1.53,-3.69,.499,.869],[x,y+1.53,-3.69,.001,.869])
  }
  g.restore()
  box('#0f766e',0,.62,-3.655,22,.24,.045)
  box(steel,0,.09,-3.59,19.5,.15,.34,.027)
  shine('#ff9800',.45,()=>box('#ffe6a3',1.66,1.35,-3.632,3.8,2.4,.066))
  box(oak,1.66,2.63,-3.54,4.14,.18,.22,.026)
  for(let s of pair)box(oak,1.66+s*1.98,1.35,-3.54,.18,2.4,.22,.02)
  for(let i=0;i<8;i++){
   let col=i%2?milk:'#e11d24',x=-.24+(i+.5)*.475
   g.save().translate(x,2.52,-3.36).rotate(.25,0,0);box(col,0,0,0,.473,.22,.56,.029);g.restore()
   ball(col,x,2.355,-3.082,.236,.124,.063)
  }
  bar(brass,[-6.3,1.65,-3.48],[-2.1,1.65,-3.48],.041)
  for(let x of [-5,-3.6])bar(brass,[x,1.65,-3.41],[x,1.22,-3.41],.042)
  bar('#b45309',[-5,1.1,-3.48],[-5,1.1,-3.36],.32,.32,18);ball(steel,-3.6,1.18,-3.4,.16,.16,.12)
  box(oak,6.45,1.95,-3.41,4.4,.12,.52,.022)
  disc('#b4532a',5.86,2.19,-3.34,.17,.36,0,14,.24);band('#ed8544',5.86,2.36,-3.34,.24,.033)
  for(let j=0;j<7;j++)ball(j%2?'#3b9e4b':'#80bf41',5.86+cos(j)*.16,2.44+.07*(j%2),-3.34+.16*sin(j),.17,.12,.15)
  for(let i=0;i<3;i++){let x=6.7+.49*i,h=i?.33:.52;disc(['#85b921','#d97706','#ba4932'][i],x,2.01+h/2,-3.34,.14,h,.18,12,i?.14:.105);disc(brass,x,2.04+h,-3.34,.107,.07,.3,12)}
  for(let x of [-4.6,5.2]){
   bar(ink,[x,2.5,-3.27],[x,4.02,-3.27],.023)
   disc('#c26a38',x,2.48,-3.27,.46,.34,.32,20,.09);band(gold,x,2.31,-3.27,.445,.022)
   shine('#ffbe3d',1.4,()=>ball('#fff3b0',x,2.3,-3.27,.14,.14,.14))
  }
  for(let i=0;i<6;i++)at(-8.01,0,binsZ(i),()=>{
   let d=i===5?1.04:1.02
   slab('#42211c',0,.11,0,1.785,.224,d+.035,.16,.026)
   slab('#93562e',0,.14,0,1.73,.183,d,.14,.024)
   slab(colors[i],0,.204,0,1.59,.066,d-.14,.103,.013)
   slab(milk,0,.239,0,1.59,.022,d-.14,.105,.004,.03)
   box('#c69c6d',0,.132,d*.5+.014,1.12,.081,.033)
  })
  station(0,()=>{
   slab(iron,0,.2,0,2.5,.4,1.94,.23,.035,.153)
   slab(steel,0,.25,0,2.48,.34,1.92,.22,.03,.16,.38)
   slab(slate,0,.445,0,2.54,.065,1.98,.24,.015,.18,.23)
   slab('#f3f7ff',0,.479,0,2.45,.014,1.89,.21,.004,.057,.26)
   bar('#334155',[-.5,.21,.955],[-.5,.21,1.045],.12,.2,14)
   shine('#10b981',1.2,()=>ball('#10b981',.5,.22,.985,.055,.055,.055))
  })
  station(1,()=>{
   disc(oak,-1.32,.086,0,.175,.132);disc('#3e2118',-1.32,.15,0,.079,.01)
   slab('#874826',0,.08,0,2.5,.15,2.085,.185,.027)
   slab('#edbe68',0,.093,0,2.48,.135,2.06,.18,.03)
   for(let i=0;i<6;i++){
    let z=-1.03+(i+.5)*2.06/6
    if(i%2===0)slab('#d99d51',0,.161,z,2.375,.009,.317,.063,.002)
    for(let j=0;j<3;j++)box(i%2?'#e2a855':'#ce914c',.6*sin(i*35+j*71),.166,z+.09*(j-1),.6+.3*sin(i*27+j*62),.003,.014,0)
   }
   slab('#ad7336',0,.17,0,2.21,.006,1.78,.13,.002,.043)
   for(let [x,z] of [[-.82,-.62],[-.66,-.72],[-.9,-.48],[-.62,-.52],[-.74,-.6],[-.52,-.66]])at(x,.203,z,()=>box(x<-.65&&z!==-.6?'#f0261f':'#3bb641',0,0,0,.105,.067,.092,.012),x*2)
  })
  station(2,()=>{
   slab('#66391d',0,.111,0,2.52,.21,2.34,.23,.025)
   slab('#a2653e',0,.143,0,2.48,.234,2.30,.22,.038)
   slab('#c6895b',0,.248,0,2.38,.043,2.2,.19,.012,.054)
   for(let i=0;i<3;i++){
    let x=(i-1)*.76
    disc('#512614',x,.278,.11,.32,.041);band(sauces[i],x,.286,.11,.33,.043,.07)
    sign(i+1,x,.282,.76,.728,.274)
   }
   sign(0,0,.282,-.48,1.24,.29)
   for(let i of pair){bar(steel,[i*.92,.26,-.86],[i*.92,.8,-.86],.04);disc(brass,i*.92,.271,-.86,.078,.043,.22)}
   bar(steel,[-.96,.8,-.86],[.96,.8,-.86],.05);bar(oak,[-.44,.8,-.86],[.44,.8,-.86],.076)
  })
  station(3,()=>{
   slab('#1c1e26',0,.14,0,4.3,.28,2.56,.2,.026,.16)
   slab('#241218',0,.028,0,4.16,.04,2.4,.13,.005)
   slab(iron,0,.31,0,4.4,.065,2.66,.22,.016,.18,.22)
   for(let j=0;j<6;j++){
    let z=-1.08+.432*j
    box('#26222d',0,.293,z,4.08,.105,.164,.021)
    box('#515867',0,.335,z,4.06,.05,.126,.016)
    box('#853728',0,.27,z+.08,4,.034,.018,0)
   }
   for(let i of pair)for(let j of pair)screw(i*2.072,.349,j*1.205,.107)
   box(steel,0,.06,1.35,3.9,.08,.14,.016);box(iron,0,.44,-1.26,4.38,.34,.12,.032)
   box('#686e7d',0,.6,-1.26,4.27,.036,.1,.011)
  })
  station(4,()=>{
   slab('#c9c0b1',0,.09,0,3.4,.18,2.56,.24,.034,0,.28)
   slab('#af9d84',0,.205,0,3.44,.075,2.6,.25,.02,.16,.24)
   slab('#efe2c1',0,.241,0,3.35,.016,2.51,.21,.005,.038,.2)
   slab('#5d8b75',0,.192,0,3.15,.036,2.31,.16,.009)
   for(let i of pair){
    bar(brass,[i*1.802,.258,-.45],[i*1.802,.258,.45],.051)
    for(let j of pair)bar(brass,[i*1.802,.258,.409*j],[i*1.61,.258,.409*j],.048)
   }
   disc('#406853',0,.21,0,.9,.009,0,48);disc('#f4ede0',0,.222,0,.86,.016,0,48)
   band('#cbac78',0,.231,0,.785,.012,.13,44)
   sign(4,0,.242,.935,1.19,.31)
  })
  station(5,()=>{
   slab('#b5a38c',0,.029,0,7.94,.048,3.82,.24,.015)
   slab('#efe4d2',0,.044,0,7.78,.025,3.68,.2,.01)
   for(let i=0;i<4;i++)print(0,.057,-1.29+i*.86,7.744,.861,1028,891,2045,1021)
   for(let i of pair){box('#ccb18b',i*1.32,.058,0,.041,.005,3.31,0)
    for(let j of pair)at(i*1.32,.061,j*1.65,()=>box('#bc945d',0,0,0,.115,.004,.115,0),PI/4)
   }
   for(let [x,z,r] of [[-1.7,.9,.26],[1.2,-.85,.22],[.2,1.15,.18]]){
    disc('#f5eddf',x,.059,z,r,.003,0,13)
    for(let i=0;i<6;i++)disc('#faf6ee',x+cos(i*5)*(r+.06),.059,z+sin(i*5)*r,.028,.003,0,6)
   }
   for(let i=-1;i<2;i++){
    const x=-.05+2.62*i
    disc(i?'#96704d':'#d97706',x,.059,.05,.99,.004,0,54)
    disc(i?'#fbf6ea':'#f7e7b4',x,.063,.05,.86,.004,0,48)
    for(let j=0;j<48;j++)at(x,.063,.05,()=>box(i?'#cca679':'#ffcf63',0,0,.925,.079,.003,.032,0),j*PI/24)
   }
  })
  station(6,()=>{
   slab('#344054',0,.11,0,4.76,.22,1.76,.22,.03,0,.22)
   for(let i of pair){
    bar(slate,[i*2.26,.11,-.78],[i*2.26,.11,.78],.123,.23,14)
    slab(steel,0,.27,i*.8,4.62,.12,.12,.05,.02,0,.23)
    for(let j of pair)screw(j*2.19,.33,.8*i,.05)
   }
  })
  station(7,()=>{
   slab('#fff5e4',0,.54,0,2.64,1.08,.96,.42,.04)
   slab(mint,0,.4,0,2.68,.24,1,.44,.02)
   slab('#327771',0,1.11,.12,2.83,.14,1.33,.44,.027)
   slab(mint,0,1.16,.12,2.8,.18,1.30,.42,.034)
   slab('#d3f4df',0,1.25,.12,2.71,.013,1.21,.39,.004,.028)
   shine('#f59e0b',.52,()=>box('#fde68a',0,1.16,.78,2.22,.065,.075,.019))
   slab('#64748b',0,.06,1.4,2.58,.12,1.24,.22,.02,0,.19)
   slab(steel,0,.125,1.4,2.38,.032,1.04,.16,.01,0,.23)
   for(let i=-8;i<=8;i++)box('#637486',.13*i,.143,1.4,.041,.003,.86,0)
   for(let i=0;i<3;i++){
    let col=pops[i],x=.82*(i-1)
    disc('#285754',x,1.253,.14,.318,.03);band(steel,x,1.27,.14,.284,.024)
    shine(col,.22,()=>disc(col,x,1.302,.14,.276,.1,.1,24,.241))
    sign(i+5,x,1.369,.14,.746,.282)
    bar(col,[x,.78,.455],[x,.78,.55],.19,.11,16)
    box(slate,x,.54,.58,.085,.22,.18,.017)
    disc(steel,x,.32,.7,.042,.2,.34,12,.065)
    disc(col,x,.148,1.4,.318,.013,.06);band('#ffe6bd',x,.155,1.4,.256,.013,.11)
    sign(i+5,x,.163,1.777,.7,.238)
   }
  })
  station(9,()=>{
   disc(ink,0,.066,0,.6,.09,0,36,.56);disc('#6a3317',0,.1,0,.565,.055,.1,36,.51);band('#b97832',0,.08,0,.557,.024)
  })
  station(10,()=>{
   disc(slate,0,.425,0,.533,.85,.28,28,.58);band('#1e293b',0,.063,0,.545,.053)
   for(let j=0;j<20;j++)at(0,0,0,()=>bar('#697688',[0,.14,.541],[0,.74,.575],.024,.19,6),PI*j/10)
   disc('#0f172a',0,.856,0,.476,.03,.1,32);band(steel,0,.856,0,.531,.061,.32)
   band('#364359',0,.868,0,.455,.025)
   box(steel,0,.062,.68,.22,.065,.235,.016)
   for(let i of [-1,0,1])box('#697688',0,.095,.68+i*.05,.17,.006,.023,0)
  })
 }else if(id===1){
  // Cleaver, polished edge and riveted rosewood grip
  box(ink,0,0,0,1.21,.43,.065,.019)
  box('#cbd5e1',0,0,0,1.176,.39,.077,.011)
  box('#f7fcff',0,-.166,0,1.17,.073,.082,.009)
  bar(iron,[-.492,.105,-.052],[-.492,.105,.052],.048,.1,10)
  box('#562817',.855,.081,0,.584,.167,.128,.034)
  box('#a14c23',.853,.099,0,.48,.144,.119,.021)
  box(brass,.61,.082,0,.064,.162,.133,.012)
  for(let x of [.749,1.004]){bar(gold,[x,.08,-.073],[x,.08,.073],.032,.26,8);disc(gold,x,.17,0,.026,.009,.2,8)}
 }else if(id===2){
  coat('#f5a614',.235,.42).lathe([[0,0],[.447,0],[.461,.022],[.455,.05],[.435,.068],[.417,.164],[.369,.256],[.308,.322],[.233,.373],[.128,.414],[0,.433]],36)
  band('#ffe398',0,.06,0,.446,.016,.36)
  disc('#8c4311',0,.423,0,.135,.04,.28);band(gold,0,.435,0,.13,.014,.23)
  ball('#ffeeba',-.237,.354,.111,.048,.044,.061)
 }else if(id===3){
  disc('#be6804',0,0,0,.073,.163,.28);disc('#ffda66',0,.078,0,.122,.062,.4);band('#f19515',0,.078,0,.115,.019)
 }else if(id===4){
  slab(steel,0,.11,0,1.92,.047,1.36,.121,.009,.049,.24)
  for(let i=-2;i<=2;i++)box('#cead72',0,-.017,i*.24,1.85,.016,.018,0)
  for(let i=-3;i<=3;i++)box('#dbc184',i*.25,-.014,0,.018,.017,1.29,0)
  for(let s of pair){bar(steel,[.186*s,.112,.653],[0,.20,.89],.029);bar(steel,[.87*s,-.02,-.62],[.87*s,.107,-.62],.02)}
  bar('#191b22',[0,.177,.83],[0,.437,1.391],.077,.08);bar('#e99724',[0,.209,.893],[0,.232,.94],.082,.18)
 }else if(id>=5&&id<8){
  const col=['#7f1d1d','#ea580c','#be185d'][id-5]
  shine(col,.35,()=>disc(col,0,0,0,.045,.65,.03,12,.052))
  ball(col,0,-.275,0,.164,.091,.165)
 }else if(id===8){
  shine('#ff4407',1.17,()=>{
   for(let i=0;i<5;i++){
    let z=-.943+i*.432
    box('#dc3205',0,.076,z,3.76,.055,.142,.024);box('#ff7e1c',0,.107,z,3.65,.016,.055,0)
   }
   for(let i=0;i<7;i++)ball('#ff5717',-1.35+i*.45,.06,((i%3)-1)*.414-.085,.16,.077,.126,6)
  })
 }else if(id===9){
  slab('#c9d6d9',0,0,0,1.61,.05,.883,.114,.014);slab('#ebf5f6',0,.025,0,1.54,.01,.816,.091,.003,.04)
 }else if(id===10){
  for(let i of pair)at(.345*i,0,.053,()=>{
   disc('#b94415',0,.025,0,.332,.041);disc('#ffe6a3',0,.071,0,.324,.056)
   ball('#e6861e',0,.091,0,.337,.218,.335,16)
   for(let j=0;j<6;j++)at(cos(j*1.045)*.176,.278,sin(j*1.045)*.176,()=>ball('#fff6d6',0,0,0,.024,.019,.048,8),j*2+i)
  })
 }else if(id===11){
  for(let i of pair)at(.348*i,0,.051,()=>{
   disc('#aa3446',0,.063,0,.344,.126,0,20);disc('#ec6b72',0,.142,0,.34,.065,0,20,.303)
   for(let j=0;j<10;j++)at(cos(j*2.4)*(.075+.021*j),.175,sin(j*2.4)*(.075+.021*j),()=>ball(j%2?'#ffd3af':'#cc415c',0,0,0,.024,.007,.045,6),j*i)
  })
 }else if(id===12){
  for(let i of pair)at(.337*i,.17,.056,()=>{
   ball('#f0261f',0,0,0,.314,.266,.314,16);ball('#ffbd92',-.168,.208,.054,.046,.026,.034,8)
   for(let j=0;j<5;j++)at(0,.248,0,()=>ball('#15802b',0,.01,.072,.034,.021,.096,8),j*1.256)
   disc('#48941b',0,.296,0,.029,.096,0,7)
  })
 }else if(id===13){
  for(let i=0;i<3;i++)at(.132*(i-1),.039+i*.054,.041,()=>{
   slab('#e28a0d',0,0,0,.681,.054,.574,.039,.011)
   slab('#ffd12b',0,.012,0,.668,.043,.567,.038,.009)
   for(let j=0;j<3;j++)disc('#ee9f0e',cos(j*2.1)*.224,.034,sin(j*2.1)*.19,.058-j*.009,.004,0,10)
  },(i-1)*.3)
 }else if(id===14){
  for(let j=0;j<11;j++)at(.349*cos(j*2.41),.117+.085*(j%3),.043+.17*sin(j*2.41),()=>{
   for(let i=0;i<4;i++)ball(['#15802b','#3bd149','#95e633'][j%3],.09*cos(i*1.57),.016*i,.09*sin(i*1.57),.163,.092,.135,8)
  },j)
 }else if(id===15){
  for(let j=-4;j<=4;j++)at(.097*j,.093+cos(j)*.044,.06+.04*(j%2),()=>box(j%2?'#ffce26':'#ffde7d',0,0,0,.084,.09,.601,.012),.104*(j%3)+.14)
 }
}
export function mesh(m,lod,t){build(m,g=>model(g,t.galley))}
const parts=[]
function put(i,id,x,y,z){
 const t=parts[i]
 if(t&&t.galley===id)return t
 if(t)destroy(t)
 return parts[i]=spawn({galley:id,at:[1,x,y,z],rotation:[0,0,0],passable:true})
}
export function sync(game,dt){
 const elapsed=time.now
 if(!parts[0]){
  put(0,0,0,0,0);put(1,1,-5.33,.407,-.23);put(2,2,7.78,.12,-.72);put(3,3,7.78,.6,-.72)
  put(4,4,-5.68,.41,-2.4);put(8,8,-2.03,0,-2.08);put(20,20,6.42,.236,-2.48);put(21,21,-5.68,.369,-2.4)
 }
 const k=game.knifeChopAnim||0, tilt=sin(k*PI*4)*.35,b=game.bellBounce||0
 parts[1].rotation=[-.57+.36*k,-.15,tilt]
 parts[1].at.y=.377+.039*k+Math.abs(tilt)*.57
 parts[2].size=[1+.1*b,1-.15*b,1+.1*b];parts[3].at.y=.617-.14*b
 parts[4].at.y=.41+.012*sin(elapsed*14)
 const front=['home','career_map','online_lobby','qr_controller'].includes(game.screen)
 const bins=front?null:game.currentLevel?.bins
 const heat=game.fireLevel>0?1.85:game.feverActive?1.45:.85+(front?.55:(game.grillHeatGlow||.35))*.6
 parts[8].color=[Math.min(1,heat*.5),0,0]
 for(let i=0;i<6;i++)put(i+10,!bins||bins.includes(kinds[i])?i+10:9,-8.01,.24,binsZ(i))
 const drink=game.drinkMachine
 if(drink?.filling){
  const f=drink.flavor==='cola'?0:drink.flavor==='orange'?1:2,t=put(5,5+f,5.28+.82*(f-1),.49,.46),w=1+.15*sin(elapsed*30)
  t.size=[w,1,w]
 }else if(parts[5]){destroy(parts[5]);parts[5]=null}
}
