// Gets my Roblox avatar as it looks right now, and keeps it as one small file if it changed.
//
//   cd tools && npm ci              once
//   node tools/avatar.mjs           needs ROBLOX_API_KEY, in .env or the environment, with only thumbnail:read
//
// assets/avatars/2026-12-31.avatar  one outfit, named after the day it was first seen (js/avatar-file.js reads it)
// assets/avatars/list.json          { since: the year I joined, outfits: [dates, newest first] }
//
// Whatever goes wrong, it stops before writing, so the last good avatar stays.
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const NAME = 'veebee1x';
const KEEP = 20;                    // outfits
const LAYER = 512;                  // px: every texture becomes a square of this size, stacked in one picture
const CREASE = Math.cos(50 * Math.PI / 180);   // faces that meet at a smaller angle than this look smooth
const PATIENCE = 20;                // times to ask while Roblox is still making the model, 3 s apart
const FOLDER = new URL('../assets/avatars/', import.meta.url);

try { process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url))); } catch { /* the Action has no .env */ }
const key = process.env.ROBLOX_API_KEY;
const stop = (why) => { console.error(`${why} The last avatar stays.`); process.exit(1); };
if (!key) stop('There is no ROBLOX_API_KEY.');

async function get(url, options) {
  const answer = await fetch(url, { signal: AbortSignal.timeout(30000), ...options });
  if (!answer.ok) throw new Error(`${new URL(url).host} answered ${answer.status}.`);
  return answer;
}
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

// Files are named after their contents; the name also says which of 8 servers has it.
const file = (hash) => get(`https://t${[...hash].reduce((n, c) => n ^ c.charCodeAt(0), 31) % 8}.rbxcdn.com/${hash}`);

async function download() {
  const found = await (await get('https://users.roblox.com/v1/usernames/users', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usernames: [NAME] }),
  })).json();
  const id = found.data?.[0]?.id;
  if (!id) throw new Error(`Roblox knows no ${NAME}.`);
  const since = new Date((await (await get(`https://users.roblox.com/v1/users/${id}`)).json()).created).getUTCFullYear();

  let model;
  for (let i = 0; i < PATIENCE && model?.state !== 'Completed'; i++) {
    if (i) await wait(3);
    model = await (await get(`https://thumbnails.roblox.com/v1/users/avatar-3d?userId=${id}`, { headers: { 'x-api-key': key } })).json();
  }
  if (model.state !== 'Completed') throw new Error(`Roblox did not finish the model (${model.state}).`);
  const parts = await (await get(model.imageUrl)).json();
  const [obj, mtl] = await Promise.all([parts.obj, parts.mtl].map(async (hash) => (await file(hash)).text()));
  return { since, obj, mtl };
}

// ---------------------------------------------------------------- reading obj and mtl
function readMtl(text) {
  const materials = {};
  let m;
  for (const line of text.split('\n')) {
    const [word, ...rest] = line.trim().split(/\s+/);
    if (word === 'newmtl') m = materials[rest[0]] = { color: [1, 1, 1], picture: null };
    else if (word === 'Kd') m.color = rest.slice(0, 3).map(Number);
    else if (word === 'map_Kd') m.picture = rest[0];
  }
  return materials;
}
// Triangles with their own corners: { group, material, at: [3 points], uv: [3 pairs] }
function readObj(text) {
  const v = [], vt = [], triangles = [];
  let group = '', material = '';
  for (const line of text.split('\n')) {
    const w = line.trim().split(/\s+/);
    if (w[0] === 'v') v.push([-w[1], +w[2], -w[3]]);          // turned round: it looks at the viewer, +z
    else if (w[0] === 'vt') vt.push([+w[1], 1 - w[2]]);
    else if (w[0] === 'g') group = w[1];
    else if (w[0] === 'usemtl') material = w[1];
    else if (w[0] === 'f') {
      const c = w.slice(1).map((s) => s.split('/').map((n) => n - 1));
      for (let i = 2; i < c.length; i++) {
        const t = [c[0], c[i - 1], c[i]];
        triangles.push({ group, material, at: t.map((k) => v[k[0]]), uv: t.map((k) => vt[k[1]] ?? [0, 0]) });
      }
    }
  }
  return triangles;
}

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

