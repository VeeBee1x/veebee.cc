// Makes the pictures of my CS2 skins for Loadout, from the choice in js/me.js (ME.skins).
//
//   npm install --prefix tools        (once)
//   node tools/skin-pictures.mjs      only makes what is missing; delete a picture to make it again
//
// Each skin becomes two webp files in assets/skins: its colours (name.webp), and its shape as metal
// (name-relief.webp). The second one is three grey pictures below each other, because webp keeps grey sharper than
// colour: how far the surface faces right, how far up, and how open it is (dark in holes and grooves). The outline gives the rounded edges, the brightness the engraving.
//
// The best source is my own picture in front of plain green (#00ff00): tools/skins/name.png. Without one it takes
// Steam's, which is much smaller; where that is comes from a public list of all skins, so my inventory isn't needed.
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { ME } from '../js/me.js';

const LIST = 'https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/skins_not_grouped.json';
const FOLDER = new URL('../assets/skins/', import.meta.url);
const WIDEST = 1400;           // pixels: a big picture is made this wide, a small one at most twice its size
const MARGIN = 4;             // empty pixels around the skin
// Sizes in pixels, for a shape that is 1000 wide.
const EDGE = 9;               // how wide the rounded edge is
const BODY = 46;              // and the slow curve of the whole piece behind it
const EDGE_HEIGHT = 11, BODY_HEIGHT = 24;
const ENGRAVE = [[1.7, 4.5, 5], [3.2, 12, 15]];   // engraving, fine and coarse: finest and largest size, height
const STEEPEST = 0.8;         // no engraving is steeper than this
const CALM = 5, CALMER = 0.0035;   // dirt and noise up to this size are smoothed away, unless they contrast more than this

// Blur by three box blurs, close to a real gaussian.
function blur(from, w, h, size) {
  let a = Float32Array.from(from), b = new Float32Array(a.length);
  const r = Math.max(size, 0.3), whole = Math.floor(Math.sqrt(4 * r * r + 1) / 2 - 0.5), part = (Math.sqrt(4 * r * r + 1) - 1) / 2 - whole;
  const line = (src, to, start, step, n) => {
    const at = (i) => src[start + Math.min(Math.max(i, 0), n - 1) * step];
    let sum = 0;
    for (let i = -whole; i <= whole; i++) sum += at(i);
    for (let i = 0; i < n; i++) {
      to[start + i * step] = (sum + part * (at(i - whole - 1) + at(i + whole + 1))) / (2 * whole + 1 + 2 * part);
      sum += at(i + whole + 1) - at(i - whole);
    }
  };
  for (let k = 0; k < 3; k++) {
    for (let y = 0; y < h; y++) line(a, b, y * w, 1, w);
    for (let x = 0; x < w; x++) line(b, a, x, w, h);
  }
  return a;
}

// 0 at the outline, rising to 1 inside over about `size` pixels, smooth everywhere: heat flowing in from the edge.
function rise(inside, w, h, size) {
  const v = new Float32Array(w * h), k = 1 / (size * size), speed = 2 / (1 + Math.sin(Math.PI / (3 * size + 10)));
  for (let turn = 0; turn < 5 * size; turn++) {
    for (let odd = 0; odd < 2; odd++) {
      for (let y = 1; y < h - 1; y++) for (let x = 1 + ((y + odd) & 1); x < w - 1; x += 2) {
        const i = y * w + x;
        if (inside[i] > 0.02) v[i] += speed * (inside[i] * (v[i - 1] + v[i + 1] + v[i - w] + v[i + w] + k) / (4 + k) - v[i]);
      }
    }
  }
  return v;
}

// Smooths what is nearly even and leaves real edges sharp (a guided filter).
function calm(v, w, h, size) {
  const mean = blur(v, w, h, size), square = blur(v.map((x) => x * x), w, h, size);
  const keep = v.map((_, i) => { const d = Math.max(square[i] - mean[i] * mean[i], 0); return d / (d + CALMER); });
  const a = blur(keep, w, h, size), b = blur(mean.map((m, i) => m * (1 - keep[i])), w, h, size);
  return v.map((x, i) => a[i] * x + b[i]);
}

// Cuts out the green. Only what touches pure green can be see-through, so green paint and stickers stay.
async function cutOut(file) {
  const { data: d, info: { width: w, height: h } } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const green = (i) => (d[4 * i + 1] - Math.max(d[4 * i], d[4 * i + 2])) / 255, pure = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) pure[i] = green(i) > 0.88;
  const out = Buffer.from(d);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let near = false;
    for (let b = Math.max(y - 2, 0); b <= Math.min(y + 2, h - 1); b++) for (let a = Math.max(x - 2, 0); a <= Math.min(x + 2, w - 1); a++) near ||= pure[b * w + a] > 0;
    if (!near) continue;
    const there = pure[i] ? 0 : 1 - Math.min(Math.max((green(i) - 0.06) / 0.82, 0), 1);
    for (let c = 0; c < 3; c++) out[4 * i + c] = there ? Math.min(Math.max((d[4 * i + c] - (c === 1 ? 255 * (1 - there) : 0)) / there, 0), 255) : 0;
    out[4 * i + 1] = Math.min(out[4 * i + 1], Math.max(out[4 * i], out[4 * i + 2]));      // no green shine on the edge
    out[4 * i + 3] = Math.round(255 * there);
  }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

