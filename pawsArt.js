// RatChefRig & LilliputThief. Local +Y up; eyes face -Z; sleeve meshes point down +Z.
import {render3dTypesData} from './data/render3dTypes.js'
const pal=render3dTypesData.TOON_PALETTE
const fur=pal.ratFur, silver=pal.ratFurHighlight, pink=pal.ratEarPink, white='#fffdf8', red='#E11D48', ink='#201726', gold='#ffbc21', cream=pal.ratMuzzle, slate='#46425d'
const both=[-1,1], pi=Math.PI, tau=2*pi, {cos,sin}=Math
function spikes(g,n,r1,r2,depth=.015){
 const loop=[]
 for(let i=0;i<2*n;i++) {const a=i*pi/n,r=i%2?r2:r1;loop.push([cos(a)*r,sin(a)*r])}
 g.extrude(loop,depth)
}
export function paint(g,p){
 const team=p%2?pal.p1Cyan:pal.p2Coral, trim=p%2?pal.p1CyanShadow:pal.p2CoralShadow
 const dye=(h,r=.64,shine=0)=>g.color(h).roughness(r).emissive(h,shine)
 const orb=(h,x,y,z,w,b=w,d=w,n=14,r=.64,shine=0)=>dye(h,r,shine).sphere([x,y,z],[w,b,d],n)
 const band=(h,lo,hi,r,s=r,n=20)=>dye(h).cylinder([0,lo,0],[0,hi,0],r,s,n)
 const hoop=(h,y,r,b)=>dye(h).torus([0,y,0],[0,1,0],r,b,24)
 const glint=(x,y,z,r)=>orb(white,x,y,z,r,r,r,8,.45,.62)
 g.smooth(1.15)
 switch(p){
 case 1: // coat, cravat, brass buttons
   dye('#e9edf7').lathe([[0,-.42],[1.04,-.42],[1.09,-.34],[1.04,.16],[.89,.65],[.8,.7],[0,.7]],28)
   band(red,.63,.82,.7,.56);hoop('#b91445',.64,.69,.042)
   orb(red,0,.67,-.7,.15,.12,.13)
   for(const s of both){
    dye(red).tube([[0,.69,-.7],[s*.11,.57,-.81],[s*.21,.4,-.98]],[.08,.11,.025],8)
    for(let j=0;j<4;j++)orb(gold,.23*s,.54-j*.18,-.885-j*.045,.054,.054,.054,10,.28)
   }
   break
 case 2: // velvet head, contrasting muzzle and curved whiskers
   orb(fur,0,.2,0,.806,.707,.773,26)
   orb(cream,0,.065,-.572,.46,.31,.448,22)
   for(const s of both){
    orb(cream,.177*s,.064,-.794,.24,.2,.19,16)
    orb('#ff8da1',s*.548,.103,-.55,.165,.11,.078)
    for(let j=-1;j<=1;j++){
     const pts=[]
     for(let i=0;i<=7;i++){const t=i/7;pts.push([s*(.315+.78*t),.08+.052*j+.04*sin(t*pi)+j*.162*t*t,-.897+.125*t*t])}
     dye(ink).tube(pts,[.017,.017,.016,.015,.014,.013,.012,.007],6)
    }
    for(let j=0;j<3;j++)orb('#9e777b',s*(.205+.044*(j%2)),.114-.045*j,-.981,.013,.013,.013,6)
   }
   break
 case 3: // shell-shaped ear with rolled fur lip
   g.rotate(-pi/2,0,0)
   dye(fur).lathe([[0,-.13],[.37,-.11],[.54,-.06],[.623,.035],[.63,.088],[.59,.158],[.52,.184],[.46,.15],[.433,.105],[0,.03]],30)
   dye('#d9507c').lathe([[.474,.148],[.466,.129],[.447,.08],[.4,.064],[0,.06]],28)
   dye(pink).lathe([[.435,.12],[.38,.093],[.22,.075],[0,.072]],28)
   orb('#ffc0bc',.05,-.001,0,.22,.11,.26,16)
   dye(silver).tube([[.22,.178,-.502],[.1,.188,-.54],[-.04,.188,-.54],[-.18,.177,-.516]],[.005,.021,.026,.005],7)
   break
 case 4:
   orb(pal.ratNose,0,0,0,.17,.127,.148,18,.24,.045);glint(-.054,.054,-.123,.033); break
 case 5:
   orb(ink,0,0,.01,.218,.247,.13,20);orb(white,0,0,-.014,.202,.23,.132,20,.45,.19); break
 case 6:
   orb('#462331',0,0,0,.136,.148,.061,24,.56);orb('#191424',0,.005,-.033,.111,.119,.046,24,.59);glint(.044,.055,-.073,.037);glint(-.046,-.032,-.074,.017);break
 case 7:
   dye(ink).tube([[-.135,0,0],[-.082,.021,0],[0,.028,0],[.088,.017,0],[.133,0,0]],[.012,.032,.038,.031,.013],8);break
 case 8:
   dye(ink).tube([[-.16,.026,.035],[-.121,-.019,.02],[-.054,-.046,.003],[0,-.05,0],[.054,-.046,.003],[.121,-.019,.02],[.16,.026,.035]],.024,7);break
 case 9:
   orb(ink,0,0,0,.116,.142,.044);orb('#f1587c',0,-.057,-.035,.069,.046,.018);break
 case 10:
   dye('#ffb900',.38,.5);spikes(g,4,.174,.063);glint(0,0,-.014,.034);break
 case 11:{
   const pts=[];for(let i=0;i<42;i++){const t=i*.26,r=.006+.00325*i;pts.push([cos(t)*r,sin(t)*r,0])}
   dye(ink).tube(pts,.021,6);break}
 case 12:
   dye('#13dcff',.24,.22).lathe([[0,-.117],[.06,-.085],[.078,-.043],[.07,0],[0,.156]],12);glint(-.024,-.03,-.07,.022);break
 case 13:case 14: // classic & spicy
   band('#ebe8ef',0,.39,.43,.46);hoop('#c4cbde',.31,.45,.029)
   band(p===13?red:'#ec5215',.007,p===13?.148:.202,.45,.47)
   if(p===14){
    hoop('#ffbb22',.145,.473,.015)
    for(const s of both)dye('#f7641e').tube([[.38,.12,.08],[.58,.22,s*.14],[.8,.15,s*.23]],[.04,.114,.01],8)
   }
   orb(white,0,.53,.01,.536,.34,.51,22)
   for(let j=0;j<8;j++){const a=j*tau/8;orb(white,cos(a)*.366,.466,sin(a)*.366,.208,.246,.201,14)}
   break
 case 15:
   band('#151b48',0,.205,.5,.51)
   g.rotate(0,0,-.155);orb('#1e3a8a',.065,.208,.04,.72,.245,.676,22);band(gold,.424,.541,.062,.051,10)
   orb(gold,-.19,.183,-.59,.083,.083,.04,10,.32);break
 case 16:
   orb('#803e1e',0,.066,0,.55,.554,.55,20);hoop('#582d26',.108,.548,.033)
   orb('#f59e0b',0,.11,-.523,.43,.068,.27,16);orb(gold,0,.617,0,.077,.038,.077,10);break
 case 17:
   band('#ffa013',.015,.31,.54,.58);hoop(gold,.058,.55,.045);hoop('#ffdf54',.305,.58,.043)
   for(let j=0;j<5;j++){
    const a=j*tau/5;g.save().translate(.456*sin(a),.31,-.456*cos(a));band(gold,-.032,.342,.18,.013,6)
    orb('#fff495',0,.342,0,.055,.055,.055,10,.25,.12);g.restore()
   }
   dye(red,.26,.24).flat().hull([[0,.317,-.58],[.127,.19,-.58],[0,.052,-.58],[-.127,.19,-.58],[0,.19,-.694],[0,.19,-.531]]);break
 case 19:case 20:
   orb(white,0,0,0,.31,.314,.32,16);hoop(team,.037,.305,.042);break
 case 21:
   g.rotate(pi/2,0,0);dye(white).lathe([[.193,0],[.236,.22],[.239,.5],[.205,.78],[.16,.96],[.158,1]],16);break
 case 23:case 24:
   orb('#d6dbe7',0,0,0,.192,.195,.192,16)
   g.rotate(pi/2,0,0);band(white,-.134,.054,.205,.181);hoop(white,-.113,.19,.033);hoop(team,-.014,.187,.031);break
 case 25:
   g.rotate(pi/2,0,0);dye(fur).lathe([[.158,0],[.152,.3],[.139,.69],[.123,1]],14);break
 case 27:case 28: // padded gloves & player patch, embroidered numerals
   g.save().translate(0,.024,.24).rotate(pi/2,0,0)
   band(white,-.088,.092,.211,.182);hoop('#cad4ea',.07,.177,.029);hoop(white,.078,.174,.022);hoop(team,-.041,.2,.035);g.restore()
   orb(pink,0,-.092,-.021,.177,.049,.142,12)
   orb(team,0,0,0,.286,.144,.245,20,.37,.15)
   g.save().scale(1,.88,.86);hoop('#fff5d8',.118,.201,.013);g.restore()
   band(trim,.122,.148,.147);band(white,.148,.164,.129)
   const path=p===27?[[-.044,-.035],[0,-.068],[0,.063]]:[[-.046,-.039],[-.027,-.065],[.011,-.071],[.046,-.045],[.043,-.018],[-.043,.058],[.058,.058]]
   dye(trim).tube(path.map(a=>[a[0],.167,a[1]]),.021,8)
   if(p===27)g.tube([[-.048,.167,.06],[.048,.167,.06]],.019,8);break
 case 29:case 30: // proximal phalanx (along -Z)
   g.rotate(-pi/2,0,0);dye(team,.4,.14).lathe([[0,-.055],[.047,-.041],[.064,-.008],[.062,.037],[.059,.101],[.044,.131],[0,.148]],10);break
 case 31:case 32:
   dye(team,.4,.12).tube([[0,0,0],[0,0,-.065],[0,-.013,-.114],[0,-.036,-.145]],[.058,.056,.051,.046],10)
   orb('#ff92a8',0,-.039,-.144,.057,.058,.056,10,.33,.08);break
 case 33:case 34: // open reticle on the table, not at the lifted paw
   for(let j=0;j<4;j++){
    let pts=[];for(let i=-4;i<=4;i++){const a=j*pi/2+i*.13;pts.push([.455*sin(a),0,.455*cos(a)])}
    dye(trim).tube(pts,.035,7);dye(team,.51,.65).tube(pts.map(a=>[a[0],.021,a[2]]),.029,7)
   }break
 default:bandit(g,p,dye,orb,band,hoop,glint)
 }
}

