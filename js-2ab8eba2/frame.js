// The VeeRes monitor frame: its sizes, and where a point is on it. The metal: metal.js.

export const RESOLUTIONS = [[1920, 1080], [2560, 1080], [1440, 1080], [1080, 1920]];

// The frame's place in the page is 2560 x 1920 monitor pixels, so every shape fits
// (css-2ab8eba2/site.css: .frame has the same proportions).
export const PLACE_WIDTH = 2560;

// Position of (x, y) on the frame. hw, hh: half size, bezel: its width, radius:
// of the corners. Fills in and returns `to`: { at: 0..1 along it, d: distance to the middle of the bezel
// (negative inside), len: length all the way round }. Same as in METAL_VERT.
export function ring(to, x, y, hw, hh, bezel, radius) {
  const r = radius - bezel / 2, cx = hw - radius, cy = hh - radius;
  const ax = Math.abs(x), ay = Math.abs(y), dx = ax - cx, dy = ay - cy;
  const bend = (r * Math.PI) / 2, quarter = cx + cy + bend;
  let s = dx > 0 && dy > 0 ? cy + r * Math.atan2(dy, dx) : dx > dy ? ay : cy + bend + cx - ax;
  s = y > 0 ? (x > 0 ? s : 2 * quarter - s) : (x < 0 ? 2 * quarter + s : 4 * quarter - s);
  to.at = s / (4 * quarter);
  to.d = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
  to.len = 4 * quarter;
  return to;
}
