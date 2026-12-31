// sky.js: the colour behind each place, as the game set it (linear light). lib/sky draws it where no part is drawn
export const shader = `
fn sky(direction: vec3f) -> vec3f {
  return vec3f(0.02732, 0.03434, 0.07421);
}
`;
