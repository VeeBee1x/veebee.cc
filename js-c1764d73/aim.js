// Aim: click the chrome balls. Everything that happens in it: the calm balls before, the round,
// where new balls go, bursting, hitting, and its text. main.js draws what is in `balls`.
// Lengths in world units, from the middle of the section, y up.
import { ME } from './me.js';

export const MOST = 48;                                       // balls and drops at once (the size of uBalls in metal.js)
const EYE = 10;                                               // the camera's distance (metal.js)

// The balls that float around when nobody plays: x, y (-1..1 of half the section), radius. The first
// two have the height of their top instead of y.
const CALM = [[-0.3, 0.83, 0.3], [0.62, 0.78, 0.17], [0.5, 0.3, 0.2], [-0.74, 0.27, 0.18], [-0.45, -0.58, 0.25], [0.3, -0.66, 0.15], [0.76, -0.36, 0.29]];

// A: the tuning values (main.js). still: reduced motion.
export function createAim(el, A, still) {
  const $ = (name) => el.querySelector(`.${name}`);
  const text = $('text'), results = $('results'), button = $('start'), hud = $('hud'), timeEl = $('time'), hitsEl = $('hits'), countEl = $('count'), status = $('status');
  const balls = new Float32Array(4 * MOST);                   // x, y, z, radius of each
  let used = 0;
  const targets = Array.from({ length: A.targets }, () => ({ x: 0, y: 0, r: 0, up: false }));
  const drops = Array.from({ length: MOST - CALM.length - A.targets }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, age: 9 }));
  let nextDrop = 0;
  let halfW = 1, halfH = 1, top = 1, side = 1, radius = 0.1, small = 1;   // the section; the part where balls come up; their size
  let phase = 'calm', left = 0, hits = 0, shots = 0, calm = 1, clock = 0; // phase: calm, count, play; left: seconds; calm: how much the calm balls are there

  let best = null;
  try { best = Number(localStorage.getItem('aim-best')) || null; } catch { /* no storage: no best */ }

  function show(what) {                                       // what is on screen: the title, or the round
    const playing = what !== 'calm';
    phase = what;
    el.classList.toggle('playing', playing);
    text.hidden = playing; hud.hidden = !playing;
    countEl.textContent = '';
  }
  const write = (to, value) => { if (to.textContent !== value) to.textContent = value; };   // only when it changes

  // Somewhere free: the first of some random places that is far enough from the others, or else the best of them.
  function place(target) {
    let far = -1, x = 0, y = 0;
    for (let i = 0; i < 40 && far < 1; i++) {
      const a = (2 * Math.random() - 1) * side, b = -halfH + A.edge + radius + Math.random() * (top + halfH - A.edge - 2 * radius);
      let room = 1;                                           // 1 = enough
      for (const o of targets) if (o.up || o === target) room = Math.min(room, Math.hypot(a - o.x, b - o.y) / (radius * A.apart));
      if (room > far) { far = room; x = a; y = b; }
    }
    target.x = x; target.y = y; target.r = still ? radius : 0.5 * radius; target.up = true;
  }

  function burst(target) {
    if (still) return;
    for (let i = 0; i < A.drops; i++) {
      const d = drops[nextDrop++ % drops.length], a = Math.random() * 2 * Math.PI, speed = A.burst * (0.15 + Math.random());
      d.vx = Math.cos(a) * speed; d.vy = Math.sin(a) * speed; d.vz = Math.random() * speed;
      d.x = target.x + Math.cos(a) * target.r * 0.4; d.y = target.y + Math.sin(a) * target.r * 0.4; d.z = 0;
      d.r = target.r * (0.16 + 0.26 * Math.random()); d.age = 0;
    }
  }

  function finish() {
    for (const o of targets) { if (o.up) burst(o); o.up = false; }
    show('calm');
    const accuracy = shots ? Math.round((100 * hits) / shots) : 0, mine = ME.scores.aim;
    if (hits > (best ?? 0)) {
      best = hits;
      try { localStorage.setItem('aim-best', best); } catch { /* only for this visit */ }
    }
    $('got').textContent = hits; $('accuracy').textContent = `${accuracy}%`; $('best').textContent = best ?? 0;
    $('mine').textContent = mine === null ? '' : `veebee: ${mine}`;
    $('win').textContent = mine !== null && hits > mine ? 'ok, you win' : '';
    results.hidden = false;
    button.textContent = 'Again';
    status.textContent = `${hits} hits, ${accuracy}% accuracy, best ${best ?? 0}. ${$('mine').textContent} ${$('win').textContent}`;
    // Whoever is still clicking at the end doesn't start the next round with it.
    button.disabled = true;
    setTimeout(() => { button.disabled = false; }, 700);
  }

  return {
    balls,
    get used() { return used; },
    get running() { return phase !== 'calm'; },
    get state() { return { phase, left, hits, shots, best, targets }; },
    // Its size, world units; r: radius of the balls to hit; head: room for the numbers on top.
    size(w, h, r, head) {
      halfW = w / 2; halfH = h / 2; radius = r; top = halfH - head; small = Math.min(1, 0.45 + 0.25 * halfW);
      side = Math.max(halfW - A.edge - r, 0);
    },
    start() {
      hits = shots = 0; left = 3;
      status.textContent = '';
      for (const o of targets) o.up = false;
      show('count');
      write(hitsEl, '0'); write(timeEl, String(A.seconds));
    },
    stop() {                                                  // scrolled away: as if nothing happened
      if (phase === 'calm') return;
      for (const o of targets) o.up = false;
      show('calm');
    },
    // A shot at a point of the screen (world units at z = 0): does the camera's ray there touch a ball?
    // That is exactly what is drawn. counts: a miss lowers the accuracy.
    shoot(x, y, counts = true) {
      if (phase !== 'play') return false;
      const l = Math.hypot(x, y, EYE);
      for (const o of targets) {
        if (!o.up) continue;
        const cx = o.y * -EYE + EYE * y, cy = EYE * -x + o.x * EYE, cz = o.x * y - o.y * x;   // (ball - camera) x ray
        if (Math.hypot(cx, cy, cz) / l > o.r) continue;
        hits++; shots++;
        write(hitsEl, String(hits));
        burst(o);
        o.up = false;
        place(o);
        return true;
      }
      if (counts) shots++;
      return false;
    },
    miss() { if (phase === 'play') shots++; },
    step(dt) {
      clock += dt * (still ? 0.3 : 1);
      if (phase !== 'calm') {
        left -= dt;
        if (phase === 'count') {
          if (left > 0) write(countEl, String(Math.ceil(left)));
          else {
            write(countEl, '');
            phase = 'play'; left = A.seconds;
            for (const o of targets) place(o);
          }
        } else if (left <= 0) finish();
        else write(timeEl, String(Math.ceil(left)));
      }
      const goal = phase === 'calm' ? 1 : 0;
      calm = still ? goal : calm + (goal - calm) * (1 - Math.exp(-dt * (goal ? 3 : 7)));

      used = 0;
      const add = (x, y, z, r) => { if (r < 0.002) return; balls[4 * used] = x; balls[4 * used + 1] = y; balls[4 * used + 2] = z; balls[4 * used++ + 3] = r; };
      for (let i = 0; i < CALM.length; i++) {
        const [x, y, size] = CALM[i], r = size * small, f = i * 1.9;
        add(x * halfW + A.float * (Math.sin(clock * 0.31 + f) + 0.5 * Math.sin(clock * 0.47 + f * 2)),
          y * halfH - (i < 2 ? r : 0) + A.float * (i < 2 ? 0.4 : 1) * (Math.sin(clock * 0.37 + f * 1.3) + 0.5 * Math.sin(clock * 0.23 + f)), 0, r * calm);
      }
      for (const o of targets) if (o.up) {
        o.r += (radius - o.r) * (1 - Math.exp(-dt * 30));     // comes up at half its size, full in under 0.1 s
        add(o.x, o.y, 0, o.r);
      }
      for (const d of drops) {
        if (d.age >= A.dropTime) continue;
        d.age += dt;
        const slow = Math.exp(-dt * 3.5);
        d.vx *= slow; d.vy = d.vy * slow - 2.2 * dt; d.vz *= slow;
        d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        add(d.x, d.y, d.z, d.r * Math.max(1 - (d.age / A.dropTime) ** 2, 0));
      }
    },
  };
}

// A plain ball of radius 1, for makeModel(): only its points, which are its normals too.
export function ballModel() {
  const ROUND = 48, DOWN = 24, points = [], triangles = [], n = ROUND + 1;
  for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= ROUND; i++) {
    const a = (i / ROUND) * 2 * Math.PI, b = (j / DOWN) * Math.PI;
    points.push(Math.cos(a) * Math.sin(b), Math.sin(a) * Math.sin(b), Math.cos(b), 0, 0, 0, 0, 0, 0, 0, 0, 0);
    if (i < ROUND && j < DOWN) { const k = j * n + i; triangles.push(k, k + n, k + 1, k + 1, k + n, k + n + 1); }
  }
  return { points: new Float32Array(points), triangles: new Uint16Array(triangles) };
}