async function make({ file: name, counter }, picture) {
  let trimmed = await sharp(picture).ensureAlpha().trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 })
    .extend({ top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  if (counter) {                                              // its display goes dark: the page writes the number
    const { width, height } = await sharp(trimmed).metadata(), [x, y, wide, high, lean] = counter;
    const at = (a, b) => `${(x + a * wide) * width},${(y + b * high) * height + a * lean * wide * width}`;
    trimmed = await sharp(trimmed).composite([{ input: Buffer.from(`<svg width="${width}" height="${height}"><polygon fill="#2b0c0e" points="${at(0, 0)} ${at(1, 0)} ${at(1, 1)} ${at(0, 1)}"/></svg>`) }]).png().toBuffer();
  }
  const { data, info: { width: w, height: h } } = await sharp(trimmed).metadata()
    .then((m) => sharp(trimmed).resize(Math.round(Math.min(m.width * 2, WIDEST)), null, { kernel: 'cubic' }).raw().toBuffer({ resolveWithObject: true }));
  const n = w * h, k = w / 1000, inside = new Float32Array(n), bright = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    inside[i] = data[4 * i + 3] / 255;
    bright[i] = inside[i] * Math.sqrt((0.3 * data[4 * i] + 0.59 * data[4 * i + 1] + 0.11 * data[4 * i + 2]) / 255);
  }
  bright.set(calm(bright, w, h, CALM * k).map((v, i) => v * Math.min(inside[i] * 1.02, 1)));
  // The brightness blurred only over the skin itself, or its outline would count as an engraving.
  const over = (size) => { const a = blur(bright, w, h, size), b = blur(inside, w, h, size); return a.map((v, i) => v / Math.max(b[i], 1e-3)); };

  const edge = rise(inside, w, h, EDGE * k), body = rise(inside, w, h, BODY * k), height = new Float32Array(n), cut = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const round = (v) => Math.sqrt(Math.max(1 - (1 - v) * (1 - v), 0));
    height[i] = k * (EDGE_HEIGHT * round(edge[i]) + BODY_HEIGHT * round(body[i]));
  }
  for (const [fine, large, high] of ENGRAVE) {
    const a = over(fine * k), b = over(large * k);
    for (let i = 0; i < n; i++) cut[i] += k * high * (a[i] - b[i]) * Math.min(edge[i] * 1.6, 1);
  }
  const smooth = blur(height, w, h, 1.2 * k), open = over(1.5 * k), around = over(14 * k), out = Buffer.alloc(n * 3);   // the three below each other
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, l = x ? i - 1 : i, r = x < w - 1 ? i + 1 : i, u = y ? i - w : i, d = y < h - 1 ? i + w : i;
    let cx = (cut[l] - cut[r]) / 2, cy = (cut[d] - cut[u]) / 2;
    const steep = Math.hypot(cx, cy), less = steep ? STEEPEST * Math.tanh(steep / STEEPEST) / steep : 1;
    const nx = (smooth[l] - smooth[r]) / 2 + cx * less, ny = (smooth[d] - smooth[u]) / 2 + cy * less, long = Math.hypot(nx, ny, 1);
    out[i] = Math.round(127.5 + 127.5 * nx / long);
    out[n + i] = Math.round(127.5 + 127.5 * ny / long);
    out[2 * n + i] = Math.round(255 * Math.min(Math.max(0.25 + 1.5 * open[i] + 1.2 * (open[i] - around[i]), 0), 1));
  }
  const files = [
    [`${name}.webp`, await sharp(trimmed).webp({ quality: 86, alphaQuality: 100, effort: 6 }).toBuffer()],
    [`${name}-relief.webp`, await sharp(out, { raw: { width: w, height: h * 3, channels: 1 } }).webp({ quality: 93, effort: 6 }).toBuffer()],
  ];
  for (const [file, bytes] of files) { await writeFile(new URL(file, FOLDER), bytes); console.log(file, w, 'x', h, Math.round(bytes.length / 1024), 'KB'); }
}

await mkdir(FOLDER, { recursive: true });
const there = (file) => access(new URL(file, FOLDER)).then(() => true, () => false);
const mine = (s) => readFile(new URL(`skins/${s.file}.png`, import.meta.url)).catch(() => null);
const missing = [];
for (const s of ME.skins) if (!await there(`${s.file}.webp`) || !await there(`${s.file}-relief.webp`)) missing.push(s);
if (missing.length) {
  const get = async (url) => { const a = await fetch(url, { signal: AbortSignal.timeout(60000) }); if (!a.ok) throw new Error(`${a.status} from ${new URL(url).host}`); return a; };
  let all = null;                                             // only fetched if a picture of my own is missing
  await Promise.all(missing.map(async (s) => {
    const own = await mine(s);
    if (own) return make(s, await cutOut(own));
    const skin = (await (all ??= get(LIST).then((a) => a.json()))).find((a) => a.market_hash_name === s.steam);
    if (!skin) throw new Error(`Not in the list: ${s.steam}`);
    await make(s, Buffer.from(await (await get(skin.image)).arrayBuffer()));
  }));
} else console.log('All pictures are there.');
