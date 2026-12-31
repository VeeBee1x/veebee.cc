// The VeeBee logo (assets/VeeBee3.png) as a 2D signed distance: negative inside,
// in logo units (1 unit = 1000 px of the PNG, y up, centered). Two parts:
//   top    - a rounded V: vertical arms with round caps, turning 45° inward
//   bottom - a sharp chevron
// tools/mesh.mjs makes the 3D model from it.
//
// Rounded corners are done the exact way: shrink the polygon by R, take its
// distance, subtract R. So the polygons below are the *shrunk* outlines.

export const R = 0.21;          // corner radius of the top part
export const CAP_Y = 0.975;     // centre height of the round caps
export const CAP_X = 0.7535;    // centre x of the round caps
export const CAP_R = 0.2145;    // cap radius = half arm width

// Outer outline of the top part (edges x=±0.968 and y=|x|-0.642), shrunk by R.
export const OUTER = [[-0.758, 3], [-0.758, 0.413], [0, -0.345], [0.758, 0.413], [0.758, 3]];
// The notch inside the top part (edges x=±0.539 and y=|x|-0.291), shrunk by R.
export const HOLE = [[-0.329, 3], [-0.329, 0.335], [0, 0.006], [0.329, 0.335], [0.329, 3]];
// The bottom chevron, sharp corners, not shrunk.
export const CHEV = [[-0.824, 0.093], [-0.824, -0.371], [0, -1.195], [0.824, -0.371], [0.824, 0.093], [0, -0.731]];

// Exact signed distance to a polygon (Inigo Quilez).
function sdPoly(x, y, v) {
  let d = (x - v[0][0]) ** 2 + (y - v[0][1]) ** 2;
  let s = 1;
  for (let i = 0, j = v.length - 1; i < v.length; j = i, i++) {
    const ex = v[j][0] - v[i][0], ey = v[j][1] - v[i][1];
    const wx = x - v[i][0], wy = y - v[i][1];
    const t = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
    const bx = wx - ex * t, by = wy - ey * t;
    d = Math.min(d, bx * bx + by * by);
    const c1 = y >= v[i][1], c2 = y < v[j][1], c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}

export function sdTop(x, y) {
  const band = Math.max(sdPoly(x, y, OUTER) - R, -(sdPoly(x, y, HOLE) - R), y - CAP_Y);
  const cap = Math.hypot(Math.abs(x) - CAP_X, y - CAP_Y) - CAP_R;
  return Math.min(band, cap);
}

export function sdChev(x, y) { return sdPoly(x, y, CHEV); }

export function sdLogo(x, y) { return Math.min(sdTop(x, y), sdChev(x, y)); }
