// The opening: the chrome logo in the dark, lit from within. Lights drift around it
// and light flows along its edges; the mouse takes the main light, which splits
// into colours when it moves and gathers when it rests on the metal. A click
// nudges the logo; enough of them in a row set off the easter egg. Below it, the
// VeeRes section with its chrome monitor frame, VeeTrace with its liquid balls
// (trace.js), the garage with its cars (garage.js), Aim (aim.js), and
// contact with the logo again, in two parts that slide together. Boot, layout, input, motion, loop.
//
// Scrolling: every chrome object belongs to an element in the page. Each frame the
// scroll is updated first, then everything gets its place from it, then all is drawn.
// The frame loop creates no lists or objects (cleaning those up makes a page stutter).
//
// Test hooks: ?capture  frames only advance when window.__vee.frame(ms) is called

import { startProgram, compiled, caughtUp, makeProgram, makeModel, createPicture } from './gl.js';
import { METAL_VERT, METAL_FRAG, LETTERS_VERT, LETTERS_FRAG, BALL_VERT, BALL_FRAG, loadLogo, frameModel } from './metal.js';
import { SCREEN_VERT, COPY, findFrag, liquidFrag, shapeFrag, lightFrag } from './liquid.js';
import { Quality } from './quality.js';
import { placeLetters } from './lettering.js';
import { ATLAS, TEXTS } from './letters.js';
import { layout, HALF_H } from './layout.js';
import { sdLogo, sdTop, sdChev } from './logo.js';
import { RESOLUTIONS, PLACE_WIDTH, ring } from './frame.js';
import { createTrace } from './trace.js';
import { scroll, placeOf, contactWords } from './page.js';
import { createAim, ballModel } from './aim.js';
import { createGarage } from './garage.js';
import { CAR_VERT, CAR_FRAG, ROOM_FRAG } from './car-metal.js';
import { createTiles, TILES_VERT, TILES_FRAG } from './tiles.js';
import { createLoadout } from './loadout.js';
import { SKIN_VERT, SKIN_FRAG, FIGURE_VERT, FIGURE_FRAG, FLOOR_VERT, FLOOR_FRAG } from './loadout-metal.js';
import { ME } from './me.js';
import Lenis from './lib/lenis.mjs';

// =============================================================================
// TUNING. World units: the screen is 3.6 high. Brightness: 1 = full white.
// =============================================================================

// The main knobs (1 = as designed; 0.5 = half, 2 = double).
const IDLE_SPEED = 1;       // how fast the lights drift, flow and the logo turns while idle
const BRIGHTNESS = 1;       // everything: faces, edges, letters, reflections
const RAINBOW_STRENGTH = 1; // how wide the colours split
const RAINBOW_SPEED = 1.5;  // mouse speed where they start, world units/s (a normal move is about 2.6)
const LIGHT_PULL = 1;       // how strongly the flowing light is drawn to the mouse
const CLICK_STREAKS = 1;    // rainbow streaks from clicking and during the big spin (0 = none)

// Scrolling.
const SCROLL_SETTLE = 0.5;  // seconds the mouse wheel takes to glide out: lower = more direct
const NAV_SCROLL = 1.2;     // seconds a click in the navbar takes
const SCROLL_TILT = 14;     // degrees an object is tilted half a screen away from the middle
const SCROLL_LIGHT = 1;     // how fast reflections run along the edges with the scroll (1 = as fast as the page)
const SCROLL_RAINBOW = 0.5; // colours from fast scrolling (1 = as much as from a fast mouse)
const SCROLL_RAINBOW_SPEED = 5; // scroll speed where they start, world units/s (a screen is 3.6)

// Colour of the light, per section.
const LIGHT_COLOR = { opening: [1, 1, 1], aim: [1, 0.45, 0.1], veeres: [0.5, 0.75, 1], veetrace: [0.2, 1, 0.4], contact: [1, 0.1, 0.12] };

// Aim. Lengths in world units, seconds.
const AIM = {
  seconds: 15,              // of a round, after 3-2-1
  targets: 3,               // balls up at the same time
  size: [0.044, 30, 64],    // their radius: part of the height of the screen, but between these CSS px
  apart: 3,                 // between the middles of two balls, at least, in radiuses
  edge: 0.12,               // room left along the sides and the bottom,
  head: 0.26,               // and at the top for the numbers, part of the height of the screen
  drops: 9, burst: 2.6, dropTime: 0.5,          // a hit: drops, their speed, how long they last
  float: 0.035,             // how far the calm balls float about
  strip: 0.1, soft: 0.14,   // like LIGHT.width and DRIFT.width
  lights: 1.5, fill: 0.3,   // like in TRACE
};

// The VeeRes frame.
const HOLD_TIME = 2.5;      // seconds on each resolution
const STRETCH_SPEED = 9;    // how fast it stretches to the next, 1/s: lower = heavier
const FRAME = {
  width: 2.64,              // of 1920 pixels, world units (the logo is 1.8 wide)
  bezel: 0.19,              // its width, always the same
  corner: 0.24,             // outer radius
  depth: 0.085,             // half thickness
  detail: 0.72,             // size of the rim and the light on it, compared to the logo
  rim: 0.02,                // like RIM
  fill: 0.42,               // like FILL: narrow metal catches less of it
  settle: 0.72,             // 1 = stops dead, lower = swings past further before it settles
  turn: 20,                 // degrees, like TURN.max, but it faces the mouse (the logo leans away)
  text: 0.4,                // font size, world units
  textWidth: 0.8,           // of the space inside
  flow: 1.8,                // the flowing light: longer and faster than on the logo
  startsAt: 0.4,            // how far it has come in (0..1) before it starts changing
  peek: [0.9, 0.55],        // while it only just comes in: how blue, how bright
};

// The easter egg: keep clicking the logo and it goes off.
const SECRET_CLICKS = 17;     // the click that sets it off
const BUILDUP_STARTS_AT = 6;  // the first click that does a little more than the ones before
const RESET_AFTER = 3;        // seconds without a click before it calms down and the count starts over
const BIG_SPIN_TURNS = 3;     // full turns

// The VeeTrace balls. Lengths in world units, seconds at speed 1.
const TRACE = {
  sites: 12,                // small balls (at most 16)
  hits: 5,                  // how many of them are connected
  minimum: 4,               // never fewer than this, also while they change (keep it below hits)
  change: [3, 4],           // seconds between changes: one lets go, another is found
  armThickness: 1,          // of the arms (1 = as designed)
  liquid: 0.3,              // how far balls and arms melt together: higher = thicker necks
  speed: 1,                 // of the arms and the typing
  push: 0.22,               // how far the mouse pushes sites away
  weight: 0.14,             // seconds it lags behind while dragged: higher = heavier
  coast: 0.8,               // how fast it slows down after letting go, 1/s
  ripple: 0.045, shove: 0.12,   // a click: height of the ripple, how far sites close by are pushed
  clicks: 17,               // the click that sets off its easter egg
  eggTime: 6,               // seconds the black creature stays
  goo: {                    // and what it is made of (tentacles.js):
    branches: 3,            // how many of the 14 tentacles split off from another
    long: [1.25, 1.75], root: [0.1, 0.16], tip: 0.024,  // shortest and longest, thickness at the root, drop at the tip
    reach: 1.72,            // nothing gets further from the middle
    curl: 1, whip: 1, toMouse: 1, fling: 1,             // 1 = as designed: bends, speed of a whip, pull of the mouse, of turning it
    drop: [0.03, 0.055],    // smallest and largest drop that tears off
    grow: 0.08,             // how much bigger the body gets
  },
  buildFrom: BUILDUP_STARTS_AT, resetAfter: RESET_AFTER,   // the same as on the logo
  spin: 5,                  // degrees per second the whole thing turns
  turn: 16,                 // degrees toward the mouse, like TURN.max
  ball: 0.56,               // radius of the big ball
  small: [0.1, 0.23],       // smallest and largest site
  near: 1.05, far: 1.42,    // how far the sites are from the middle
  float: 0.05,              // how far they float about
  wobble: 0.016,            // how much the big ball's surface moves,
  churn: 0.7,               // and how fast
  arm: { base: 0.13, thin: 0.026, drop: 0.055, bend: 0.09 },   // radius at the ball, in the middle, of the drop at the tip; sideways bend
  missGap: 0.09,            // how close a miss gets
  rest: 0.9, typing: 1.1, spread: 1.25,   // seconds: loose, typing the name, between the first and last arm
  flow: 1.9,                // how fast the green runs along an arm
  camera: 5.5,              // distance: closer = more difference between near and far
  fill: 0.1, lights: 1.5,   // like FILL; how far apart the lights hang: lower = bigger reflections
  strip: 0.11, soft: 0.15,  // like LIGHT.width and DRIFT.width
  softBright: 0.4,          // like DRIFT.bright
  startsAt: 0.55,           // how far it has come in (0..1) before it starts searching
};

// The garage. Metres, seconds. The cars themselves are in me.js.
const GARAGE = {
  color: [0.66, 0.38, 1],   // of its light: purple
  bright: 1.75,             // purple looks darker than other colours
  width: 0.88, height: 0.42,          // the car: part of the screen's width it may fill, and of its height
  length: 4.75,             // a car this long fills that width; longer ones are drawn smaller
  ground: [0.67, 0.5],      // where the floor is, part of the section's height: wide screens, tall ones
  eye: [1.15, 14],          // the camera: height, distance (far away = a long lens)
  on: [[0.25, 0.55], [0.45, 0.78], [0.68, 0.97]],   // when the strips turn on, behind, above, low: 0 = the section is just below the screen, 1 = in the middle
  bars: [1.63, 2.1, 0.66, 2.9],       // the strips that are in view: height and half length, above and behind
  time: 1.2,                // seconds from one car to the next
  nod: 0.0021, spring: 13,  // how far the nose dips for its braking, how stiff the springs are
  turn: 6,                  // degrees toward the mouse
  light: 2.7,               // how far to the sides the mouse takes the light
  sweep: 3.4, pause: [5, 9],          // the slow light: seconds it takes, seconds between two
  swipe: 45,                // px sideways that change the car
};

