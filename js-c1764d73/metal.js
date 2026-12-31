// The logo and the VeeRes frame: real 3D models, drawn with ordinary triangles and the
// graphics card's own anti-aliasing. One program for both. Also the flat letters behind them.
//
// Both are a plate with an outline, a rounded rim and a bevel. The logo's points come ready
// from assets/logo.bin (tools/mesh.mjs). The frame's are made here: each belongs to a corner
// and the vertex shader puts it in place, so the frame stretches without bending its corners.
import { LIGHTS, STUDIO } from './lights.js';

// From world units, turned by uRot, to the screen.
const PLACE = /* glsl */ `
const float CAM_Z = 10.0, FOVY = 0.18;   // CAM_Z * FOVY = 1.8 = half screen height at z = 0
uniform mat3 uRot;           // world -> object
uniform vec4 uPlace;         // half the object's screen (3.6 world units high) and its centre, both in canvases -1..1
vec4 onScreen(vec3 p) {
  float w = CAM_Z - p.z;
  return vec4(p.xy / FOVY * uPlace.xy + uPlace.zw * w, -0.3 * p.z * w, w);
}`;

export const METAL_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec4 a;
layout(location = 1) in vec4 b;
layout(location = 2) in vec4 c;
uniform bool  uFrame;        // the frame, or else the logo
uniform float uS;            // size: world units per logo unit
uniform float uH;            // half thickness, world units
uniform vec2  uHalf;         // frame: half size, world units
uniform vec2  uBezel;        // frame: width of the bezel, corner radius: world units
out vec3 vP;                 // place, world units
out vec3 vThick;             // thickness here without the rim, and its slope
out vec4 vEdge;              // distance in from the outline (logo units), outward direction, height above the middle (world units)
out vec4 vPath;              // position along the outline: as (cos, sin) or as itself; which set of flowing lights
${PLACE}
void main() {
  vec2 q;
  float up;                  // height, 1 = as thick as it gets here
  if (uFrame) {              // a: corner, direction from its centre; b: across the bezel -1..1, height, which corner, how far round it
    float r = uBezel.y - 0.5 * uBezel.x, side = clamp(b.x * 1e4, -1.0, 1.0), x = abs(b.x);
    vec2 to = uHalf - uBezel.y;
    float bend = r * 1.5707963, quarter = to.x + to.y + bend;
    q = (a.xy * to + a.zw * (r + 0.5 * uBezel.x * b.x)) / uS;
    up = b.y;
    vThick = uH * vec3(1.0 - 0.4 * x * x, -0.8 * b.x / (0.5 * uBezel.x) * a.zw);
    vEdge.xyz = vec3((1.0 - x) * 0.5 * uBezel.x / uS, a.zw * side);
    vPath = vec4(0.0, 0.0, (b.z * quarter + (mod(b.z, 2.0) < 0.5 ? to.y : to.x) + bend * b.w) / (4.0 * quarter), b.x > 0.0 ? 0.0 : 1.0);
  } else {                   // see vertex() in tools/mesh.mjs
    q = a.xy * 1.5;
    up = c.z;
    vThick = vec3(a.z * uH, vec2(a.w, b.x) * 16.0 * uH / uS);
    vEdge.xyz = vec3(b.y * 0.5, b.zw);
    vPath = vec4(c.xy, 0.0, c.w);
  }
  vEdge.w = up * vThick.x * (gl_InstanceID == 0 ? 1.0 : -1.0);   // the back mirrors the front
  vP = vec3(q * uS, vEdge.w) * uRot;
  gl_Position = onScreen(vP);
}`;

export const METAL_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vP, vThick;
in vec4 vEdge, vPath;
out vec4 o;
uniform bool  uFrame;
uniform float uS;
uniform mat3  uRot;
uniform float uRim;          // width of the rounded rim, logo units
uniform vec2  uLength;       // outline length per set of flowing lights, logo units
uniform vec4  uFlow[6];      // flowing light, 3 per set: position 0..1, length (logo units), brightness, -
uniform float uBurst;        // 0..1: click streaks
uniform float uFlash;        // 0..1: white behind, the metal a black silhouette
${LIGHTS}

float near(float low, float high, float x, float px) {        // smoothstep, never sharper than a pixel
  float m = 0.5 * (low + high), w = length(vec2(0.5 * (high - low), 0.5 * px));
  return smoothstep(m - w, m + w, x);
}

// Light flowing along the edges. depth: distance in from the outline (logo units), rim: how
// much this point is rim.
vec3 flow(float depth, float rim) {
  float at = uFrame ? vPath.z : atan(vPath.y, vPath.x) / 6.2831853;
  int part = vPath.w > 0.5 ? 1 : 0;
  float len = part == 1 ? uLength.y : uLength.x, split = (length(uSplit) * 0.8 + uHint) / 0.45, px = fwidth(depth);
  vec2 waves = at * (uFrame ? 6.2831853 * vec2(8.0, 3.0) : len * vec2(4.0, 1.7));   // the frame: whole waves, no seam
  // A thread just inside the edge that swells and thins like a liquid.
  float off = depth - 0.056 - 0.014 * sin(waves.x - uTime * 0.7) * sin(waves.y + uTime * 0.43);
  vec3 col = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec4 f = uFlow[part * 3 + i];
    float x = (fract(at - f.x + 0.5) - 0.5) * len / f.y;
    x *= x < 0.0 ? 0.6 : 1.0;                              // longer tail behind
    vec3 a = max(1.0 - pow(vec3(x) + split * vec3(-1.0, 0.0, 1.0), vec3(2.0)), 0.0);
    a = a * a * f.z;
    vec3 c = mix(vec3(1.0), spectrum(0.5 - 0.5 * x) * 1.3, uBurst);
    vec3 w = 0.02 * a + 1e-4, soft = sqrt(0.36 * w * w + px * px);
    vec3 line = smoothstep(-0.5, 0.5, (off + 0.7 * w) / soft) - smoothstep(-0.5, 0.5, (off - 0.7 * w) / soft);
    col += c * (rim * a + line * min(a * 3.0, 1.0) * 1.2);
  }
  return col;
}

void main() {
  float inside = max(vEdge.x, 0.0), depth = inside / uRim;
  // The rim and the face are each smooth on their own; mixed only where they meet.
  float T = max(vThick.x, 1e-3), z = vEdge.w, w = uRim * uS;
  vec2 out_ = vEdge.yz / (length(vEdge.yz) + 1e-5);
  vec3 round_ = vec3(out_ - w * 2.0 * z * z / (T * T * T) * vThick.yz, 2.0 * w * z / (T * T));
  vec3 flat_ = vec3(-vThick.yz, z < 0.0 ? -1.0 : 1.0);
  float face = smoothstep(0.5, 1.5, depth);
  vec3 n = normalize(mix(normalize(round_), normalize(flat_), face)) * uRot;
  // Against specks on the very edge, only while facing forward.
  n = normalize(vec3(n.xy, max(n.z, mix(-1.0, 0.3, smoothstep(0.9, 0.99, uRot[2][2])))));

  vec3 r = reflect(normalize(vP - vec3(0.0, 0.0, 10.0)), n);
  vec2 h = vP.xy + r.xy / max(r.z, 0.02) * (uStrip.z - vP.z);
  hx = dFdx(h); hy = dFdy(h);
  // Only what is in front can be reflected. Grazing reflections go dark, and so does the
  // crease between rim and face.
  float shown = r.z > 0.02 ? smoothstep(4.5, 2.5, length(h - vP.xy)) * max(0.0, 1.0 - 6.0 * face * (1.0 - face)) : 0.0;
  float px = fwidth(n.z);
  float rim = near(0.2, 0.3, n.z, px) * (1.0 - near(0.58, 0.68, n.z, px)) * smoothstep(1.5, 1.0, depth);
  rim = max(rim, 0.8 * (1.0 - near(0.12, 0.24, n.z, px)));      // turned away: where the surface curves out of sight
  vec3 col = shade(vP, n, r, h, mainStrips(h), shown, vec3(uRot[0][2], uRot[1][2], uRot[2][2]), rim, flow(inside, rim));
  o = vec4(dithered(min(tinted(col), 1.0) * (1.0 - uFlash)), 1.0);
}`;

