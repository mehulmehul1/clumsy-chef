// Indoor key light with plum shadows and warm highlights.
export const shader=`
struct Lit{color:vec3f,at:vec3f,normal:vec3f,roughness:f32,metalness:f32,emissive:vec3f}
fn lit(s:Lit)->vec4f{
 let shade = mix(vec3f(.23,.14,.22),vec3f(.55,.53,.58),s.normal.y*.5+.5);
 let light = sunlight(s.at,s.normal)+lamplight(s.at,s.normal)+shade;
 let highlights=specular(s.at,s.normal,max(.22,s.roughness),mix(vec3f(.036),s.color,s.metalness));
 return vec4f(tonemap((1.-s.metalness*.7)*s.color*light+highlights+s.emissive),1.);
}
fn pbr(color:vec3f, at:vec3f, normal:vec3f, roughness:f32, metalness:f32, emissive:vec3f)->vec3f{return lit(Lit(color,at,normal,roughness,metalness,emissive)).rgb;}
`