// One normal per corner: the average of the faces around that point which lie nearly the same way.
function smooth(triangles) {
  const around = new Map();
  for (const t of triangles) {
    const n = cross(minus(t.at[1], t.at[0]), minus(t.at[2], t.at[0]));   // its length is twice the area
    t.big = n; t.flat = unit(n);
    t.keys = t.at.map((p) => `${t.group} ${p.map((x) => Math.round(x * 2000)).join(' ')}`);
    for (const k of t.keys) { if (!around.has(k)) around.set(k, []); around.get(k).push(t); }
  }
  for (const t of triangles) {
    t.normals = t.keys.map((k) => {
      const sum = [0, 0, 0];
      for (const o of around.get(k)) if (dot(o.flat, t.flat) > CREASE) for (let i = 0; i < 3; i++) sum[i] += o.big[i];
      return unit(sum);
    });
  }
}

// A direction as two numbers, as in the .car files.
function octahedral([x, y, z]) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let a = x / s, b = y / s;
  if (z < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)];
  return [a, b];
}

// ---------------------------------------------------------------- making the file
async function build({ obj, mtl }) {
  const materials = readMtl(mtl);
  let triangles = readObj(obj);

  // Every different texture + colour is a layer. See-through places show the colour below, like in Roblox.
  const layers = [];
  for (const t of triangles) {
    const m = materials[t.material];
    if (!m) throw new Error('The model uses an unknown material.');
    const id = `${m.picture} ${m.color}`;
    t.layer = layers.findIndex((l) => l.id === id);
    if (t.layer < 0) t.layer = layers.push({ id, ...m }) - 1;
  }
  const colour = (c) => ({ r: Math.round(c[0] * 255), g: Math.round(c[1] * 255), b: Math.round(c[2] * 255) });
  await Promise.all(layers.map(async (l) => {
    const picture = l.picture
      ? sharp(Buffer.from(await (await file(l.picture)).arrayBuffer())).resize(LAYER, LAYER, { fit: 'fill' }).flatten({ background: colour(l.color) })
      : sharp({ create: { width: LAYER, height: LAYER, channels: 3, background: colour(l.color) } });
    l.pixels = await picture.toColourspace('srgb').removeAlpha().raw().toBuffer();
    if (l.pixels.length !== LAYER * LAYER * 3) throw new Error('A texture could not be read.');
  }));

  triangles = triangles.filter((t) => Math.hypot(...cross(minus(t.at[1], t.at[0]), minus(t.at[2], t.at[0]))) > 1e-9);
  const all = triangles.flatMap((t) => t.at), low = [0, 1, 2].map((i) => all.reduce((m, p) => Math.min(m, p[i]), Infinity));
  const high = [0, 1, 2].map((i) => all.reduce((m, p) => Math.max(m, p[i]), -Infinity));
  const height = high[1] - low[1];
  if (triangles.length < 200 || !(height > 2 && height < 30)) throw new Error('The model looks broken.');
  smooth(triangles);

  // Feet on y = 0. The same corner is kept once.
  const scale = Math.max(height, ...[0, 2].flatMap((i) => [Math.abs(low[i]), Math.abs(high[i])]));
  const uvScale = Math.max(1, ...triangles.flatMap((t) => t.uv.flat()).map(Math.abs).reduce((m, x) => [Math.max(m[0], x)], [1]));
  const points = [], index = [], known = new Map();
  for (const t of triangles) {
    for (let i = 0; i < 3; i++) {
      const [x, y, z] = t.at[i], p = [x / scale, (y - low[1]) / scale, z / scale, 0, ...octahedral(t.normals[i]), t.uv[i][0] / uvScale, t.uv[i][1] / uvScale]
        .map((n) => Math.round(n * 32767));
      p[3] = t.layer;
      const k = p.join();
      if (!known.has(k)) { known.set(k, points.length); points.push(p); }
      index.push(known.get(k));
    }
  }
  if (points.length > 65535) throw new Error('The model has too many points.');

  const picture = await sharp(Buffer.concat(layers.map((l) => l.pixels)), { raw: { width: LAYER, height: LAYER * layers.length, channels: 3 } })
    .webp({ quality: 82, effort: 6 }).toBuffer();

  // What it looks like, roughly, to know a new outfit from the same one made again.
  const groups = new Map();
  for (const t of triangles) { if (!groups.has(t.group)) groups.set(t.group, []); groups.get(t.group).push(t); }
  const look = await Promise.all([...groups.values()].map(async (g) => {
    const p = g.flatMap((t) => t.at), size = [0, 1, 2].map((i) => p.reduce((m, q) => Math.max(m, q[i]), -Infinity) - p.reduce((m, q) => Math.min(m, q[i]), Infinity));
    const tiny = await sharp(layers[g[0].layer].pixels, { raw: { width: LAYER, height: LAYER, channels: 3 } }).resize(4, 4, { fit: 'fill', kernel: 'cubic' }).raw().toBuffer();
    return [g.length, ...size.map((s) => +s.toFixed(2)), ...tiny];
  }));

  const head = Buffer.from(JSON.stringify({ points: points.length, triangles: index.length / 3, scale, uvScale, height, layers: layers.length, layer: LAYER, picture: picture.length, look }));
  const start = Buffer.alloc(4), pad = Buffer.alloc((4 - (head.length % 4)) % 4, ' ');
  start.writeUInt32LE(head.length + pad.length);
  const body = Buffer.concat([start, head, pad, Buffer.from(new Int16Array(points.flat()).buffer), Buffer.from(new Uint16Array(index).buffer), picture]);
  return { look, data: gzipSync(body, { level: 9 }), points: points.length, triangles: index.length / 3, height, picture: picture.length };
}