// The balls of Aim: one model, drawn as many times as there are balls. A program of its own, so the
// logo doesn't have to wait for it.
export const BALL_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec4 a;             // a point of a ball of radius 1
uniform vec4 uBalls[48];     // each: place, radius, world units (MOST in aim.js)
out vec3 vP, vN;
${PLACE}
void main() {
  vec4 ball = uBalls[gl_InstanceID];
  vN = a.xyz;
  vP = (ball.xyz + a.xyz * ball.w) * uRot;
  gl_Position = onScreen(vP);
}`;

export const BALL_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vP, vN;
out vec4 o;
uniform float uFlash;
${LIGHTS}
${STUDIO}
void main() {
  vec3 n = normalize(vN), r = reflect(normalize(vP - vec3(0.0, 0.0, 10.0)), n);
  vec2 h = 0.5 * vP.xy + uStrip.z * dome(r);
  hx = dFdx(h); hy = dFdy(h);
  float edge = 1.4 * (1.0 - smoothstep(0.08, 0.36, n.z));
  vec3 col = shade(vP, n, r, h, mainStrips(h), 1.0, vec3(0.0, 0.0, 1.0), edge, vec3(1.7 * studio(r)));
  o = vec4(dithered(min(tinted(col), 1.0) * (1.0 - uFlash)), 1.0);
}`;