// Loadout. Seconds, and parts of the avatar's height or of the section.
const LOADOUT = {
  gold: [1, 0.74, 0.38],    // colour of the light
  bright: 1,
  on: [0.35, 0.8],          // when its light comes on: 0 = the section is just below the screen, 1 = in the middle
  reach: 0.15, fades: 1.1,  // the colour around the mouse: how far, and how slowly it turns back into chrome
  band: [6, 5], wide: 0.13, // without a mouse or finger a slow band of colour: seconds it takes, between two; its width
  fill: [-0.1, 1.15],       // up to what height the avatar is in colour: chrome, and while I'm in Roblox
  turn: 16,                 // degrees toward the mouse
  drag: 0.0095, coast: 0.9, // radians per px of a drag; how long it keeps turning
  breath: 0.0035,
  jump: { crouch: 0.13, time: 0.62, high: 0.2, land: 1.6 },   // before it leaves the ground, in the air, how high, how hard it lands
  change: 1.1,              // to another outfit
  depths: [0.5, -0.2, -0.7, 0.3, 0.9],   // the skins, in the order of me.js: -1 = far, 1 = near
  float: 0.009, follow: 0.012,           // how far they float, and move away from the mouse
  forward: 0.13,            // how much bigger the one that is pointed at gets
  recount: 10,              // minutes between two looks at the StatTrak numbers
};

// The field of tiles in "Now". Lengths in tiles; heights on screen from -1 (bottom of the section) to 1.
const TILES = {
  horizon: [0.15, 0.3], year: -0.5,   // where the horizon would be (the second: a phone), and the middle of the GitHub year
  weeks: [26, 58], least: 15,   // weeks that fit across the screen there: fewest, most, and px for a tile at least (a phone shows the last part of the year)
  zoom: 1.2,                    // higher = flatter
  rows: 56,                     // into the dark
  half: 0.45,                   // half a tile: 0.5 = no gaps
  stands: 2.6,                  // how high a day with 8 or more commits stands; one commit is a little over half
  wave: [0.34, 0.6], speed: [0.42, 0.85],   // the waves without and with music: height, speed
  lean: 1.5,                    // how much the waves turn the tiles
  bright: 1, white: [0.8, 0.9, 1], fade: 2,   // the light: strength, its colour without music, seconds to another colour
};

// The V of the contact section: the logo, in two parts that slide together over the last
// bit of scrolling. Pairs are [rounded top part, chevron], while furthest apart.
const V = {
  startsAt: 0.8,            // where its middle is on screen when they start (0 = top, 1 = bottom)
  up: [0.42, -0.26],       // how far off their place, world units (the logo is 2.2 high)
  yaw: [-26, 30],           // turned away from each other, degrees: sideways,
  pitch: [-16, 14],         // up and down,
  roll: [5, -7],            // and leaning
  lock: { laps: 0.5, time: 0.7, rainbow: 0 },   // the streak when they lock: how far round the edges, seconds, colours
  streakLength: 1.5, streakBright: 1.5,         // logo units; like FLOW.bright
  toWord: 5, wordHeight: -0.7,                  // a word under it is pointed at: how quickly the light goes above it (1/s), how high (0 = the middle)
};

// The main light: a bright strip in front of the logo, two thinner beside it.
const LIGHT = {
  width: 0.09,              // half width of the main strip
  length: 1.5,              // half length
  distance: 2,              // how far in front of the logo the lights hang
  angle: 0.3,               // lean, radians
  extraSpacing: 0.55,       // the two thinner strips: distance from the main one
  extraBright: 0.6,
  toMouse: 9,               // how quickly it glides to the mouse, 1/s
  toDrift: 1.5,             // how quickly it glides back into its drift, 1/s
  rest: 2,                  // seconds of still mouse, away from the logo, before it does
  gatherAfter: 0.4,         // seconds of still mouse on the logo before light starts to gather
  gather: 1,                // how fast it gathers, 1/s
  letGo: 3,                 // how fast it lets go, 1/s
};
// The two soft strips that always drift.
const DRIFT = { width: 0.1, length: 1.3, bright: 0.75 };

// Dim light that shows the shape.
const FILL = 0.24;          // large soft light on the faces
const EDGE = {
  studio: 0.55,             // edge reflections of the studio, where brightest
  near: 0.9,                // extra near a light
  radius: 0.8,              // how far that reaches
};
const LETTERS = {
  dim: 0.1,                 // always
  drift: 0.1,               // added where a drifting light passes
  idle: 0.12,               // added under the main light while it drifts (kept darker than the logo)
  bright: 0.75,             // added under the main light when the mouse has it
  radius: 0.75,             // soft falloff
};

// The shine: a tilted band of light that passes over the letters, behind the logo.
const SHINE = {
  bright: 0.72,             // in its middle (the logo's reflections are 1)
  width: 1,                 // in letters
  time: 2.5,                // seconds one pass takes: lower = faster
  pause: [4, 7],            // seconds between passes, random in this range
  tilt: -20,                // degrees: negative leans right like a slash, positive leans left
};

// Light flowing along the edges, three pieces per part.
const FLOW = {
  speed: 0.22,              // logo units per second while idle
  length: 0.34,             // logo units (each piece a little different)
  bright: 0.85,
  race: 9,                  // extra speed in the big spin (and, scaled down, on a click)
};

// The logo turning toward the mouse. Eases in, never wobbles.
const TURN = {
  max: 30,                  // degrees, mouse at the screen edge
  speed: 3.2,               // 1/s: lower = heavier
  idle: 6,                  // degrees of slow turning while idle
};

// Colour split.
const SPLIT = {
  max: 0.15,                // widest, world units
  full: 5,                  // speed above RAINBOW_SPEED that gets most of the way there
  fade: 0.6,                // seconds to fade out
  spin: 0.08,               // during the big spin
  hint: 0.007,              // always, on the idle reflections
};

const OPENING = { time: 1.8, angle: -0.35 };   // seconds the first streak of light takes, its direction

// CLICK on the logo. Pairs are [every click before the build-up, the last one
// before it goes off].
const CLICK = {
  push: [3, 8.5],           // degrees the clicked side is pushed back
  sink: [0.012, 0.03],      // how much smaller the logo gets, as if pressed away
  weight: 6,                // 1/s: lower = heavier, slower push
  streak: [0.4, 1],         // the light streak along the edges
  streakFade: 3.5,          // how fast it dies down, 1/s
  idleFaster: 4,            // extra speed of the idle lights at full build-up
  tremble: 0.9,             // degrees of trembling at full build-up
  trembleFrom: 0.65,        // where in the build-up (0..1) it starts to show
  calm: 1.6,                // how fast everything calms down after RESET_AFTER, 1/s
};
// What happens on click SECRET_CLICKS.
const BIG = {
  hush: 0.3,                // seconds of still and dark first
  dark: 0.04,               // light left during it
  flash: 0.85,              // brightness of the flash
  flashTime: 0.3,           // seconds it fades over (one per big spin, so never two within 0.5 s)
  speed: 2.5,               // how fast the spin plays out, 1/s: lower = longer, heavier slowdown
  whip: 0.9,                // how suddenly it starts (above 1 it would overshoot)
};

// Metal.
const HEIGHT = 0.16;        // half thickness, logo units
const RIM = 0.025;          // width of the rounded rim, logo units (its shape and the bevel: tools/mesh.mjs)

// Speed.
const LIQUID_STEPS = 120;   // most steps per pixel to find the liquid's surface (few need more than 10)
const BLACK_STEPS = 48;      // the same for the black creature, where every step is a lot more work
const BLACK_SCALE = 0.85;   // resolution of the black creature, compared to the green: it has far more to work out
const MAX_CRASHES = 3;      // this many graphics crashes within a minute: the page stays still
// =============================================================================

const capture = new URLSearchParams(location.search).has('capture');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(pointer: coarse)').matches;

const glCanvas = document.getElementById('gl');
const openEl = document.getElementById('open'), aimEl = document.getElementById('aim'), frameEl = document.getElementById('frame'), traceEl = document.getElementById('trace'), markEl = document.getElementById('mark'), garageEl = document.getElementById('garage'), bayEl = document.getElementById('bay'), nowEl = document.getElementById('now'), loadoutEl = document.getElementById('loadout');
const readLayout = () => layout(openEl.offsetWidth, openEl.offsetHeight);

let lay = readLayout();
const page = document.documentElement.classList;           // live: the chrome is there; still: it won't be, or not now
const stayStill = () => { page.remove('live'); page.add('still'); };
// Everything that has to be loaded. The letters as a bitmap: decoded before they are needed.
const files = Promise.all([
  loadLogo('assets/logo.bin'),
  fetch('assets/letters.webp').then((r) => r.blob()).then((b) => createImageBitmap(b, { premultiplyAlpha: 'premultiply' })),
]);
// The first graphics context of a page holds it up while the driver starts. A worker makes
// one first, so that happens there; the page's own is quick after that.
const starter = new Worker('js-c1764d73/starter.js');
await new Promise((r) => { starter.onmessage = starter.onerror = r; });
// The sentence in "Now" and everything it asks other sites: only once the page is there. tiles: not without graphics.
function showNow(tiles, loadout) {
  const link = document.querySelector('#nav [href="#now"]');
  import('./now.js').then(({ startNow }) => startNow({
    light(colour, music) {
      tiles?.setLight(colour, music);
      // The same colour for the name in the navbar, with enough white to read it.
      if (!colour) { link.style.removeProperty('--now'); return; }
      const [r, g, b] = colour, seen = 0.21 * r ** 2.2 + 0.72 * g ** 2.2 + 0.07 * b ** 2.2, white = Math.max(0.5 - seen, 0.1);
      link.style.setProperty('--now', `rgb(${colour.map((v) => Math.round(255 * (v + (1 - v) * white))).join()})`);
    },
    days: (list) => tiles?.setDays(list),
    playing: (names) => loadout?.playing(names),
  }));
}
const gl = glCanvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
starter.terminate();
if (!gl) {                                                // nothing to aim at
  stayStill();
  showNow();
  for (const e of [aimEl, garageEl, loadoutEl]) { e.hidden = true; document.querySelector(`#nav [href="#${e.id}"]`).parentNode.remove(); }
}
else start(gl).catch((e) => { stayStill(); throw e; });

