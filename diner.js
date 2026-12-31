import {rect,label,grad} from "./pastry.js"
const ink="#311520",cocoa="#461c19",milk="#fff5d4"
export {home,homeLayout,homePress} from "./foyer.js"
export function counter(g,c){let i=g.services.input;const lvl=g.currentLevel;const n=g.net.role;
 if(g.screen!=='playing')return
 c.save()
 if(!pointer.touch&&!i.isTouchActive()){
 for(let j=0;j<2;j++){
 let x=j?1320:58,y=955,clr=j?'#ff82b0':'#63ecff',keys=i.getButtonLabels(),grab=j?keys.p2Primary:keys.p1Primary,action=j?keys.p2Secondary:keys.p1Secondary,hand=j?i.p2:i.p1
 const lead=i.status.connected?(j?'R STICK':'L STICK'):(j?'ARROWS':'WASD');rect(c,x,y,544,80,25,'#29121bea',clr,3);rect(c,x+9,y+9,76,62,18,clr);label(c,'P'+(j+1),x+47,y+42,32,ink,69);label(c,lead,x+159,y+42,23,clr,120)
 for(let q=0;q<2;q++){let tap=q?hand.secondary.pressed:hand.primary.pressed,bx=x+225+q*155;rect(c,bx,y+17,146,46,13,tap?clr:'#fff9dd25');label(c,(q?action:grab).toUpperCase()+' '+(q?'ACT':'GRAB'),bx+73,y+41,22,tap?ink:milk,132)}
 }}
 if(lvl.level===1&&g.dishesServed<1&&g.tickets.length===1){let layer=g.plates[0]?.layers?.length||0;let hint=layer>=3?'Ring the bell with '+(pointer.touch?'ACT':i.getButtonLabels().p2Secondary):['Grill a patty  +  plate a bun','Stack the cooked patty','Finish with another bun'][layer];rect(c,785,67,598,80,36,'#31121aed','#ffd58b',4);label(c,hint,1084,108,31,'#fff4d2',552)}
 c.restore()
}
export function ticket(c,x,y,w,h,burger,g){let many=burger.fillings.length,sz=Math.min(84,h-10);c.save();rect(c,x,y,w,h,14,'#fff2d0','#deb589',2);if(w>370){g.drawSpotlightPreview(c,'classic',x+74,y+h*.55,1.05);x+=124;w-=124}let items=['BUN',...burger.fillings.map(f=>f.split('-').pop()==='cooked'?'PATTY':f.replace('sauce-','').split('-')[0].toUpperCase()),'BUN'];let cols=items.length>4?Math.ceil(items.length/2):items.length;let bh=items.length>4?h/2-9:h*.59;let bw=(w-12)/cols;for(let k=0;k<items.length;k++){let name=items[k],z=x+6+bw*(k%cols),a=y+(items.length>4?6+Math.floor(k/cols)*(bh+5):h*.195),ch=['BUN','PATTY','LETTUCE','CHEESE','TOMATO','KETCHUP','MAYO','MUSTARD'].indexOf(name);rect(c,z+2,a,bw-5,bh,12,['#f6bc62','#853627','#167858','#ffc42d','#db3838','#b41828','#ffedbf','#ebab0b'][ch]||'#713721');label(c,name,z+bw*.5,a+bh*.53,Math.min(bh*.62,25),[0,3,6,7].includes(ch)?cocoa:'#ffffff',bw-14)}c.restore()}
