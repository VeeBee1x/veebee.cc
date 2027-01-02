// Loadout: my Roblox avatar as a chrome statue with my CS2 skins around it. Loading, movement, input, the text that
// belongs to them, and drawing. The shaders are in loadout-metal.js.
//
// Where everything stands is decided by css: the avatar in .figure, each skin in its own <li>. On a phone the skins are
// an ordinary row that the browser scrolls sideways; the chrome is drawn wherever that puts them.
// Lengths in CSS px from the section's top left corner, unless it says otherwise.
import { makeProgram, createPicture, caughtUp } from './gl.js';

const SPOTS = 8, PIECE = 128 * 1024;                          // bytes that go to the graphics card per frame
const within = (x) => Math.min(Math.max(x, 0), 1), soft = (a, b, x) => { const t = within((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const TURN = 2 * Math.PI;
// The digits of a StatTrak counter, 6 dots wide and 7 high, one number per row.
const DIGITS = [[30, 33, 35, 45, 49, 33, 30], [4, 12, 4, 4, 4, 4, 14], [30, 33, 1, 14, 16, 32, 63], [30, 33, 1, 14, 1, 33, 30], [4, 12, 20, 36, 63, 4, 4], [63, 32, 62, 1, 1, 33, 30], [30, 32, 62, 33, 33, 33, 30], [63, 1, 2, 4, 8, 8, 8], [30, 33, 33, 30, 33, 33, 30], [30, 33, 33, 31, 1, 1, 30]];

// L: the tuning values (main.js). ease: critically damped step. still: reduced motion.
export function createLoadout(el, skins, L, ease, still) {
  const figureEl = el.querySelector('.figure'), rowEl = el.querySelector('.skins'), outfitsEl = el.querySelector('.outfits'), dateEl = el.querySelector('.outfit-date'), sinceEl = el.querySelector('.since');
  const spring = () => ({ x: 0, v: 0 });

  // ---- the skins and their names ----
  const list = skins.slice(0, 5).map((s, i) => {
    const li = document.createElement('li'), name = document.createElement('span');
    name.textContent = s.name;
    li.append(name); rowEl.append(li);
    return { ...s, li, label: name, i, x: 0, y: 0, w: 1, h: 1, tall: 0.4, ready: false, there: 0, on: spring(), all: spring(), yaw: spring(), pitch: spring(), colours: null, relief: null, at: [0, 0, 0] };
  });
  let kills = {};                                             // by file
  const says = (s) => { s.label.textContent = s.counter && Number.isInteger(kills[s.file]) ? `${s.name} · ${kills[s.file].toLocaleString('en')} kills` : s.name; };

  // As big as fits in its place, with its name just below it, also when it comes forward.
  function fit(s) {
    s.w = Math.min(s.box[0], s.box[1] / s.tall);
    s.label.style.top = `${Math.round(s.box[1] / 2 + s.w * s.tall * 0.5 * (1 + L.forward) + 17)}px`;
  }

  // ---- loading ----
  let gl = null, loads = 0, worker = null, asks = 0, programs = null, floor = null, empty = null, counting = 0;
  const waiting = new Map(), frame = () => new Promise((r) => requestAnimationFrame(r));
  function ask(what) {
    if (!worker) {
      worker = new Worker('js-54a662b5/avatar-worker.js', { type: 'module' });
      worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); if (data.error) w?.[1](data.error); else w?.[0](data.got); };
      worker.onerror = (e) => { for (const w of waiting.values()) w[1](e); waiting.clear(); };
    }
    return new Promise((yes, no) => { waiting.set(++asks, [yes, no]); worker.postMessage({ id: asks, ...what }); });
  }
  const next = async (mine) => { await frame(); if (mine !== loads || gl.isContextLost()) throw null; };
  const url = (path) => new URL(path, document.baseURI).href;

  async function upload(type, data, mine) {
    const buffer = gl.createBuffer(), bytes = new Uint8Array(data.buffer);
    gl.bindVertexArray(null);
    gl.bindBuffer(type, buffer); gl.bufferData(type, bytes.length, gl.STATIC_DRAW);
    for (let i = 0; i < bytes.length; i += PIECE) {
      gl.bindVertexArray(null);
      gl.bindBuffer(type, buffer); gl.bufferSubData(type, i, bytes, i, Math.min(PIECE, bytes.length - i));
      await next(mine);
    }
    return buffer;
  }
  // An outfit: { points, triangles ... } on the graphics card.
  async function loadOutfit(date, mine) {
    const a = await ask({ avatar: url(`assets/avatars/${date}.avatar`) });
    if (mine !== loads) throw null;
    const points = await upload(gl.ARRAY_BUFFER, a.points, mine), triangles = await upload(gl.ELEMENT_ARRAY_BUFFER, a.triangles, mine), vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    for (const [i, n, whole, at] of [[0, 3, false, 0], [1, 1, true, 6], [2, 2, false, 8], [3, 2, false, 12]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.SHORT, !whole, 16, at); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triangles);
    gl.bindVertexArray(null);
    const pictures = gl.createTexture(), levels = Math.log2(a.size) - 2;
    const bind = () => gl.bindTexture(gl.TEXTURE_2D_ARRAY, pictures);
    bind();
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, a.size, a.size, a.pictures.length);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (let i = 0; i < a.pictures.length; i++) {
      bind();
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, a.size, a.size, 1, gl.RGBA, gl.UNSIGNED_BYTE, a.pictures[i]);
      a.pictures[i].close();
      await next(mine);
    }
    bind(); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    await next(mine);
    return { date, vao, count: a.triangles.length, pictures, uv: a.uvScale, k: a.scale / a.height, free() { gl.deleteVertexArray(vao); gl.deleteBuffer(points); gl.deleteBuffer(triangles); gl.deleteTexture(pictures); } };
  }
  function texture(bitmap) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 4, gl.RGBA8, bitmap.width, bitmap.height);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const f of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, f, gl.CLAMP_TO_EDGE);
    return t;
  }
  async function loadSkin(s, mine) {
    const [colours, relief] = await ask({ skin: url(`assets/skins/${s.file}`) });
    if (mine !== loads) throw null;
    s.colours = texture(colours); await next(mine);
    s.relief = texture(relief); await next(mine);
    s.tall = colours.height / colours.width; s.sizes = [[colours.width, colours.height], [relief.width, relief.height / 3]];
    if (s.box) fit(s);
    count(s);
    colours.close(); relief.close();
    await next(mine);
    s.ready = true;
  }

  // ---- the StatTrak counters: the number is written into the pictures, as dots ----
  const paper = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function count(s) {
    const n = kills[s.file];
    if (!s.counter || !s.colours || !Number.isInteger(n)) return;
    const [x, y, w, h, lean] = s.counter, text = String(Math.min(n, 999999)).padStart(6, '0'), first = 6 - String(n).length;
    let W, H, left, top, wide, high, cell, dot, up;
    const on = ([w_, h_]) => {                                // the picture it goes in: the relief is bigger than the colours
      W = w_; H = h_; left = Math.floor(x * W); top = Math.floor(y * H); wide = Math.ceil(w * W) + 1; high = Math.ceil(h * H + lean * w * W) + 1;
      cell = (w * W) / 6; dot = cell / 7; up = (h * H) / 7.3;
      paper.canvas.width = wide; paper.canvas.height = high;
    };
    // dots: rectangles of a dot, as parts of it, with their colour: of the number, and of the zeros before it.
    const paint = (ground, dots) => {
      paper.setTransform(1, 0, 0, 1, 0, 0);
      paper.fillStyle = ground; paper.fillRect(0, 0, wide, high);
      paper.setTransform(1, lean, 0, 1, x * W - left, y * H - top);
      for (let i = 0; i < 6; i++) DIGITS[+text[i]].forEach((bits, row) => {
        for (let k = 0; k < 6; k++) if (bits >> (5 - k) & 1) for (const [a, b, c, d, lit, dim] of dots) {
          paper.fillStyle = i < first ? dim : lit;
          paper.fillRect(i * cell + (k + 0.5 + a) * dot, (row + 0.15 + b) * up, c * dot, d * up);
        }
      });
    };
    const put = (t, down) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, left, top + down, gl.RGBA, gl.UNSIGNED_BYTE, paper.canvas); };
    on(s.sizes[0]);
    paint('#2b0c0e', [[0, 0, 0.9, 0.9, '#f5781e', '#8a3f12']]);
    put(s.colours, 0); gl.generateMipmap(gl.TEXTURE_2D);
    // The relief: each dot is a small raised square. Right and left side, top and bottom side, how open it is.
    on(s.sizes[1]);
    const grey = (v) => `rgb(${v},${v},${v})`;
    paint(grey(128), [[-0.1, 0, 0.35, 1, grey(70), grey(100)], [0.7, 0, 0.35, 1, grey(186), grey(156)]]); put(s.relief, 0);
    paint(grey(128), [[0, -0.1, 1, 0.35, grey(196), grey(160)], [0, 0.7, 1, 0.35, grey(60), grey(96)]]); put(s.relief, H);
    paint(grey(70), [[0, 0, 1, 1, grey(255), grey(130)]]); put(s.relief, 2 * H);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  async function askKills() {
    const got = await fetch(url('assets/skins/stattrak.json'), { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!got || typeof got !== 'object') return;              // the last number stays
    for (const s of list) if (Number.isInteger(got[s.file]) && got[s.file] !== kills[s.file]) { kills[s.file] = got[s.file]; says(s); if (s.ready && programs) count(s); }
  }

  // ---- outfits ----
  let outfits = [], outfit = null, change = null;             // dates, newest first; the one that is shown; { to, t, swapped } while another one comes
  let shown = 0, there = 0;                                   // which one; 0..1: out of the dark
  function writeOutfits() {
    outfitsEl.hidden = outfits.length < 2;
    dateEl.textContent = outfits.length < 2 ? '' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(outfits[shown]));
    outfitsEl.querySelector('.older').disabled = shown >= outfits.length - 1;
    outfitsEl.querySelector('.newer').disabled = shown <= 0;
  }
  let asking = false;
  async function dress(by) {
    const to = Math.min(Math.max(shown + by, 0), outfits.length - 1);
    if (to === shown || asking || change || !outfit) return;
    const mine = loads, before = shown;
    asking = true; shown = to; writeOutfits();
    try { change = { to: await loadOutfit(outfits[to], mine), t: 0, swapped: false }; }
    catch { if (mine === loads) { shown = before; writeOutfits(); } }     // it can't be loaded: the old one stays
    asking = false;
  }
  outfitsEl.querySelector('.older').addEventListener('click', () => dress(1));
  outfitsEl.querySelector('.newer').addEventListener('click', () => dress(-1));

  // started: the programs, compiled. Everything it needs is made here, a little per frame, long after the page shows.
  async function start(gl_, started) {
    const mine = ++loads, made = [];
    gl = gl_; programs = null; floor = outfit = change = null; asking = false; wantFloor = '';
    for (const s of list) { s.ready = false; s.colours = s.relief = null; }
    try {
      for (const e of started) { made.push(makeProgram(gl, e)); await caughtUp(gl); if (mine !== loads) return; }
      empty = gl.createVertexArray();
      programs = { skin: made[0], figure: made[1], floor: made[2] };
      const about = await fetch(url('assets/avatars/list.json'), { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (mine !== loads) return;
      outfits = (about?.outfits ?? []).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d));
      shown = Math.min(shown, Math.max(outfits.length - 1, 0));
      if (Number.isInteger(about?.since)) sinceEl.textContent = `On Roblox since ${about.since}`;
      if (outfits.length) outfit = await loadOutfit(outfits[shown], mine).catch((e) => { if (e === null) throw null; return null; });
      writeOutfits();
      await askKills();
      for (const s of list) await loadSkin(s, mine).catch((e) => { if (e === null) throw null; s.li.hidden = true; });
      clearInterval(counting); counting = setInterval(() => { if (!document.hidden) askKills(); }, L.recount * 60000);
    } catch (e) { if (e) throw e; }
  }

  // ---- movement ----
  let playing = { roblox: false, cs2: false }, asked = null;   // what runs right now; the link that is pointed at
  let time = 0, width = 1, height = 1, row = false, F = { x: 0, ground: 0, size: 1, w: 1 };
  const yaw = spring(), fill = spring(), lampX = spring(), lampY = spring(), squash = { x: 0, v: 0 };
  let spun = 0, spinning = 0, quiet = 9, held = null, jump = -1, lamp = 0;   // turned by hand, radians, and how fast; seconds since; a jump: seconds, -1 = none
  const spots = Array.from({ length: SPOTS }, () => ({ x: 0, y: 0, k: 0 })); let newest = 0;
  const band = { t: 0, wait: 1.5, k: 0 };
  let pointed = null, tapped = null, scrolled = 0;

  // mouse: [x, y] in the section, or null.
  function step(dt, mouse) {
    time += dt;
    // Colour stays where the mouse was and fades. The newest spot follows it; one is left behind every so often.
    const reach = L.reach * Math.min(width, 1.4 * height);
    const gone = Math.exp(-dt / L.fades);
    for (const s of spots) s.k = Math.max(s.k * gone - 0.02 * dt, 0);
    if (mouse) {
      let s = spots[newest];
      const old = spots[(newest + 1) % SPOTS];
      if (s.k > 0.02 && old.k < 0.15 && Math.hypot(mouse[0] - s.x, mouse[1] - s.y) > 0.4 * reach) { newest = (newest + 1) % SPOTS; s = old; s.k = 0; }
      if (s.k < 0.02) { s.x = mouse[0]; s.y = mouse[1]; }
      const follow = 1 - Math.exp(-dt * 18);
      s.x += (mouse[0] - s.x) * follow; s.y += (mouse[1] - s.y) * follow;
      s.k += (1 - s.k) * (1 - Math.exp(-dt * 9));
      band.wait = L.band[1] * 0.5;
    }
    lamp += ((mouse ? 1 : 0) - lamp) * (1 - Math.exp(-dt * 3));
    if (mouse) { ease(lampX, mouse[0], 9, dt); ease(lampY, mouse[1], 9, dt); }
    // Nobody points at anything: a slow band of colour goes by.
    if (band.t > 0) { band.t += dt / L.band[0]; if (band.t >= 1 || mouse) { band.wait = L.band[1]; if (band.t >= 1) band.t = 0; } }
    else if (!mouse && (band.wait -= dt) < 0) band.t = 1e-6;
    band.k += ((mouse || !band.t ? 0 : 1) - band.k) * (1 - Math.exp(-dt * 4));
    if (mouse && band.k < 0.01) band.t = 0;

    // The avatar.
    const mx = mouse ? within(mouse[0] / width) * 2 - 1 : 0;
    ease(yaw, still ? 0 : mx * L.turn * Math.PI / 180, 3.5, dt);
    if (held === null) {
      spun += spinning * dt; spinning *= Math.exp(-dt / L.coast); quiet += dt;
      if (quiet > 2.5 && Math.abs(spinning) < 0.3) spun += (Math.round(spun / TURN) * TURN - spun) * (1 - Math.exp(-dt * 1.4));   // faces forward again
    }
    if (change) moveChange(dt);
    ease(fill, !change && (playing.roblox || asked === 'roblox') ? L.fill[1] : L.fill[0], 2.2, dt);
    if (outfit) there = Math.min(there + dt / 0.8, 1);
    if (jump >= 0) { const before = jump; jump += dt; if (before < L.jump.crouch + L.jump.time && jump >= L.jump.crouch + L.jump.time) squash.v = -L.jump.land; if (jump > L.jump.crouch + L.jump.time + 0.9) jump = -1; }
    const goal = jump >= 0 && jump < L.jump.crouch ? -0.07 : 0;
    for (let i = 0; i < 4; i++) { squash.v += ((goal - squash.x) * 420 - squash.v * 26) * dt / 4; squash.x += squash.v * dt / 4; }

    // The skins: which one is pointed at, and how each of them stands.
    scrolled = row ? rowEl.scrollLeft : 0;
    const was = pointed;
    pointed = mouse && !row ? list.find((s) => s.ready && Math.abs(mouse[0] - s.at[0]) < 0.52 * s.w && Math.abs(mouse[1] - s.at[1]) < 0.5 * s.w * s.tall + 14) ?? null : null;
    let middle = null;
    if (row) for (const s of list) if (s.ready && (!middle || Math.abs(s.x - scrolled - width / 2) < Math.abs(middle.x - scrolled - width / 2))) middle = s;
    if (was !== pointed) el.classList.toggle('pointing', !!pointed);
    for (const s of list) {
      const on = s === pointed || (row && s === tapped), named = on || s === middle;
      if (s.named !== named) { s.named = named; s.li.classList.toggle('named', named); }
      ease(s.on, on ? 1 : 0, 7, dt);
      ease(s.all, on || playing.cs2 || asked === 'steam' ? 1 : 0, on ? 7 : 3, dt);
      if (s.ready) s.there = Math.min(s.there + dt / 0.8, 1);
      const far = L.depths[s.i], slow = still ? 0 : 1, float = L.float * height * slow;
      s.at[0] = s.x - scrolled + (row ? 0 : -mx * far * L.follow * width * slow) + 0.5 * float * Math.sin(time * 0.31 + s.i * 1.9);
      s.at[1] = s.y + float * Math.sin(time * (0.5 + 0.07 * s.i) + s.i * 2.3);
      const dx = mouse ? (mouse[0] - s.at[0]) / width : 0, dy = mouse ? (mouse[1] - s.at[1]) / height : 0;
      ease(s.yaw, still ? 0 : Math.max(-0.42, Math.min(0.42, dx * 0.75)) + 0.10 * Math.sin(time * 0.37 + s.i), 4, dt);
      ease(s.pitch, still ? 0 : Math.max(-0.28, Math.min(0.28, dy * 0.5)) + 0.05 * Math.sin(time * 0.43 + 2 * s.i), 4, dt);
      s.at[2] = (1 + far * 0.12) * (1 + L.forward * s.on.x);
    }
  }
  // Another outfit: back to chrome, once around, and halfway it is the other one.
  function moveChange(dt) {
    if (fill.x > L.fill[0] + 0.1 && !still) return;
    change.t = Math.min(change.t + dt / (still ? 0.4 : L.change), 1);
    if (!change.swapped && change.t >= 0.5) { outfit.free(); outfit = change.to; change.swapped = true; }
    if (change.t === 1) change = null;
  }
  const around = () => (change && !still ? soft(0, 1, change.t) * TURN : 0);

  // ---- drawing ----
  let wantFloor = '';
  const v = {
    uPlace: new Float32Array(4), uTurned: new Float32Array(2), uTall: 1, uColours: null, uRelief: null, uAll: 0, uThere: 1, uGold: new Float32Array(L.gold), uBright: 1, uDrift: 0,
    uSpots: new Float32Array(SPOTS * 3), uReach: new Float32Array(2), uBand: new Float32Array(2), uLamp: new Float32Array(2), uLampOn: 0,
    uTurn: new Float32Array(3), uShape: new Float32Array(3), uUv: 1, uPictures: null, uFill: 0, uMirrored: 0, uRect: new Float32Array(4), uPicture: null,
  };
  function drawFigure(up) {
    const a = yaw.x + spun + around() + turning(), hop = jumping();
    v.uTurn[0] = Math.cos(a); v.uTurn[1] = Math.sin(a); v.uTurn[2] = up;
    const breath = still ? 0 : L.breath * Math.sin(time * TURN / 4.6), high = 1 + squash.x + breath;
    v.uShape[0] = outfit.k * (1 - 0.5 * squash.x); v.uShape[1] = outfit.k * high; v.uShape[2] = hop;
    v.uPictures = outfit.pictures; v.uUv = outfit.uv; v.uFill = fill.x; v.uMirrored = up < 0 ? 1 : 0;
    gl.bindVertexArray(outfit.vao);
    programs.figure.use(v);
    gl.drawElements(gl.TRIANGLES, outfit.count, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }
  const air = () => within((jump - L.jump.crouch) / L.jump.time), jumping = () => (jump < 0 ? 0 : 4 * L.jump.high * air() * (1 - air())), turning = () => (jump < 0 ? 0 : TURN * soft(0, 1, air()));
  function makeFloor(w, h) {
    floor?.free();
    const p = floor = createPicture(gl, w, h, false), depth = gl.createRenderbuffer(), free = p.free;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    p.free = () => { free(); gl.deleteRenderbuffer(depth); };
  }

  // top: where the section starts on the canvas, CSS px. ratio: canvas px per CSS px. seen: how far it has come in.
  function draw({ top, viewWidth, viewHeight, ratio, seen, bright }) {
    if (!programs) return;
    const lit = soft(L.on[0], L.on[1], seen), px = (n) => n * ratio, W = Math.round(viewWidth * ratio), H = Math.round(viewHeight * ratio);
    if (lit === 0) return;
    v.uBright = bright; v.uDrift = still ? 0 : 0.05 * Math.sin(time / 2.6); v.uLampOn = lamp;
    for (let i = 0; i < SPOTS; i++) { const s = spots[i]; v.uSpots[3 * i] = px(s.x); v.uSpots[3 * i + 1] = px(viewHeight - top - s.y); v.uSpots[3 * i + 2] = soft(0, 1, s.k); }
    v.uReach[0] = px(L.reach * Math.min(width, 1.4 * height)); v.uReach[1] = px(L.wide * Math.max(width, 0.5 * height));
    v.uBand[0] = px(-0.4 * width + band.t * 2.2 * width + 0.35 * (viewHeight - top - height)); v.uBand[1] = still ? 0 : band.k;

    if (outfit) {
      const s = F.size, there_ = there * there * (3 - 2 * there) * lit * (still && change ? Math.abs(2 * change.t - 1) : 1);
      v.uThere = there_;
      v.uLamp[0] = (lampX.x - F.x) / s; v.uLamp[1] = (F.ground - lampY.x) / s - 0.5;
      // The reflection: a small picture of the part just below the ground.
      const down = 0.4, wide = F.w, fw = Math.ceil(px(wide) / 2), fh = Math.ceil(px(down * s) / 2), want = `${Math.ceil(fw / 16)} ${Math.ceil(fh / 16)}`;
      if (want !== wantFloor) { wantFloor = want; makeFloor(fw, fh); }
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, floor.fbo); gl.viewport(0, 0, floor.w, floor.h);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      v.uPlace[0] = 0; v.uPlace[1] = 1; v.uPlace[2] = (2 * s) / wide; v.uPlace[3] = 2 / down;
      drawFigure(-1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      const ground = 1 - (2 * (top + F.ground)) / viewHeight, x = (2 * F.x) / viewWidth - 1;
      v.uRect[0] = x - wide / viewWidth; v.uRect[1] = ground - (2 * down * s) / viewHeight; v.uRect[2] = x + wide / viewWidth; v.uRect[3] = ground;
      v.uPicture = floor.tex;
      gl.bindVertexArray(empty); programs.floor.use(v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
      v.uPlace[0] = x; v.uPlace[1] = ground; v.uPlace[2] = (2 * s) / viewWidth; v.uPlace[3] = (2 * s) / viewHeight;
      drawFigure(1);
      gl.disable(gl.DEPTH_TEST);
    }

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(empty);
    for (const s of list) {
      if (!s.ready || s.at[0] + s.w < 0 || s.at[0] - s.w > width) continue;
      const half = (s.w * s.at[2]) / 2;
      v.uPlace[0] = (2 * s.at[0]) / viewWidth - 1; v.uPlace[1] = 1 - (2 * (top + s.at[1])) / viewHeight; v.uPlace[2] = (2 * half) / viewWidth; v.uPlace[3] = (2 * half) / viewHeight;
      v.uTurned[0] = s.yaw.x; v.uTurned[1] = s.pitch.x; v.uTall = s.tall; v.uColours = s.colours; v.uRelief = s.relief;
      v.uAll = within(s.all.x); v.uThere = s.there * s.there * (3 - 2 * s.there) * lit * (row ? 1 : 0.86 + 0.14 * (L.depths[s.i] + 1) / 2 + 0.14 * s.on.x);
      v.uLamp[0] = (lampX.x - s.at[0]) / half; v.uLamp[1] = (s.at[1] - lampY.x) / half;
      programs.skin.use(v);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }

  // ---- input: turning the avatar, the jump, tapping a skin, the links ----
  let grip = null;                                            // { id, x, last, at, moved }
  figureEl.addEventListener('pointerdown', (e) => {
    if (e.button || !e.isPrimary) return;
    grip = { id: e.pointerId, x: e.clientX, last: e.clientX, at: e.timeStamp, moved: false };
    figureEl.setPointerCapture(e.pointerId);
  });
  figureEl.addEventListener('pointermove', (e) => {
    if (grip?.id !== e.pointerId) return;
    if (!grip.moved && Math.abs(e.clientX - grip.x) < 6) return;
    if (!grip.moved) { grip.moved = true; grip.last = e.clientX; held = 1; spinning = 0; }
    const by = (e.clientX - grip.last) * L.drag, dt = Math.max((e.timeStamp - grip.at) / 1000, 1 / 500);
    spun += by; spinning += (by / dt - spinning) * 0.35;
    grip.last = e.clientX; grip.at = e.timeStamp;
  });
  const letGo = (e) => {
    if (grip?.id !== e.pointerId) return;
    if (grip.moved) { held = null; quiet = 0; if (still || e.timeStamp - grip.at > 80) spinning = 0; spinning = Math.max(-14, Math.min(14, spinning)); }
    else if (e.type === 'pointerup' && jump < 0 && !still && !change && outfit) jump = 0;
    grip = null;
  };
  figureEl.addEventListener('pointerup', letGo);
  figureEl.addEventListener('pointercancel', letGo);
  figureEl.addEventListener('mousedown', (e) => e.preventDefault());   // no text gets selected
  rowEl.addEventListener('click', (e) => { const s = list.find((k) => k.li.contains(e.target)); tapped = s && s !== tapped ? s : null; });
  for (const [link, what] of [['.to-roblox', 'roblox'], ['.to-steam', 'steam']]) {
    const a = el.querySelector(link), off = () => { if (asked === what && !a.matches(':hover, :focus-visible')) asked = null; };
    a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') asked = what; });
    a.addEventListener('focus', () => { if (a.matches(':focus-visible')) asked = what; });
    a.addEventListener('pointerleave', off); a.addEventListener('blur', off);
  }

  return {
    start, step, draw,
    stop() { loads++; programs = null; floor = outfit = change = null; clearInterval(counting); },   // the graphics are gone
    // Where css has put everything.
    size() {
      width = el.offsetWidth; height = el.offsetHeight;
      const fw = figureEl.offsetWidth, fh = figureEl.offsetHeight, left = figureEl.offsetLeft;
      F.size = Math.min(fh / (1 + L.jump.high * 0.7), fw / 0.8); F.x = left + fw / 2; F.ground = figureEl.offsetTop + fh; F.w = Math.min(1.5 * F.size, width);
      row = getComputedStyle(rowEl).display === 'flex';
      for (const s of list) {
        const w = s.li.offsetWidth, h = s.li.offsetHeight;
        s.x = rowEl.offsetLeft + s.li.offsetLeft + w / 2; s.y = rowEl.offsetTop + s.li.offsetTop + h / 2;
        s.box = [w, h]; fit(s);
      }
    },
    // The names of what runs on my computer, from Lanyard.
    playing(names) { playing = { roblox: names.some((n) => /^roblox$/i.test(n)), cs2: names.some((n) => /^counter-strike 2$/i.test(n)) }; },
    get state() { return { outfit: outfit?.date, outfits, shown, changing: !!change, spun, spinning, jump, fill: fill.x, squash: squash.x, kills, pointed: pointed?.file, ready: list.filter((s) => s.ready).length, playing, row, spots: spots.map((s) => +s.k.toFixed(2)), band: band.t }; },
    list,
  };
}