async function start(gl) {
  const quality = new Quality(Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2));
  if (capture) quality.liquid = 1;
  const viewW = () => (lay.w / lay.h) * HALF_H;              // half screen width, world units
  const lenis = reducedMotion ? null : new Lenis({ autoRaf: false, lerp: 4.6 / 60 / SCROLL_SETTLE });   // 1% is left after SCROLL_SETTLE
  if (lenis) scroll.to = (y) => lenis.scrollTo(y, { duration: NAV_SCROLL, easing: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3) });

  const tilesOn = ME.now?.tiles !== false;

  // ---- programs: all of them start compiling right away, side by side ---------
  let started, startedAt, setUps = 0;                         // setUps: a crash starts everything over, older ones stop
  function startAll() {
    setUps++; startedAt = performance.now();
    quality.watch(gl); quality.busy = true;                   // until everything is there
    const start = (vert, frag) => startProgram(gl, vert, frag), all = (...frags) => frags.map((e) => start(SCREEN_VERT, e));
    started = { chrome: [start(METAL_VERT, METAL_FRAG), start(LETTERS_VERT, LETTERS_FRAG)], ball: start(BALL_VERT, BALL_FRAG), garage: [start(CAR_VERT, CAR_FRAG), start(SCREEN_VERT, ROOM_FRAG)], copy: start(SCREEN_VERT, COPY), plain: all(findFrag(TRACE.camera, false), liquidFrag(TRACE.camera)), creature: all(findFrag(TRACE.camera, true), lightFrag(TRACE.camera), shapeFrag(TRACE.camera)),
      tiles: tilesOn ? start(TILES_VERT, TILES_FRAG) : null,
      loadout: [start(SKIN_VERT, SKIN_FRAG), start(FIGURE_VERT, FIGURE_FRAG), start(FLOOR_VERT, FLOOR_FRAG)] };
  }
  startAll();

  const [logoModel, atlas] = await files;
  const { paths, lengths: pathLen } = logoModel;              // the outlines: top part, chevron
  const chevron = logoModel.triangles.findIndex((i) => logoModel.points[i * 12 + 11] > 0);   // the top part's triangles come first, from here it's the chevron
  const along = { at: 0, d: 0, len: 0 };                      // where a point is along an outline: 0..1, and how far from it
  function nearest(path, x, y) {
    let best = 1e9, at = 0;
    for (let i = 0, j = path.length - 3; i < path.length; j = i, i += 3) {   // on the line between two points
      const ax = path[j], ay = path[j + 1], ex = path[i] - ax, ey = path[i + 1] - ay, wx = x - ax, wy = y - ay;
      const t = Math.min(Math.max((wx * ex + wy * ey) / (ex * ex + ey * ey || 1), 0), 1), d = (wx - ex * t) ** 2 + (wy - ey * t) ** 2;
      if (d < best) { best = d; at = path[j + 2] + ((path[i + 2] - path[j + 2] + (i ? 0 : 1)) % 1) * t; }
    }
    along.at = at; along.d = Math.sqrt(best);
    return along;
  }

  // ---- everything on the graphics card: made at the start, and again after a crash ---
  let metal, letters, logoShape, frameShape, ballShape, typeTex;
  let ball = null, ballSince = 0;                             // Aim's program: null until drawn once; when that was
  let copy, blocks, shape, picture;                                  // VeeTrace: puts it on the canvas; what it is drawn into
  let plain, creature;                                        // the passes of the liquid, and of the black creature: null until drawn once
  async function setUp() {
    metal = ball = plain = creature = blocks = shape = picture = null;
    page.remove('liquid');
    const [metalOne, lettersOne] = await ready(started.chrome);
    letters = makeProgram(gl, lettersOne);
    logoShape = makeModel(gl, logoModel, 2);                  // 2: front and back
    frameShape = makeModel(gl, frameModel((2 * FRAME.rim * FRAME.detail) / FRAME.bezel), 2);
    ballShape = makeModel(gl, ballModel(), 1);
    typeTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, typeTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, atlas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    metal = makeProgram(gl, metalOne);                        // the opening and VeeRes can be drawn from here
  }
  const most = () => (setUps > 1 ? 200 : Infinity);           // ms to wait for the graphics card: after a crash Safari takes seconds to answer
  // Waits for programs; stops if the graphics crashed meanwhile.
  async function ready(started) {
    const mine = setUps;
    await compiled(gl, started, most());
    if (mine !== setUps || gl.isContextLost()) throw null;
    return started;
  }
  // The liquid and the creature, in the background, each as soon as it can. Once compiled, the
  // driver still works on them on its own threads; a first draw before that is done holds up the
  // whole screen. Nothing tells when it is, but it takes about a fifth of the time compiling did:
  // wait half as long as that took, then draw it once out of sight, as big as it will ever be.
  let filled = false;
  const fillNow = () => { if (!filled) { filled = true; showNow(tiles, loadout); } };   // once, also when graphics crash
  async function prepareLiquid() {
    const mine = setUps;
    liquid.step(0, trace.rotation(trace.values.uRot), null, false);   // so there is something to draw
    const one = async (passes) => {
      const programs = (await ready([started.copy, ...passes])).map((e) => makeProgram(gl, e));
      await new Promise((r) => setTimeout(r, Math.max((performance.now() - startedAt) / 2, 100)));
      if (mine !== setUps || gl.isContextLost()) throw null;
      copy = programs[0];
      drawLiquid(programs, true);
      render();                                               // that went over the canvas: nobody gets to see it
      await caughtUp(gl, most());
      if (mine !== setUps) throw null;
      return programs;
    };
    // Aim's balls the same way, but they are quick to draw.
    const balls = async () => {
      const [program] = await ready([started.ball]);
      await new Promise((r) => setTimeout(r, Math.max((performance.now() - startedAt) / 4, 50)));
      if (mine !== setUps || gl.isContextLost()) throw null;
      ball = makeProgram(gl, program); ballSince = clock;
      drawBalls(1);
      render();
    };
    await Promise.all([
      balls(),
      one(started.plain).then((e) => { plain = e; page.add('liquid'); }),   // css: its picture fades away
      one(started.creature).then((e) => { creature = e; }),
    ]);
    quality.busy = false; quality.skip = 6;
    document.fonts.load('900 1em Anybody', '0');              // the numbers in Aim: not only when a round starts
    if (tilesOn) {
      const [program] = await ready([started.tiles]);
      await tiles.start(gl, program);
      if (mine !== setUps || gl.isContextLost()) throw null;
    }
    // From top to bottom: the sentence of Now, the avatar and the skins, and the cars last.
    fillNow();
    await ready(started.loadout);
    if (mine !== setUps || gl.isContextLost()) throw null;
    loadout.start(gl, started.loadout);
    await ready(started.garage);
    await new Promise((r) => setTimeout(r, 100));
    if (mine !== setUps || gl.isContextLost()) throw null;
    garage.start(gl, started.garage);
  }

  // The size of the canvas, and where everything is in the page, CSS px. Read when something
  // changes size, never while drawing: that would make the browser work out the page again.
  let garageHeight = 1, nowHeight = 1, loadoutHeight = 1;
  let viewWidth = 1, viewHeight = 1, bottom = 1;              // bottom: how far the page can scroll
  const readBottom = () => { bottom = document.documentElement.scrollHeight - innerHeight; };
  function readPage() {
    lay = readLayout();
    viewWidth = glCanvas.clientWidth; viewHeight = glCanvas.clientHeight;
    for (const o of objects) {
      const r = o.el.getBoundingClientRect();
      o.cx = r.left + r.width / 2; o.pageY = r.top + r.height / 2 + scrollY;
    }
    logo.pageY += lay.down;
    logo.px = aim.px = lay.pxPerUnit;
    const [part, least, most] = AIM.size;
    game.size(aimEl.offsetWidth / aim.px, aimEl.offsetHeight / aim.px, Math.min(Math.max(part * lay.h, least), most) / aim.px, (AIM.head * lay.h) / aim.px);
    frame.px = frameEl.offsetWidth / PLACE_WIDTH / pixel;
    trace.px = traceEl.offsetWidth / (2 * HALF_H);
    mark.px = markEl.offsetHeight / (2.38 * mark.scale());
    readBottom();
    garageHeight = garageEl.offsetHeight;
    loadout.size(); loadoutHeight = loadoutEl.offsetHeight;
    tiles.size(nowEl.offsetWidth, nowHeight = nowEl.offsetHeight);
    garage.size(garageEl.offsetWidth, garageEl.offsetHeight, quality.best);
    measureLetters();
    liquid.measureText();
    applyQuality();
  }
  function applyQuality() {
    const w = Math.round(viewWidth * quality.ratio), h = Math.round(viewHeight * quality.ratio);
    if (glCanvas.width !== w) glCanvas.width = w;             // also clears it: only if it has to
    if (glCanvas.height !== h) glCanvas.height = h;
    // What the liquid is drawn into: big enough for the best resolution, so it only changes with the window.
    const W = Math.round(viewWidth * quality.best) + 4, H = Math.round(viewHeight * quality.best) + 4;
    if (lost || (picture?.w === W && picture.h === H)) return;
    blocks?.free(); shape?.free(); picture?.free();
    blocks = createPicture(gl, (W >> 2) + 2, (H >> 2) + 2, true); shape = createPicture(gl, W, H, true); picture = createPicture(gl, W, H, false);
  }

  const pixel = FRAME.width / 1920;                           // one monitor pixel, world units
  let lost = false, crashes = [];                             // lost: the graphics are gone; crashes: when, ms
  glCanvas.addEventListener('webglcontextlost', (e) => {
    const now = performance.now();
    crashes = [...crashes.filter((t) => now - t < 60000), now];
    if (crashes.length < MAX_CRASHES) e.preventDefault();     // asks the browser to restore it
    lost = true;
    garage.stop();
    loadout.stop();
    tiles.stop();
    game.stop();
    stayStill();
  });
  glCanvas.addEventListener('webglcontextrestored', async () => {
    try { startAll(); await setUp(); } catch (e) {
      if (e) throw e;                                         // stays still
      return;                                                 // crashed again: the next event follows
    }
    lost = false;
    applyQuality();
    render();                                                 // from exactly where it was
    page.remove('still'); page.add('live');
    prepareLiquid().catch((e) => { if (e) throw e; });
  });
  await setUp().catch((e) => { if (e) throw e; });

  // ---- where the shine runs: just past the letters on both sides -------------
  const shineTilt = (SHINE.tilt * Math.PI) / 180;
  let run = null;                                             // { from, to, half }: world units along its direction
  const words = [new Float32Array(4), new Float32Array(4)], parts = [new Float32Array(4), new Float32Array(4)];   // VEE and BEE: place (world units), part of the picture
  function measureLetters() {
    placeLetters(lay).forEach(([x, y, w, h, b], i) => {
      words[i].set([(x + w / 2 - lay.w / 2) / lay.pxPerUnit, (lay.h / 2 - y - h / 2) / lay.pxPerUnit, w / 2 / lay.pxPerUnit, h / 2 / lay.pxPerUnit]);
      parts[i].set([b.x / ATLAS.w, b.y / ATLAS.h, b.w / ATLAS.w, b.h / ATLAS.h]);
    });
    let x0 = 9, x1 = -9, u0 = 9, u1 = -9;
    for (const [x, y, w, h] of placeLetters(lay)) for (const [a, b] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
      const wx = (a - lay.w / 2) / lay.pxPerUnit, u = wx * Math.cos(shineTilt) + ((lay.h / 2 - b) / lay.pxPerUnit) * Math.sin(shineTilt);
      x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); u0 = Math.min(u0, u); u1 = Math.max(u1, u);
    }
    // Side by side the logo fills the middle (less the overlap in lettering.js).
    const letter = lay.portrait ? (x1 - x0) / 3 : (x1 - x0 - 1.94 * 0.86 * lay.scale) / 6;
    const half = 0.8 * SHINE.width * letter;                  // the soft sides fade to nothing here
    run = { from: u0 - half - 0.05, to: u1 + half + 0.05, half };
  }

  // ---- state -----------------------------------------------------------------
  let clock = 0;                                              // real seconds
  let idle = 40;                                              // drift time: runs at IDLE_SPEED
  const mouse = { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, on: false, moved: -9 };   // now and the frame before: CSS px; v: world units/s
  const split = [0, 0];

  // What the shaders get for each object. Made once; lights() fills in the rest every frame.
  const lightValues = () => ({
    uPlace: new Float32Array(4), uRot: new Float32Array(9), uTime: 0,
    uMain: new Float32Array(2), uMainHit: new Float32Array(2), uDrift: new Float32Array(8), uSplit: new Float32Array(2),
    uStrip: [LIGHT.width, LIGHT.length, LIGHT.distance, LIGHT.angle], uExtra: [LIGHT.extraSpacing, LIGHT.extraBright],
    uDriftSize: [DRIFT.width, DRIFT.length], uEdge: [EDGE.studio, EDGE.near], uFall: [EDGE.radius, LETTERS.radius],
    uType0: new Float32Array([LETTERS.dim, 0, LETTERS.drift]), uHint: SPLIT.hint * RAINBOW_STRENGTH, uRainbow: RAINBOW_STRENGTH,
    uTint: new Float32Array(3), uHot: 1, uGather: 0, uBright: 1, uFlash: 0, uFlow: new Float32Array(24), uBurst: 0,
  });
  // What the logo and the frame each have: a place on screen, the lights as seen from
  // there, and how far they are turned.
  const object = (own) => ({
    cx: 0, cy: 0, pageY: 0, px: 1,                            // centre on screen (pageY: in the page) and size of a world unit, CSS px
    m: [0, 0], q: [0, 0], hang: [0, 0], led: false,           // the mouse: world units; on the object; where a light must hang to be reflected there; does it have the light
    lx: { x: 0, v: 0 }, ly: { x: 0, v: 0 },                   // main light
    follow: LIGHT.toDrift, held: 0, gather: 0, shift: [0, 0],
    yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 }, tilt: 0,      // tilt: from its place on screen
    // Flowing light: position 0..1 along its part's outline, speed in the same.
    values: lightValues(),
    flows: [0, 1, 2, 3, 4, 5].map((i) => ({ part: i < 3 ? 0 : 1, k: i % 3, at: (i % 3) / 3 + (i < 3 ? 0 : 0.15), v: 0 })),
    ...own,
  });
  const logo = object({
    el: openEl,
    phase: 0, turn: TURN.max, flow: 1,                        // phase: so the two don't drift alike
    scale: () => lay.scale,
    over: (q) => sdLogo(q[0], q[1]) < 0.06,                         // is this point on it, and on its metal
    metal: (q) => sdLogo(q[0], q[1]) < 0.06,
    nearest: (part, q) => nearest(paths[part], q[0], q[1]),
    len: (part) => pathLen[part],
    rotation: (to, turned) => logoRotation(to, turned),
  });
  const { lx, ly, yaw, pitch } = logo;
  const aim = object({
    el: aimEl,
    phase: 20,
    scale: () => 1,
    over: () => false, metal: () => false,                    // the light doesn't stay or gather on balls
    rotation: (to) => matrix(to, 0, 0, 0),                    // balls look the same from all sides
  });
  const game = createAim(aimEl, AIM, reducedMotion);
  const frame = object({
    el: frameEl,
    phase: 50, turn: -FRAME.turn, flow: FRAME.flow,
    w: { x: 0, v: 0 }, h: { x: 0, v: 0 },                     // outer size now, world units
    index: 0, hold: 0,
    ring: (q) => ring(along, q[0] * FRAME.detail, q[1] * FRAME.detail, frame.w.x / 2, frame.h.x / 2, FRAME.bezel, FRAME.corner),
    scale: () => FRAME.detail,
    over: (q) => frame.ring(q).d < FRAME.bezel / 2,
    metal: (q) => Math.abs(frame.ring(q).d) < FRAME.bezel / 2,
    nearest: (part, q) => { const r = frame.ring(q); r.d = Math.abs(r.d) / FRAME.detail; return r; },
    len: () => frame.ring(frame.q).len / FRAME.detail,        // the same for any point
    rotation: (to) => matrix(to, frame.yaw.x, frame.pitch.x + frame.tilt, 0),
  });
  const trace = object({
    el: traceEl,
    phase: 90, turn: -TRACE.turn, run: 0,                     // run: how far the scroll has moved the lights
    scale: () => 1,
    over: (q) => Math.hypot(q[0], q[1]) < TRACE.far,
    metal: () => false,                                       // light doesn't gather on balls
    rotation: (to) => matrix(to, trace.yaw.x, trace.pitch.x + trace.tilt, 0),
  });
  const liquid = createTrace(traceEl, TRACE, ease, reducedMotion);
  // The V in the contact section. As big in world units as the logo at its biggest, with smaller
  // units: so the lights look the same on it. part: which one is meant (-1: both, together).
  const mark = object({
    el: markEl,
    phase: 130, turn: TURN.max, flow: 1, part: -1,
    scale: () => 0.94,
    over: (q) => sdLogo(q[0], q[1]) < 0.06,
    metal: (q) => joined === 1 && sdLogo(q[0], q[1]) < 0.06,
    nearest: logo.nearest, len: logo.len,
    rotation: (to) => {
      const p = mark.part, k = p < 0 ? 0 : (1 - joined) * Math.PI / 180;
      return matrix(to, mark.yaw.x + mark.pushYaw.x + k * (V.yaw[p] || 0), mark.pitch.x + mark.pushPitch.x + mark.tilt + k * (V.pitch[p] || 0), k * (V.roll[p] || 0));
    },
    pushYaw: { x: 0, v: 0 }, pushPitch: { x: 0, v: 0 }, sink: { x: 0, v: 0 }, pulse: 0,   // like the logo's own, below
    streak: V.lock, t: 1,                                     // the streak around it, and how far it is, 0..1
  });
  const bay = object({ el: garageEl, scale: () => 1 });       // only for its place in the page
  const garage = createGarage(garageEl, ME.garage, GARAGE, ease, reducedMotion);
  const floor = object({ el: nowEl, scale: () => 1 });         // the same
  const tiles = createTiles(nowEl, TILES, ease, reducedMotion);
  const stand = object({ el: loadoutEl, scale: () => 1 });     // the same
  const loadout = createLoadout(loadoutEl, ME.skins ?? [], LOADOUT, ease, reducedMotion);
  let joined = 0, locked = true;                              // 0..1: how far its parts have come together; locked: nothing to show for it any more
  let arrivedTrace = 0;                                       // like arrived, for VeeTrace
  frame.w.x = RESOLUTIONS[0][0] * pixel; frame.h.x = RESOLUTIONS[0][1] * pixel;
  let scrolled = null, scrollV = 0, arrived = 0;              // CSS px; world units/s; 0..1: how far VeeRes has come in
  const spin = { x: 0, v: 0 };                                // turn still to go (negative), radians
  let burst = 0, lastFlash = -9;
  let clicks = 0, lastClick = -9;                             // clicks in a row on the logo
  let build = 0;                                              // 0..1, follows the clicks smoothly
  let pulse = 0;                                              // light streak of the last clicks
  let hush = -1, dark = 0;                                    // seconds of stillness left (-1 = none); 1 = dark
  const pushYaw = { x: 0, v: 0 }, pushPitch = { x: 0, v: 0 }, sink = { x: 0, v: 0 };
  const randomPause = () => SHINE.pause[0] + Math.random() * (SHINE.pause[1] - SHINE.pause[0]);
  const shine = { t: 0, wait: randomPause() };                // t: 0..1 through a pass; wait: seconds to the next

  // ---- places: every frame, right after the scroll, from where they are in the page ----
  function measure() {
    // The canvas is part of the page and moved to the visible bit of it, so even when
    // the browser scrolls ahead of this script the metal moves with the text.
    const y = scrollY, mid = lay.h / 2;
    if (y !== moved) { moved = y; glCanvas.style.transform = `translateY(${y}px)`; }
    for (const o of objects) {
      o.cy = o.pageY - y;
      o.tilt = reducedMotion ? 0 : Math.min(Math.max((o.cy - mid) / mid, -1.5), 1.5) * SCROLL_TILT * Math.PI / 180;
    }
    // The V stands straight, its parts together, exactly at the bottom of the page (which can be a fraction of a pixel off).
    const from = Math.min(mark.pageY - V.startsAt * lay.h, bottom - 100);
    joined = reducedMotion ? 1 : Math.min(Math.max((y - from) / (bottom - 1 - from), 0), 1);
    if (!reducedMotion) mark.tilt = Math.min(Math.max((bottom - 1 - y) / mid, 0), 1.5) * SCROLL_TILT * Math.PI / 180;
    const t = Math.min(Math.max(1 - (frame.cy - mid) / lay.h, 0), 1);   // from a screen away until the frame is in the middle
    arrived = t * t * (3 - 2 * t);
    if (game.running && Math.abs(aim.cy - mid) > 0.6 * lay.h) game.stop();      // scrolled away
    const u = Math.min(Math.max((mid - frame.cy) / (trace.cy - frame.cy), 0), 1);   // 0 with the frame in the middle, 1 with the balls
    arrivedTrace = u * u * (3 - 2 * u);
    return y;
  }
  const objects = [logo, aim, frame, trace, mark, bay, floor, stand];
  let moved = null;                                           // where the canvas was moved to, CSS px
  readPage();
  measure();
  // Anything that changes the page's layout. A phone's address bar sliding away while scrolling
  // changes none of these.
  const sizes = () => [openEl.offsetWidth, openEl.offsetHeight, glCanvas.clientHeight, aimEl.offsetHeight, frameEl.offsetWidth, traceEl.offsetWidth, markEl.offsetHeight, garageEl.offsetHeight, nowEl.offsetHeight, loadoutEl.offsetWidth, loadoutEl.offsetHeight, document.body.offsetHeight, devicePixelRatio].join();
  let known = sizes();
  const changed = () => { const now = sizes(); if (now !== known) { known = now; readPage(); } };
  addEventListener('resize', () => { readBottom(); changed(); });   // the bar does move the bottom of the page
  new ResizeObserver(changed).observe(document.body);
  document.fonts.ready.then(readPage);                        // the text may take another size

  // ---- input -------------------------------------------------------------
  const toWorld = (o, x, y) => { o.m[0] = (x - o.cx) / o.px; o.m[1] = (o.cy - y) / o.px; return o.m; };
  function setPointer(cx, cy) {
    mouse.x = cx; mouse.y = cy;
    if (!mouse.on) { mouse.px = cx; mouse.py = cy; }          // arriving is not a fast move
    mouse.on = true; mouse.moved = clock;
  }
  const leave = () => { mouse.on = false; };
  // How far into the build-up n clicks are: 0 before BUILDUP_STARTS_AT, 1 at the last one.
  const buildAt = (n) => Math.min(Math.max((n - BUILDUP_STARTS_AT + 1) / (SECRET_CLICKS - BUILDUP_STARTS_AT), 0), 1);
  // A nudge for a critically damped spring that carries it out to `to` and lets it come back.
  const nudge = (s, to) => { s.v += to * CLICK.weight * Math.E; };

  function nextResolution() {
    frame.index = (frame.index + 1) % RESOLUTIONS.length;
    frame.hold = 0;
  }

  function click(cx, cy) {
    if (game.running) return;
    if (frame.over(onMetal(frame, toWorld(frame, cx, cy)))) { nextResolution(); return; }
    if (plain && traceShown() && liquid.click(toWorld(trace, cx, cy))) return;
    if (shown(mark, HALF_H)) { clickMark(cx, cy); return; }
    if (hush >= 0 || Math.abs(spin.x) > 0.02) return;
    const q = onMetal(logo, toWorld(logo, cx, cy));
    if (sdLogo(q[0], q[1]) > 0.02) return;                          // only the metal itself
    mouse.moved = clock;                                      // gathered light lets go
    if (reducedMotion) { pulse = Math.min(pulse + CLICK.streak[0], 1); return; }

    clicks = clock - lastClick > RESET_AFTER ? 1 : clicks + 1;
    lastClick = clock;
    if (clicks >= SECRET_CLICKS) { clicks = 0; hush = BIG.hush; return; }

    const b = buildAt(clicks), at = (r) => r[0] + (r[1] - r[0]) * b, deg = Math.PI / 180;
    nudge(pushYaw, q[0] * at(CLICK.push) * deg);
    nudge(pushPitch, -q[1] * at(CLICK.push) * deg);
    nudge(sink, at(CLICK.sink));
    pulse = Math.min(pulse + at(CLICK.streak), 1.2);
  }

  // On the V: always the same push and streak, whichever part it hits.
  function clickMark(cx, cy) {
    for (mark.part = 0; mark.part < 2; mark.part++) {
      const m = toWorld(mark, cx, cy);
      m[1] -= V.up[mark.part] * (1 - joined);
      const [x, y] = onMetal(mark, m), deg = Math.PI / 180;
      if ((mark.part ? sdChev(x, y) : sdTop(x, y)) > 0.02) continue;
      mouse.moved = clock;
      mark.pulse = Math.min(mark.pulse + CLICK.streak[0], reducedMotion ? 1 : 1.2);
      if (reducedMotion) break;
      nudge(mark.pushYaw, x * CLICK.push[0] * deg);
      nudge(mark.pushPitch, -y * CLICK.push[0] * deg);
      nudge(mark.sink, CLICK.sink[0]);
      break;
    }
    mark.part = -1;
  }
  const streak = (kind) => { if (!reducedMotion) { mark.streak = kind; mark.t = 0; } };

  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') setPointer(e.clientX, e.clientY); });
  document.documentElement.addEventListener('mouseleave', leave);
  const onTouch = (e) => { const t = e.touches[0]; if (t) setPointer(t.clientX, t.clientY); };
  addEventListener('touchstart', onTouch, { passive: true });
  addEventListener('touchmove', onTouch, { passive: true });
  addEventListener('touchend', leave, { passive: true });
  addEventListener('click', (e) => { if (!drag?.moved && !e.target.closest('a, button')) click(e.clientX, e.clientY); });

  // Aim. A shot counts the moment the button goes down, where the ball is right now: the page may have
  // moved since the last frame, and the balls with it. With a finger a miss only counts once it
  // turns out to be a tap: it may be the start of a scroll.
  aimEl.querySelector('.start').addEventListener('click', () => { game.start(); scroll.to(placeOf(aimEl)); });
  let missed = null;
  const shoot = (e, counts) => { aim.cy = aim.pageY - scrollY; const m = toWorld(aim, e.clientX, e.clientY); return game.shoot(m[0], m[1], counts); };
  aimEl.addEventListener('pointerdown', (e) => {
    if (!game.running || e.button) return;
    const touch = e.pointerType === 'touch', hit = shoot(e, !touch);
    missed = touch && !hit ? e.pointerId : null;
  });
  aimEl.addEventListener('pointerup', (e) => { if (e.pointerId === missed) { missed = null; game.miss(); } });
  aimEl.addEventListener('pointercancel', () => { missed = null; });
  aimEl.addEventListener('mousedown', (e) => { if (game.running) e.preventDefault(); });   // no text gets selected

  nowEl.addEventListener('click', (e) => { if (e.pointerType !== 'mouse') tiles.tap(e.clientX, e.clientY - nowEl.getBoundingClientRect().top); });

  // The garage: arrows, keys, and dragging the car the way it should go. The browser keeps every
  // up and down move of a finger for scrolling (touch-action), and then sends pointercancel.
  garageEl.querySelector('.back').addEventListener('click', () => garage.go(-1));
  garageEl.querySelector('.on').addEventListener('click', () => garage.go(1));
  addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!by || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || bayEl.closest('[inert]') || Math.abs(bay.cy - lay.h / 2) > lay.h / 2) return;
    e.preventDefault();
    garage.go(by);
  });
  let grip = null;                                            // { id, x: where it started }
  bayEl.addEventListener('pointerdown', (e) => {
    if (e.button || !e.isPrimary) return;
    grip = { id: e.pointerId, x: e.clientX };
    bayEl.setPointerCapture(e.pointerId);
  });
  bayEl.addEventListener('pointermove', (e) => { if (grip?.id === e.pointerId) garage.pull(e.clientX - grip.x); });
  bayEl.addEventListener('pointerup', (e) => {
    if (grip?.id !== e.pointerId) return;
    const by = e.clientX - grip.x;
    grip = null; garage.pull(null);
    if (Math.abs(by) > GARAGE.swipe) garage.go(Math.sign(by));
  });
  bayEl.addEventListener('pointercancel', () => { grip = null; garage.pull(null); });
  bayEl.addEventListener('mousedown', (e) => e.preventDefault());   // no text gets selected

  // Dragging the VeeTrace balls. More than 6 px is a drag, less is a click.
  let drag = null;                                            // { x, y: last place, from: first place, moved, down }
  addEventListener('pointerdown', () => { drag = null; }, true);   // first, wherever it is
  traceEl.addEventListener('pointerdown', (e) => {
    if (e.button || !e.isPrimary || Math.hypot(...toWorld(trace, e.clientX, e.clientY)) > TRACE.far + 0.25) return;
    drag = { x: e.clientX, y: e.clientY, from: [e.clientX, e.clientY], moved: false, down: true };
    traceEl.setPointerCapture(e.pointerId);
  });
  traceEl.addEventListener('mousedown', (e) => e.preventDefault());   // no text gets selected
  traceEl.addEventListener('pointermove', (e) => {
    if (!drag?.down) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.from[0], e.clientY - drag.from[1]) > 6) { drag.moved = true; liquid.drag(true); }
    if (!drag.moved) return;
    // A finger only turns it sideways: up and down is for scrolling.
    liquid.dragBy((e.clientX - drag.x) / trace.px, e.pointerType === 'mouse' ? (drag.y - e.clientY) / trace.px : 0);
    drag.x = e.clientX; drag.y = e.clientY;
  });
  const drop = () => { if (drag) drag.down = false; liquid.drag(false); };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) traceEl.addEventListener(type, drop);

  // ---- motion ----------------------------------------------------------------
  // Exact critically damped step: eases to the goal, never past it from rest,
  // and the same at any frame rate.
  function ease(s, goal, w, dt) {
    const e = s.x - goal, k = s.v + w * e, d = Math.exp(-w * dt);
    s.x = goal + (e + k * dt) * d;
    s.v = (s.v - w * k * dt) * d;
  }

  // The same, but swinging past the goal a little (damping below 1).
  function swing(s, goal, w, damping, dt) {
    const e = s.x - goal, a = w * damping, b = w * Math.sqrt(1 - damping * damping);
    const k = (s.v + a * e) / b, c = Math.cos(b * dt), n = Math.sin(b * dt), d = Math.exp(-a * dt);
    s.x = goal + (e * c + k * n) * d;
    s.v = ((k * b - a * e) * c - (e * b + a * k) * n) * d;
  }

  // Where a light drifts at time t: sums of unrelated slow waves, so the path
  // never visibly repeats. i: which light.
  const WAVES = [[0.31, 0.197, 0.263, 0.149], [0.233, 0.141, 0.187, 0.317], [0.171, 0.283, 0.359, 0.127]], spot = [0, 0];
  function driftAt(i, t) {
    const w = WAVES[i], f = i * 2.1;
    spot[0] = 1.05 * Math.sin(w[0] * t + f) + 0.6 * Math.sin(w[1] * t + f * 1.7);
    spot[1] = 0.7 * Math.sin(w[2] * t + f * 2.3) + 0.45 * Math.sin(w[3] * t + f);
    return spot;
  }
  const range = () => 1.5 * lay.scale + 0.4;                  // from beyond one side of the logo to beyond the other

  // A screen point (world units) on an object: o.q, in its own units (camera ray against the
  // turned object), and o.hang: where a light must hang to be reflected right there.
  const facing = new Float32Array(9);
  function onMetal(o, m) {
    const s = o.scale(), r = o.rotation(facing, 0), nx = r[2], ny = r[5], nz = r[8], t = -(nz * 10) / (nx * m[0] + ny * m[1] - nz * 10);
    const x = m[0] * t, y = m[1] * t, z = 10 - 10 * t, dn = 2 * (nx * m[0] + ny * m[1] - nz * 10);
    const k = (LIGHT.distance - z) / Math.max(-10 - dn * nz, 2);
    o.q[0] = (r[0] * x + r[3] * y + r[6] * z) / s; o.q[1] = (r[1] * x + r[4] * y + r[7] * z) / s;
    o.hang[0] = x + (m[0] - dn * nx) * k - m[0]; o.hang[1] = y + (m[1] - dn * ny) * k - m[1];
    return o.q;
  }

  const toward = (rate, dt) => 1 - Math.exp(-dt * rate);      // how far to go this frame to get there smoothly
  // The main light as object o sees it. free: false while the opening moves it.
  // spot: where it has to go instead of to the mouse, in o's units.
  function moveLight(o, dt, free, spot = null) {
    // Who has the main light: the mouse while it moves or rests on the object.
    onMetal(o, toWorld(o, mouse.x, mouse.y));
    const still = clock - mouse.moved, over = mouse.on && o.over(o.q);
    o.led = mouse.on && (over || still < LIGHT.rest);
    o.held += ((o.led ? 1 : 0) - o.held) * toward(3, dt);     // 1 while the mouse has the light

    // It glides, always from where it is and with the speed it has.
    if (free) {
      o.follow += ((spot ? V.toWord : o.led ? LIGHT.toMouse : LIGHT.toDrift) - o.follow) * toward(4, dt);
      const goal = spot || (o.led ? o.m : driftAt(0, idle + o.phase));
      ease(o.lx, goal[0], o.follow, dt); ease(o.ly, goal[1], o.follow, dt);
    }
    const g = over && o.metal(o.q) && still > LIGHT.gatherAfter && clock >= OPENING.time ? 1 : 0;
    o.gather += (g - o.gather) * toward(g ? LIGHT.gather : LIGHT.letGo, dt);
    if (mouse.on) for (let i = 0; i < 2; i++) o.shift[i] += (o.hang[i] - o.shift[i]) * toward(8, dt);
  }

  // Flowing light: drifts along, drawn to the nearest edge by the mouse, held
  // there while gathering, racing after a click and during the big spin, and
  // carried along by the scroll.
  const wrap = (e) => e - Math.round(e);
  function moveFlows(o, dt, led, faster, race) {
    const { flows, gather } = o, scroll = (scrollV * SCROLL_LIGHT) / o.scale();
    for (const f of flows) {
      const len = o.len(f.part), m = o.nearest(f.part, o.q);
      const near = led ? Math.exp(-((m.d / (0.4 * o.flow)) ** 2)) : 0;
      let go = (o.flow * FLOW.speed * IDLE_SPEED * faster * (1 + 0.5 * Math.sin(idle * (0.21 + 0.07 * f.k) + f.k * 2 + f.part))) / len;
      go *= 1 - near * gather;
      go += near * LIGHT_PULL * (0.25 + 1.75 * gather) * wrap(m.at + ((f.k - 1) * 0.12 * o.flow) / len - f.at);
      for (const other of flows) if (other !== f && other.part === f.part) go += (1 - near * gather) * 0.012 * Math.sin(2 * Math.PI * (f.at - other.at));   // spread out again
      go += (race * FLOW.race * (1 + 0.25 * f.k) + scroll * (1 + 0.25 * f.k)) / len;
      f.v += (go - f.v) * toward(race > 0.05 || Math.abs(scrollV) > 0.05 ? 12 : 3, dt);
      f.at = (f.at + f.v * dt + 1) % 1;
    }
  }

  // Turn toward the mouse, or slowly by itself.
  function turnObject(o, dt) {
    const rad = Math.PI / 180, t = idle + o.phase, idleTurn = (TURN.idle * o.turn) / TURN.max;
    let ty = idleTurn * (0.7 * Math.sin(t * 0.23) + 0.3 * Math.sin(t * 0.37 + 1)), tp = idleTurn * 0.5 * Math.sin(t * 0.171 + 2);
    if (o.led) {
      const a = o.m[0] / viewW(), b = -o.m[1] / HALF_H, len = Math.max(1, Math.hypot(a, b));
      ty = (a / len) * o.turn; tp = (b / len) * o.turn;
    }
    ease(o.yaw, ty * rad, TURN.speed, dt);
    ease(o.pitch, tp * rad, TURN.speed, dt);
  }

  // The VeeRes frame: from one resolution to the next.
  function stretchFrame(dt) {
    if (!reducedMotion) {
      if (arrived < FRAME.startsAt) { frame.index = 0; frame.hold = 0; }   // just coming in: always the same shape
      else if ((frame.hold += dt) >= HOLD_TIME) nextResolution();
    }
    const size = RESOLUTIONS[frame.index], w = size[0] * pixel, h = size[1] * pixel;
    if (reducedMotion) { frame.w.x = w; frame.h.x = h; return; }
    swing(frame.w, w, STRETCH_SPEED, FRAME.settle, dt);
    swing(frame.h, h, STRETCH_SPEED, FRAME.settle, dt);
  }

  function update(dt) {
    clock += dt;

    // Before the big spin: everything stops where it is and goes dark.
    if (hush >= 0) {
      dark += (1 - dark) * toward(40, dt);
      mouse.px = mouse.x; mouse.py = mouse.y;
      hush -= dt;
      if (hush >= 0) return;
      hush = -1; dark = 0; build = 0; pulse = 0; lastFlash = clock;
      spin.x -= 2 * Math.PI * BIG_SPIN_TURNS;
      spin.v += 2 * Math.PI * BIG_SPIN_TURNS * BIG.speed * BIG.whip;
    }

    // Build-up: rises with the clicks, calms down when they stop.
    if (clicks && clock - lastClick > RESET_AFTER) clicks = 0;
    const goalBuild = buildAt(clicks);
    build += (goalBuild - build) * toward(goalBuild >= build ? 9 : CLICK.calm, dt);
    pulse *= Math.exp(-dt * CLICK.streakFade);
    ease(pushYaw, 0, CLICK.weight, dt); ease(pushPitch, 0, CLICK.weight, dt); ease(sink, 0, CLICK.weight, dt);
    const faster = 1 + CLICK.idleFaster * build;
    idle += dt * IDLE_SPEED * faster * (reducedMotion ? 0.5 : 1);
    const opening = clock < OPENING.time;

    // Main light. In the opening it is the streak.
    const streak = opening && !reducedMotion;
    moveLight(logo, dt, !streak); moveLight(frame, dt, true);
    if (streak) {
      const t = clock / OPENING.time, e = -1 + 2 * t * t * (3 - 2 * t);
      lx.x = e * range() * Math.cos(OPENING.angle); ly.x = e * range() * Math.sin(OPENING.angle);
    }

    // The big spin runs down to exactly zero; its streaks last as long.
    ease(spin, 0, BIG.speed, dt);
    if (Math.abs(spin.x) < 1e-4 && Math.abs(spin.v) < 1e-3) spin.x = spin.v = 0;
    burst += (1 - Math.exp(-Math.abs(spin.v) / 5) - burst) * toward(18, dt);

    // Colour split: grows with mouse speed, fades slowly.
    const to = mouse.on ? 1 / lay.pxPerUnit / dt : 0, k = toward(20, dt);
    mouse.vx += ((mouse.x - mouse.px) * to - mouse.vx) * k; mouse.vy += ((mouse.py - mouse.y) * to - mouse.vy) * k;
    mouse.px = mouse.x; mouse.py = mouse.y;
    const sp = Math.hypot(mouse.vx, mouse.vy);
    const size = SPLIT.max * (1 - Math.exp(-Math.max(sp - RAINBOW_SPEED, 0) / SPLIT.full));
    const wantX = sp > 0 ? (mouse.vx / sp) * size : 0;
    // Fast scrolling does the same, up and down.
    const fast = reducedMotion ? 0 : Math.max(Math.abs(scrollV) - SCROLL_RAINBOW_SPEED, 0);
    const wantY = (sp > 0 ? (mouse.vy / sp) * size : 0) - Math.sign(scrollV) * SCROLL_RAINBOW * SPLIT.max * (1 - Math.exp(-fast / SPLIT.full));
    const rate = toward(Math.hypot(wantX, wantY) > Math.hypot(split[0], split[1]) ? 14 : 3 / SPLIT.fade, dt);
    split[0] += (wantX - split[0]) * rate; split[1] += (wantY - split[1]) * rate;

    moveFlows(logo, dt, logo.led && !opening, faster, Math.max(burst, reducedMotion ? 0 : 0.6 * pulse));
    moveFlows(frame, dt, frame.led && !opening, reducedMotion ? 0.5 : 1, 0);

    // Shine: wait, pass, wait.
    if (!opening && !reducedMotion) {
      if (shine.wait > 0) shine.wait -= dt;
      else if ((shine.t += dt / SHINE.time) >= 1) { shine.t = 0; shine.wait = randomPause(); }
    }

    turnObject(logo, dt);
    if (!reducedMotion) turnObject(frame, dt);
    stretchFrame(dt);
    if (shown(aim, HALF_H + 0.5)) { moveLight(aim, dt, true); game.step(dt); }
    moveTrace(dt);
    moveGarage(dt);
    moveLoadout(dt);
    moveNow(dt);
    moveMark(dt);
  }

  // Now: the same as the garage. Only its colour also changes off screen.
  const nowShown = () => tilesOn && Math.abs(floor.cy - viewHeight / 2) < (viewHeight + nowHeight) / 2;
  const mouseOver = [0, 0];
  function moveNow(dt) {
    tiles.fade(dt);
    if (!nowShown()) return;
    mouseOver[0] = mouse.x; mouseOver[1] = mouse.y - floor.cy + nowHeight / 2;
    tiles.step(dt, mouse.on ? mouseOver : null);
  }

  // Loadout: the same.
  const loadoutShown = () => Math.abs(stand.cy - viewHeight / 2) < (viewHeight + loadoutHeight) / 2;
  const mouseAt = [0, 0], loadoutPlace = {};
  function moveLoadout(dt) {
    if (!loadoutShown()) return;
    mouseAt[0] = mouse.x; mouseAt[1] = mouse.y - stand.cy + loadoutHeight / 2;
    loadout.step(dt, mouse.on && mouseAt[1] > 0 && mouseAt[1] < loadoutHeight ? mouseAt : null);
  }

  // The garage. Nothing of it moves or is drawn while it is off screen.
  const garageShown = () => Math.abs(bay.cy - viewHeight / 2) < (viewHeight + garageHeight) / 2;
  const mouseIn = [0, 0];
  function moveGarage(dt) {
    if (!garageShown()) return;
    mouseIn[0] = (2 * mouse.x) / lay.w - 1; mouseIn[1] = 1 - (2 * mouse.y) / lay.h;
    garage.step(dt, mouse.on ? mouseIn : null);
  }

  // The V. Its light waits while it is off screen.
  const wordSpot = [0, 0];
  function moveMark(dt) {
    if (joined < 0.85) locked = false;                        // far enough apart to show it again
    else if (joined === 1 && !locked) { locked = true; if (mark.t === 1) streak(V.lock); }
    mark.pulse *= Math.exp(-dt * CLICK.streakFade);
    ease(mark.pushYaw, 0, CLICK.weight, dt); ease(mark.pushPitch, 0, CLICK.weight, dt); ease(mark.sink, 0, CLICK.weight, dt);
    const smooth = (t) => t * t * (3 - 2 * t), before = smooth(mark.t);
    mark.t = Math.min(mark.t + dt / mark.streak.time, 1);
    if (!shown(mark, HALF_H)) return;
    const word = !reducedMotion && contactWords.lit;          // the word under it that is pointed at
    if (word) { wordSpot[0] = (contactWords.x - mark.cx) / mark.px; wordSpot[1] = V.wordHeight; }
    moveLight(mark, dt, true, word ? wordSpot : null);
    moveFlows(mark, dt, mark.led, reducedMotion ? 0.5 : 1, reducedMotion ? 0 : 0.6 * mark.pulse);
    // A streak is one of the flowing lights of each part that runs ahead, from wherever it is.
    const run = mark.streak.laps * (smooth(mark.t) - before);
    mark.flows[0].at = (mark.flows[0].at + run) % 1; mark.flows[3].at = (mark.flows[3].at + run) % 1;
    turnObject(mark, dt);
  }

  // The VeeTrace balls. They wait while they are off screen.
  const traceShown = () => trace.cy + 2 * trace.px > 0 && trace.cy - 2 * trace.px < viewHeight;
  function moveTrace(dt) {
    if (!traceShown()) { liquid.reset(); return; }            // starts loose again the next time
    if (!plain) return;                                       // a picture of it shows (css): it waits exactly like that
    moveLight(trace, dt, true);
    if (!reducedMotion) { turnObject(trace, dt); trace.run += scrollV * SCROLL_LIGHT * dt * 4; }
    liquid.step(dt, trace.rotation(trace.values.uRot), mouse.on ? trace.m : null, arrivedTrace > TRACE.startsAt);
    liquid.placeText(trace.px, dt);
  }

  // The logo's turn: toward the mouse, from the scroll, the pushes of clicks, and
  // trembling (which also rolls it a little).
  const shake = (f, g, o) => 0.6 * Math.sin(clock * f + o) + 0.4 * Math.sin(clock * g + o * 2);
  function logoRotation(to, turned = spin.x) {
    const k = Math.min(Math.max((build - CLICK.trembleFrom) / (1 - CLICK.trembleFrom), 0), 1) * (CLICK.tremble * Math.PI) / 180;
    return matrix(to, yaw.x + pushYaw.x + turned + k * shake(71, 97, 0), pitch.x + pushPitch.x + k * shake(83, 61, 1) + logo.tilt, 0.7 * k * shake(67, 103, 2));
  }
  // World -> object: yaw a about y, then pitch b about x, then roll r (column-major), into `to`.
  function matrix(to, a, b, r) {
    const cy = Math.cos(a), sy = Math.sin(a), cp = Math.cos(b), sp = Math.sin(b), cr = Math.cos(r), sr = Math.sin(r);
    to[0] = cr * cy; to[1] = cr * sp * sy - sr * cp; to[2] = -cr * cp * sy - sr * sp;
    to[3] = sr * cy; to[4] = sr * sp * sy + cr * cp; to[5] = -sr * cp * sy + cr * sp;
    to[6] = sy; to[7] = -sp * cy; to[8] = cp * cy;
    return to;
  }

  // ---- render --------------------------------------------------------------
  // Eases in and out over the outer quarters, steady in between, so it comes out
  // from behind the logo as fast as it went in.
  function shineAt(t) {
    const q = 0.25, v = 1 / (1 - q);
    const e = t < q ? v * t * t / (2 * q) : t > 1 - q ? 1 - v * (1 - t) * (1 - t) / (2 * q) : v * (t - q / 2);
    return run.from + (run.to - run.from) * e;
  }

  const mix = (to, a, b, t) => { for (let i = 0; i < 3; i++) to[i] = a[i] + (b[i] - a[i]) * t; };

  // The lights as object o sees them.
  function lights(o, soft = DRIFT.bright) {
    const v = o.values;
    v.uPlace[0] = (3.6 * o.px) / viewWidth; v.uPlace[1] = (3.6 * o.px) / viewHeight;
    v.uPlace[2] = (2 * o.cx) / viewWidth - 1; v.uPlace[3] = 1 - (2 * o.cy) / viewHeight;
    o.rotation(v.uRot);
    v.uTime = (idle + o.phase) % 5000;
    v.uMain[0] = o.lx.x; v.uMain[1] = o.ly.x;
    v.uMainHit[0] = o.lx.x + o.shift[0] * o.gather; v.uMainHit[1] = o.ly.x + o.shift[1] * o.gather;
    for (let i = 0; i < 2; i++) {
      const at = driftAt(i + 1, idle + o.phase);
      v.uDrift[4 * i] = at[0]; v.uDrift[4 * i + 1] = at[1]; v.uDrift[4 * i + 2] = 0.5 * Math.sin(idle * (0.08 + 0.03 * i)) - 0.3 * (i * 2 - 1); v.uDrift[4 * i + 3] = soft;
    }
    v.uType0[1] = LETTERS.idle + (LETTERS.bright - LETTERS.idle) * o.held;
    v.uGather = o.gather;
    v.uSplit[0] = split[0] * RAINBOW_STRENGTH; v.uSplit[1] = split[1] * RAINBOW_STRENGTH;
    return v;
  }
  function flowing(o, glow) {
    const to = o.values.uFlow;
    for (let i = 0; i < 6; i++) {
      const f = o.flows[i];
      to[4 * i] = f.at; to[4 * i + 1] = o.flow * FLOW.length * (0.7 + 0.3 * f.k) * (1 + 1.4 * glow); to[4 * i + 2] = FLOW.bright * (1 + 0.4 * glow);
    }
  }
  const shown = (o, half) => o.cy + half * o.px > 0 && o.cy - half * o.px < viewHeight;
  // The settings that never change.
  Object.assign(logo.values, { uFrame: 0, uRim: RIM, uFill: FILL, uLength: pathLen, uHalf: [1, 1], uBezel: [0, 0], uShine: new Float32Array([0, 0, 0, shineTilt]) });
  Object.assign(frame.values, { uFrame: 1, uRim: FRAME.rim, uFill: FRAME.fill, uS: FRAME.detail, uH: FRAME.depth, uHalf: new Float32Array(2), uBezel: [FRAME.bezel, FRAME.corner], uLength: new Float32Array(2), uShine: [0, 1, 0, 0] });
  Object.assign(mark.values, { uFrame: 0, uRim: RIM, uFill: FILL, uLength: pathLen, uHalf: [1, 1], uBezel: [0, 0] });
  Object.assign(aim.values, {
    uFill: AIM.fill, uBalls: game.balls,
    uStrip: [AIM.strip, LIGHT.length, AIM.lights, LIGHT.angle], uDriftSize: [AIM.soft, DRIFT.length], uHot: 4,
  });
  const wordValues = { ...logo.values, uRot: [1, 0, 0, 0, 1, 0, 0, 0, 1] };   // VEE / BEE never turn
  const textBox = new Float32Array(4), textPart = new Float32Array(4);
  function drawText(values, box, part) {
    values.uType = typeTex; values.uBox = box; values.uPart = part;
    letters.use(values);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function drawBalls(count) {
    gl.enable(gl.DEPTH_TEST);
    ball.use(aim.values);
    ballShape.draw(0, undefined, count);
    gl.disable(gl.DEPTH_TEST);
  }

  const garagePlace = { split };                               // for garage.draw()
  let everything = false;                                     // draw it all, wherever the page is: once, before anyone sees it
  function render() {
    const { opening, veeres } = LIGHT_COLOR;
    const open = clock / OPENING.time;      // 0..1: the first streak
    const flash = Math.max(0, 1 - (clock - lastFlash) / BIG.flashTime);
    // Colour and brightness of the flowing light: white for the first clicks,
    // more rainbow as it builds up, all of it in the big spin.
    const colour = Math.max(burst, build * Math.min(0.35 + 0.65 * pulse, 1)), glow = Math.max(burst, 0.5 * pulse, 0.6 * build);
    const bright = BRIGHTNESS * (1 - (1 - BIG.dark) * dark), only = capture && window.__vee?.only, flashing = only === 'shape' ? 1 : BIG.flash * flash * flash;   // only: for tools/build.js
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.clearColor(flashing, flashing, flashing, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);

    if (everything || shown(logo, HALF_H)) {
      const v = lights(logo);
      v.uTint.set(opening);
      v.uS = lay.scale * (1 - sink.x); v.uH = HEIGHT * v.uS;
      v.uBright = bright; v.uFlash = flashing; v.uBurst = Math.min(colour * CLICK_STREAKS, 1);
      v.uSplit[0] += SPLIT.spin * Math.max(burst, 0.5 * build) * RAINBOW_STRENGTH;
      v.uShine[0] = shineAt(shine.t); v.uShine[1] = run.half; v.uShine[2] = shine.t > 0 ? SHINE.bright : 0;
      flowing(logo, glow);
      if (!only) for (let i = 0; i < 2; i++) {
        wordValues.uTime = v.uTime; wordValues.uGather = v.uGather; wordValues.uBright = bright; wordValues.uFlash = flashing;
        drawText(wordValues, words[i], parts[i]);
      }
      gl.enable(gl.DEPTH_TEST);
      metal.use(v);
      logoShape.draw();
      gl.disable(gl.DEPTH_TEST);
    }

    if (ball && shown(aim, HALF_H + 0.5) && !only) {
      const v = lights(aim);
      for (let i = 0; i < 3; i++) v.uTint[i] = LIGHT_COLOR.aim[i];
      v.uBright = bright * Math.min((clock - ballSince) * 2.5, 1);
      v.uFlash = flashing;
      gl.clear(gl.DEPTH_BUFFER_BIT);                          // always in front of the logo
      drawBalls(game.used);
    }

    const { w, h } = frame;
    if (everything || (shown(frame, h.x * 0.56 + 0.05) && open > 0.5 && !only)) {   // it appears at the end of the opening
      const v = lights(frame), [blue, dim] = FRAME.peek, t = TEXTS[frame.index];
      mix(v.uTint, opening, veeres, blue + (1 - blue) * arrived);
      v.uBright = bright * (dim + (1 - dim) * arrived) * Math.min(2 * open - 1, 1);
      v.uHalf[0] = w.x / 2; v.uHalf[1] = h.x / 2;
      v.uLength[0] = v.uLength[1] = frame.len();
      flowing(frame, 0);
      // The letters stretch with the frame.
      const inside = (w.x - 2 * FRAME.bezel) / (RESOLUTIONS[frame.index][0] * pixel - 2 * FRAME.bezel);
      textBox[2] = (t.w / ATLAS.unit / 2) * inside; textBox[3] = t.h / ATLAS.unit / 2;
      textPart[0] = t.x / ATLAS.w; textPart[1] = t.y / ATLAS.h; textPart[2] = t.w / ATLAS.w; textPart[3] = t.h / ATLAS.h;
      v.uFlash = 0;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);      // over whatever is there
      drawText(v, textBox, textPart);
      gl.disable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      v.uFlash = flashing;
      gl.clear(gl.DEPTH_BUFFER_BIT);                          // always in front of the logo
      gl.enable(gl.DEPTH_TEST);
      metal.use(v);
      frameShape.draw();
      gl.disable(gl.DEPTH_TEST);
    }

    if (everything || (shown(mark, HALF_H) && !only)) drawMark(flashing);
    if (plain && traceShown() && !only) drawLiquid();
    if (garageShown() && !only) {
      const g = garagePlace;
      g.cx = bay.cx; g.ground = bay.cy + (GARAGE.ground[lay.portrait ? 1 : 0] - 0.5) * garageHeight;
      g.width = viewWidth; g.height = viewHeight; g.ratio = glCanvas.width / viewWidth; g.scale = quality.liquid;
      g.seen = 1 - (bay.cy - lay.h / 2) / lay.h; g.bright = BRIGHTNESS * GARAGE.bright;
      garage.draw(g);
    }
    if (loadoutShown() && !only) {
      const p = loadoutPlace;
      p.top = stand.cy - loadoutHeight / 2; p.viewWidth = viewWidth; p.viewHeight = viewHeight; p.ratio = glCanvas.width / viewWidth;
      p.seen = 1 - (stand.cy - lay.h / 2) / lay.h; p.bright = BRIGHTNESS * LOADOUT.bright;
      loadout.draw(p);
    }
    if (nowShown() && !only) {
      const scale = glCanvas.width / viewWidth;
      tiles.draw(0, Math.round((viewHeight - floor.cy - nowHeight / 2) * scale), scale, BRIGHTNESS * TILES.bright, split);
    }
  }

  // The V: one model, its two parts drawn one after the other, each in its own place.
  function drawMark(flashing) {
    const { streak, t, pulse } = mark, s = Math.sin(Math.PI * t), red = joined * joined * (3 - 2 * joined);   // s: how bright the streak is
    const v = lights(mark), y = v.uPlace[3], main = v.uMain[1], hit = v.uMainHit[1];
    mix(v.uTint, LIGHT_COLOR.veetrace, LIGHT_COLOR.contact, red);
    v.uS = mark.scale() * (1 - mark.sink.x); v.uH = HEIGHT * v.uS;
    v.uBright = BRIGHTNESS; v.uFlash = flashing; v.uBurst = Math.min(s * streak.rainbow * CLICK_STREAKS, 1);
    flowing(mark, 0.5 * pulse);
    for (let i = 0; i < 6; i++) {
      const n = 4 * i;
      if (i % 3) v.uFlow[n + 2] *= 1 - 0.8 * s;               // the others make way
      else { v.uFlow[n + 1] += (V.streakLength - v.uFlow[n + 1]) * s; v.uFlow[n + 2] += (V.streakBright - v.uFlow[n + 2]) * s; }
    }
    gl.enable(gl.DEPTH_TEST);
    for (mark.part = 0; mark.part < 2; mark.part++) {
      const up = V.up[mark.part] * (1 - joined);
      mark.rotation(v.uRot);
      v.uPlace[3] = y + up * mark.px * 2 / viewHeight;
      v.uMain[1] = main - up; v.uMainHit[1] = hit - up;       // the mouse's light stays at the mouse
      metal.use(v);
      logoShape.draw(mark.part ? chevron : 0, mark.part ? undefined : chevron);
    }
    mark.part = -1;
    gl.disable(gl.DEPTH_TEST);
  }

  // The VeeTrace balls: first the blocks, then the picture, then that onto the canvas.
  const bound = TRACE.far + TRACE.small[1] + 0.35;            // nothing reaches further from the middle
  const fluidValues = {
    ...trace.values, uHot: 4, uFill: TRACE.fill, uStrip: [TRACE.strip, LIGHT.length, TRACE.lights, LIGHT.angle], uDriftSize: [TRACE.soft, DRIFT.length],
    uBound: bound, uRes: new Float32Array(2), uOrigin: new Float32Array(2), uFrom: new Float32Array(4), uSteps: LIQUID_STEPS,
  };
  const DIRTY = [0.62, 0.7, 0.76];
  function drawLiquid(programs = null, hidden = false) {      // hidden: all of it, in the middle, to have it drawn once
    const v = fluidValues, W = glCanvas.width, H = glCanvas.height, k = W / viewWidth;
    // On a slow card the creature gets less still: otherwise the canvas would have to shrink in the middle of it, a visible hitch.
    const scale = quality.liquid * (liquid.creature ? Math.min(quality.liquid / 0.8, 1) : 1) * (1 - (1 - BLACK_SCALE) * liquid.black);
    // The part of the canvas it can cover, px.
    const half = bound * 1.08 * trace.px * k, x = hidden ? W / 2 : trace.cx * k, y = hidden ? H / 2 : H - trace.cy * k;
    const x0 = Math.max(Math.floor(x - half), 0), x1 = Math.min(Math.ceil(x + half), W);
    const y0 = Math.max(Math.floor(y - half), 0), y1 = Math.min(Math.ceil(y + half), H);
    if (x1 <= x0 || y1 <= y0) return;
    const w = Math.ceil((x1 - x0) * scale), h = Math.ceil((y1 - y0) * scale), side = 2 * HALF_H * trace.px * k;

    lights(trace, TRACE.softBright);
    const [, find, light, surface] = programs ?? (liquid.creature && creature ? creature : plain);
    v.uSteps = surface ? BLACK_STEPS : LIQUID_STEPS;
    Object.assign(v, liquid.uniforms());
    v.uTime = trace.values.uTime + trace.run; v.uGather = trace.gather;
    for (let i = 0; i < 3; i++) {
      const c = LIGHT_COLOR.veeres[i] + (LIGHT_COLOR.veetrace[i] - LIGHT_COLOR.veeres[i]) * arrivedTrace;
      v.uTint[i] = c + (DIRTY[i] - c) * liquid.drain;
    }
    v.uBright = BRIGHTNESS * (1 - (1 - BIG.dark) * dark) * (1 - 0.6 * liquid.drain);
    v.uFlash = logo.values.uFlash;
    v.uRes[0] = v.uRes[1] = side * scale;
    v.uOrigin[0] = (x - side / 2 - x0) * scale; v.uOrigin[1] = (y - side / 2 - y0) * scale;
    v.uFound = blocks.tex; v.uShape = shape.tex; v.uPicture = picture.tex;
    v.uFrom[0] = x0; v.uFrom[1] = y0; v.uFrom[2] = scale / picture.w; v.uFrom[3] = scale / picture.h;

    gl.bindFramebuffer(gl.FRAMEBUFFER, blocks.fbo);
    gl.viewport(0, 0, (w + 3) >> 2, (h + 3) >> 2);
    find.use(v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.viewport(0, 0, w, h);
    if (surface) {                                            // only the creature has this pass of its own
      gl.bindFramebuffer(gl.FRAMEBUFFER, shape.fbo);
      surface.use(v);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, picture.fbo);
    light.use(v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(x0, y0, x1 - x0, y1 - y0);
    gl.enable(gl.BLEND);
    copy.use(v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }

  // ---- loop ----------------------------------------------------------------
  let last = null, refresh = 1 / 60;                          // refresh: seconds between two of the screen's
  function tick(nowMs) {
    const rawDt = last === null ? 0 : (nowMs - last) / 1000;
    last = nowMs;
    if (!capture && !lost && quality.tick(rawDt, refresh, traceShown() || garageShown())) applyQuality();
    lenis?.raf(nowMs);                                        // scroll first, then places, then draw
    const y = measure();
    if (rawDt > 0 && !lost) {
      const v = scrolled === null ? 0 : (y - scrolled) / lay.pxPerUnit / rawDt;
      scrollV += (Math.min(Math.max(v, -15), 15) - scrollV) * (1 - Math.exp(-rawDt * 12));
      update(Math.min(rawDt, 1 / 20));
    }
    scrolled = y;
    if (lost) return;                                         // without graphics everything waits where it is
    quality.begin();
    render();
    quality.end();
  }

  // Runs every screen refresh. Draws in all of them, or evenly in every so many if even the
  // lowest resolution isn't fast enough (quality.js).
  let running = false, before = 0, waited = 0, count = 0;
  const gaps = new Float64Array(32);                          // ms between the last refreshes
  function loop(t) {
    if (document.hidden) { running = false; return; }
    requestAnimationFrame(loop);
    if (before) gaps[count++ % 32] = t - before;
    before = t;
    // The quick ones tell the screen's own speed, also when drawing can't keep up.
    if (count % 32 === 0 && count) { gaps.sort(); refresh = Math.min(gaps[8], 17) / 1000; }
    if (++waited < quality.every) return;
    waited = 0;
    tick(t);
  }
  function play() {
    if (running || document.hidden) return;
    running = true; last = null; before = 0;                  // the time away doesn't count
    requestAnimationFrame(loop);
  }

  window.__vee = { live: true, get liquidReady() { return !!(plain && creature); }, get quality() { return [quality.ratio, quality.liquid, quality.every].map((e) => e.toFixed(2)).join(' '); }, liquid, mark, get joined() { return joined; }, aim, game, garage, tiles, loadout, frame: tick, setPointer, leave, click, yaw, pitch, spin, shine, get state() { return { light: [lx.x, ly.x], gather: logo.gather, split, burst, clicks, resolution: frame.index, size: [frame.w.x, frame.h.x], cy: frame.cy, scrollV }; } };

  // Everything of the opening, VeeRes and the V is drawn once before it shows. Then it appears from
  // black; only if the still picture is there already (after 3 s, css) it takes its place.
  if (!lost) {
    everything = true; render(); everything = false;
    prepareLiquid().catch((e) => { if (e) throw e; }).finally(fillNow);
    await caughtUp(gl);
    if (!lost) render();
    await new Promise((r) => requestAnimationFrame(r));
    if (!lost) page.add('live', ...(getComputedStyle(document.querySelector('.still-open')).opacity > 0 ? [] : ['appear']));
    setTimeout(() => page.remove('appear'), 600);             // the fade is over: takes its layers away
  }
  if (!capture) {
    document.addEventListener('visibilitychange', play);
    play();
  }
}