// VEE / BEE, and the resolution inside the frame: a flat picture, lit from behind the metal.
export const LETTERS_VERT = /* glsl */ `#version 300 es
precision highp float;
uniform vec4 uBox;           // centre and half size, world units
uniform vec4 uPart;          // its part of the picture: from, size
out vec2 vUv;
out vec3 vP;
${PLACE}
void main() {
  vec2 k = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vUv = uPart.xy + uPart.zw * vec2(k.x, 1.0 - k.y);
  vP = vec3(uBox.xy + uBox.zw * (k * 2.0 - 1.0), 0.0) * uRot;
  gl_Position = onScreen(vP);
}`;

export const LETTERS_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vP;
out vec4 o;
uniform sampler2D uType;
uniform vec3 uType0;         // always, straight under the main light, under a drifting one
uniform vec4 uShine;         // band of light: position, half width, brightness, tilt
uniform float uFlash;
${LIGHTS}
void main() {
  float ink = texture(uType, vUv).r;
  vec2 p = vP.xy, r = (p - uMain - uSplit) / uFall.y, g = (p - uMain) / uFall.y, b = (p - uMain + uSplit) / uFall.y;
  float soft = 0.0;                                        // the drifting lights pass over them too
  for (int i = 0; i < 2; i++) { vec2 d = (p - uDrift[i].xy * vec2(1.7, 0.6)) / (uFall.y * 1.3); soft += exp(-dot(d, d)); }
  vec3 back = ink * uBright * (uType0.x + uType0.z * soft + uType0.y * exp(-vec3(dot(r, r), dot(g, g), dot(b, b))));
  // The shine: soft on both sides, red and blue a touch apart so its edges are faintly
  // coloured. Added like a second light, so it never burns out.
  float across = (p.x * cos(uShine.w) + p.y * sin(uShine.w) - uShine.x) / uShine.y;
  vec3 a3 = vec3(across) + vec3(0.04, 0.0, -0.04), band = max(1.0 - a3 * a3, 0.0);
  back = 1.0 - (1.0 - min(back, 1.0)) * (1.0 - ink * uShine.z * uBright * vec3(0.96, 0.98, 1.0) * band * band);
  o = vec4(dithered(mix(tinted(back), vec3(1.0), uFlash)), 1.0);
}`;

// ---------------------------------------------------------------- the models
// Unpacks assets/logo.bin: { paths: per part [x, y, position 0..1, ...], lengths, points, triangles }.
export async function loadLogo(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const data = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const [n0, n1, points, corners] = new Uint32Array(data, 0, 4);
  const lengths = new Float32Array(data, 16, 2), lines = new Float32Array(data, 24, 3 * (n0 + n1));
  const packed = new Int16Array(data, 24 + lines.byteLength), xs = new Int16Array(points * 12), triangles = new Uint16Array(corners);
  let sum = 0;
  for (let k = 0, i = 0; k < 12; k++) for (let j = 0; j < points; j++) xs[j * 12 + k] = sum += packed[i++];
  sum = 0;
  for (let i = 0; i < corners; i++) triangles[i] = sum += packed[points * 12 + i];
  return { paths: [lines.subarray(0, 3 * n0), lines.subarray(3 * n0)], lengths, points: xs, triangles };
}

// The frame: rim: its width as a part of half the bezel.
export function frameModel(rim) {
  const half = [...[0, 1, 2, 3, 4, 5, 6].map((i) => [1 - rim * (i / 6) ** 2, i / 6]), ...[0.7, 0.55, 0.4, 0.25, 0.12].map((x) => [x * (1 - rim), 1])];
  const across = [...half, [0, 1], ...half.map(([x, up]) => [-x, up]).reverse()], STEPS = 16, points = [], triangles = [];
  let rows = 0;
  for (let k = 0; k <= 4; k++) for (let i = 0; i <= (k < 4 ? STEPS : 0); i++, rows++) {   // the first row again at the end
    const a = ((k + i / STEPS) * Math.PI) / 2, corner = [[1, 1], [-1, 1], [-1, -1], [1, -1]][k % 4];
    for (const [x, up] of across) points.push(...corner, Math.cos(a), Math.sin(a), x, up, k, i / STEPS, 0, 0, 0, 0);
  }
  const n = across.length;
  for (let r = 0; r + 1 < rows; r++) for (let i = 0; i + 1 < n; i++) {
    const a = r * n + i;
    triangles.push(a, a + 1, a + n + 1, a, a + n + 1, a + n);
  }
  return { points: new Float32Array(points), triangles: new Uint16Array(triangles) };
}
