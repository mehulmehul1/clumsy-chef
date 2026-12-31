export const schema={alpha:'f32',hover:'u8'}
export const local=true
export const pointerEvents='none'
export const pipeline={depthWriteEnabled:false,blend:{color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'zero',dstFactor:'one'}}}
export const vertexCount=6
export const shader=`
struct VertexOutput {at:vec3f, coords:vec2f}
fn vertex(v:VertexInput,k:Thing)->VertexOutput {
  var c:VertexOutput;
  let d=quad(v.vertexIndex)-.5;
  c.at=toWorld(vec3f(d.x,0.,d.y),k);
  c.coords=d*2.; return c;
}
fn fragment(c:VertexOutput)->vec4f {
  let d=length(c.coords);
  let h=platterShade_hover(c.thing);
  let halo=select(vec3f(.0,.84,1.),vec3f(1.,.12,.08),h>1.);
  let v=select(0.,1.-smoothstep(.016,.055,abs(d-.81)),h>0.);
  let a=platterShade_alpha(c.thing)*(1.-smoothstep(.38,1.,d));
  return vec4f(mix(vec3f(.073,.019,.041),halo,v),mix(a,.92,v));
}
fn castShadow(c:VertexOutput)->bool { return false; }
`
