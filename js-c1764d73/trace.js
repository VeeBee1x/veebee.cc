// VeeTrace: a liquid chrome ball (the username) that reaches out to smaller ones (the
// sites). Everything that moves is here: where the balls are, the arms, the connections,
// dragging, the easter egg, and where the text goes. The metal itself is LIQUID_BODY in
// liquid.js.
//
// An arm runs along the line from a point deep inside the big ball (0) to the middle
// of its site (1). It has two halves: the ball's covers 0..reach, the site's covers
// back..1. Apart from a connected arm the site's half has no length. While connected
// they overlap, so they are one body; to snap they first meet in the thinnest spot.
// Every value follows its goal on a spring without overshoot, so anything can happen
// from any shape without a jump.
// What runs every frame creates no new lists or objects: it writes into ones that exist.

import { createTentacles } from './tentacles.js';

export const MAX_SITES = 16;       // the sizes of the arrays in the shader
const MAX_RIPPLES = 8;
const SNAP = 0.005;                // radius at which an arm snaps, world units: just over a pixel
const NAME = '@veebee1x', BEFORE = 'we are ';
const KINDS = ['Social', 'Gaming', 'Dev', 'Video', 'Music', 'Forum'];
const NOISE = '#/\\_%&=+<>01x';

const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const random = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };   // always the same for i, k
const between = (a, b) => a + (b - a) * Math.random();
const shuffled = (a) => a.map((e) => [Math.random(), e]).sort((x, y) => x[0] - y[0]).map((e) => e[1]);
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };   // changes v itself
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Spread evenly over the directions, then shaken up a little.
const direction = (i, n, squash, seed) => {
  const y = (((i + 0.5) / n) * 2 - 1) * squash + 0.12 * (random(i, seed) - 0.5), a = i * 2.39996 + 0.5 * (random(i, seed + 1) - 0.5), flat = Math.sqrt(1 - y * y);
  return [flat * Math.cos(a), y, flat * Math.sin(a)];
};

