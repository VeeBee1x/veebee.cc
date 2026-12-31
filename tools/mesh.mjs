// node tools/mesh.mjs: makes assets/logo.bin, the logo as a 3D model. Only needed again
// after changing the logo's shape or one of the numbers below.
//
// The body is |z| < T(q) * sqrt(d / RIM) near the outline (the rounded rim) and |z| < T(q)
// further in (the face); d: distance in from the outline, T: from a blurred copy of the logo
// (the bevel). Only the front half is stored: the back is its mirror image.
//
// Along the outline run RINGS, denser on the rim, so sharp corners and the thread of light
// inside the edge stay exact. The middle is a plain grid that reaches a little under them.
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { sdTop, sdChev, sdLogo, CHEV, CAP_X, CAP_Y, CAP_R } from '../js/logo.js';

const BLUR_SIGMA = 0.075;   // bevel roundness, logo units
const RIM = 0.025;          // width of the rounded rim, logo units (the same in js/main.js)
const STEP = 0.02;          // between points, logo units
const RINGS = [...[0, 1, 2, 3, 4, 5, 6].map((i) => RIM * (i / 6) ** 2), 0.035, 0.05, 0.065, 0.08, 0.095];
const UNDER = 0.085;        // the grid starts here

// ---- the bevel: the logo's coverage, blurred ----
const MIN = [-1.25, -1.45], SIZE = [2.5, 2.9], th = 1024, tw = Math.round((th * SIZE[0]) / SIZE[1]);
let field = new Float64Array(tw * th);
for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
  const d = sdLogo(MIN[0] + ((i + 0.5) / tw) * SIZE[0], MIN[1] + ((j + 0.5) / th) * SIZE[1]);
  field[j * tw + i] = Math.min(Math.max(0.5 - (d * tw) / SIZE[0], 0), 1);
}
const sigma = (BLUR_SIGMA * th) / SIZE[1], reach = Math.ceil(sigma * 2.5);
const weights = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
const total = weights.reduce((a, b) => a + b);
const clamp = (v, n) => Math.min(Math.max(v, 0), n - 1);
for (const [dx, dy] of [[1, 0], [0, 1]]) {
  const out = new Float64Array(tw * th);
  for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += field[clamp(j + k * dy, th) * tw + clamp(i + k * dx, tw)] * weights[k + reach];
    out[j * tw + i] = sum / total;
  }
  field = out;
}
function thick(x, y) {      // 0..1, times the half thickness
  const u = ((x - MIN[0]) / SIZE[0]) * tw - 0.5, v = ((y - MIN[1]) / SIZE[1]) * th - 0.5, i = Math.floor(u), j = Math.floor(v);
  const at = (a, b) => field[clamp(b, th) * tw + clamp(a, tw)], fx = u - i, fy = v - j;
  const B = (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
  return 1 - (1 - B) ** 2;
}

// ---- the outlines: points { x, y, nx, ny (outward), s: along it } ----
function topOutline() {      // smooth all round: follow its edge
  const fine = 0.001, pts = [];
  let x = CAP_X + CAP_R, y = 0.6, s = 0;
  for (let i = 0; i < 20000; i++) {
    const e = 1e-5, gx = (sdTop(x + e, y) - sdTop(x - e, y)) / (2 * e), gy = (sdTop(x, y + e) - sdTop(x, y - e)) / (2 * e), d = sdTop(x, y);
    x -= gx * d; y -= gy * d;
    if (i > 50 && Math.hypot(x - pts[0].x, y - pts[0].y) < fine * 0.7) break;
    pts.push({ x, y, nx: gx, ny: gy, s });
    x -= gy * fine; y += gx * fine; s += fine;
  }
  return { len: s, pts: pts.filter((_, i) => i % Math.round(STEP / fine) === 0) };
}
function chevOutline() {     // sharp corners
  const pts = [], n = CHEV.length;
  let s = 0;
  const edges = CHEV.map((a, i) => {
    const b = CHEV[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { a, len, tx: (b[0] - a[0]) / len, ty: (b[1] - a[1]) / len };
  });
  edges.forEach((e, i) => {
    const nx = e.ty, ny = -e.tx;                              // outward: the corners run counterclockwise
    const before = edges[(i + n - 1) % n], after = edges[(i + 1) % n];
    // Toward a corner that points outward the rings get shorter by this much per unit inward.
    const cut = (p, q) => { const c = p.tx * q.ty - p.ty * q.tx, d = p.tx * q.tx + p.ty * q.ty; return c > 0 ? c / (1 + d) : 0; };
    const start = cut(before, e), end = cut(e, after), count = Math.round(e.len / STEP);
    for (let k = 0; k <= count; k++) pts.push({ x: e.a[0], y: e.a[1], nx, ny, s: s + (k / count) * e.len, along: (k / count) * e.len, e, start, end });
    s += e.len;
    if (end === 0) for (let k = 1; k < 10; k++) {             // a corner that points inward: a fan
      const a = Math.atan2(ny, nx), turn = Math.atan2(e.tx * after.ty - e.ty * after.tx, e.tx * after.tx + e.ty * after.ty), t = a + (turn * k) / 10;
      pts.push({ x: e.a[0] + e.tx * e.len, y: e.a[1] + e.ty * e.len, nx: Math.cos(t), ny: Math.sin(t), s });
    }
  });
  return { len: s, pts };
}

// ---- the model ----
const verts = [], index = [], outlines = [topOutline(), chevOutline()];
// x, y, thickness, its slope, distance in, outward direction, position along the outline as (cos, sin), height (1 = on the face), part
function vertex(x, y, d, nx, ny, at, part) {
  const e = 0.004;
  verts.push([x / 1.5, y / 1.5, thick(x, y), (thick(x + e, y) - thick(x - e, y)) / (2 * e) / 16, (thick(x, y + e) - thick(x, y - e)) / (2 * e) / 16,
    d / 0.5, nx, ny, Math.cos(at * 2 * Math.PI), Math.sin(at * 2 * Math.PI), Math.min(Math.sqrt(d / RIM), 1), part]);
  return verts.length - 1;
}
outlines.forEach(({ len, pts }, part) => {
  const first = verts.length, n = pts.length;
  for (const d of RINGS) for (const p of pts) {
    let { x, y } = p;
    if (p.e) { const a = Math.min(Math.max(p.along, d * p.start), p.e.len - d * p.end); x += p.e.tx * a; y += p.e.ty * a; }
    vertex(x - p.nx * d, y - p.ny * d, d, p.nx, p.ny, p.s / len, part);
  }
  for (let r = 0; r + 1 < RINGS.length; r++) for (let i = 0; i < n; i++) {
    const a = first + r * n + i, b = first + r * n + ((i + 1) % n);
    index.push(a, b, b + n, a, b + n, a + n);
  }

  // The grid, cut off where d = UNDER.
  // sdTop's inside distance has a small kink where the arms meet their caps.
  const deep = (x, y) => (part ? -sdChev(x, y) : y > 0.7 ? CAP_R - Math.hypot(Math.abs(x) - CAP_X, Math.max(y - CAP_Y, 0)) : -sdTop(x, y));
  const made = new Map();
  const add = (x, y) => {
    const key = `${x.toFixed(5)},${y.toFixed(5)}`;
    if (!made.has(key)) {
      const near = pts.reduce((a, p) => { const d = Math.hypot(p.x + (p.e ? p.e.tx * p.along : 0) - x, p.y + (p.e ? p.e.ty * p.along : 0) - y); return d < a.d ? { d, p } : a; }, { d: 9 }).p;
      made.set(key, vertex(x, y, deep(x, y), near.nx, near.ny, near.s / len, part));
    }
    return made.get(key);
  };
  for (let x = -1; x < 1; x += STEP) for (let y = -1.24; y < 1.24; y += STEP) {
    const c = [[x, y], [x + STEP, y], [x + STEP, y + STEP], [x, y + STEP]].map(([a, b]) => ({ x: a, y: b, f: deep(a, b) - UNDER })), poly = [];
    c.forEach((a, i) => {
      const b = c[(i + 1) % 4];
      if (a.f > 0) poly.push(add(a.x, a.y));
      if (a.f > 0 !== b.f > 0) {
        const [p, q] = a.f > 0 ? [a, b] : [b, a], t = p.f / (p.f - q.f);   // the same point from both cells
        poly.push(add(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t));
      }
    });
    for (let i = 2; i < poly.length; i++) index.push(poly[0], poly[i - 1], poly[i]);
  }
});

// The outlines themselves (for the light that flows along them): x, y, position 0..1.
const lines = outlines.map(({ len, pts }) => pts.map((p) => [p.x + (p.e ? p.e.tx * p.along : 0), p.y + (p.e ? p.e.ty * p.along : 0), p.s / len]));

// The file, gzipped: sizes, then outlines (32 bit floats), points (12 x 16 bit, one number
// after the other), triangles (16 bit). The last two as differences: that packs much smaller.
const differences = (list) => new Uint16Array(list.map((e, i) => (e - (i ? list[i - 1] : 0)) & 65535));
if (verts.length > 65535) throw new Error('too many points');
for (const v of verts) for (const e of v) if (!(Math.abs(e) <= 1.0001)) throw new Error(`out of range: ${v}`);
const file = Buffer.concat([
  new Uint32Array([lines[0].length, lines[1].length, verts.length, index.length]),
  new Float32Array([outlines[0].len, outlines[1].len, ...lines.flat(2)]),
  differences(verts[0].map((_, k) => verts.map((v) => Math.round(Math.max(-1, Math.min(1, v[k])) * 32767))).flat()),
  differences(index),
].map((a) => Buffer.from(a.buffer)));
const small = gzipSync(file, { level: 9 });
writeFileSync(new URL('../assets/logo.bin', import.meta.url), small);
console.log(`${verts.length} points, ${index.length / 3} triangles, ${Math.round(small.length / 1024)} KB`);
