async function img(file){const bytes=await files.bytes(file);return bytes?createImageBitmap(new Blob([bytes],{type:'image/webp'})):null}
const cocoa='#461c19',ink='#311520',milk='#fff5d4',honey='#ffcc43',mint='#69ffce',rim='#ffc36e'
function grad(ctx,y,h,a,b){let z=ctx.createLinearGradient(0,y,0,y+h);z.addColorStop(0,a);z.addColorStop(1,b);return z}
function rect(c,x,y,w,h,r,fill,stroke,line=2){c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke()}}
function label(c,t,x,y,size,col,width,stroke=false,align='center'){
 c.save();c.textBaseline='middle';c.textAlign=align;c.font=`900 ${size}px "Arial Rounded MT Bold", "Arial Black", system-ui, sans-serif`;c.lineJoin='round';if(stroke){c.lineWidth=size*.19;c.strokeStyle=stroke;c.strokeText(t,x,y+size*.06,width);c.strokeText(t,x,y,width)}c.fillStyle=col;c.fillText(t,x,y,width);c.restore()
}
export {img,rect,grad,label}