// The same outfit: the same pieces, of the same size (within 0.1) and colours (within 6 of 255 on average).
function same(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  const left = [...b];
  return a.every((p) => {
    const i = left.findIndex((q) => p[0] === q[0] && [1, 2, 3].every((k) => Math.abs(p[k] - q[k]) < 0.1)
      && p.slice(4).reduce((s, x, k) => s + Math.abs(x - q[k + 4]), 0) / (p.length - 4) < 6);
    if (i < 0) return false;
    left.splice(i, 1);
    return true;
  });
}

// ---------------------------------------------------------------- keeping it
try {
  const { gunzipSync } = await import('node:zlib');
  const at = (date) => new URL(`${date}.avatar`, FOLDER);
  const lookOf = async (date) => {
    const data = gunzipSync(await readFile(at(date)));
    return JSON.parse(data.subarray(4, 4 + data.readUInt32LE(0))).look;
  };
  const list = await readFile(new URL('list.json', FOLDER), 'utf8').then(JSON.parse, (e) => { if (e.code === 'ENOENT') return { outfits: [] }; throw e; });
  const { since, ...model } = await download();
  const made = await build(model);
  console.log(`${made.triangles} triangles, ${made.points} points, pictures ${made.picture >> 10} KB, file ${made.data.length >> 10} KB`);

  const today = new Date().toISOString().slice(0, 10);
  let [last, before] = list.outfits;
  if (last && same(made.look, await lookOf(last))) console.log('Same outfit as before.');
  else {
    await mkdir(FOLDER, { recursive: true });
    if (last === today) {                                     // a second change today: today's file gets the newest one
      list.outfits.shift();
      if (before && same(made.look, await lookOf(before))) { await rm(at(today)); last = null; }   // changed back
    }
    if (last !== null) { await writeFile(at(today), made.data); list.outfits.unshift(today); }
    for (const old of list.outfits.splice(KEEP)) await rm(at(old), { force: true });
    list.since = since;
    await writeFile(new URL('list.json', FOLDER), `${JSON.stringify(list, null, 2)}\n`);
    console.log(`Outfits kept: ${list.outfits.length}.`);
  }
} catch (e) { stop(e.message); }
