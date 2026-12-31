export const local=true
export const schema='bool'
let first=true
export function step(){if(first){first=false;spawn({arrival:true,passable:true,ends:time.now+8})}}
export function flourish(ctx,x,y,s){
 for(const a of having('arrival')){
 let t=8+time.now-a.ends
 if(me?.reduceMotion||t<2.5)continue
 ctx.save();ctx.translate(x,y);ctx.scale(s,s)
 for(let i=0;i<38*detail;i++){
 let p=(t-(i%2?2.7:5.25)-.05*(i%13))/1.62;if(p<0||p>1)continue
 let side=i%4<2?-1:1;ctx.save();ctx.translate(side*(238+p*(192+110*Math.sin(i*43))),-40-450*p+650*p*p+Math.cos(i)*114);ctx.rotate(p*6+i);ctx.globalAlpha=Math.sin(Math.PI*p);ctx.fillStyle=['#fff6ae','#ffc64e','#fffef0','#ff8960'][i%4];let size=9+(i%6);ctx.beginPath();for(let j=0;j<8;j++){let r=j%2?size*.28:size;ctx.lineTo(Math.cos(Math.PI*j/4)*r,Math.sin(Math.PI*j/4)*r)}ctx.fill();ctx.restore()}
 ctx.restore()
 }}
