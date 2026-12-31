// plane.js: a level plane as large as its thing's size, in its color
export const schema = "bool";
export function mesh(m) {
  for (const [x, z] of [[-0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [0.5, -0.5]]) m.vertex(x, 0, z);
}
