// The metal floor of the section "Now": a field of chrome tiles that goes into the dark. My GitHub
// year is hidden in it, laid out like GitHub's calendar: a column per week, a row per day, today at
// the right. Days with commits stand up.
//
// Lengths in tiles: x to the right (0 = the first week), y up, z away from the viewer. The camera looks
// straight ahead from high above, so upright edges stay upright. All tiles are one box, drawn many
// times: the shader works out from its number which one it is.
import { makeProgram, makeModel, caughtUp } from './gl.js';
import { LIGHTS } from './lights.js';

const WEEKS = 53;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// The waves: direction and length (x, z), height, speed, start. The same in the shader.
const WAVES = [[0.36, 0.22, 0.5, 1, 0], [-0.17, 0.31, 0.3, 0.8, 1.7], [0.09, -0.55, 0.2, 1.25, 4]];
const WAVES_GLSL = WAVES.map(([x, z, h, v, s]) => `add(vec2(${x.toFixed(3)}, ${z.toFixed(3)}), ${h.toFixed(3)}, ${v.toFixed(3)} * uWave.x + ${s.toFixed(3)});`).join(' ');

export const TILES_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec4 a;     // the box: -1..1, top at 1
layout(location = 1) in vec4 b;     // its normal
uniform sampler2D uDays;     // how far each day stands up, 0..1: a week per column, Sunday first
uniform vec4 uField;         // tiles per row, x of the first one, z of the first row, the row of the last weekday
uniform vec4 uCamera;        // x, height, zoom up, zoom across
uniform vec4 uShape;         // where the horizon is, how many rows, half a tile, how high a day stands
uniform vec4 uWave;          // where the waves are, how high, how much they lean the tiles, days: 0..1 up
uniform vec3 uMouse;         // on the floor: x, z, how much of it
out vec3 vP, vN;
out vec2 vQ;                 // on the top: -1..1
flat out vec3 vTile;         // how much light gets there, how far it stands up, the mouse
void main() {
  int across = int(uField.x), n = gl_InstanceID, row = n / across, day = 6 - (row - int(uField.w));
  vec2 at = vec2(uField.y + float(n % across), uField.z + float(row));
  int week = int(at.x);
  float up = week >= 0 && week < ${WEEKS} && day >= 0 && day < 7 ? texelFetch(uDays, ivec2(week, day), 0).r * uWave.w : 0.0;

  float h = 0.0;
  vec2 lean = vec2(0.0);
  #define add(k, high, t) { float e = dot(at, k) - (t); h += high * sin(e); lean += high * k * cos(e); }
  ${WAVES_GLSL}
  h *= uWave.y; lean *= uWave.y * uWave.z;
  vec2 off = at - uMouse.xy;
  float near = uMouse.z * exp(-dot(off, off) / 10.0);
  h += 0.7 * near; lean -= 0.14 * off * near;               // a low hill under the mouse
  lean += 0.05 * (fract(sin(vec2(dot(at, vec2(12.99, 78.23)), dot(at, vec2(39.35, 11.14)))) * 43758.5) - 0.5);   // no two lie quite the same
  lean *= 1.0 - 0.7 * min(up * 3.0, 1.0);

  vec3 p = vec3(a.xz * uShape.z, 0.0).xzy;
  p.y = a.y > 0.0 ? h + up * uShape.w + dot(lean, p.xz) : -1.5;
  p.xz += at;
  vP = vec3(p.x - uCamera.x, p.y - uCamera.y, p.z);         // from the camera
  vN = b.y > 0.5 ? vec3(-lean.x, 1.0, -lean.y) : b.xyz;
  vQ = b.y > 0.5 ? a.xz : vec2(b.x == 0.0 ? a.x : a.z, a.y);

  // Dark at the bottom of the section, far away, and a little at the sides.
  float low = uShape.x - uCamera.z * uCamera.y / at.y, side = abs(at.x - uCamera.x) * uCamera.w / at.y;
  float far = float(row) / uShape.y;
  vTile = vec3(smoothstep(-1.0, -0.74, low) * (1.0 - smoothstep(0.3, 0.97, far)) * (1.0 - 0.75 * (1.0 - min(up * 3.0, 1.0)) * smoothstep(0.55, 1.05, side)), up, near);
  gl_Position = vec4(vP.x * uCamera.w, vP.y * uCamera.z + uShape.x * p.z, (p.z * 122.0 - 480.0) / 118.0, p.z);
}`;

export const TILES_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vP, vN;
in vec2 vQ;
flat in vec3 vTile;
out vec4 o;
uniform float uThere;        // 0..1: the field appears
${LIGHTS}
void main() {
  vec3 d = normalize(vP), n = vN;
  float up = min(vTile.y * 2.5, 1.0), light;
  if (n.y > 0.5) {
    // Bevelled edges, never thinner than a pixel.
    vec2 px = fwidth(vQ), wide = max(vec2(0.11), 1.5 * px), rim = smoothstep(1.0 - wide, vec2(1.0), abs(vQ));
    n.xz += 0.75 * sign(vQ) * rim * min(0.11 / wide, 1.0);
    vec3 r = reflect(d, normalize(n));
    // The room it mirrors is dark: a long window straight ahead and a thin strip above it, both
    // leaning, and a low one for what lies far away. y: how steeply the reflection goes up.
    float ahead = max(r.z, 0.05), x = r.x / ahead, slow = 0.35 * sin(uTime * 0.11);
    vec3 y = vec3(r.y / ahead - 0.16 * x) + 0.5 * uSplit.y * vec3(-1.0, 0.0, 1.0) - 0.25 * vTile.z;
    float soft = 0.035 + 0.5 * fwidth(y.g), ends = 0.35 + 0.65 * exp(-(x - slow) * (x - slow) * 0.9);
    vec3 window = ends * (0.8 * across(y - 0.74, 0.085, soft + 0.05) + 0.7 * across(y - 0.75, 0.02, soft + 0.02) + 0.6 * across(y - 1.02, 0.022, soft)) + 0.4 * across(y - 0.33, 0.03, soft + 0.02);
    float room = 0.028 + 0.13 * exp(-(y.g - 0.72) * (y.g - 0.72) * 5.0);
    vec3 c = window + room;
    c += vTile.z * (0.1 + 0.3 * window);
    c += up * (0.75 + 0.35 * vQ.y + 0.7 * max(rim.x, rim.y));                // the days with commits catch more
    o = vec4(dithered(min(tinted(c * uBright * vTile.x * uThere), 1.0)), 1.0);
    return;
  }
  // The sides: dark, lighter toward the top, and on a day a streak of light.
  float high = clamp(0.5 + 0.5 * vQ.y, 0.0, 1.0), streak = vQ.x + 0.35;
  light = 0.02 + 0.05 * high * high * float(n.z < 0.0) + up * high * (n.z < 0.0 ? 0.2 + 1.1 * exp(-streak * streak * 14.0) : 0.1);
  o = vec4(dithered(min(tinted(vec3(light * uBright * vTile.x * uThere)), 1.0)), 1.0);
}`;