// The bandit's details are modeled at the source scale; make his mask readable
// from overhead by tipping his head up as he bounds towards the counter.
function bandit(g,p,dye,orb,band,hoop,glint){
 const coffee=pal.banditFur, cocoa='#7D4E38', sweater='#26202c', glove='#1f242d', tan='#D6A86E', leather='#442121'
 switch(p){
 case 40: case 41:
  orb(coffee,0,0,0,.124,.107,.129,16);orb(cocoa,0,-.015,-.105,.05,.043,.078,12)
  dye(ink).box([-.048,.012,-.128],[.048,.045,-.102],.005)
  for(const s of both){
   orb('#d8b29b',s*.056,-.03,-.079,.067,.054,.059,12)
   orb('#191417',s*.052,.029,-.107,.063,.05,.026,14)
   if(p===40){
    orb(white,s*.05,.029,-.127,.03,.036,.019,12,.46,.25)
    orb(ink,s*.046,.029,-.143,.017,.022,.011,10);glint(s*.046-.006,.039,-.151,.007)
   }else{
    dye(white).torus([s*.05,.03,-.134],[0,0,1],.027,.007,12);orb(red,s*.05,.03,-.138,.011,.011,.011,8)
   }
   dye(ink).tube([[.019*s,.053,-.147],[.062*s,.071,-.131],[.082*s,.072,-.123]],[.008,.012,.005],6)
   dye(white).box([s*.012-.009,-.07,-.149],[s*.012+.009,-.041,-.132],.002)
   for(let i=-1;i<=1;i++)dye(ink).tube([[.07*s,-.022+i*.009,-.135],[.129*s,-.02+i*.017,-.14],[.183*s,-.016+i*.036,-.128]],[.0038,.003,.001],5)
   orb(coffee,.11*s,.081,.01,.07,.072,.025,14);orb(pink,.11*s,.081,-.008,.05,.051,.015,12)
  }
  orb(pal.ratNose,0,-.008,-.179,.034,.026,.028,12,.24);glint(-.009,.001,-.203,.009)
  g.rotate(.25,0,0);orb(sweater,0,.038,0,.107,.111,.109,16)
  hoop(white,.094,.093,.012);hoop(sweater,.055,.108,.019)
  orb(red,0,.154,0,.036,.036,.036,12);break
 case 42:
  band(sweater,-.09,.09,.106,.078,14)
  for(let j=-1;j<=1;j++)band(white,.045*j-.011,.045*j+.011,.098-.007*j,.096-.007*j,14)
  hoop(leather,-.066,.103,.013);dye(gold).box([-.019,-.076,-.118],[.019,-.052,-.099],.003)
  hoop(red,.067,.093,.021);orb(red,0,.07,.1,.028,.029,.026,10)
  for(const s of both){
   dye(red).tube([[0,.067,.1],[s*.026,.066,.143],[s*.071,.074,.211]],[.012,.03,.003],6)
   dye(sweater).tube([[s*.08,.044,0],[s*.14,.104,-.06],[s*.172,.172,-.05]],.025,10)
   orb(white,.166*s,.153,-.05,.032,.02,.033,10);orb(glove,.173*s,.183,-.05,.036,.04,.036,10)
  }
  break
 case 43:
  dye(pink).tube([[0,0,0],[.017,.001,.07],[.067,.025,.157],[.082,.06,.206],[.073,.098,.249],[.047,.147,.296],[-.023,.201,.337],[-.087,.23,.35]],[.018,.018,.017,.016,.015,.013,.011,.004],8);break
 case 44:
  orb(tan,0,0,0,.075,.093,.074,14);band(tan,.065,.126,.017,.047,8);hoop(leather,.076,.036,.009);break
 case 45:
  band(coffee,-.1,0,.026,.022,10);hoop(leather,-.081,.029,.011)
  orb(leather,0,-.102,-.021,.033,.027,.064,10);orb(gold,0,-.09,-.045,.018,.01,.012,8);break
 case 46:
  dye('#ffca28').box([-.223,-.048,-.053],[.221,.048,.053],.012)
  dye('#c26813').box([-.222,-.049,-.055],[-.16,.049,.055],.009);break
 case 47:
  g.rotate(-pi/2,0,0);dye('#ff2e5b',.6,.3);spikes(g,10,.78,.255)
  g.translate(0,0,.028);dye('#ffea23',.5,.56);spikes(g,10,.65,.22);break
 case 48:
  dye(white,.46,.52).torus([0,0,0],[0,1,0],.5,.025,32);break
 case 49:
  dye('#ffdd18',.52,.66).flat().hull([[-.066,0,0],[.066,0,0],[0,-.05,0],[0,.05,0],[0,0,.119],[0,0,-.119]]);break
 }
}