// el: the element the object belongs to (the text goes in it). T: TRACE in main.js.
// ease: critically damped step. still: reduced motion.
export function createTrace(el, T, ease, still) {
  const n = Math.min(T.sites, MAX_SITES), spring = (x) => ({ x, v: 0 });
  const D = T.arm.drop * T.armThickness, BASE = T.arm.base * T.armThickness, THIN = T.arm.thin * T.armThickness;
  const inner = T.ball * 0.35;     // how deep in the ball the arms start

  const sites = Array.from({ length: n }, (_, i) => {
    const far = T.near + (T.far - T.near) * random(i, 3), label = document.createElement('span');
    el.append(label);
    return {
      home: direction(i, n, 0.86, 1).map((e) => e * far), far, bendAt: 6.3 * random(i, 11),
      r: T.small[0] + (T.small[1] - T.small[0]) * random(i, 4) ** 1.4,
      waves: [0, 1, 2].flatMap((k) => [0.35 + 0.3 * random(i, 5 + k), 6.3 * random(i, 8 + k)]),   // how it floats about: speed and start, per direction
      at: [0, 0, 0], push: [spring(0), spring(0)], bend: [0, 0, 0], length: 1,
      reach: spring(0), back: spring(1), thin: spring(THIN), drop: spring(0), drop2: spring(0), flare: spring(0),
      green: spring(0), pull: spring(0),                      // pull: 1 = dragged in close
      kind: KINDS[i % KINDS.length],
      label: { el: label, w: 0, h: 0, x: 0, y: 0, side: null, blocked: 0, on: 0, opacity: -1 },
    };
  });
  const name = document.createElement('span'), before = document.createElement('b'), typed = document.createElement('b'), rest = document.createElement('i');
  name.className = 'name';
  name.append(before, typed, rest);
  el.append(name);
  const nameBox = { x: 0, y: 0, w: 0, h: 0, placed: false }, side = spring(-Math.PI / 2), out = spring(0);   // side: angle, seen from the ball; out: extra distance, world units

  // ---- state. The phases: loose, search (the first one), live; and in the easter
  // egg: hush, black, heal, and then live again.
  let phase, since, letters, prefix, swap, clicks, lastClick, glitch, coat, heal;
  let time = 0, churn = 0, bendTime = 0, floatTime = 0, foldTime = 0, nameGoal = -Math.PI / 2, nameCheck = 0, words = 1;
  const wild = spring(0), drain = spring(0), swell = spring(0), thick = spring(1), aim = spring(0), low = spring(0);   // wild: 0 calm, 1 the black creature
  const ripples = [];
  let turned = [1, 0, 0, 0, 1, 0, 0, 0, 1];                                          // world -> object as seen from main.js, given to step
  const q = [0, 0, 0, 1], M = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];   // how far it has been turned: quaternion, and as a matrix
  const omega = [0, still ? 0 : (T.spin * Math.PI) / 180, 0], dragged = [0, 0];
  let dragging = false;

  const written = [-1, -1];                                   // how many letters of the name and of what comes before it are shown

  // Back to loose, nothing written. Only while it is off screen.
  function reset() {
    if (phase === 'loose') return;
    phase = 'loose'; since = 0; letters = 0; prefix = 0; swap = 0; clicks = 0; lastClick = -9; glitch = 0; coat = -0.3; heal = -0.3;
    for (const s of sites) {
      Object.assign(s, { state: 'rest', found: false, done: false, start: Infinity, wait: 0, meet: 0.6, front: 0, joined: 0, released: false });
      for (const [v, x] of [[s.reach, 0], [s.back, 1], [s.thin, THIN], [s.drop, 0], [s.drop2, 0], [s.flare, 0], [s.green, 0], [s.pull, 0]]) { v.x = x; v.v = 0; }
      s.label.side = null; s.label.on = 0; s.label.el.textContent = s.kind;
    }
    tentacles.reset();
    for (const [v, x] of [[wild, 0], [drain, 0], [swell, 0], [thick, 1], [aim, 0], [low, 0]]) { v.x = x; v.v = 0; }
    ripples.length = 0; words = 1; nameBox.placed = false;
    write();
  }

  const widths = [];                                          // of the name, for each step of typing it and then what comes before it
  function write() {
    const k = clamp(Math.floor(letters), 0, NAME.length), b = Math.floor(prefix);
    if (written[0] === k && written[1] === b && nameBox.w) return;
    written[0] = k; written[1] = b;
    before.textContent = BEFORE.slice(0, b);
    typed.textContent = NAME.slice(0, k);
    rest.textContent = NAME.slice(k);                         // keeps its place, invisible
    nameBox.w = widths[k + b] ?? 0;
  }
  function measureText() {
    for (const s of sites) { s.label.el.textContent = s.kind; s.label.w = s.label.el.offsetWidth; s.label.h = s.label.el.offsetHeight; }
    for (let i = 0; i <= NAME.length + BEFORE.length; i++) {
      const k = Math.min(i, NAME.length);
      before.textContent = BEFORE.slice(0, i - k); typed.textContent = NAME.slice(0, k); rest.textContent = NAME.slice(k);
      widths[i] = name.offsetWidth;
    }
    nameBox.h = name.offsetHeight; nameBox.w = 0;             // so write() puts the right text back
    W = el.offsetWidth / 2; H = el.offsetHeight / 2;
    write();
  }

  // ---- turning ------------------------------------------------------------------
  function turn(w, dt) {
    const a = Math.hypot(w[0], w[1], w[2]) * dt;
    if (a > 1e-9) {
      const k = Math.sin(a / 2) / (a / dt), x = w[0] * k, y = w[1] * k, z = w[2] * k, c = Math.cos(a / 2), X = q[0], Y = q[1], Z = q[2], W = q[3];
      q[0] = c * X + x * W + y * Z - z * Y; q[1] = c * Y + y * W + z * X - x * Z; q[2] = c * Z + z * W + x * Y - y * X; q[3] = c * W - x * X - y * Y - z * Z;
      const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
      for (let i = 0; i < 4; i++) q[i] /= l;
    }
    const x = q[0], y = q[1], z = q[2], s = q[3], [A, B, C] = M;
    A[0] = 1 - 2 * (y * y + z * z); A[1] = 2 * (x * y - s * z); A[2] = 2 * (x * z + s * y);
    B[0] = 2 * (x * y + s * z); B[1] = 1 - 2 * (x * x + z * z); B[2] = 2 * (y * z - s * x);
    C[0] = 2 * (x * z - s * y); C[1] = 2 * (y * z + s * x); C[2] = 1 - 2 * (x * x + y * y);
  }
  // Heavy: while dragged its speed lags behind the mouse; let go, it slows down into its
  // normal turn.
  function rotate(dt) {
    const k = 1 - Math.exp(-dt * (dragging ? 1 / T.weight : still ? 6 : T.coast)), a = -dragged[1] / dt, b = dragged[0] / dt;
    for (let j = 0; j < 3; j++) {
      const goal = dragging ? turned[j] * a + turned[3 + j] * b   // rolls along with the mouse, in the world
        : j === 1 && !still ? (T.spin * Math.PI) / 180 : 0;
      omega[j] += (goal - omega[j]) * k;
    }
    dragged[0] = dragged[1] = 0;
    const fast = Math.hypot(omega[0], omega[1], omega[2]) / 14;
    if (fast > 1) for (let j = 0; j < 3; j++) omega[j] /= fast;
    turn(omega, dt);
  }

  // A point (x, y, z) of the object in the world, turned on by `ahead` radians; into `to`.
  function toWorld(to, x, y, z, ahead = 0) {
    const a = M[0][0] * x + M[0][1] * y + M[0][2] * z, b = M[1][0] * x + M[1][1] * y + M[1][2] * z, d = M[2][0] * x + M[2][1] * y + M[2][2] * z;
    const c = Math.cos(ahead), s = Math.sin(ahead), o0 = c * a + s * d, o2 = c * d - s * a;
    for (let k = 0; k < 3; k++) to[k] = turned[k * 3] * o0 + turned[k * 3 + 1] * b + turned[k * 3 + 2] * o2;
    return to;
  }
  function toObject(v) {
    const o = [0, 1, 2].map((j) => turned[j] * v[0] + turned[3 + j] * v[1] + turned[6 + j] * v[2]);
    return [0, 1, 2].map((k) => M[0][k] * o[0] + M[1][k] * o[1] + M[2][k] * o[2]);
  }
  const scratch = [0, 0, 0];
  const tentacles = createTentacles(T.goo, T.camera, direction, toWorld), spin = [0, 0, 0];   // spin: omega in the world
  const zoom = (z) => T.camera / (T.camera - z);

  // ---- which sites ----------------------------------------------------------------
  // How badly a site can be seen the coming seconds: in front of the ball or behind it.
  function hidden(s) {
    let sum = 0;
    for (let t = 0; t <= (still ? 0 : 10); t += 5) {
      const p = toWorld(scratch, s.home[0], s.home[1], s.home[2], (t * T.spin * Math.PI) / 180);
      if (Math.hypot(p[0], p[1]) * zoom(p[2]) < T.ball + s.r + 0.08) sum += t ? 1 : 2;
    }
    return sum;
  }
  // The best `count` of a list: well visible, and each of another kind if possible.
  function pick(list, count, taken = []) {
    const kinds = new Set(taken.map((s) => s.kind)), out = [];
    const sorted = shuffled(list).sort((a, b) => hidden(a) - hidden(b));
    for (const s of sorted) if (out.length < count && !kinds.has(s.kind) && hidden(s) < 2) { kinds.add(s.kind); out.push(s); }
    for (const s of sorted) if (out.length < count && !out.includes(s)) out.push(s);
    return out;
  }
  const joined = () => sites.filter((s) => s.state === 'join');

  // The first search: every site gets an arm, some of them hold.
  function search() {
    const found = pick(sites, T.hits);
    phase = 'search'; since = 0;
    shuffled(sites).forEach((s, i) => { s.found = found.includes(s); s.start = T.typing + (i / n) * T.spread; s.done = false; });
  }

  // From then on: another one is found, and as soon as it has its label an old one lets go.
  function change() {
    const now = joined(), free = sites.filter((s) => s.state === 'rest' && s.reach.x < 0.1);
    if (free.length && now.length <= T.hits) {
      const [s] = pick(free, 1, now);
      s.found = true; s.done = false; s.state = 'reach';
    }
    swap = between(...T.change);
  }
  function release() {
    let count = 0, oldest = null, age = -1;
    for (const s of sites) if (s.state === 'join') { count++; if (s.label.on < 0.8) return; }
    if (count <= Math.max(T.hits, T.minimum)) return;
    for (const s of sites) if (s.state === 'join') { const a = time - s.joined + 8 * hidden(s); if (a > age) { age = a; oldest = s; } }
    letGo(oldest);
  }
  function letGo(s) { s.state = 'thin'; s.meet = thinnest(s); }

  // Reduced motion: straight to a connected shape.
  function settle() {
    const found = pick(sites.filter((s) => s.state !== 'join'), T.hits);
    for (const s of sites) {
      const on = found.includes(s);
      s.meet = thinnest(s); s.state = on ? 'join' : 'rest'; s.front = 3;
      s.reach.x = on ? 1 : 0; s.back.x = on ? s.meet : 1; s.flare.x = on ? flareOf(s) : 0; s.green.x = on ? 1 : 0;
      s.label.side = null; s.label.on = on ? 1 : 0;
    }
    phase = 'live'; letters = NAME.length;
    write();
  }

  // ---- arms -----------------------------------------------------------------------
  const width = (t, flare) => BASE * thick.x * (1 - t) ** 3 + flare * t ** 6 * (7 - 6 * t);   // as in armF() in liquid.js
  const flareOf = (s) => s.r * 0.55;
  function thinnest(s) {           // the thinnest spot of a connected arm
    let best = 0.5;
    for (let t = 0.4; t < 0.85; t += 0.02) if (width(t, flareOf(s)) < width(best, flareOf(s))) best = t;
    return best;
  }
  function join(s) {
    const used = joined().map((o) => o.kind), l = s.label;
    if (used.includes(s.kind)) {                              // no label twice
      s.kind = KINDS.find((k) => !used.includes(k)) ?? s.kind;
      l.el.textContent = s.kind; l.w = l.el.offsetWidth;
    }
    s.state = 'join'; s.done = true; s.joined = time; s.meet = thinnest(s); l.side = null;
  }

  function moveArm(s, dt) {
    const L = s.length, surface = (T.ball - inner) / L, f = T.speed;
    let reach = 0, back = 1, thin = THIN, drop = 0, drop2 = 0, flare = 0, green = 0, w = 4;
    if (s.state === 'grab') {      // the black arms: whip out and hold on to the site
      if ((s.wait -= dt) > 0) return;
      const caught = s.reach.x > 1 - (0.6 * s.r) / L;
      reach = 1; thin = THIN * 1.9; drop = caught ? 0 : D * 1.5; flare = s.r * 0.75; w = 11;
      if (caught) s.released = false, s.held = true;
    }
    if (s.state === 'rest' && phase === 'search' && !s.done) {
      if (since >= s.start) s.state = 'reach';
      else if (since > T.typing * 0.35) { reach = surface - 0.06 / L; drop = D * 1.2; w = 3; }    // the surface bulges
    }
    if (s.state === 'reach') {
      const stop = 1 - (s.r + D + THIN + T.missGap) / L;
      reach = s.found ? 1 : stop; drop = D; w = s.found ? 4.5 : 5;
      if (s.found && s.reach.x > 1 - (0.5 * s.r) / L) { join(s); s.front = surface - 0.05; }
      if (!s.found && s.reach.x > stop - 0.02) { s.state = 'rest'; s.done = true; reach = 0; }
    }
    if (s.state === 'join') {
      reach = 1; back = s.meet; flare = flareOf(s); green = 1;
      s.front += (dt * T.speed * T.flow) / L;
    }
    if (s.state === 'thin') {
      reach = back = s.meet; flare = flareOf(s); green = 1; w = 9;
      s.front += (dt * T.speed * T.flow) / L;
      thin = SNAP - width(s.meet, s.flare.x);
      if (s.thin.x + width(s.meet, s.flare.x) < SNAP * 1.5 && Math.abs(s.reach.x - s.back.x) < 0.012) s.state = 'split';
    }
    if (s.state === 'split') {
      const gap = s.back.x - s.reach.x;
      w = 4.5;
      if (gap > 0.12) { drop = D * 0.8; drop2 = Math.min(D * 0.7, s.r * 0.35); }   // the ends round off
      if (gap < 0.2) { thin = SNAP - width(s.meet, flareOf(s)); flare = flareOf(s); }
      else if (s.thin.x < 0) flare = flareOf(s);             // or the thread would break in more places
      if (s.reach.x < surface * 0.8 && s.back.x > 0.985) s.state = 'rest';
    }
    ease(s.reach, reach, w * f, dt); ease(s.back, back, (s.state === 'join' ? 6 : w) * f, dt);
    ease(s.thin, thin, (s.state === 'split' ? 4 : 7) * f, dt);
    ease(s.drop, drop, 6 * f, dt); ease(s.drop2, drop2, 7 * f, dt);
    ease(s.flare, flare, 5 * f, dt); ease(s.green, green, (green ? 6 : 3) * f, dt);
  }

  // ---- clicking and the easter egg --------------------------------------------------
  const buildAt = (k) => clamp((k - T.buildFrom + 1) / (T.clicks - T.buildFrom), 0, 1);

  // Where a click at m (world units) hits the metal, or null.
  function hit(m) {
    const o = [0, 0, T.camera], d = unit([m[0], m[1], -T.camera]);
    let best = null;
    const ball = (c, r) => {
      const v = c.map((e, i) => e - o[i]), t = dot(v, d), h = r * r - (dot(v, v) - t * t);
      if (h > 0 && (!best || t - Math.sqrt(h) < best.t)) best = { t: t - Math.sqrt(h) };
    };
    ball([0, 0, 0], bodyRadius() + 0.03);
    if (phase === 'black') tentacles.each((x, y, z, r) => ball([x, y, z], r + 0.09));
    for (const s of sites) {
      ball(s.at, s.r + 0.03);
      for (let u = 0.5; u < s.reach.x; u += 0.08) ball(s.at.map((e, k) => e * u + s.bend[k] * 4 * u * (1 - u)), 0.07);
    }
    return best && o.map((e, i) => e + d[i] * best.t);
  }

  // A click: a ripple in the big ball, and sites close by are pushed away. Returns
  // whether it hit the metal.
  function click(m) {
    const p = hit(m);
    if (!p) return false;
    if (still) { settle(); return true; }
    const egg = phase === 'hush' || phase === 'black' || phase === 'heal';
    if (!egg) {
      clicks = time - lastClick > T.resetAfter ? 1 : clicks + 1;
      lastClick = time;
      if (clicks >= T.clicks) { clicks = 0; phase = 'hush'; since = 0; return true; }
    }
    if (phase === 'hush') return true;
    ripples.push({ dir: unit(toObject(p)), age: 0, amp: T.ripple * (1 + 0.5 * wild.x) });
    if (ripples.length > MAX_RIPPLES) ripples.shift();
    if (phase === 'black') { tentacles.lash(p); return true; }
    for (const s of sites) {
      const z = zoom(s.at[2]), dx = s.at[0] * z - m[0], dy = s.at[1] * z - m[1], d = Math.hypot(dx, dy) + 0.05;
      const v = (T.shove * 3 * Math.E * Math.exp(-((d / 0.7) ** 2))) / d;
      s.push[0].v += dx * v; s.push[1].v += dy * v;
    }
    return true;
  }

  const bodyRadius = () => T.ball * (1 + swell.x) + T.goo.grow * low.x;   // the black one is bigger
  function burst() {
    phase = 'black'; since = 0; coat = 0; heal = -0.3; glitch = 0.5; ripples.length = 0;
    swell.v += 2.4;
    shuffled(sites).forEach((s, i) => { s.state = 'grab'; s.held = false; s.released = false; s.wait = 0.1 + (i / n) * 0.45; });
    tentacles.burst();
  }

  // ---- every frame ------------------------------------------------------------------
  // rot: world -> object, 3 x 3 column-major. mouse: world units, or null.
  // running: false keeps it loose (not in view yet).
  function step(dt, rot, mouse, running) {
    turned = rot;
    if (phase === 'hush') {        // everything stops
      dragged[0] = dragged[1] = 0;
      if ((since += dt) < 0.3) return;
      burst();
    }
    time += dt; since += dt * (phase === 'search' || phase === 'loose' ? T.speed : 1);
    const egg = phase === 'black' || phase === 'heal';
    if (clicks && time - lastClick > T.resetAfter) clicks = 0;
    const build = buildAt(clicks);
    ease(wild, phase === 'black' ? 1 : build * 0.75, wild.x < build || egg ? 6 : 2, dt);
    ease(drain, phase === 'black' ? 0 : build, build ? 5 : 2, dt);
    ease(low, phase === 'black' ? 1 : 0, 5, dt);
    ease(thick, phase === 'black' ? 1.35 : 1, 5, dt); ease(swell, 0, 7, dt);
    ease(aim, mouse && phase === 'black' ? 1 : 0, 5, dt);
    if (!still) {
      churn += dt * T.churn * (1 + 5 * wild.x);
      bendTime += dt * T.churn * 0.5 * (1 + 14 * wild.x);
      floatTime += dt * (1 + 2.5 * wild.x);
      foldTime += dt * (1.6 + 5 * Math.max(swell.x, 0) + 1.4 * Math.sin(time * 0.7) * Math.sin(time * 1.9));   // creeps unevenly
    }
    rotate(dt);
    for (const r of ripples) r.age += dt;
    while (ripples.length && ripples[0].age >= 3) ripples.shift();   // the oldest is first

    const f = still ? 0 : T.float * (1 + 0.8 * wild.x);
    for (let i = 0; i < n; i++) {
      const s = sites[i], p = s.at;
      ease(s.pull, phase === 'black' && s.held ? 1 : phase === 'heal' && !s.released ? 1 : 0, phase === 'black' ? 5 : 2.2, dt);
      const close = 1 - s.pull.x * (1 - (T.ball - 0.8 * s.r) / s.far * 0.6);   // deep inside: only the folds show
      for (let k = 0; k < 3; k++) scratch[k] = s.home[k] * close + f * Math.sin(floatTime * s.waves[2 * k] + s.waves[2 * k + 1]);
      toWorld(p, scratch[0], scratch[1], scratch[2]);
      // Pushed away from the mouse, as seen on screen.
      const z = zoom(p[2]), dx = mouse ? p[0] * z - mouse[0] : 9, dy = mouse ? p[1] * z - mouse[1] : 9, d = Math.hypot(dx, dy);
      const push = still || egg || dragging ? 0 : (T.push * Math.exp(-((d / 0.55) ** 2))) / (d + 0.05);
      // And it gives way to the name.
      let ax = 0, ay = 0;
      if (nameBox.placed && !egg) {
        const x = p[0] * z - nameBox.x / nameBox.px, y = p[1] * z + nameBox.y / nameBox.px, w = nameBox.w / 2 / nameBox.px, h = nameBox.h / 2 / nameBox.px;
        const ex = x - clamp(x, -w, w), ey = y - clamp(y, -h, h), e = Math.hypot(ex, ey), need = s.r * z + 0.07 - e;
        if (need > 0) { const l = Math.hypot(x, y) + 0.01; ax = ((e > 0.01 ? ex / e : x / l) * need) / z; ay = ((e > 0.01 ? ey / e : y / l) * need) / z; }
      }
      const w = ax || ay ? 9 : 3;
      ease(s.push[0], push * dx + ax, w, dt); ease(s.push[1], push * dy + ay, w, dt);
      p[0] += s.push[0].x; p[1] += s.push[1].x;
      s.length = Math.hypot(p[0], p[1], p[2]) - inner;
      // Arms are never quite straight: bent sideways, slowly changing.
      const far = Math.hypot(p[0], p[1]) + 1e-3, b = T.arm.bend * (1 + 0.7 * wild.x) * Math.sin(s.bendAt + bendTime) * Math.min(far, 1);
      s.bend[0] = (-p[1] / far) * b; s.bend[1] = (p[0] / far) * b;
      if (!still) moveArm(s, dt);
    }
    if (still) { if (phase === 'loose') settle(); return; }
    for (let k = 0; k < 3; k++) spin[k] = turned[k * 3] * omega[0] + turned[k * 3 + 1] * omega[1] + turned[k * 3 + 2] * omega[2];
    tentacles.step(dt, phase === 'black' ? 1 : phase === 'heal' ? 0 : 0.5 * buildAt(clicks), bodyRadius(), mouse, aim.x, spin, dragging);

    if (phase === 'loose') { if (!running) since = 0; else if (since > T.rest) search(); }
    else letters = Math.min(letters + (dt * T.speed * NAME.length) / (T.typing * 0.75), NAME.length);
    prefix = clamp(prefix + dt * (phase === 'black' && since > 0.5 ? 14 : -20), 0, BEFORE.length);
    write();

    if (phase === 'search' && sites.every((s) => s.done)) { phase = 'live'; swap = between(...T.change); }
    else if (phase === 'live') { if ((swap -= dt) < 0) change(); release(); }
    else if (phase === 'black') {
      coat = Math.min(coat + dt * 3.2, 2.4);
      if (since > T.eggTime) {
        phase = 'heal'; since = 0; heal = 0;
        const found = pick(sites, T.hits);
        for (const s of sites) s.found = found.includes(s);
      }
    } else if (phase === 'heal') {
      // The green comes from the middle; what it reaches is let go or stays connected.
      heal += dt * 1.1;
      for (const s of sites) if (!s.released && heal > Math.hypot(s.at[0], s.at[1], s.at[2])) {
        s.released = true;
        if (s.found) { join(s); s.front = 3; } else letGo(s);
      }
      if (heal > 2.5 && sites.every((s) => s.found || s.state === 'rest')) { phase = 'live'; coat = heal = -0.3; swap = between(...T.change); }
    }
  }

  // ---- text ------------------------------------------------------------------------
  // Free space between a box and the balls (px), and optionally moves the box out of them.
  function clearOf(box, discs, pad, move) {
    let free = 1e3;
    for (const c of discs) {
      let dx = clamp(c.x, box.x - box.w / 2, box.x + box.w / 2) - c.x, dy = clamp(c.y, box.y - box.h / 2, box.y + box.h / 2) - c.y, d = Math.hypot(dx, dy);
      const out = c.r + pad - d;
      free = Math.min(free, d - c.r);
      if (!move || out <= 0) continue;
      if (d < 0.5) { dx = box.x - c.x; dy = box.y - c.y; d = Math.hypot(dx, dy) || 1; }
      box.x += (dx / d) * out; box.y += (dy / d) * out;
    }
    return free;
  }
  // The same for two boxes; share: how much of the move is a's.
  function apart(a, b, pad, share) {
    const dx = a.x - b.x, dy = a.y - b.y, ox = (a.w + b.w) / 2 - Math.abs(dx), oy = (a.h + b.h) / 2 - Math.abs(dy);
    if (share !== undefined && ox + pad > 0 && oy + pad > 0) {
      const k = ox < oy ? 'x' : 'y', m = (Math.min(ox, oy) + pad) * ((k === 'x' ? dx : dy) < 0 ? -1 : 1);
      a[k] += m * share; b[k] -= m * (1 - share);
    }
    return Math.max(-ox, -oy);
  }

  // Boxes and circles for placeText, in CSS px from the middle; W, H: half the element's size.
  let W = 0, H = 0, px = 1, wide = 1;
  const small = sites.map(() => ({ x: 0, y: 0, r: 0 })), big = { x: 0, y: 0, r: 0 }, discs = [big, ...small], justBig = [big];
  const box = { x: 0, y: 0, w: 0, h: 0 }, shown = [];         // box: the one being tried; shown: numbers of the sites with a label
  function inside(b) { b.x = clamp(b.x, b.w / 2 - W, W - b.w / 2); b.y = clamp(b.y, b.h / 2 - H, H - b.h / 2); }
  function nameSpot(a, more) {
    box.w = nameBox.w; box.h = nameBox.h;
    box.x = Math.cos(a) * ((wide + more) * px + nameBox.w / 2); box.y = -Math.sin(a) * ((wide + more) * px + nameBox.h / 2);
    inside(box);
    return box;
  }
  // How much farther out it has to be there to be clear of the sites.
  function needed(a) { let more = 0; while (more < 1.2 && clearOf(nameSpot(a, more), small, 0) < 6) more += 0.05; return more; }
  function room(a) {
    const more = needed(a);
    let free = Math.min(clearOf(nameSpot(a, more), small, 0), 40) - 90 * more;
    for (const s of sites) if (s.state === 'join') {          // and not on an arm
      const b = Math.atan2(s.at[1], s.at[0]) - a;
      free -= 30 * Math.max(1 - Math.abs(Math.atan2(Math.sin(b), Math.cos(b))) / 0.7, 0);
    }
    return free;
  }
  function spotOf(i, a) {
    const l = sites[i].label, c = small[i], x = Math.cos(a), y = -Math.sin(a), out = c.r + 9 + (l.w / 2) * Math.abs(x) + (l.h / 2) * Math.abs(y);
    box.x = c.x + x * out; box.y = c.y + y * out; box.w = l.w; box.h = l.h;
    return box;
  }
  function freeAt(i, b) {
    let free = Math.min(clearOf(b, discs, 0), apart(b, nameBox));
    for (const o of shown) if (o !== i && sites[o].label.side !== null) free = Math.min(free, apart(b, sites[o].label));
    return free;
  }

  // The name stays next to the big ball, on the side with the most room, and the labels
  // next to their sites. None of them is ever on a ball or on each other: they slide out
  // of the way, and a label that can't fades and comes back where there is room.
  // px: CSS px per world unit.
  function placeText(unitPx, dt) {
    if (!nameBox.w || !sites[0].label.w) measureText();
    if (phase === 'hush') return;
    const k = 1 - Math.exp(-dt * 9);
    px = unitPx;
    for (let i = 0; i < n; i++) { const s = sites[i], c = small[i], z = zoom(s.at[2]) * px; c.x = s.at[0] * z; c.y = -s.at[1] * z; c.r = s.r * z; }
    big.r = (T.ball + 3 * T.wobble) * px;
    wide = T.ball + 0.1 + 0.75 * clamp(wild.x * 4 - 3, 0, 1);   // outside most of the black creature
    if ((nameCheck -= dt) < 0 || !nameBox.placed) {
      nameCheck = 0.4;
      let best = room(nameGoal) + 14;                         // only moves when it is clearly better
      for (let i = 0; i < 24; i++) { const a = (i / 24) * 2 * Math.PI, f = room(a); if (f > best) { best = f; nameGoal = a; } }
      if (!nameBox.placed) side.x = nameGoal;
      side.x += 2 * Math.PI * Math.round((nameGoal - side.x) / (2 * Math.PI));   // the short way round
    }
    ease(side, nameGoal, 2.5, dt);
    ease(out, needed(side.x), 9, dt);
    const spot = nameSpot(side.x, out.x);
    if (!nameBox.placed) { nameBox.x = spot.x; nameBox.y = spot.y; nameBox.placed = true; }
    nameBox.x += (spot.x - nameBox.x) * k; nameBox.y += (spot.y - nameBox.y) * k;
    nameBox.px = px;
    for (let i = 0; i < 6; i++) { clearOf(nameBox, small, 5, true); inside(nameBox); clearOf(nameBox, justBig, 5, true); }

    // Labels.
    glitch = Math.max(glitch - dt, 0);
    const noisy = glitch > 0;
    words += ((phase === 'black' && !noisy) || (phase === 'heal' && heal < 1.8) ? -words : 1 - words) * (1 - Math.exp(-dt * 12));
    shown.length = 0;
    for (let i = 0; i < n; i++) if (sites[i].state === 'join' || sites[i].label.on > 0.01) shown.push(i);
    for (const i of shown) {
      const l = sites[i].label;
      if (l.side === null || l.blocked > 0.25) {              // find the best place around the site
        const outward = Math.atan2(sites[i].at[1], sites[i].at[0]);
        let best = -1e9;
        for (let j = 0; j < 16; j++) {
          const a = outward + (j / 16) * 2 * Math.PI;
          spotOf(i, a);
          const x = box.x, y = box.y;
          inside(box);
          const score = Math.min(freeAt(i, box), 12) + 4 * Math.cos(a - outward) - Math.hypot(box.x - x, box.y - y);
          if (score > best) { best = score; l.side = a; l.x = box.x; l.y = box.y; }
        }
        l.blocked = 0; l.shown = 0; l.dx = undefined;
      }
      const goal = spotOf(i, l.side);
      if (l.dx !== undefined) { l.x = small[i].x + l.dx; l.y = small[i].y + l.dy; }   // carried along by its site
      l.x += (goal.x - l.x) * k; l.y += (goal.y - l.y) * k;
    }
    for (let round = 0; round < 8; round++) for (const i of shown) {
      const l = sites[i].label;
      for (const o of shown) if (o > i) apart(l, sites[o].label, 6, 0.5);
      apart(l, nameBox, 6, 1);
      clearOf(l, discs, 6, true);
      inside(l);
    }
    for (let i = 0; i < n; i++) {
      const s = sites[i], l = s.label;
      let opacity = 0;
      if (shown.includes(i)) {
        l.dx = l.x - small[i].x; l.dy = l.y - small[i].y;
        l.on += ((s.state === 'join' && s.front > 0.95 ? 1 : 0) - l.on) * (1 - Math.exp(-dt * 7));
        if (noisy) l.on = Math.max(l.on, Math.min(l.on * 4, 1));
        spotOf(i, l.side);
        const lost = Math.hypot(l.x - box.x, l.y - box.y);
        // Nothing to point at while the site is behind the big ball.
        const seen = s.at[2] > 0 ? 1 : clamp((Math.hypot(small[i].x, small[i].y) / px - T.ball * 0.8) / 0.2, 0, 1);
        const free = clamp(freeAt(i, l) / 4, 0, 1) * clamp(2 - lost / (0.14 * px), 0, 1);
        l.blocked = free < 0.3 ? l.blocked + dt : 0;
        l.shown = Math.min((l.shown || 0) + dt * 5, 1);
        opacity = l.on * seen * free * words * l.shown;
        const jump = noisy ? Math.round(between(-4, 4)) : 0;
        l.el.style.transform = `translate(${W + l.x - l.w / 2 + jump}px, ${H + l.y - l.h / 2}px)`;
        if (noisy && Math.random() < dt * 20) l.el.textContent = [...s.kind].map((c) => (Math.random() < 0.6 ? NOISE[Math.floor(Math.random() * NOISE.length)] : c)).join('');
      }
      if (!noisy && words < 0.05 && l.el.textContent !== s.kind) l.el.textContent = s.kind;
      opacity = Math.round(opacity * 100) / 100;
      if (opacity !== l.opacity) l.el.style.opacity = l.opacity = opacity;
    }
    name.style.transform = `translate(${W + nameBox.x - nameBox.w / 2}px, ${H + nameBox.y - nameBox.h / 2}px)`;
  }

  // What the shader gets, one vec4 per site (ripple) each. The same lists every frame, only their numbers change.
  const values = {
    uRot: new Float32Array(9), uCount: n, uBlend: T.liquid, uCare: 1, uCoat: new Float32Array(2), uBall: new Float32Array(4),
    uSite: new Float32Array(4 * n), uArm: new Float32Array(4 * n), uPull: new Float32Array(4 * n), uBend: new Float32Array(4 * n),
    ...tentacles.uniforms(), uGoo: new Float32Array(2), uRipples: 0, uRipple: new Float32Array(4 * MAX_RIPPLES), uRippleAmp: new Float32Array(MAX_RIPPLES),
  };
  const put = (list, i, a, b, c, d) => { list[4 * i] = a; list[4 * i + 1] = b; list[4 * i + 2] = c; list[4 * i + 3] = d; };
  function uniforms() {
    const v = values;
    for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) v.uRot[3 * k + j] = M[0][j] * turned[k * 3] + M[1][j] * turned[k * 3 + 1] + M[2][j] * turned[k * 3 + 2];
    for (let i = 0; i < n; i++) {
      const s = sites[i];
      put(v.uSite, i, s.at[0], s.at[1], s.at[2], s.r);
      put(v.uArm, i, s.reach.x, s.back.x, s.thin.x, s.drop.x);
      put(v.uPull, i, s.flare.x, s.front, s.green.x * (1 - drain.x), inner / (s.length + inner));
      put(v.uBend, i, s.bend[0], s.bend[1], s.bend[2], s.drop2.x);
    }
    put(v.uBall, 0, bodyRadius(), T.wobble * (1 + 1.6 * wild.x), BASE * thick.x, churn);
    const goo = tentacles.uniforms();
    v.uCurves = goo.uCurves; v.uDrops = goo.uDrops;
    v.uGoo[0] = Math.max(low.x, 0); v.uGoo[1] = foldTime;
    v.uRipples = ripples.length;
    for (let i = 0; i < ripples.length; i++) {
      const r = ripples[i];
      put(v.uRipple, i, r.dir[0], r.dir[1], r.dir[2], r.age);
      v.uRippleAmp[i] = r.amp;
    }
    v.uCoat[0] = coat; v.uCoat[1] = heal;
    v.uCare = 0.85 - 0.1 * clamp(wild.x * 3, 0, 1) - 0.13 * v.uGoo[0];
    return v;
  }

  reset();
  return {
    step, click, reset, placeText, measureText, uniforms,
    drag(on) { dragging = on; dragged[0] = dragged[1] = 0; },
    dragBy(dx, dy) { dragged[0] += dx; dragged[1] += dy; },
    get creature() { return values.uCurves > 0 || values.uDrops > 0 || coat > 0 || heal >= 0; },   // are there tentacles or black (after uniforms())
    get black() { return low.x; },                            // 0..1: how much it is the black creature
    get drain() { return drain.x; },                          // 0..1: how much of the green is gone
    get state() { return { phase, since, clicks, arms: sites.map((s) => s.state).join(), joined: joined().map((s) => s.kind).join(), omega, name: name.textContent }; },
  };
}
