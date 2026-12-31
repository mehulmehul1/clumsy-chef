// light.js: the game's sun and the light around it, as its first lit place had them (linear light)
export const shader = `
fn lit(s: Lit) -> vec4f {
  return vec4f(s.color * (vec3f(0.85, 0.74066, 0.60834) + vec3f(1.8, 1.64358, 1.49539) * max(dot(s.normal, vec3f(0.36214, 0.81482, 0.45268)), 0.0)), 1.0);
}
`;
