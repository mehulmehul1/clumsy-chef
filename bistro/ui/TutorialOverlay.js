// Adapted from Clumsy Chef, src/ui/TutorialOverlay.ts @ b74d307
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PALETTE,
  createLinearGrad,
  drawAdditiveGlow,
  drawOutlinedText,
  drawRoundedRect,
  pointInRect,
  withGlow
} from "../core/RenderUtils.js";
class TutorialOverlay {
  services;
  elapsed = 0;
  openAnim = 0;
  p1StickDone = false;
  p2StickDone = false;
  p1ActionDone = false;
  p2ActionDone = false;
  holdStartTimer = 0;
  startBtnHover = false;
  skipBtnHover = false;
  calibrateBtnHover = false;
  // 2-step Right Stick calibration state ('idle' | 'push-right' | 'push-down')
  calStep = "idle";
  calWaitCenter = false;
  calAxisX = 2;
  calSignX = 1;
  calFlashTimer = 0;
  // Responsive safe-area centered layout (logical 1920x1080)
  skipBtn = { x: 1560, y: 56, w: 235, h: 70 };
  calibrateBtn = { x: 1560, y: 215, w: 216, h: 56 };
  startBtn = { x: 540, y: 856, w: 840, h: 94 };
  constructor(services) {
    this.services = services;
  }
  open() {
    this.elapsed = 0;
    this.openAnim = 0;
    this.p1StickDone = false;
    this.p2StickDone = false;
    this.p1ActionDone = false;
    this.p2ActionDone = false;
    this.holdStartTimer = 0;
    this.calStep = "idle";
    this.calWaitCenter = false;
    this.calFlashTimer = 0;
    this.services.audio.play("uiMove", 1.05);
  }
  update(dt) {
    const { input, audio, juice } = this.services;
    this.elapsed += dt;
    this.openAnim = Math.min(1, this.openAnim + dt * 6);
    this.calFlashTimer = Math.max(0, this.calFlashTimer - dt);
    if (this.calStep !== "idle") {
      if (this.calWaitCenter) {
        if (!input.detectStrongestRightAxis()) {
          this.calWaitCenter = false;
        }
      } else {
        const detected = this.calStep === "push-right" ? input.detectStrongestRightAxis() : input.detectStrongestRightAxis(this.calAxisX);
        if (detected) {
          if (this.calStep === "push-right") {
            this.calAxisX = detected.index;
            this.calSignX = detected.sign;
            this.calStep = "push-down";
            this.calWaitCenter = true;
            audio.play("coin", 1.2);
            juice.spawnSparks(1404, 420, PALETTE.p2, 16);
            input.rumble(0.25, 65);
          } else {
            input.setRightStickMapping(this.calAxisX, this.calSignX, detected.index, detected.sign);
            this.calStep = "idle";
            this.calFlashTimer = 2.4;
            this.p2StickDone = true;
            audio.play("ding", 1.25);
            juice.spawnConfetti(1404, 420, 26);
            juice.spawnText("RIGHT STICK SAVED!", 1404, 380, PALETTE.emerald, 36, 1.15);
            input.rumble(0.35, 90);
          }
        }
      }
    }
    if (!this.p1StickDone && Math.hypot(input.p1.moveX, input.p1.moveY) > 0.35) {
      this.p1StickDone = true;
      audio.play("coin", 1.1);
      juice.spawnSparks(516, 480, PALETTE.p1, 14);
      juice.spawnText("P1 STICK READY!", 516, 430, PALETTE.p1, 34, 0.85);
      input.rumble(0.22, 60);
    }
    if (this.calStep === "idle" && !this.p2StickDone && Math.hypot(input.p2.moveX, input.p2.moveY) > 0.35) {
      this.p2StickDone = true;
      audio.play("coin", 1.25);
      juice.spawnSparks(1404, 480, PALETTE.p2, 14);
      juice.spawnText("P2 STICK READY!", 1404, 430, PALETTE.p2, 34, 0.85);
      input.rumble(0.22, 60);
    }
    if (!this.p1ActionDone && (input.p1.primary.justPressed || input.p1.secondary.justPressed)) {
      this.p1ActionDone = true;
      audio.play("coin", 1.35);
      juice.spawnSparks(516, 560, PALETTE.p1, 14);
      juice.spawnText("P1 BUTTONS READY!", 516, 520, PALETTE.p1, 32, 0.85);
      input.rumble(0.25, 65);
    }
    if (!this.p2ActionDone && (input.p2.primary.justPressed || input.p2.secondary.justPressed)) {
      this.p2ActionDone = true;
      audio.play("coin", 1.45);
      juice.spawnSparks(1404, 560, PALETTE.p2, 14);
      juice.spawnText("P2 BUTTONS READY!", 1404, 520, PALETTE.p2, 32, 0.85);
      input.rumble(0.25, 65);
    }
    if (input.p1.taunt.justPressed) {
      audio.play("airhorn", 1.15);
      juice.spawnText("HEY!", 516, 390, PALETTE.p1, 40, 0.75);
    }
    if (input.p2.taunt.justPressed) {
      audio.play("airhorn", 0.95);
      juice.spawnText("READY!", 1404, 390, PALETTE.p2, 40, 0.75);
    }
    if (input.system.pause.justPressed) {
      if (this.calStep !== "idle") {
        this.calStep = "idle";
        audio.play("uiMove", 0.85);
        return null;
      }
      audio.stopChargeHum();
      audio.play("uiMove", 0.9);
      return "close";
    }
    this.startBtnHover = input.pointer.isInside && pointInRect(
      input.pointer.x,
      input.pointer.y,
      this.startBtn.x,
      this.startBtn.y,
      this.startBtn.w,
      this.startBtn.h
    );
    this.skipBtnHover = input.pointer.isInside && pointInRect(
      input.pointer.x,
      input.pointer.y,
      this.skipBtn.x,
      this.skipBtn.y,
      this.skipBtn.w,
      this.skipBtn.h
    );
    this.calibrateBtnHover = input.pointer.isInside && pointInRect(
      input.pointer.x,
      input.pointer.y,
      this.calibrateBtn.x,
      this.calibrateBtn.y,
      this.calibrateBtn.w,
      this.calibrateBtn.h
    );
    if (input.status.connected && this.calibrateBtnHover && input.pointer.justPressed) {
      if (this.calStep !== "idle") {
        this.calStep = "idle";
        audio.play("uiMove", 0.85);
      } else {
        this.calStep = "push-right";
        this.calWaitCenter = false;
        audio.play("uiMove", 1.15);
      }
      return null;
    }
    if ((this.startBtnHover || this.skipBtnHover) && input.pointer.justPressed) {
      audio.stopChargeHum();
      audio.play("uiConfirm", 1);
      return "start";
    }
    if (this.elapsed > 0.28 && (input.system.space.justPressed || input.system.enter.justPressed && !input.p1.primary.pressed)) {
      audio.stopChargeHum();
      audio.play("uiConfirm", 1);
      return "start";
    }
    if (this.elapsed > 0.3 && input.p1.primary.pressed && input.p2.primary.pressed) {
      this.holdStartTimer += dt;
      audio.updateChargeHum(Math.min(1, this.holdStartTimer / 0.65));
      if (this.holdStartTimer >= 0.65) {
        audio.stopChargeHum();
        audio.play("uiConfirm", 1.1);
        juice.spawnConfetti(LOGICAL_WIDTH * 0.5, 760, 32);
        return "start";
      }
    } else if (this.holdStartTimer > 0) {
      this.holdStartTimer = Math.max(0, this.holdStartTimer - dt * 3);
      if (this.holdStartTimer <= 0.01) audio.stopChargeHum();
    }
    return null;
  }
  render(c){
    const i=this.services.input,l=i.getButtonLabels(),touch=i.lastPointerWasTouch,active=this.calStep!=='idle';
    begin(c,this.openAnim,'PAW PRACTICE');
    button(c,1560,56,235,70,this.skipBtnHover);word(c,'DONE  ›',1678,91,31);
    word(c,touch?'Share the screen. Each side controls one paw.':'Try both paws solo or share a '+(i.status.connected?'controller':'keyboard')+' with a friend!',960,164,28,cream);
    for(let k=0;k<2;k++){
      let x=104+k*888,p=k?i.p2:i.p1,col=k?pink:mint;
      paper(c,x,204,824,426);
      rect(c,x+22,222,452,67,22,col,ink);paw(c,x+72,254,k);
      word(c,k?'P2   RIGHT PAW':'P1   LEFT PAW',x+270,256,33);
      bindings(c,i,k,x+256,342,525,65);
      let sx=x+127,sy=418;
      dot(c,sx,sy,88,'#db9a72',ink,6);dot(c,sx,sy,76,ink);dot(c,sx,sy,63,'#6c3947');
      sx+=p.moveX*37;sy+=p.moveY*37;
      dot(c,sx,sy+8,43,'#a55c53',ink,5);dot(c,sx,sy,43,col,ink,5);paw(c,sx,sy,k);
      if(!touch){
        const ready=k?[this.p2StickDone,this.p2ActionDone]:[this.p1StickDone,this.p1ActionDone];
        for(let j=0;j<2;j++){let cx=x+75+400*j;dot(c,cx,591,16,ready[j]?mint:'white',ink,4);if(ready[j])line(c,[cx-7,590,cx-2,596,cx+8,585]);word(c,ready[j]?(j?'Action ready':'Move ready'):(j?'Try grab or action':'Try moving'),cx+34,591,24,ink,292,'left')}
      }else word(c,'Try the touch controls during your shift.',x+412,586,24);
    }
    if(i.status.connected){
      button(c,1560,215,216,56,active||this.calibrateBtnHover);word(c,active?'CANCEL':this.calFlashTimer>0?'SAVED!':'FIX R-STICK',1668,244,23);
      if(active){rect(c,1020,307,764,284,26,ink);word(c,'RIGHT STICK',1402,390,31,cream);word(c,this.calWaitCenter?'Release to center':this.calStep==='push-right'?'1   Push fully right  →':'2   Push fully down  ↓',1402,464,46,gold)}
    }
    guide(c,i,679);
    button(c,540,856,840,94,true);
    const f=Math.min(1,this.holdStartTimer/.65);
    if(f>0)rect(c,555,931,810*f,10,5,ink);
    icon(c,0,650,903,this.startBtnHover?1.35:1);
    word(c,f?'READY   '+Math.round(f*100)+'%':touch?'CONTINUE':'SPACE   •   CONTINUE',1000,903,43,ink,602);
    if(!touch)word(c,`Or hold ${l.bothPrimary} together      •      ESC   Back      •      M   Mute      •      P   Pause in game`,960,1007,24,cream);
    c.restore();
  }
}
import {begin,button,word,ink,cream,pink,mint,gold,paper,paw,rect,dot,line,bindings,guide,icon} from './PauseOverlay.js';
export {TutorialOverlay};
