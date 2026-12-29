// lib/geometry scatters each mesh(g) from ground level. Spacing is in meters. where gives density. Solids hide what's underneath.
// For painted foliage import { tree, leaves } from "lib/mesh/trees" and export const textures = leaves. Shape each crown in mesh(g).
import { grass, daisy } from "lib/land/meadow";
import { noise2 } from "lib/noise";
// The colors, each lightness, chroma and hue
const GRASS = [.452, .075, 133], PETAL = [.984, .013, 97.5], HEART = [.854, .157, 87.9];
// Leave rock, paths and steep slopes bare.
const green = /grass|turf|lawn|meadow/i;
const open = (x, y, z, up, lies) => { let share = up > .35 ? Math.min(Math.max((190 - y) / 120, 0), 1) : 0; for (const name in lies) if (!green.test(name)) share = Math.min(share, 1 - lies[name]); return share; };
export const scatter = {
  grass: { mesh: g => grass(g, GRASS), spacing: .36, light: [.84, 1.16], sway: .25, where(x, y, z, up, lies) {
    // Shorter, thinner, drier patches between lush clumps.
    const growth = noise2(x / 4, z / 4);
    return { density: open(x, y, z, up, lies) * Math.min(1, 1 + growth), size: 1 + .5 * growth, light: 1 + .25 * noise2(x / 60 + 7, z / 60), hue: .06 * growth };
  } },
  daisies: { mesh: g => daisy(g, GRASS, PETAL, HEART), spacing: .6, sway: .2, where: (x, y, z, up, lies) => open(x, y, z, up, lies) * Math.max(0, .7 * noise2(x / 13, z / 13)) },
};
