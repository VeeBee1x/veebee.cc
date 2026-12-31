// The tentacles of VeeTrace's black creature, and the drops that tear off it. Everything is in
// world units, seen from the camera, like the sites in trace.js.
//
// A tentacle is a chain of POINTS points; liquid.js draws a smooth curve along them. Each frame
// every point gets a goal: a chain that leaves the body and bends a little further at every
// point, in a wave that runs outward. The points follow on springs, softer toward the tip, so
// they lag, swing and whip by themselves. A few tentacles are branches: they grow from the
// middle of another one.
// What runs every frame creates no lists or objects.

export const POINTS = 6, TENTACLES = 14, DROPS = 7;   // the sizes of the arrays in the shader: at most 56 curves and 7 drops fit in its lists
const BRANCH_AT = 2;                  // a branch starts between this point of its parent and the next
const TAPER = [1, 0.74, 0.46, 0.27, 0.16, 0.095];   // thickness along it
const CRAWL = 0, WHIP = 1, LASH = 2;

const between = (a, b) => a + (b - a) * Math.random();
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

// G: TRACE.goo in main.js. direction: spreads things evenly (trace.js). toWorld: object -> world.
export function createTentacles(G, camera, direction, toWorld) {
  const mains = TENTACLES - G.branches;
  const all = Array.from({ length: TENTACLES }, (_, i) => {
    const main = i < mains, k = (i * 0.618) % 1, dir = direction(main ? i : (i - mains) * 3 + 1, mains, 0.95, 20);
    return {
      main, parent: main ? -1 : (i - mains) * 3 + 1, dir, at: [0, 0, 1],
      side: Math.abs(dir[1]) < 0.8 ? [dir[2], 0, -dir[0]] : [0, -dir[2], dir[1]], across: [1, 0, 0],   // what it bends around at first
      long: (G.long[0] + (G.long[1] - G.long[0]) * k) * (main ? 1 : 0.62), root: G.root[0] + (G.root[1] - G.root[0]) * ((k * 7) % 1),
      out: 0, outV: 0, goal: 0, delay: 0,                     // how far it has come out, 0..1
      phase: 6.3 * k, speed: 0, pace: 0.5 + 0.7 * ((k * 5) % 1), hand: i % 2 ? 1 : -1, twist: 6.3 * ((k * 3) % 1), bend: 0.8, stiff: 0,
      mode: CRAWL, wait: 0, target: [0, 0, 0], tip: 1, tore: 0,
    };
  });
  const N = TENTACLES * POINTS, P = new Float64Array(3 * N), V = new Float64Array(3 * N), aimed = new Float64Array(3 * N);
  const drops = Array.from({ length: DROPS }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, age: 0 }));
  const h = [0, 0, 0], a = [0, 0, 0], reach = [0, 0, 0];      // heading, axis, where the mouse is
  const values = { uTent: new Float32Array(4 * N), uTip: new Float32Array(TENTACLES), uCurves: 0, uDrop: new Float32Array(4 * DROPS), uDrops: 0 };
  let active = false, time = 0, stir = 1, size = 0;

  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; };
  // Turns the heading around the axis, after making that square to it.
  function bendBy(angle) {
    const d = h[0] * a[0] + h[1] * a[1] + h[2] * a[2];
    for (let k = 0; k < 3; k++) a[k] -= h[k] * d;
    norm(a);
    const c = Math.cos(angle), s = Math.sin(angle), x = a[1] * h[2] - a[2] * h[1], y = a[2] * h[0] - a[0] * h[2], z = a[0] * h[1] - a[1] * h[0];
    h[0] = h[0] * c + x * s; h[1] = h[1] * c + y * s; h[2] = h[2] * c + z * s;
    norm(h);
  }

  function whip(t, wait = 0) { t.mode = WHIP; t.wait = between(0.3, 0.6) + wait; t.speed = t.hand * between(7, 12) * G.whip; }
  function crawl(t) { t.mode = CRAWL; t.wait = 0.2 + 3.4 * Math.random() ** 2; }   // mostly short, sometimes long
  function burst() {
    for (const t of all) { t.delay = t.main ? between(0.02, 0.4) : 0.35; t.tip = 1; whip(t, 0.5); }
    stir = 1.2;
  }
  // The ones closest to p strike there.
  function lash(p) {
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    for (let n = 0; n < 4; n++) {
      let best = null, most = -2;
      for (const t of all) {
        const d = (t.at[0] * p[0] + t.at[1] * p[1] + t.at[2] * p[2]) / l;
        if (t.main && t.mode !== LASH && d > most) { most = d; best = t; }
      }
      if (!best || most < -0.2) return;
      best.mode = LASH; best.wait = 0.5 + 0.05 * n;
      for (let k = 0; k < 3; k++) best.target[k] = (p[k] / l) * between(1.25, 1.5) + between(-0.2, 0.2);
    }
  }
  function tear(i, t) {
    const d = drops.find((e) => !e.on);
    if (!d) return;
    const e = 3 * (i * POINTS + POINTS - 1), slow = Math.min(1, 4.5 / (Math.hypot(V[e], V[e + 1], V[e + 2]) || 1));
    d.on = true; d.age = 0; d.r = between(G.drop[0], G.drop[1]);
    d.x = P[e]; d.y = P[e + 1]; d.z = P[e + 2]; d.vx = V[e] * slow; d.vy = V[e + 1] * slow; d.vz = V[e + 2] * slow;
    t.tip = 0; t.tore = time;
  }

  // out: how far they should be out, 0..1. radius: of the body. mouse: world units or null, aim:
  // how much they care about it. spin: how it turns, radians/s in the world.
  function step(dt, out, radius, mouse, aim, spin, dragging) {
    if (out > 0) active = true;
    if (!active) return;
    time += dt; size = out;
    const turning = Math.hypot(spin[0], spin[1], spin[2]), flung = Math.min(turning * turning * 0.03 * G.fling, 1.2);
    if (mouse) {
      const z = 0.4, k = (camera - z) / camera, l = Math.max(Math.hypot(mouse[0] * k, mouse[1] * k, z) / (G.reach - 0.2), 1);
      reach[0] = (mouse[0] * k) / l; reach[1] = (mouse[1] * k) / l; reach[2] = z / l;
    }
    // Now and then several get restless together.
    if ((stir -= dt) < 0) { stir = between(0.6, 3.5); if (out > 0.9) for (const t of all) if (t.mode === CRAWL && Math.random() < 0.35) whip(t, between(0, 0.25)); }

    let most = 0;
    for (let i = 0; i < TENTACLES; i++) {
      const t = all[i], o = 3 * i * POINTS, q = 3 * t.parent * POINTS;
      toWorld(t.at, t.dir[0], t.dir[1], t.dir[2]); toWorld(a, t.side[0], t.side[1], t.side[2]);
      if ((t.wait -= dt) < 0) { if (t.mode === CRAWL) whip(t); else if (t.mode === LASH || Math.random() < 0.3) whip(t); else crawl(t); if (t.mode === WHIP && Math.random() < 0.4) t.hand *= -1; }
      const lashing = t.mode === LASH, fast = t.mode !== CRAWL;

      // How far out: a spring that shoots a little too far.
      if ((t.delay -= dt) < 0) t.goal = out;
      if (!out) t.goal = 0;
      const w = out ? 11 : 3.2, damp = out ? 1.3 : 2;
      t.outV += (w * w * (t.goal - t.out) - damp * w * t.outV) * Math.min(dt, 0.03);
      t.out = Math.max(t.out + t.outV * dt, 0); most = Math.max(most, t.out);

      const pace = fast ? t.speed : t.hand * t.pace, soft = 1 - Math.exp(-dt * (fast ? 14 : 4));
      t.phase += pace * dt;
      t.bend += ((fast ? 1.2 : 1) * G.curl / (1 + 2 * flung) - t.bend) * soft;
      t.stiff += ((lashing ? 1.6 : fast ? 1 : 0) - t.stiff) * soft;
      t.tip += ((time - t.tore > 0.7 ? 1 : 0) - t.tip) * (1 - Math.exp(-dt * 4));

      // The chain it wants to be.
      const seg = (t.long * t.out * (lashing && t.wait > 0.42 ? 0.55 : fast ? 1.08 : 1)) / (POINTS - 1);
      let x, y, z;
      if (t.main) { for (let k = 0; k < 3; k++) h[k] = t.at[k]; x = h[0] * 0.5 * radius; y = h[1] * 0.5 * radius; z = h[2] * 0.5 * radius; }
      else {
        const b = q + 3 * BRANCH_AT;
        for (let k = 0; k < 3; k++) h[k] = P[b + 3 + k] - P[b + k];
        norm(h); bendBy(0.75 * t.hand);
        x = (P[b] + P[b + 3]) / 2; y = (P[b + 1] + P[b + 4]) / 2; z = (P[b + 2] + P[b + 5]) / 2;
      }
      aimed[o] = x; aimed[o + 1] = y; aimed[o + 2] = z;
      const near = t.at[0] * reach[0] + t.at[1] * reach[1] + t.at[2] * reach[2], care = mouse ? aim * G.toMouse * smooth(near + 0.35) * (0.65 + 0.35 * Math.sin(time * 0.9 + t.twist)) : 0;
      for (let j = 1; j < POINTS; j++) {
        if (j > 1 || !t.main) {
          const c = Math.cos(t.twist + 0.8 * j), s = Math.sin(t.twist + 0.8 * j), bx = h[1] * a[2] - h[2] * a[1], by = h[2] * a[0] - h[0] * a[2], bz = h[0] * a[1] - h[1] * a[0];
          a[0] = a[0] * c + bx * s; a[1] = a[1] * c + by * s; a[2] = a[2] * c + bz * s;
          bendBy(t.bend * (Math.sin(t.phase - 1.1 * j) + 0.35 * t.hand));
        }
        x += h[0] * seg; y += h[1] * seg; z += h[2] * seg;
        let gx = x, gy = y, gz = z;
        if (lashing) {                                        // straight at it, and through
          const f = j / (POINTS - 1), g = t.wait > 0.42 ? 0.45 * f : f, m = 0.85;
          gx += (aimed[o] + (t.target[0] - aimed[o]) * g - gx) * m; gy += (aimed[o + 1] + (t.target[1] - aimed[o + 1]) * g - gy) * m; gz += (aimed[o + 2] + (t.target[2] - aimed[o + 2]) * g - gz) * m;
        } else if (care > 0 && j > 2) {                       // the end winds around the mouse
          const m = care * (j === 3 ? 0.5 : 0.92), r = 0.2 + 0.03 * (i % 3), c = t.twist + t.hand * (1.5 * j + 1.3 * time);
          gx += (reach[0] + r * Math.cos(c) - gx) * m; gy += (reach[1] + r * Math.sin(c) - gy) * m; gz += (reach[2] + 0.12 * Math.sin(c * 0.7) - gz) * m;
        }
        // Flung outward, away from the axis it turns around.
        if (turning > 0.5) {
          const d = (gx * spin[0] + gy * spin[1] + gz * spin[2]) / (turning * turning), f = (flung * j) / POINTS;
          gx += (gx - spin[0] * d) * f; gy += (gy - spin[1] * d) * f; gz += (gz - spin[2] * d) * f;
        }
        // Over the body, not through it; and never beyond its reach.
        const l = Math.hypot(gx, gy, gz) || 1, low = Math.min(radius * (0.6 + 0.24 * j), radius + 0.06) * Math.min(t.out * 1.5, 1), f = clamp(l, low, G.reach) / l;
        aimed[o + 3 * j] = gx * f; aimed[o + 3 * j + 1] = gy * f; aimed[o + 3 * j + 2] = gz * f;
      }

      // The points follow. Small steps, so it is the same at any refresh rate.
      const steps = Math.max(Math.ceil(dt * 160), 1), H = dt / steps;
      for (let s = 0; s < steps; s++) for (let j = 1; j < POINTS; j++) {
        const f = j / (POINTS - 1), k = (17 - 10.5 * f) * (1 + 0.8 * t.stiff), d = 1.15 * k;
        for (let e = o + 3 * j, n = e + 3; e < n; e++) { V[e] += (k * k * (aimed[e] - P[e]) - d * V[e]) * H; P[e] += V[e] * H; }
      }
      for (let k = 0; k < 3; k++) P[o + k] = aimed[o + k];
      // No sharp corners: a point too far beside the middle of its neighbours moves back.
      for (let j = 1; j < POINTS - 1; j++) {
        const e = o + 3 * j, dx = (P[e - 3] + P[e + 3]) / 2 - P[e], dy = (P[e - 2] + P[e + 4]) / 2 - P[e + 1], dz = (P[e - 1] + P[e + 5]) / 2 - P[e + 2], l = Math.hypot(dx, dy, dz), far = 0.42 * seg;
        if (l > far) { const k = 0.7 * (1 - far / l); P[e] += dx * k; P[e + 1] += dy * k; P[e + 2] += dz * k; }
      }
      // Never stretched into a needle, never out of reach.
      const longest = 1.3 * seg + 0.02;
      for (let j = 1; j < POINTS; j++) {
        const e = o + 3 * j, dx = P[e] - P[e - 3], dy = P[e + 1] - P[e - 2], dz = P[e + 2] - P[e - 1], l = Math.hypot(dx, dy, dz);
        if (l > longest) { const k = 1 - longest / l; P[e] -= dx * k; P[e + 1] -= dy * k; P[e + 2] -= dz * k; }
        const r = Math.hypot(P[e], P[e + 1], P[e + 2]);
        if (r > G.reach) { const k = G.reach / r; P[e] *= k; P[e + 1] *= k; P[e + 2] *= k; }
      }
      const e = o + 3 * (POINTS - 1), v = Math.hypot(V[e], V[e + 1], V[e + 2]);
      if (out > 0.9 && t.out > 0.8 && t.tip > 0.7 && v > (dragging ? 3.2 : 7) && Math.random() < dt * 5) tear(i, t);
    }

    // Drops fly on, are pulled back and melt into the body.
    let flying = false;
    for (const d of drops) {
      if (!d.on) continue;
      d.age += dt;
      const l = Math.hypot(d.x, d.y, d.z) || 1, pull = ((d.age > 0.2 ? 7 : 1.5) + 4 * d.age + (out ? 0 : 12)) * dt, slow = Math.exp(-dt * 0.9);
      d.vx = (d.vx - (d.x / l) * pull) * slow; d.vy = (d.vy - (d.y / l) * pull) * slow; d.vz = (d.vz - (d.z / l) * pull) * slow;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      const m = Math.hypot(d.x, d.y, d.z);
      if (m > G.reach) {                                      // no further: it only slides along there
        const k = G.reach / m, v = Math.max((d.vx * d.x + d.vy * d.y + d.vz * d.z) / (m * m), 0);
        d.x *= k; d.y *= k; d.z *= k; d.vx -= d.x * v; d.vy -= d.y * v; d.vz -= d.z * v;
      }
      if (m < radius * 0.7 || d.age > 4) d.on = false; else flying = true;
    }
    if (!out && !flying && most < 0.03) { active = false; P.fill(0); V.fill(0); for (const t of all) t.out = t.outV = t.goal = 0; }
  }

  function uniforms() {
    values.uCurves = active ? TENTACLES * (POINTS - 2) : 0;
    values.uDrops = 0;
    if (!active) return values;
    for (let i = 0; i < TENTACLES; i++) {
      const t = all[i], thick = smooth(t.out * 2.2) * (0.55 + 0.45 * Math.min(size + 0.2, 1));
      // A branch is as thick as its parent where it starts.
      const root = t.main ? t.root * thick : all[t.parent].root * smooth(all[t.parent].out * 2.2) * 0.36;
      for (let j = 0; j < POINTS; j++) {
        const e = 3 * (i * POINTS + j), g = 4 * (i * POINTS + j), taper = t.main ? TAPER[j] : 1 - (0.78 * j) / (POINTS - 1);
        values.uTent[g] = P[e]; values.uTent[g + 1] = P[e + 1]; values.uTent[g + 2] = P[e + 2];
        values.uTent[g + 3] = Math.max(root * taper, 0.011 * thick);
      }
      values.uTip[i] = G.tip * (0.7 + 0.6 * ((i * 0.37) % 1)) * t.tip * thick;
    }
    for (const d of drops) if (d.on) {
      const g = 4 * values.uDrops++;
      values.uDrop[g] = d.x; values.uDrop[g + 1] = d.y; values.uDrop[g + 2] = d.z; values.uDrop[g + 3] = d.r * Math.min(d.age * 12 + 0.5, 1);
    }
    return values;
  }

  // Calls f(x, y, z, r) for points all along them: what a click can hit.
  function each(f) {
    if (active) for (let g = 0; g < 4 * N; g += 4) f(values.uTent[g], values.uTent[g + 1], values.uTent[g + 2], values.uTent[g + 3]);
  }
  function reset() { active = false; P.fill(0); V.fill(0); for (const d of drops) d.on = false; for (const t of all) { t.out = t.outV = t.goal = 0; t.mode = CRAWL; } }

  return { step, burst, lash, uniforms, each, reset, get active() { return active; }, get drops() { return drops.filter((d) => d.on).length; } };
}
