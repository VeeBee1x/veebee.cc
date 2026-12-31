// Builds assets/letters.webp and js/letters.js: VEE, BEE and the resolutions, drawn once in
// Anybody, so the page needs neither the font nor any text drawing.
import { RESOLUTIONS } from '../js/frame.js';

const FRAME = { width: 2.64, bezel: 0.19, text: 0.4, textWidth: 0.8 };   // the same as in js/main.js

const save = (name, blob) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.textContent = `${name} (${Math.round(blob.size / 1024)} KB)`;
  document.body.append(a);
  (window.files ??= {})[name] = blob;
};

await document.fonts.load('900 100px Anybody');
const EM = 430, GAP = 8;             // px per em of VEE / BEE
const PX = 480;                      // px per world unit of the resolutions
const atlas = document.createElement('canvas'), ctx = atlas.getContext('2d');
const font = (c, size, stretch) => { c.font = `900 ${size}px Anybody`; c.fontStretch = stretch; };

const heavy = () => { ctx.font = `900 ${EM}px Anybody`; ctx.letterSpacing = '-0.01em'; };   // VEE / BEE: normal width, as approved

// VEE / BEE: boxes in em, from the baseline and the side that meets the logo.
heavy();
const words = ['VEE', 'BEE'].map((text, i) => {
  ctx.textAlign = i ? 'left' : 'right';
  const m = ctx.measureText(text), l = Math.ceil(m.actualBoundingBoxLeft) + 2, r = Math.ceil(m.actualBoundingBoxRight) + 2;
  return { text, l, w: l + r, up: Math.ceil(m.actualBoundingBoxAscent) + 2, h: Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 4, advance: m.width, cap: m.actualBoundingBoxAscent };
});