// The box: its top, front, left and right side. The back and the bottom are never seen.
function box() {
  const points = [], triangles = [];
  for (const [n, corners] of [
    [[0, 1, 0], [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]]], [[0, 0, -1], [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]]],
    [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]], [[1, 0, 0], [[1, -1, -1], [1, -1, 1], [1, 1, 1], [1, 1, -1]]],
  ]) {
    const at = points.length / 12;
    for (const c of corners) points.push(...c, 0, ...n, 0, 0, 0, 0, 0);
    triangles.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  return { points: new Float32Array(points), triangles: new Uint16Array(triangles) };
}

// el: the section, T: the settings from main.js, still: reduced motion.
export function createTiles(el, T, ease, still) {
  const label = el.querySelector('.day'), days = new Uint8Array(WEEKS * 7), raised = [];
  let gl = null, program = null, model = null, texture = null, dirty = false;
  let w = 1, h = 1, aspect = 1, across = 1, horizon = 0, up = 0, there = 0, music = 0, wantMusic = 0, phase = 5, named = null, tapped = null, tappedFor = 0;
  const mx = { x: 0, v: 0 }, mz = { x: 0, v: 0 }, held = { x: 0, v: 0 }, at = [0, 0];
  const from = [...T.white], to = [...T.white], tint = new Float32Array(T.white);
  let faded = 1;
  const v = { uDays: null, uField: new Float32Array(4), uCamera: new Float32Array(4), uShape: new Float32Array(4), uWave: new Float32Array(4), uMouse: new Float32Array(3),
    uTint: tint, uHot: 4, uSplit: new Float32Array(2), uTime: 0, uBright: 1, uThere: 0 };

  // The camera and the field, for a section of this size.
  function size(width, height) {
    w = width; h = height; aspect = w / h; horizon = T.horizon[aspect < 0.9 ? 1 : 0];
    across = Math.min(Math.max(w / T.least, T.weeks[0]), T.weeks[1]);                 // weeks that fit across, at the year
    const far = across / (2 * aspect), high = (horizon - T.year) * far, year = T.zoom * far;    // how far the year is, over the zoom
    const first = T.zoom * high / (1 + horizon) - 1.5, last = Math.max(Math.floor(year - 3 - first), 0), z = year - 3 - last;
    const cx = across > WEEKS ? (WEEKS - 1) / 2 : WEEKS + 1 - across / 2;             // a phone: only the last part of the year
    const wide = Math.min(2 * Math.ceil(aspect * (z + T.rows * 0.95) / T.zoom) + 2, 260);
    v.uCamera.set([cx, high, T.zoom, T.zoom / aspect]);
    v.uField.set([wide, Math.floor(cx) - (wide >> 1), z, last]);
    v.uShape.set([horizon, T.rows, T.half, T.stands]);
  }
  // Days: [{ date, count }]. The last one's week is the last column.
  function setDays(list) {
    days.fill(0); raised.length = 0;
    const dayOf = (date) => Math.round(Date.parse(date + 'T00:00Z') / 864e5), end = dayOf(list.at(-1).date), weekday = (n) => (n + 4) % 7;   // 1 January 1970 was a Thursday
    for (const { date, count } of list) {
      const n = dayOf(date), week = WEEKS - 1 - Math.floor((end - weekday(end) + 6 - n) / 7);
      if (!(count > 0) || week < 0 || week >= WEEKS) continue;
      const height = 0.5 + 0.5 * Math.min(count, 8) / 8;
      days[weekday(n) * WEEKS + week] = 255 * height;
      raised.push({ x: week, day: weekday(n), height, text: `${+date.slice(8)} ${MONTHS[date.slice(5, 7) - 1]}, ${count} commit${count === 1 ? '' : 's'}` });
    }
    dirty = true;
  }

  // Where a point is in the section, px, into `at`.
  function place(x, y, z) {
    at[0] = (1 + (x - v.uCamera[0]) * v.uCamera[3] / z) * w / 2;
    at[1] = (1 - horizon - T.zoom * (y - v.uCamera[1]) / z) * h / 2;
    return at;
  }
  const heightAt = (x, z) => v.uWave[1] * WAVES.reduce((s, [kx, kz, high, speed, start]) => s + high * Math.sin(x * kx + z * kz - speed * phase - start), 0);
  const zOf = (day) => v.uField[2] + v.uField[3] + 6 - day;
  // The raised tile at a point, or close to it: extra px around it.
  function find(px, py, extra) {
    let best = null, least = 1;
    for (const d of raised) {
      const z = zOf(d.day), y = heightAt(d.x, z), half = T.half * v.uCamera[3] / z * w / 2;
      const top = place(d.x, y + d.height * T.stands, z + T.half)[1], x = at[0], low = place(d.x, y, z - T.half)[1];
      const dx = Math.max(Math.abs(px - x) - half, 0), dy = Math.max(top - py, py - low, 0), off = Math.hypot(dx, dy) / extra;
      if (off < least) { least = off; best = d; }
    }
    return best;
  }
  function name(d) {
    if (d !== named) {
      named = d;
      if (d) label.textContent = d.text;
      label.classList.toggle('shown', !!d);
      if (d) d.wide = label.offsetWidth / 2;
    }
    if (!d) return;
    const z = zOf(d.day), [x, y] = place(d.x, heightAt(d.x, z) + d.height * T.stands, z + T.half);
    label.style.transform = `translate(${Math.min(Math.max(x, d.wide + 12), w - d.wide - 12)}px, ${y - 10}px) translate(-50%, -100%)`;
  }

  // Every frame that it is on screen. mouse: [x, y] in the section, px, or null.
  function step(dt, mouse) {
    const toward = (rate) => 1 - Math.exp(-dt * rate);
    music = still ? wantMusic : music + (wantMusic - music) * toward(1.2);
    if (!still) phase += dt * (T.speed[0] + (T.speed[1] - T.speed[0]) * music);
    if (program) there = Math.min(there + dt / 0.8, 1);
    if (raised.length && there > 0.5) up = still ? 1 : up + (1 - up) * toward(1.6);
    // The mouse on the floor; nothing above the horizon.
    const y = mouse ? 1 - 2 * mouse[1] / h : 1, on = y < horizon - 0.12;
    if (on) {
      const z = T.zoom * v.uCamera[1] / (horizon - y), x = v.uCamera[0] + (2 * mouse[0] / w - 1) * z / v.uCamera[3];
      if (held.x < 0.02) { mx.x = x; mz.x = z; mx.v = mz.v = 0; }
      ease(mx, x, 9, dt); ease(mz, z, 9, dt);
    }
    ease(held, on ? 1 : 0, 5, dt);
    if (tapped && (tappedFor -= dt) <= 0) tapped = null;
    name((mouse && find(mouse[0], mouse[1], 6)) || tapped);
  }
  // A finger: shows that day for a while.
  function tap(px, py) { tapped = find(px, py, 26); tappedFor = 3; }

  // The light's colour, on screen or not. colour: null = white.
  function setLight(colour, playing) {
    wantMusic = playing ? 1 : 0;
    for (let i = 0; i < 3; i++) { from[i] = tint[i]; to[i] = (colour ?? T.white)[i]; }
    faded = 0;
  }
  function fade(dt) {
    if (faded === 1) return;
    faded = Math.min(faded + dt / T.fade, 1);
    const t = faded * faded * (3 - 2 * faded);
    for (let i = 0; i < 3; i++) tint[i] = from[i] + (to[i] - from[i]) * t;
  }

  // started: its program, compiled. Again after a crash.
  async function start(gl_, started) {
    gl = gl_; program = null; there = 0;
    model = makeModel(gl, box(), 1);
    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, WEEKS, 7);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
    dirty = true;
    program = makeProgram(gl, started);
    draw(0, 0, 1, 0, null);                                   // once, black: a driver finishes its work only then
    await caughtUp(gl);
  }
  // Into this part of the canvas, px from the bottom left.
  function draw(x, y, scale, bright, split) {
    if (!program) return;
    if (dirty) {
      dirty = false;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WEEKS, 7, gl.RED, gl.UNSIGNED_BYTE, days);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    }
    v.uDays = texture; v.uTime = phase; v.uBright = bright; v.uThere = there;
    if (split) { v.uSplit[0] = split[0]; v.uSplit[1] = split[1]; }
    v.uWave[0] = phase; v.uWave[1] = T.wave[0] + (T.wave[1] - T.wave[0]) * music; v.uWave[2] = T.lean; v.uWave[3] = up;
    v.uMouse[0] = mx.x; v.uMouse[1] = mz.x; v.uMouse[2] = still ? 0 : held.x;
    gl.viewport(x, y, Math.round(w * scale), Math.round(h * scale));
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    program.use(v);
    model.draw(0, undefined, v.uField[0] * T.rows);
    gl.disable(gl.DEPTH_TEST);
  }
  return { start, stop() { program = null; name(null); }, size, setDays, setLight, step, fade, tap, draw, place, raised, zOf, get tint() { return tint; }, get there() { return there; } };
}
