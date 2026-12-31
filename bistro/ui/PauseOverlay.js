// Adapted from Clumsy Chef, src/ui/PauseOverlay.ts @ b74d307
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PALETTE,
  drawOutlinedText,
  drawRoundedRect,
  pointInRect
} from "../core/RenderUtils.js";
const OPTIONS = [
  { action: "resume", label: "RESUME KITCHEN", accent: PALETTE.emerald },
  { action: "tutorial", label: "CONTROLS & R-STICK CALIBRATION", accent: PALETTE.p1 },
  { action: "restart", label: "RESTART CURRENT LEVEL", accent: PALETTE.gold },
  { action: "career_map", label: "BISTRO CAREER MAP", accent: PALETTE.p2 }
];
class PauseOverlay {
  services;
  selectedIndex = 0;
  openAnim = 0;
  draggingVolume = false;
  // Shared responsive centered layout geometry (logical 1920x1080)
  volSlider = { x: 240, y: 646, w: 510, h: 28 };
  musicBtn = { x: 202, y: 707, w: 586, h: 64 };
  actionBtns = { x: 202, startY: 172, w: 586, h: 82, gap: 23 };
  lastX=-1; lastY=-1;
  constructor(services) {
    this.services = services;
  }
  open() {
    this.selectedIndex = 0;
    this.openAnim = 0;
    this.draggingVolume = false;
    this.services.audio.stopAllLoops();
    this.services.audio.play("uiMove", 0.85);
  }
  update(dt) {
    const { input, audio } = this.services;
    this.openAnim = Math.min(1, this.openAnim + dt * 8);
    if (input.system.pause.justPressed) {
      audio.play("uiMove", 1.15);
      return "resume";
    }
    if (input.system.navUp) {
      this.selectedIndex = (this.selectedIndex + OPTIONS.length - 1) % OPTIONS.length;
      audio.play("uiMove", 1.05);
    } else if (input.system.navDown) {
      this.selectedIndex = (this.selectedIndex + 1) % OPTIONS.length;
      audio.play("uiMove", 0.95);
    }
    if (input.system.navLeft) {
      audio.setVolume(audio.masterVolume - 0.1);
      audio.play("uiMove", 0.92);
    } else if (input.system.navRight) {
      audio.setVolume(audio.masterVolume + 0.1);
      audio.play("uiMove", 1.12);
    }
    if (input.p1.secondary.justPressed || input.p2.secondary.justPressed) {
      audio.toggleMusic();
    }
    if (input.pointer.isInside) {
      const px = input.pointer.x;
      const py = input.pointer.y;
      const moved = px !== this.lastX || py !== this.lastY;
      this.lastX=px; this.lastY=py;
      const onSlider = pointInRect(
        px,
        py,
        this.volSlider.x - 16,
        this.volSlider.y - 16,
        this.volSlider.w + 32,
        this.volSlider.h + 32
      );
      if (input.pointer.justPressed && onSlider) {
        this.draggingVolume = true;
      }
      if (this.draggingVolume) {
        if (input.pointer.isDown) {
          const pct = Math.max(0, Math.min(1, (px - this.volSlider.x) / this.volSlider.w));
          audio.setVolume(pct);
        } else {
          this.draggingVolume = false;
          audio.play("uiMove", 1.08);
        }
      }
      if (input.pointer.justPressed && pointInRect(px, py, this.musicBtn.x, this.musicBtn.y, this.musicBtn.w, this.musicBtn.h)) {
        audio.toggleMusic();
        return null;
      }
      const { x: btnX, startY: btnStartY, w: btnW, h: btnH, gap: btnGap } = this.actionBtns;
      for (let i = 0; i < OPTIONS.length; i++) {
        const by = btnStartY + i * (btnH + btnGap);
        if (pointInRect(px, py, btnX, by, btnW, btnH)) {
          if ((moved || input.pointer.justPressed) && !this.draggingVolume && this.selectedIndex !== i) {
            this.selectedIndex = i;
            audio.play("uiMove", 1.02);
          }
          if (input.pointer.justPressed) {
            audio.play("uiConfirm", 1);
            return OPTIONS[i].action;
          }
        }
      }
    } else if (!input.pointer.isDown) {
      this.draggingVolume = false;
    }
    if (input.pointer.justPressed) return null;
    if (input.p1.primary.justPressed || input.p2.primary.justPressed || input.p2.taunt.justPressed || input.system.space.justPressed || input.system.enter.justPressed) {
      audio.play("uiConfirm", 1);
      return OPTIONS[this.selectedIndex].action;
    }
    return null;
  }
  render(c) {
    const {input:i,audio:a}=this.services, l=i.getButtonLabels(), touch=i.lastPointerWasTouch;
    begin(c,this.openAnim,'PAUSED');
    const {x,startY,w,h,gap}=this.actionBtns;
    for(let k=0;k<4;k++){
      let y=startY+k*(h+gap), on=this.selectedIndex===k;
      button(c,x,y,w,h,on);
      icon(c,k,x+58,y+41,1.06);
      word(c,['RESUME','CONTROLS','RESTART LEVEL','CAREER MAP'][k],x+302,y+41,36,ink,367);
      if(on) line(c,[x+w-57,y+28,x+w-43,y+41,x+w-57,y+54],ink,9);
    }
    paper(c,202,588,586,108);
    word(c,'VOLUME',236,619,23,ink,200,'left');
    if(!touch)word(c,'←   →',495,619,24);
    word(c,a.isMuted?'MUTED':Math.round(a.masterVolume*100)+'%',753,619,24,'#aa1739',125,'right');
    const f=a.isMuted?0:a.masterVolume;
    rect(c,240,650,510,20,10,'#dbb493',ink,4);
    if(f>0)rect(c,241,652,508*f,16,8,mint);
    dot(c,240+510*f,660,21,gold,ink,5); dot(c,235+510*f,654,6,'white');
    const music=a.isMusicEnabled;
    button(c,202,707,586,64,false);
    word(c,'♫   MUSIC',239,740,28,ink,200,'left');
    if(!touch)word(c,l.p1Secondary+'  /  '+l.p2Secondary,511,740,24,'#94433d');
    rect(c,615,718,149,42,23,music?mint:'#e5bdac',ink,4);
    dot(c,music?740:639,739,16,'white',ink,3); word(c,music?'ON':'OFF',music?671:710,740,22);
    paper(c,834,172,886,606);
    word(c,'PAW CONTROLS',1277,227,40);
    for(let k=0;k<2;k++){
      let x=862+424*k;
      rect(c,x,275,406,79,22,k?pink:mint,ink,4); paw(c,x+52,314,k);
      word(c,k?'P2   RIGHT':'P1   LEFT',x+233,316,31);
      bindings(c,i,k,x+9,405,388,78);
    }
    word(c,touch?'Tap Controls for more help.':i.status.connected?i.status.name:'Hold to grab. Release to drop.',1277,724,27,'#934339',792);
    guide(c,i,834);
    word(c,touch?'Tap an option to continue':'↑ ↓   Choose      •      SPACE   Select      •      M   Mute      •      ESC / P   Resume',960,1024,25,cream);
    c.restore();
  }
}
export {PauseOverlay};
export const ink='#39182a',cream='#fff4d8',gold='#ffd335',mint='#64ead5',pink='#ff8897';
function fill(c,color,edge,n){if(color){c.fillStyle=color;c.fill()}if(edge){c.strokeStyle=edge;c.lineWidth=n;c.stroke()}}
export function dot(c,x,y,r,color,edge,n=4){c.beginPath();c.arc(x,y,r,0,Math.PI*2);fill(c,color,edge,n)}
export function rect(c,x,y,w,h,r,color,edge,n=4){c.beginPath();c.roundRect(x,y,w,h,r);fill(c,color,edge,n)}
export function line(c,p,color=ink,n=5,bg){c.beginPath();c.moveTo(p[0],p[1]);for(let a=2;a<p.length;a+=2)c.lineTo(p[a],p[a+1]);if(bg)c.closePath();fill(c,bg,color,n)}
export function word(c,s,x,y,size,color=ink,w=1800,align='center',outline=0){
  c.font=`900 ${size}px system-ui, sans-serif`; c.textAlign=align;c.textBaseline='middle';
  if(outline){c.lineWidth=outline;c.strokeStyle=ink;c.strokeText(s,x,y+6,w);c.strokeText(s,x,y,w)}
  if(size>=23){c.lineWidth=size*(size>=30?.059:.028);c.strokeStyle=color;c.strokeText(s,x,y,w)}
  c.fillStyle=color;c.fillText(s,x,y,w);
}
export function begin(c,t,title){
  c.save();c.lineCap='round';c.lineJoin='round';
  let g=c.createLinearGradient(0,0,0,1080);g.addColorStop(0,'#ef344b');g.addColorStop(.45,'#bc163b');g.addColorStop(1,'#66152f');
  c.fillStyle=g;c.fillRect(0,0,1920,1080);
  c.fillStyle='#fff4d81c';for(let x=0;x<1920;x+=48){c.fillRect(x,0,24,48);c.fillRect(x,1032,24,48)}c.fillRect(0,0,1920,24);c.fillRect(0,1056,1920,24);
  c.translate(0,24*(1-t)**3);
  word(c,title,960,89,78,cream,960,'center',14);
  for(let k of [-1,1]){let x=960+k*(Math.min(c.measureText(title).width,960)/2+56);spark(c,x,92,23);spark(c,x+k*36,65,11)}
}
function spark(c,x,y,r){line(c,[x,y-r*1.35,x+r*.32,y-r*.32,x+r,y,x+r*.32,y+r*.32,x,y+r*1.35,x-r*.32,y+r*.32,x-r,y,x-r*.32,y-r*.32],ink,4,gold)}
export function paper(c,x,y,w,h){rect(c,x,y+10,w,h,34,'#e3a06b',ink,7);rect(c,x,y,w,h,34,cream,ink,6);rect(c,x+8,y+8,w-16,h-16,26,null,'white',4)}
export function button(c,x,y,w,h,on){
  let g=c.createLinearGradient(x,y,x,y+h);g.addColorStop(0,on?'#fff28b':'white');g.addColorStop(1,on?'#ffba0a':'#ffedc7');
  rect(c,x,y+9,w,h,26,on?'#ef780d':'#cd8358',ink,7);rect(c,x,y,w,h,26,g,ink,6);
  rect(c,x+9,y+7,w-18,h*.38,18,'#ffffff4d');line(c,[x+29,y+11,x+68,y+11],'#ffffffe0',5);
}
export function paw(c,x,y,k){c.save();c.translate(x,y);c.rotate(k?.18:-.18);for(let i=-1;i<=1;i++)dot(c,i*20,-16+6*i*i,10,cream,ink,4);rect(c,-21,0,42,30,15,cream,ink,4);dot(c,-7,11,5,k?pink:mint);c.restore()}
export function icon(c,k,x,y,z=1){
  c.save();c.translate(x,y);c.scale(z,z);c.rotate(-.1);
  if(k===0)line(c,[-15,-22,22,0,-15,22],ink,5,mint);
  if(k===1){rect(c,-27,-17,54,37,15,mint,ink,5);line(c,[-19,1,-5,1]);line(c,[-12,-6,-12,8]);dot(c,11,6,4,ink);dot(c,18,-4,4,ink)}
  if(k===2){c.beginPath();c.arc(0,1,17,-.6,Math.PI*1.43);fill(c,null,ink,13);fill(c,null,'#ff5964',6);line(c,[-6,-27,10,-16,-6,-6],ink,4,pink)}
  if(k===3){line(c,[-26,-14,-9,-21,9,-13,26,-20,26,15,9,22,-9,14,-26,21],ink,4,mint);dot(c,3,-7,13,'#ff435a');line(c,[-9,-3,3,12,15,-3],'#ff435a',3,'#ff435a');dot(c,3,-8,5,cream)}
  if(k===4){dot(c,0,5,22,'#ff4852',ink,4);line(c,[-15,-17,-3,-16,4,-26,7,-17,16,-16,3,-9],ink,3,mint);dot(c,-10,2,5,cream)}
  if(k===5){for(let i=-2;i<=2;i++)rect(c,i*9-4,-30+4*(i*i%3),9,40,3,gold,ink,3);line(c,[-25,-6,0,0,25,-6,18,25,-18,25],ink,4,'#ff4254');dot(c,0,12,7,gold)}
  if(k===6){rect(c,-7,-29,14,25,6,gold,ink);rect(c,-17,-15,34,41,9,'#ff4657',ink);rect(c,-11,-2,22,16,4,cream)}
  if(k===7){line(c,[0,-9,4,-26,16,-30]);line(c,[-19,-9,19,-9,14,27,-14,27],ink,4,mint);rect(c,-24,-14,48,9,5,cream,ink);dot(c,0,10,8,cream)}
  if(k===8){rect(c,-24,-16,48,35,17,'#ffad38',ink);rect(c,-26,-2,52,11,6,ink);line(c,[-21,0,21,0],mint,4);dot(c,-7,-9,2,cream);dot(c,4,-10,2,cream);line(c,[-31,1,-42,1]);line(c,[-28,12,-36,12])}
  c.restore();
}
export function bindings(c,i,k,x,y,w,gap){
  const l=i.getButtonLabels(),p=k?i.p2:i.p1,pad=i.status.connected,t=i.lastPointerWasTouch;
  const names=k?['Arrows','Enter','K / O','0']:['WASD','E / Shift','Q','1'];
  const extras=k?['R-Stick',l.p2Primary,l.p2Secondary,l.p2Taunt]:['L-Stick',l.p1Primary,l.p1Secondary,l.p1Taunt];
  const labels=['Move','Grab & pour',k?'Flip / bell / toss':'Chop / spread / toss','Cheer'];
  for(let j=0;j<4;j++){
    let cy=y+j*gap,kw=w*.415,down=[Math.hypot(p.moveX,p.moveY)>.35,p.primary.pressed,p.secondary.pressed,p.taunt.pressed][j];
    let text=t?['Drag',i.touch.getButtonSpecs().find(b=>b.player===k+1&&b.role==='primary')?.label??'PICK','ACT','HI!'][j]:pad?extras[j]+'  •  '+names[j]:names[j];
    word(c,labels[j],x,cy,26,ink,w-kw-18,'left');
    rect(c,x+w-kw,cy-20,kw,46,13,ink);rect(c,x+w-kw,cy-24,kw,45,13,down?gold:k?'#ffc2c0':'#b1f9eb',ink,3);
    word(c,text,x+w-kw/2,cy-1,24,ink,kw-18);
  }
}
export function guide(c,i,y){
  paper(c,105,y,1710,136);
  const data=[['CHOP BOARD','Set down a veggie.','Tap action to slice.'],['FRYER','Drop in raw fries.','Grab when golden.'],['SAUCES','Grab a sauce.','Drop it on the plate.'],['DRINKS','Grab at the tap.','Serve the full cup.'],['ALLEY-OOP','Tap action to toss.','Grab to catch!']];
  for(let k=0;k<5;k++){
    let x=120+k*337;
    if(k)line(c,[x,y+26,x,y+110],'#eac19d',3);
    icon(c,k+4,x+49,y+67,1.12);
    data[k].forEach((s,j)=>word(c,s,x+94,y+37+j*32,j?22:24,j?ink:'#b21d39',227,'left'));
  }
}
