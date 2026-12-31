import {build,material} from 'lib/mesh'
export {attributes} from 'lib/mesh'
export const schema='u8'
export const local=true
export const pointerEvents='none'
export const shader=material({}, {},0,{fragment:`
 let woodgrain=c.local.z*96.+2.*sin(c.local.x*1.15+c.local.z*5.)+.33*sin(c.local.x*3.+c.local.z*19.);
 if (souvenir(c.thing)==2. && c.local.y<=.003 && c.local.y>-.15){
  let streak=sin(woodgrain)*sin(woodgrain*.61)+.5*sin(woodgrain*3.15);
  s.color*=.974+.064*streak; s.roughness+=.062*streak;
 }
`})
export function mesh(m,lod,t){build(m,g=>{
 const box=(c,x,y,z,w,h,d,b=.015)=>g.color(c).box([x-w/2,y-h/2,z-d/2],[x+w/2,y+h/2,z+d/2],b)
 if(t.souvenir===1){
  g.roughness(.26).metalness(.52)
  // Slotted blade, with real gaps between the tines
  for(let j of [-1,1])box('#d5e4f0',.98+j*.334,-.435,0,.133,.056,.792,.022)
  for(let j=-2;j<=2;j++)box('#e1eaf6',.98,-.435,j*.17,.58,.055,.11,.02)
  g.color('#d2dbe5').tube([[.32,-.096,0],[.507,-.152,0],[.604,-.395,0],[.675,-.435,0]],.052,14)
  g.rotate(0,0,-Math.atan(.3));g.metalness(.07).color('#712435').cylinder([-.49,0,0],[.43,0,0],.094,.091,20)
  for(let x of [-.47,-.405,.36,.42])g.color('#ffc75c').torus([x,0,0],[1,0,0],.092,.017,16)
  // Fist in shaft coordinates: palm behind, knuckles over, thumb opposed
  g.save().scale(1,-1,1);g.roughness(.39).color('#ed3066').sphere([0,.017,-.168],[.354,.25,.17],22)
  for(let j=0;j<4;j++){
   let x=(j-1.5)*.146,k=j===0?.84:1
   g.color('#ff4479').tube([[x,.09,-.16],[x,.179*k,-.07],[x,.177*k,.046],[x,.124,.133],[x,.02,.169],[x,-.061,.15]],[.093,.092,.085,.081,.079,.071],14)
   g.color('#ff5985').sphere([x,-.061,.15],.072,14)
  }
  g.color('#fb3970').tube([[.2,-.08,-.143],[.274,-.131,-.04],[.258,-.16,.117],[.17,-.131,.211],[.067,-.095,.241]],.098,16)
  g.color('#ff7195').sphere([.067,-.095,.241],.098,16)
  g.restore().rotate(0,0,Math.atan(.3));g.color('#f6f0ed').cylinder([0,-.375,-.24],[0,-.112,-.17],.189,.216,24)
  g.color('#ec3265').torus([0,-.298,-.22],[0,1,.27],.2,.035,24);return
 }
 if(t.souvenir===3){g.color('#ffb50e').emissive('#ff9200',.6).torus([0,0,0],[0,1,0],.97,.055,64);for(let i=0;i<12;i++){g.rotate(0,Math.PI/6,0);g.color('#fff2ba').sphere([1.084,.025,0],.045,8)}return}
 // A butcher block, piping the route in mustard between real service plates.
 box('#0b4b50',0,-.62,0,72,.36,64)
 for(let i=-18;i<18;i++)box(i%2?'#196465':'#14565c',i*1.4,-.425,0,1.38,.06,58)
 box('#7d3d28',0,-.28,0,16.7,.45,9.55,.19)
 for(let i=-6;i<=6;i++)box(['#ce8043','#e29b55','#df9656','#de9051','#cb7845'][(i+6)%5],0,-.09,.72*i,16.5,.18,.721,.025)
 for(let s of [-1,1]){box('#ae6035',s*7.97,.004,0,.038,.008,8.67,0);box('#af6032',0,.004,s*4.33,15.95,.008,.041,0)}
 let line=[];for(let i=0;i<=96;i++){let u=i/24;line.push([(u-2)*2.69,.03,.215-1.125*Math.cos(u*Math.PI)])}
 g.color('#aa4223').tube(line,.095,9);g.color('#ffc532').tube(line.map(([x,y,z])=>[x,y+.043,z]),.074,9)
 for(let s of [-1,1]){
  g.save().translate(s*6,0,3.9*s).rotate(0,.35,0)
  for(let j=0;j<3;j++){let x=(j-1)*.64;box('#ffe4bc',x,.048,0,.64,.084,1.8);box('#eb4844',x,.094,0,.24,.015,1.8,.005)}
  for(let j=0;j<4;j++)box('#de4a39',0,.104,j*.48-.72,1.93,.014,.16,.005)
  g.restore()
 }
 // hand polished fork and paring knife lying on a folded check napkin
 g.save().translate(6,.12,3.84).rotate(0,.18,0).roughness(.26).metalness(.54)
 for(let i of [-1,1]){let x=i*.28;box('#c8d0d5',x,.061,.18,.107,.088,1.94,.04);box('#ee5137',x,.075,.67,.186,.151,1.16,.068);for(let j=0;j<2;j++)g.color('#ffe091').sphere([x,.146,.38+j*.54],.039,8)}
 box('#cfdde7',.35,.067,-.61,.255,.079,1.32,.04);box('#bbc8ce',-.28,.079,-.62,.37,.08,.35,.037);for(let j=0;j<4;j++)box('#e3ecef',-.419+j*.094,.08,-.97,.048,.052,.61,.015);g.restore()
 for(let i=0;i<42;i++){
  const a=i*2.3999,x=Math.sin(a)*7.37,z=Math.cos(a)*4.06
  g.color(i%3?'#ffe3a0':'#f6c569').sphere([x,.038,z],[.054,.027,.091],7)
  if(i%8===1)for(let j=-1;j<=1;j++){g.save().translate(x,.06,z).rotate(.23,a+j*.89,0).color(j?'#498544':'#76af36').sphere([0,0,.18],[.116,.036,.236],10);g.restore()}
 }
})}
