import 'lib/tone/filmic'
export const shader=`
fn sky(direction:vec3f)->vec3f {return vec3f(.026,.01,.008);}
fn environment(direction:vec3f)->vec3f {return mix(vec3f(.22,.112,.138),vec3f(.66,.67,.81),smoothstep(-.75,.95,direction.y));}
fn air(at:vec3f)->vec4f{return vec4f(0.);}
fn tonemap(color:vec3f)->vec3f{return aces(color);}
`
