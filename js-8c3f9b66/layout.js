// Where the logo sits on screen. Used by main.js.

// Half the screen height in world units (the camera in metal.js and liquid.js).
export const HALF_H = 1.8;

// Logo size and its box on screen. Wide screens: logo in the middle between
// VEE and BEE. Tall screens: logo in the middle, VEE above, BEE below.
// Logo units: 1.94 wide, 2.38 tall (see logo.js).
export function layout(w, h) {
  const portrait = w / h < 0.9;
  const pxPerUnit = h / 2 / HALF_H;       // CSS px per world unit at z = 0
  const scale = portrait
    ? Math.min(0.94, (w * 0.8) / (1.94 * pxPerUnit), (h * 0.44) / (2.38 * pxPerUnit))
    : Math.min(0.94, (w * 0.34) / (1.94 * pxPerUnit));
  const hw = 0.97 * scale * pxPerUnit, hh = 1.19 * scale * pxPerUnit;
  const box = { left: w / 2 - hw, right: w / 2 + hw, top: h / 2 - hh, bottom: h / 2 + hh };
  const down = portrait ? h * 0.025 : 0;  // all of it a little lower: the menu takes the top
  return { w, h, portrait, scale, box, pxPerUnit, down };
}
