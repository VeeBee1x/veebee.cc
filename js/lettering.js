// VEE / BEE around the logo: VEE left / BEE right on wide screens, VEE above / BEE below on
// tall ones. Each word overlaps the logo a little so its inner letters bend in the metal.
// The same formulas in CSS: .still-open in site.css.
import { ATLAS, VEE, BEE, CAP, WIDEST } from './letters.js';

const LEFT = 0.0175;           // tall screens: how far, in widths of a word

// Boxes of both words in CSS px: [x, y, width, height, the box in the atlas].
export function placeLetters({ w, h, box, portrait }) {
  const logoW = box.right - box.left, logoH = box.bottom - box.top, em = (b, size, x, y) => [x + b.left * size, y - b.up * size, (b.w / ATLAS.em) * size, (b.h / ATLAS.em) * size, b];
  if (!portrait) {
    const overlap = logoW * 0.07, room = box.left + overlap - w * 0.035;   // margin to the screen edge
    const size = Math.min(room / WIDEST, (logoH * 0.62) / CAP), base = h / 2 + (CAP * size) / 2;
    return [em(VEE, size, box.left + overlap, base), em(BEE, size, box.right - overlap, base)];
  }
  const room = box.top + logoH * 0.05;                        // height above the logo
  const size = Math.min((w * 0.9) / WIDEST, (room * 0.8) / CAP), cap = CAP * size;
  // Centre each word in its space, then lean it toward the logo. Both just as wide, and a little to the left of
  // the exact middle: V and B are wider than an E, so the middle E would sit right of the logo's point.
  const middle = (b, size) => w / 2 - (b.left + (b.w / ATLAS.em) * (0.5 + LEFT)) * size, same = size * VEE.w / BEE.w;
  return [
    em(VEE, size, middle(VEE, size), Math.min(room / 2 + cap / 2 + room * 0.12, room)),
    em(BEE, same, middle(BEE, same), Math.max(h - room / 2 + cap / 2 - room * 0.12, h - room + cap)),
  ];
}
