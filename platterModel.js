// FoodMeshFactory geometry, made once per silhouette, never per ingredient or frame.
import {render3dTypesData} from './data/render3dTypes.js'
const P=render3dTypesData.TOON_PALETTE
const {PI,sin,cos,sqrt,pow}=Math,T=PI*2
const white='#fffdf6',honey='#ffc425',ink='#291823',brass='#F59E0B'
function ring(g,color,r,y,w,n=24) { g.color(color).torus([0,y,0],[0,1,0],r,w,n,6) }
function disc(g,col,r,y,h,n=24) { g.color(col).cylinder([0,y,0],[0,y+h,0],r,r,n) }
function box(g,c,x,y,z,w,h,d,b=.01) { g.color(c).box([x-w/2,y-h/2,z-d/2],[x+w/2,y+h/2,z+d/2],b) }
function bun(g,top) {
  g.roughness(.39).smooth(1.05).color(P.bunCrust)
  if(!top){
    g.lathe([[0,0],[.41,0],[.47,.025],[.52,.116],[.53,.17],[.5,.18],[0,.18]],28)
    ring(g,'#bd5e12',.509,.164,.028,28)
    disc(g,P.bunBread,.496,.174,.011,28)
    for(let i=1;i<30;i++){
      const r=.44*sqrt(i/30),a=i*2.4
      g.color(i%2?'#f6c575':'#f3d490').sphere([r*cos(a),.185,r*sin(a)],[.015+i%3*.005,.006,.019],6)
    }
    return
  }
  g.lathe([[0,.002],[.538,.002],[.561,.065],...[0,.2,.41,.62,.83,1.04,1.25,1.42,PI*.5].map(a=>[.56*cos(a),.15+.358*sin(a)])],28)
  ring(g,'#b85d14',.542,.023,.023,28)
  disc(g,P.bunBread,.533,0,.005)
  for(const [a,r] of [[.4,.44],[1,.44],[2.26,.44],[2.95,.4],[3.67,.42],[4.45,.36],[5.1,.46],[5.9,.4],[3.92,.20],[5.25,.2]]) {
    const h=sqrt(.56*.56-r*r)
    g.save().translate(r*cos(a),.157+h*.64,r*sin(a)).rotate(0,-a,-Math.atan(.64*r/h)).rotate(0,a*3,0)
    g.color(P.bunSesame).sphere([0,0,0],[.044,.025,.071],8);g.restore()
  }
}
function patty(g) {
  g.roughness(.49).color(P.pattyRaw).smooth().parametric((u,v)=>{
    let a=u*T,t=(v-.5)*PI,r=.57*pow(Math.max(0,cos(t)),.63)*(1+.022*sin(a*7)+.016*cos(a*11))
    return [r*sin(a),.1+.1*sin(t)+r*.008*sin(a*9),r*cos(a)]
  },32,10)
}
function cheese(g,melt) {
  g.roughness(.32).smooth(.7).color(melt?P.cheeseMelt:P.cheeseSlice)
  if(!melt) {box(g,P.cheeseSlice,0,.025,0,.94,.049,.94,.018);return}
  // Subdivided shell bends over the patty; the four corners drip.
  function pt(x,z,y){
    const r=Math.hypot(x,z), d=Math.min(1,Math.max(0,(r-.29)/.365))**2
    const s=1+d*.095
    return [x*s,y-d*.143,z*s]
  }
  g.parametric((u,v)=>pt((u-.5)*.96,(.5-v)*.96,.052),10,10)
  g.parametric((u,v)=>pt((u-.5)*.96,(v-.5)*.96,.003),10,10)
  for(let i=0;i<4;i++) {
    g.parametric((u,v)=>pt((u-.5)*.96,.48,.003+.049*v),10,1)
    g.rotate(0,PI*.5,0)
  }
}
function tomato(g,whole) {
  g.roughness(.29).smooth(1.04)
  if(whole){
    g.color(P.tomatoSkin).parametric((u,v)=>{
      let a=T*u,t=(v-.5)*PI,r=.434*cos(t)*(1+sin(a*5)*.04)
      return [r*sin(a),.34+.335*sin(t)-.043*pow(v,30),r*cos(a)]
    },30,14)
    for(let i=0;i<5;i++){
      g.save().rotate(0,T*i/5+.22,0).translate(.136,.637,0).rotate(0,0,-.305)
      g.color(i%2?'#30ac38':P.lettuceDark).sphere([0,0,0],[.166,.023,.067],10);g.restore()
    }
    g.color('#43872e').tube([[0,.62,0],[.025,.745,-.012],[.086,.785,0]],[.043,.034,.026],8)
    g.save().translate(-.26,.555,-.195).rotate(-.44,0,.67).color(white).sphere([0,0,0],[.081,.022,.045],10);g.restore()
    return
  }
  g.color(P.tomatoSkin).lathe([[0,0],[.485,0],[.51,.013],[.512,.066],[.499,.088],[0,.088]],28)
  disc(g,P.tomatoFlesh,.459,.087,.004,28);disc(g,'#ffa69e',.105,.091,.004,12)
  for(let i=0;i<6;i++){
    g.rotate(0,PI/3,0)
    g.color('#ac0d17').sphere([.273,.092,0],[.119,.008,.102],12)
    for(const s of [-1,1]) g.color('#ffe64a').sphere([.282+.016*s,.102,.043*s],[.035,.006,.022],8)
  }
}
function lettuce(g,head){
  g.roughness(.43).smooth(1)
  if(head)g.color(P.lettuceDark).sphere([0,.253,0],[.44,.254,.44],16)
  for(let i=0;i<7;i++) {
    g.save().rotate(0,T*i/7,0)
    if(head)g.translate(.095,.201,0).rotate(0,0,.43)
    g.color([P.lettuceLeaf,'#20a632','#7ada39',P.lettuceDark][i%4])
    const R=head?.31:.337
    g.parametric((u,v)=>{
      const a=T*u,r=sin(PI*v),x=R+R*r*sin(a),z=.25*r*cos(a)
      return [x,.053-.041*cos(PI*v)+(.065*sin(a*5+r)+.06)*x*r*r+(i%3-1)*.022,z]
    },20,6)
    g.color('#bcf477').tube([[0,.095,0],[.27,.103,0],[R*1.48,.112,-.008]],[.025,.019,.008],6)
    g.restore()
  }
  g.color('#9fe95a').sphere([0,head?.486:.098,0],[.156,.042,.156],10)
}
function fries(g,raw,burnt){
  if(raw){
    for(const [x,y,z,ry,rx] of [[-.20,.05,-.06,.22,.05],[-.06,.05,.05,-.14,-.04],[.09,.05,-.03,.16,.06],[.22,.05,.06,-.28,-.05],[-.14,.12,.02,.48,.1],[.02,.13,-.05,-.35,-.08],[.16,.12,.03,.32,.09],[-.08,.19,-.01,-.58,.12],[.07,.19,.04,.62,-.1],[0,.24,0,.15,.14]]){
      g.save().translate(x,y,z).rotate(rx,ry,0);box(g,'#efe3c3',0,0,0,.092,.089,.62,.012);g.restore()
    }
    return
  }
  g.save().scale(1.18,1,.8).rotate(0,PI*.25,0)
  g.color(P.fryBoxRed).lathe([[0,0],[.3,0],[.42,.746],[.398,.76],[.363,.65],[0,.65]],4)
  g.color('#ffe600').lathe([[.389,.524],[.405,.617]],4)
  g.color('#761717').lathe([[.378,.67],[0,.671]],4);g.restore()
  g.color('#ffe600').cylinder([0,.304,.176],[0,.304,.218],.15,.15,16)
  const chips=[[-.22,.66,-.06,-.24,.3],[-.14,.74,-.08,-.17,.23],[-.04,.78,-.09,-.25,.04],[.08,.76,-.07,-.16,-.08],[.2,.68,-.04,-.26,-.26],[-.18,.68,.06,.22,.21],[-.08,.76,.08,.18,.05],[.02,.8,.06,.16,-.04],[.12,.75,.08,.2,-.16],[.22,.65,.05,.18,-.32],[.0,.82,.0,.04,0]]
  for(const [x,y,z,rx,rz] of chips) {
    g.save().translate(x,y,z).rotate(rx,rz,rz)
    box(g,burnt?P.pattyBurnt:P.fryPotato,0,.09,0,.088,.47,.09,.012)
    box(g,burnt?'#130607':'#e99016',0,.315,0,.091,.06,.092,.008);g.restore()
  }
}
function cup(g,k){
  const c=P[k+'Cup'], trim=k==='cola'?white:k==='orange'?'#fff08a':'#fce7f3'
  g.roughness(.38).color(c).lathe([[0,0],[.256,0],[.284,.025],[.39,.94],[.37,.94],[.364,.88],[0,.88]],24)
  g.color(trim).lathe([[.348,.551],[.369,.718]],24)
  ring(g,trim,.288,.045,.013)
  disc(g,P[k+'Liquid'],.365,.876,.033)
  ring(g,white,.385,.933,.033);ring(g,c,.396,.959,.018)
  for(const [x,z,r] of [[-.16,-.142,.3],[.17,-.13,-.5],[-.03,-.212,.9]]){
    g.save().translate(x,.926,z).rotate(r,r*1.4,0).roughness(.18);box(g,'#bcf1ff',0,0,0,.135,.115,.14,.026);g.restore()
  }
  // Frosted dome glints leave the ice, face and soda visible from overhead.
  g.color('#fcffff').tube([[-.24,1.045,-.258],[-.277,1.084,-.181],[-.295,1.13,-.06],[-.282,1.148,.041]],[.01,.021,.023,.007],6)
  g.color(white).sphere([-.19,1.039,-.305],.026,8)
}
function straw(g,k){
  let tint=P[k+'Cup']
  for(let i=0;i<2;i++){
    const a=i===0?[0,0,0]:[.068,.424,0],b=i===0?[.068,.424,0]:[.29,.635,0]
    function p(t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,0]}
    for(let j=0;j<6;j++)g.color(j%2?tint:white).cylinder(p(j/6),p((j+1)/6),.035,.035,8)
    if(!i)g.color(tint).sphere(b,.048,8)
    else g.color(ink).cylinder(p(1),p(1.01),.024,.024,8)
  }
}
function bottle(g,k){
  const accent=k==='ketchup'?'#fff6d6':k==='mayo'?'#0284c7':'#78350f'
  g.smooth(1).roughness(.29).color(P[k]).lathe([[0,0],[.206,0],[.242,.02],[.26,.16],[.223,.36],[.26,.58],[.25,.664],[.235,.702],[.185,.754],[.11,.8],[0,.8]],24)
  disc(g,white,.247,.225,.26)
  ring(g,accent,.226,.712,.02)
  g.color(k==='mayo'?accent:white).lathe([[.126,.777],[.143,.791],[.143,.856],[.132,.87],[0,.87]],18)
  g.color(P[k]).lathe([[.089,.86],[.04,1.059],[.03,1.075],[0,1.075]],14)
  disc(g,ink,.018,1.074,.004,10)
}
function tank(g){
  g.smooth(.89).roughness(.3).color('#e11d24').lathe([[0,0],[.29,0],[.3,.1],[.3,1.05],[.29,1.123],[.26,1.2],[.21,1.262],[.137,1.316],[.09,1.34],[0,1.34]],24)
  disc(g,'#ffe600',.306,.61,.14)
  disc(g,'#1a1d24',.328,.005,.139);ring(g,ink,.318,.135,.014)
  g.metalness(.44);disc(g,brass,.108,1.295,.122,14)
  box(g,'#8f9ab1',.14,1.375,0,.36,.05,.082)
  g.save().translate(.15,1.453,0).rotate(0,0,.24);box(g,P.chromeMetal,0,0,0,.38,.047,.092);g.restore()
  g.color('#ffe600').torus([-.069,1.416,.104],[0,.58,1],.055,.014,14,6)
  g.translate(0,1.322,.153).rotate(.98,0,0)
  disc(g,brass,.099,0,.041,14);g.metalness(0);disc(g,white,.079,.04,.007,14);disc(g,'#10b981',.05,.047,.005,12)
  box(g,ink,.019,.052,0,.094,.012,.014,.002)
}
function hose(g){
  g.color('#222333').tube([[-.06,1.37,0],[-.169,1.37,0],[-.31,1.287,.021],[-.387,1.18,.04],[-.42,1,.06],[-.424,.908,.02]],[.035,.035,.038,.041,.044,.047],8)
  g.translate(-.424,.913,.02).rotate(0,0,-.45)
  g.color('#182031').lathe([[.125,-.377],[.14,-.345],[.076,-.14],[.056,-.08],[.05,.02],[0,.02]],14)
  ring(g,'#384458',.132,-.365,.017,14);ring(g,honey,.056,-.053,.012,14)
  disc(g,ink,.116,-.335,.015,14)
}
function plate(g){
  disc(g,'#ddd6c9',.705,.004,.039,40)
  g.smooth(.96).roughness(.29).color('#fffcf6').lathe([[.653,.026],[.745,.026],[.956,.1],[.981,.136],[.974,.151],[.953,.167],[.909,.166],[.86,.153],[.774,.128],[.696,.106],[0,.106]],56)
  disc(g,'#f7f1e6',.695,.102,.007,48)
  ring(g,'#1d4ed8',.84,.148,.019,56);ring(g,brass,.78,.133,.011,56)
  ring(g,'#24488e',.967,.13,.014,56)
}
function sauce(g,k){
  const pts=[]
  for(let j=0;j<=32;j++){
    const t=j/32
    pts.push([-.43+.86*t,.029,.32*sin(3.5*PI*t)*sin(t*PI)])
  }
  g.roughness(.24).smooth().color(P[k]).tube(pts,.044,8)
  g.sphere(pts[0],.05,8);g.sphere(pts[32],.044,8)
}
export function sculpt(g,name){
  g.roughness(.48)
  const [type,k]=name.split('-')
  switch(type){
    case 'bun': case 'top': return bun(g,true)
    case 'bottom': return bun(g,false)
    case 'patty': return patty(g)
    case 'cheese': return cheese(g,k==='melt')
    case 'lettuce': return lettuce(g,k==='whole')
    case 'tomato': return tomato(g,k==='whole')
    case 'fries': return fries(g,k==='raw',k==='burnt')
    case 'plate': return plate(g)
    case 'bottle': return bottle(g,k)
    case 'sauce': return sauce(g,k)
    case 'drink': return cup(g,k)
    case 'straw': return straw(g,k)
    case 'tank': return tank(g)
    case 'hose': return hose(g)
  }
}
