// Keep FIELD for grass. Name paths and cliffs in surfaces. lies(x, y, z, up, deep) gives each a share over the field.
import { noise2 } from "lib/noise";
export const surfaces = {};
function ease(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
// Level radius in meters.
const LEVEL = 8;
// Elevation in meters. A hill, a hollow, swells and distant, walkable mountains.
// Turn the range so it dips towards the sun.
// a crest is rounded by a tenth of a wave: a crease would ask every far cube for its finest form
function ridged(x, z) { const w = noise2(x, z), n = (1 - Math.sqrt(w * w + .01)) / .9; return n * n; }
export function column(east, south) {
  const x = .98 * east + .199 * south, z = .98 * south - .199 * east;
  const far = Math.sqrt(x * x + z * z), out = Math.max(far - LEVEL, 0);
  let high = (9 * noise2(x / 170 + 3.1, z / 170) + 4 * noise2(x / 67, z / 67 + 1.7)) * ease(7, 102, out) - 11 * ease(0, 67, out) + 10 * ease(67, 222, out);
  if (far > 400) high += ease(400, 1600, far) * (40 * noise2(x / 610, z / 610) + 16);
  if (far > 1400) high += ease(1400, 3800, far) * (1 - .85 * ease(.7, .98, -(.454 * x + .891 * z) / far)) * (ridged(x / 1500 + 3.7, z / 1500) * (150 + 330 * ridged(x / 5200, z / 5200 + 8.2)) + 80 * ridged(x / 430 + 1.4, z / 430));
  return high;
}
export function land(x, y, z, column) { return column - y; }
// Dry meadow where no surface lies. Tall stems grow in geometry/scatter.js.
import { meadow, turf } from "lib/land/meadow";
const FIELD = [.084, .103, .029];
export const dye = FIELD, textures = { turf };
export const shader = meadow(dye, "rockFar") + `
const rockFar = vec3f(.13, .15, .13);
// Let cliffs cast a shadow by removing this line.
fn castShadow(c: VertexOutput) -> bool { return false; }
`;
