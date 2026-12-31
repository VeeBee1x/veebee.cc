// The garage: one car at a time out of the list in me.js. Loading them, driving in and out, the
// lights, its text and buttons, and drawing it. Lengths in metres, see car-metal.js.
//
// Where a car is decides how far its wheels have turned (distance / radius of that wheel), so they can't slide.
import { makeProgram, createPicture, caughtUp } from './gl.js';

const PIECE = 128 * 1024;                                     // bytes that go to the graphics card per frame
const within = (x) => Math.min(Math.max(x, 0), 1), soft = (a, b, x) => { const t = within((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// G: the tuning values (main.js). ease: critically damped step. still: reduced motion.
export function createGarage(el, cars, G, ease, still) {
  const nameEl = el.querySelector('.car-name'), countEl = el.querySelector('.car-count'), controls = el.querySelector('.turns');
  // state: waiting, loading, ready. there: 0..1, how far it has come out of the dark.
  const list = cars.map(({ name, file }) => ({ name, file, state: 'waiting', parts: null, length: G.length, there: 0 }));
  let current = list[0], next = null, wanted = current;       // on its place; driving in; the last one chosen
  let way = 1, out = 0, into = 0;                             // 1 = forwards, -1 = back; how far the one leaves and the other comes, 0..1
  const pull = { x: 0, v: 0 };                                // moved by a finger
  let pulling = null;
  const nod = { x: 0, v: 0 }, nodNext = { x: 0, v: 0 };       // nose up or down, radians
  const mx = { x: 0, v: 0 }, my = { x: 0, v: 0 };             // the mouse, -1..1, smoothly
  let held = 0, sweep = 0, wait = 2.5, moved = 9;             // the mouse has the light; the slow light: 0..1 through a pass, seconds to the next; since the mouse moved
  let half = 2.7, pxm = 350, fade = 1;                        // half the screen, CSS px per metre; reduced motion: 0 while it swaps

  function write() {
    nameEl.textContent = wanted?.name ?? '';
    countEl.textContent = `${list.indexOf(wanted) + 1} / ${list.length}`;
    controls.hidden = list.length < 2;
  }
  write();
  function go(by) {
    if (list.length < 2) return;
    way = by;
    wanted = list[(list.indexOf(wanted) + by + list.length) % list.length];
    write();
  }
  // A car that can't be loaded: as if it wasn't in the list.
  function drop(car) {
    const i = list.indexOf(car);
    list.splice(i, 1);
    const other = list.length ? list[(way > 0 ? i : i + list.length - 1) % list.length] : null;
    if (wanted === car) wanted = other;
    if (next === car) next = wanted === current && out < 1 ? null : wanted;
    if (current === car) current = next ? current : wanted;
    write();
  }

  // ---- loading: the one that is asked for first, then the others in order, one at a time ----
  let gl = null, loads = 0, worker = null;
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const read = (car) => new Promise((resolve, reject) => {
    worker ??= new Worker('js-76bcbdd5/car-worker.js', { type: 'module' });
    worker.onmessage = ({ data }) => (data.error ? reject(data.error) : resolve(data.car));
    worker.onerror = reject;
    worker.postMessage({ url: new URL(car.file, document.baseURI).href });
  });
  async function upload(type, data, use) {
    gl.bindVertexArray(null);
    const buffer = gl.createBuffer();
    gl.bindBuffer(type, buffer);
    gl.bufferData(type, data.byteLength, use);
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength), mine = loads;
    for (let i = 0; i < bytes.length; i += PIECE) {
      gl.bindVertexArray(null);
      gl.bindBuffer(type, buffer);
      gl.bufferSubData(type, i, bytes, i, Math.min(PIECE, bytes.length - i));
      gl.bindBuffer(type, null);
      await frame();
      if (mine !== loads) throw null;
    }
    return buffer;
  }
  function layout(points, triangles) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    for (const [i, n, at] of [[0, 4, 0], [1, 2, 8]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.SHORT, true, 12, at); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triangles);
    gl.bindVertexArray(null);
    return vao;
  }
  async function load() {
    const mine = ++loads;
    for (;;) {
      const car = wanted?.state === 'waiting' ? wanted : list.find((c) => c.state === 'waiting');
      if (!car) break;
      car.state = 'loading';
      try {
        const file = await read(car), parts = [];
        if (mine !== loads) return;
        for (const p of file.parts) {
          const points = await upload(gl.ARRAY_BUFFER, p.vertices, gl.STATIC_DRAW), triangles = await upload(gl.ELEMENT_ARRAY_BUFFER, p.indices, gl.STATIC_DRAW);
          parts.push({ vao: layout(points, triangles), count: p.indices.length, wheel: p.name !== 'body', at: new Float32Array([...p.at, p.scale]), radius: p.at[1] });   // its axle is as high as its radius
        }
        car.length = file.length; car.parts = parts;
        for (const p of parts) { drawCar(car, 99, 0, 1, [p]); await frame(); if (mine !== loads) return; }   // once, out of sight
        car.state = 'ready';
      } catch (e) {
        if (mine !== loads || gl.isContextLost()) return;     // the graphics crashed: start() comes again
        drop(car);
      }
    }
    worker?.terminate(); worker = null;
  }

  // ---- movement ----------------------------------------------------------------
  // Nose up or down, like a car on its springs: push: how hard it speeds up or brakes, m/s2.
  function spring(s, push, dt) {
    const goal = push * G.nod;
    for (let i = 0; i < 2; i++) { s.v += ((goal - s.x) * G.spring ** 2 - s.v * G.spring) * dt / 2; s.x += s.v * dt / 2; }
  }
  const far = () => half + 0.5 * G.length + 0.3;              // from the middle to just out of sight
  const goes = () => going * far() * within(out / 0.62) ** 2, comes = () => -going * far() * (1 - into) ** 2;
  let going = 1;                                               // the way of the change that is going on

  // seen: 0 = just below the screen, 1 = in the middle. mouse: -1..1, or null.
  function step(dt, mouse) {
    moved = mouse && (Math.abs(mouse[0] - last[0]) + Math.abs(mouse[1] - last[1]) > 1e-3) ? 0 : moved + dt;
    if (mouse) { last[0] = mouse[0]; last[1] = mouse[1]; }
    const active = mouse && moved < 4;
    held += ((active ? 1 : 0) - held) * (1 - Math.exp(-dt * 2.5));
    ease(mx, active ? mouse[0] : 0, active ? 4 : 1.5, dt); ease(my, active ? mouse[1] : 0, active ? 4 : 1.5, dt);
    if (!still) {
      if (sweep > 0) { sweep += dt / G.sweep; if (sweep >= 1) { sweep = 0; wait = G.pause[0] + Math.random() * (G.pause[1] - G.pause[0]); } }
      else if (!active && (wait -= dt) < 0) sweep = 1e-6;
    }
    ease(pull, pulling === null ? 0 : pulling, pulling === null ? 9 : 25, dt);
    if (current?.state === 'ready') current.there = Math.min(current.there + dt / 0.9, 1);

    if (still) {                                              // reduced motion: a quick fade
      if (wanted !== current && (fade = Math.max(fade - dt / 0.15, 0)) === 0) { current = wanted; if (current) current.there = current.state === 'ready' ? 1 : 0; }
      else if (wanted === current) fade = Math.min(fade + dt / 0.2, 1);
      return;
    }
    if (!next && wanted !== current) { next = wanted; going = way; out = into = 0; nodNext.x = nodNext.v = 0; }
    if (next && into === 0 && wanted !== next && (wanted !== current || out >= 1)) next = wanted;   // not in sight yet: another one instead
    let push = 0, pushNext = 0;
    if (next) {
      // In a hurry if yet another one was chosen meanwhile.
      const speed = (wanted === next ? 1 : 1.8) / G.time, d = far();
      out = Math.min(out + dt * speed, 1);
      if (out < 0.62) push = (2 * d * going * speed ** 2) / 0.62 ** 2;
      if (out >= 0.2 && next.state === 'ready') {             // or it waits in the dark until it is there
        next.there = 1;
        into = Math.min(into + (dt * speed) / 0.8, 1);
        if (into < 1) pushNext = (-2 * d * going * speed ** 2) / 0.8 ** 2;
      }
      if (into >= 1) { current = next; next = null; nod.x = nodNext.x; nod.v = nodNext.v; push = pushNext; }
    }
    spring(nod, push, dt); spring(nodNext, pushNext, dt);
  }
  const last = [0, 0];

  // ---- drawing -------------------------------------------------------------------
  let programs = null, picture = null, floor = null, W = 0, H = 0, wantW = 0, wantH = 0;   // the two pictures, and their size
  const OUTSIDE = new Float32Array([99, 0, 0, 0]);
  const LOW = -0.16, HIGH = 1.62, DOWN = -0.8, DOWN_TO = 0.13;   // what they show, metres above the floor
  const v = {
    uPart: null, uSpin: new Float32Array(3), uPitch: new Float32Array(3), uCar: new Float32Array(4), uView: new Float32Array(4), uEye: new Float32Array([G.eye[0], G.eye[1]]),
    uOn: new Float32Array(3), uArc: new Float32Array(4), uLean: new Float32Array(2), uThere: 1,
    uAt: new Float32Array(4), uFrame: new Float32Array(4), uDown: new Float32Array(4), uUsed: new Float32Array(4), uBars: new Float32Array(G.bars), uCars: null, uFloor: null,
    uTint: G.color, uHot: 4, uBright: 1, uSplit: new Float32Array(2),
  };

  // One car into whatever is being drawn into. x: how far it has driven, up: -1 = upside down.
  function drawCar(car, x, nodding, up, parts = car.parts) {
    const size = Math.min(G.length / car.length, 1), turn = -mx.x * G.turn * Math.PI / 180;
    v.uView[3] = up;
    v.uCar[0] = Math.cos(turn); v.uCar[1] = Math.sin(turn); v.uCar[2] = x; v.uCar[3] = size;
    v.uThere = car.there * car.there * (3 - 2 * car.there) * fade;
    for (const p of parts) {
      const spin = p.wheel ? -x / (size * p.radius) : 0, pitch = p.wheel ? 0 : nodding;
      v.uPart = p.at; v.uSpin[0] = Math.cos(spin); v.uSpin[1] = Math.sin(spin);
      v.uPitch[0] = Math.cos(pitch); v.uPitch[1] = Math.sin(pitch); v.uPitch[2] = 0.35;
      gl.bindVertexArray(p.vao);
      for (v.uSpin[2] = 1; v.uSpin[2] > -2; v.uSpin[2] -= 2) {
        if (v.uSpin[2] < 0 && !p.wheel) break;                // only wheels are there twice
        programs[0].use(v);
        gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, 0);
      }
    }
    gl.bindVertexArray(null);
  }
  function drawCars(up) {
    if (current?.state === 'ready' && stillHere()) drawCar(current, (next ? goes() : 0) + pull.x, nod.x, up);
    if (next?.state === 'ready' && into > 0) drawCar(next, comes() + pull.x, nodNext.x, up);
  }
  const stillHere = () => !next || out < 0.62;                   // gone otherwise

  // The two pictures: the cars with smooth edges, the floor at half the size.
  function makePictures() {
    W = wantW; H = wantH;
    for (const p of [picture, floor]) p?.free();
    const depth = (p, w, h, samples) => {
      const buffers = [[gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT], ...(samples ? [[gl.RGBA8, gl.COLOR_ATTACHMENT0]] : [])].map(([format, to]) => {
        const b = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, b);
        if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h); else gl.renderbufferStorage(gl.RENDERBUFFER, format, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, to, gl.RENDERBUFFER, b);
        return b;
      });
      const free = p.free;
      p.free = () => { free(); for (const b of buffers) gl.deleteRenderbuffer(b); if (p.into !== p.fbo) gl.deleteFramebuffer(p.into); };
    };
    picture = createPicture(gl, W, H, false);
    picture.into = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, picture.into);
    depth(picture, W, H, 4);
    const w = Math.ceil(W / 2), h = Math.ceil((W / (2 * half) * (DOWN_TO - DOWN)) / 2);
    floor = createPicture(gl, w, h, false);
    floor.into = floor.fbo;
    depth(floor, w, h, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // started: its programs, compiled. Everything it needs is made here, long after the first screen
  // shows, a little per frame: all at once is a slow frame on a small graphics card.
  async function start(gl_, started) {
    const mine = ++loads, made = [];
    gl = gl_; programs = null; picture = floor = null;
    for (const c of list) { c.state = 'waiting'; c.parts = null; }
    for (const e of started) { made.push(makeProgram(gl, e)); await caughtUp(gl); if (mine !== loads) return; }
    makePictures(); await caughtUp(gl); if (mine !== loads) return;
    // The cars' program once, out of sight, with points laid out like a car's: a driver finishes its work only then.
    const points = await upload(gl.ARRAY_BUFFER, new Int16Array(18), gl.STATIC_DRAW).catch(() => null);
    if (mine !== loads) return;
    const nothing = layout(points, await upload(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(3), gl.STATIC_DRAW).catch(() => null));
    if (mine !== loads) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, picture.into); gl.enable(gl.DEPTH_TEST); gl.viewport(0, 0, W, H);
    v.uPart = OUTSIDE;
    gl.bindVertexArray(nothing); made[0].use(v); gl.drawElements(gl.TRIANGLES, 3, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    await caughtUp(gl); if (mine !== loads) return;
    programs = made;
    load();
  }

  // place: where it is on the canvas (CSS px), seen: how far it has come in, scale: of its pictures.
  function draw({ cx, ground, width, height, ratio, scale, seen, split, bright }) {
    if (!programs) return;
    if (W !== wantW || H !== wantH) makePictures();
    const [behind, above, low] = G.on;
    v.uOn[0] = soft(...behind, seen); v.uOn[1] = soft(...above, seen); v.uOn[2] = soft(...low, seen);
    v.uSplit[0] = split[0]; v.uSplit[1] = split[1]; v.uBright = bright;
    v.uLean[0] = mx.x; v.uLean[1] = my.x;
    v.uArc[0] = mx.x * G.light; v.uArc[1] = 0.8 * held * v.uOn[1];
    v.uArc[2] = (2 * sweep - 1) * 4.2; v.uArc[3] = sweep > 0 ? Math.sin(Math.PI * sweep) * v.uOn[1] : 0;
    v.uEye[0] = G.eye[0] - 0.12 * my.x;

    const w = Math.ceil(W * scale), h = Math.ceil(H * scale), fw = Math.ceil(floor.w * scale), fh = Math.ceil(floor.h * scale);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    v.uView[0] = 1 / half; v.uView[1] = 2 / (HIGH - LOW); v.uView[2] = (HIGH + LOW) / 2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, picture.into);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawCars(1);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, picture.into); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, picture.fbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    v.uView[1] = 2 / (DOWN_TO - DOWN); v.uView[2] = (DOWN_TO + DOWN) / 2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, floor.into);
    gl.viewport(0, 0, fw, fh);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawCars(-1);
    gl.disable(gl.DEPTH_TEST);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const at = v.uAt, k = pxm * ratio;
    at[0] = cx * ratio; at[1] = (height - ground) * ratio; at[2] = 1 / k; at[3] = 1 / pxm;
    const y0 = Math.max(Math.floor(at[1] + DOWN * k), 0), y1 = Math.min(Math.ceil(at[1] + 2 * k), Math.round(height * ratio));
    if (y1 <= y0) return;
    v.uFrame[0] = -half; v.uFrame[1] = LOW; v.uFrame[2] = 2 * half; v.uFrame[3] = HIGH - LOW;
    v.uDown[0] = -half; v.uDown[1] = DOWN; v.uDown[2] = 2 * half; v.uDown[3] = DOWN_TO - DOWN;
    v.uUsed[0] = w / W; v.uUsed[1] = h / H; v.uUsed[2] = fw / floor.w; v.uUsed[3] = fh / floor.h;
    v.uCars = picture.tex; v.uFloor = floor.tex;
    gl.viewport(0, 0, Math.round(width * ratio), Math.round(height * ratio));
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, Math.round(width * ratio), y1 - y0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    programs[1].use(v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
  }

  return {
    go, step, start, draw,
    stop() { loads++; programs = null; },                     // the graphics are gone
    // The size of a metre, CSS px, for a section this big; best: canvas px per CSS px at most.
    size(width, height, best) {
      pxm = Math.min((G.width * width) / G.length, (G.height * height) / 1.3); half = width / 2 / pxm;
      wantW = Math.ceil(width * best); wantH = Math.ceil((HIGH - LOW) * pxm * best);
    },
    // A finger or the mouse holds the car: px sideways, or null when it lets go. It gives way a little.
    pull(px) { pulling = px === null || still ? null : 0.7 * Math.tanh(px / pxm / 1.2); },
    get state() { return { current: current?.name, next: next?.name, wanted: wanted?.name, x: next ? goes() : pull.x, comes: next ? comes() : null, out, into, nod: nod.x, there: current?.there, ready: list.filter((c) => c.state === 'ready').length, count: list.length }; },
  };
}