// The resolutions, each in the letter width that fits its frame best.
const WIDTHS = ['ultra-condensed', 'extra-condensed', 'condensed', 'semi-condensed', 'normal', 'semi-expanded', 'expanded', 'extra-expanded'];
const texts = RESOLUTIONS.map(([w, h]) => {
  const c = document.createElement('canvas'), x = c.getContext('2d'), text = `${w}×${h}`, size = FRAME.text * PX;
  const width = ((w * FRAME.width) / 1920 - 2 * FRAME.bezel) * FRAME.textWidth * PX;
  const measure = (s) => { font(x, size, s); return x.measureText(text).width; };
  const best = WIDTHS.reduce((a, b) => (Math.abs(measure(b) - width) < Math.abs(measure(a) - width) ? b : a)), natural = measure(best);
  c.width = Math.ceil(width); c.height = Math.ceil(size * 1.2);
  font(x, size, best); x.textAlign = 'center'; x.fillStyle = '#fff';
  const m = x.measureText('0');
  x.setTransform(width / natural, 0, 0, Math.min(1, width / natural / 0.9), c.width / 2, c.height / 2);   // never squeezed by more than a tenth
  x.fillText(text, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  return c;
});

// Rows: VEE BEE, then the resolutions.
const row = words[0].h + GAP, row2 = texts[0].height + GAP;
const W = Math.max(words[0].w + words[1].w + GAP, texts[0].width + texts[1].width + GAP);
atlas.width = W; atlas.height = row + 2 * row2;
heavy(); ctx.fillStyle = '#fff';
const boxes = words.map((b, i) => {
  const x = i ? words[0].w + GAP : 0;
  ctx.textAlign = i ? 'left' : 'right';
  ctx.fillText(b.text, x + b.l, b.up);
  return { x, y: 0, w: b.w, h: b.h, left: -b.l / EM, up: b.up / EM, advance: b.advance / EM };
});
const spots = texts.map((c, i) => {
  const x = i % 2 ? texts[i - 1].width + GAP : 0, y = row + (i >> 1) * row2;
  ctx.drawImage(c, x, y);
  return { x, y, w: c.width, h: c.height };
});
const js = `// Made by tools/build.html: where everything is in assets/letters.webp, px.
export const ATLAS = ${JSON.stringify({ w: W, h: atlas.height, em: EM, unit: PX })};
// left, up: from the baseline and the side that meets the logo to the box's corner, em.
export const VEE = ${JSON.stringify(boxes[0])};
export const BEE = ${JSON.stringify(boxes[1])};
export const CAP = ${(words[0].cap / EM).toFixed(5)}, WIDEST = ${(Math.max(words[0].advance, words[1].advance) / EM).toFixed(5)};   // height and width of a word, em
export const TEXTS = [
${spots.map((e) => '  ' + JSON.stringify(e)).join(',\n')},
];
`;
const only = new URLSearchParams(location.search), letters = only.has('still') || only.has('liquid') ? () => {} : save;
letters('letters.js', new Blob([js], { type: 'text/javascript' }));
letters('letters.webp', await new Promise((r) => atlas.toBlob(r, 'image/webp', 1)));

// ?still: assets/logo-still.webp, the logo as the live page first shows it. From the page
// itself, so everything else has to be in place already.
const wait = async (f) => { while (!f()) await new Promise((r) => setTimeout(r, 50)); };
if (only.has('still')) {
  const page = document.createElement('iframe');
  page.style.cssText = 'width: 1920px; height: 1200px; border: 0';
  page.src = '../?capture';
  document.body.append(page);
  await wait(() => page.contentWindow.__vee?.live);
  const live = page.contentWindow.__vee, gl = page.contentDocument.getElementById('gl');
  const take = (only) => {                                    // the logo's part of the screen: 656 x 800 px at 313.3 px per logo unit
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    c.width = 656; c.height = 800;
    live.only = only; live.frame(0);
    x.drawImage(gl, 632, 200, 656, 800, 0, 0, 656, 800);
    return [c, x, x.getImageData(0, 0, 656, 800)];
  };
  const [c, x, metal] = take('metal'), shape = take('shape')[2];
  for (let i = 0; i < metal.data.length; i += 4) {
    const a = 255 - shape.data[i];                            // white around a black shape
    for (let k = 0; k < 3; k++) metal.data[i + k] = a ? Math.min((metal.data[i + k] * 255) / a, 255) : 0;
    metal.data[i + 3] = a;
  }
  x.putImageData(metal, 0, 0);
  save('logo-still.webp', await new Promise((r) => c.toBlob(r, 'image/webp', 0.9)));
}

// ?liquid: assets/liquid-still.webp, the liquid of VeeTrace as it waits to begin. In the middle
// of the screen, everything it can cover (the same part as .trace::before in site.css).
if (only.has('liquid')) {
  const page = document.createElement('iframe');
  page.style.cssText = 'width: 1920px; height: 1200px; border: 0';
  page.src = '../?capture';
  document.body.append(page);
  await wait(() => page.contentWindow.__vee?.liquidReady);
  const w = page.contentWindow, live = w.__vee, gl = page.contentDocument.getElementById('gl'), trace = page.contentDocument.getElementById('trace');
  for (let i = 0; i < 180; i++) live.frame(i * 16);           // past the opening
  const from = trace.getBoundingClientRect();
  w.scrollTo(0, from.top + from.height / 2 - 600);
  live.frame(2900); live.frame(2901);
  const box = trace.getBoundingClientRect(), inset = parseFloat(w.getComputedStyle(trace, '::before').left), size = box.width - 2 * inset, k = gl.width / 1920;
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(size);
  c.getContext('2d').drawImage(gl, (box.left + inset) * k, (box.top + inset) * k, size * k, size * k, 0, 0, c.width, c.height);
  save('liquid-still.webp', await new Promise((r) => c.toBlob(r, 'image/webp', 0.9)));
}
document.getElementById('log').textContent = 'Done. letters.js goes in js/, the rest in assets/.';
window.done = true;
