// The liquid chrome of VeeTrace: a big ball, small ones, arms and tentacles as one distance
// field, in world units. What the numbers mean: trace.js. Drawn in two passes:
//   FIND    a sixteenth of the pixels: for each block of 4 x 4, how far away the surface can
//           start at the earliest, and which shapes are near enough to matter there
//   LIQUID  every pixel: a few steps from there, then lit once. Only on an edge, where a
//           pixel shows the front shape and what is behind it, twice.
// Both exist twice: the liquid itself, and one that also knows tentacles and black (CREATURE), for
// the easter egg. Two smaller programs compile side by side.
import { LIGHTS, STUDIO } from './lights.js';
import { POINTS, TENTACLES, DROPS } from './tentacles.js';

const CURVES = TENTACLES * (POINTS - 2);

export const SCREEN_VERT = /* glsl */ `#version 300 es
void main() { gl_Position = vec4(vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0, 0.0, 1.0); }`;

const FIELD = (camera, creature) => /* glsl */ `#version 300 es
${creature ? '#define CREATURE' : ''}
precision highp float;
precision highp int;
precision highp usampler2D;
const float CAM_Z = ${camera.toFixed(4)}, FOVY = ${(1.8 / camera).toFixed(6)};   // their product is 1.8: half the screen's height at z = 0
uniform vec2 uRes;           // size of the object's own screen (3.6 world units high), px
uniform vec2 uOrigin;        // its bottom left corner in the picture, px
uniform mat3 uRot;           // world -> object
uniform int  uCount;
uniform vec4 uSite[16];      // place, radius
uniform vec4 uArm[16];       // end of the ball's half, start of the site's half (0..1), thinnest radius, drop at the tip
uniform vec4 uPull[16];      // widening at the site, how far the green has come (0..1), how green, start (part of the way to the site)
uniform vec4 uBend[16];      // sideways bend, drop on the site's half
uniform vec4 uBall;          // radius, how much its surface moves, radius of an arm's root, time
uniform float uBlend;        // how far shapes melt together
#ifdef CREATURE
uniform int  uCurves;        // of all tentacles together, 0 when none show
uniform vec4 uTent[${TENTACLES * POINTS}];      // the points they run along (tentacles.js): place, thickness
uniform float uTip[${TENTACLES}];      // the drop at each tip
uniform int  uDrops;         // drops that tore off
uniform vec4 uDrop[${DROPS}];
uniform vec2 uGoo;           // how much the body is folded (0..1), and the time for it
#endif
uniform int  uRipples;       // ripples from clicks, running over the big ball
uniform vec4 uRipple[8];     // where they started (direction, turns along), age in seconds
uniform float uRippleAmp[8];
uniform float uCare;         // step size: smaller for a wilder surface

vec3 ray(vec2 frag) {        // from the camera through a point of the picture
  vec2 ndc = (frag - uOrigin) / uRes * 2.0 - 1.0;
  return normalize(vec3(ndc.x * uRes.x / uRes.y * FOVY, ndc.y * FOVY, -1.0));
}
float pixel() { return 2.0 * FOVY / uRes.y; }   // size of a pixel at distance 1

// Only what is close enough to these rays to touch or bend anything on them.
int sites[16], arms[16];
int nSites, nArms;
#ifdef CREATURE
int curves[${CURVES}], drops[${DROPS}];
int nCurves, nDrops;
#endif
bool ball;

// Smooth union. Cubic: reflections stay smooth where the blend begins, too.
float melt(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * h * k / 6.0;
}
float blendOf(int i) { return min(uBlend, uSite[i].w * 1.1); }

#ifdef CREATURE
// The black body: twisted, with round folds and tight creases between them that creep around.
float foldsF(vec3 d) {
  float t = uGoo.y, a = 1.5 * d.y + 0.6 * sin(0.31 * t), c = cos(a), s = sin(a);
  vec3 e = vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
  e += 0.42 * sin(2.2 * e.yzx + vec3(0.5, 0.37, 0.61) * t);
  e += 0.17 * sin(3.9 * e.zxy + vec3(-0.43, 0.7, 0.33) * t);
  float u = sin(3.6 * e.x + 1.1 * e.y + 0.4 * t), v = sin(3.3 * e.z - 1.7 * e.x + 1.3 * e.y - 0.33 * t);
  return 0.1 * sqrt(u * u + 0.03) + 0.085 * sqrt(v * v + 0.03) + 0.05 * sin(1.9 * e.y - 1.6 * e.x + 0.27 * t) - 0.1;
}
#endif

float ballF(vec3 p) {
  vec3 d = uRot * p / (length(p) + 1e-4);
  float t = uBall.w;
  float w = sin(2.6 * d.x + t + 1.3 * sin(1.7 * d.y - 0.6 * t)) + sin(2.9 * d.y - 0.8 * t + 1.2 * sin(2.1 * d.z + 0.5 * t))
          + sin(2.4 * d.z + 0.7 * t + 1.4 * sin(1.9 * d.x + 0.4 * t));
  float h = 0.0;
  for (int i = 0; i < uRipples; i++) {
    // A ring that runs outward, dies out. Rounded in its middle.
    vec3 c = d - uRipple[i].xyz;
    float age = uRipple[i].w, x = sqrt(dot(c, c) + 0.06) - 0.25 - 1.1 * age;
    h += uRippleAmp[i] * (1.0 - exp(-7.0 * age)) * exp(-1.7 * age) * -cos(5.0 * x) * exp(-5.0 * x * x);
  }
#ifdef CREATURE
  if (uGoo.x > 0.0) h += length(p) - uBall.x > 0.4 ? 0.13 * uGoo.x : uGoo.x * foldsF(d);   // far away: only how high they get
#endif
  return length(p) - uBall.x - uBall.y * w - h;
}

#ifdef CREATURE
// Curve i of the tentacles, from A to C, pulled toward B. The curves of one tentacle join
// smoothly: each starts and ends halfway between two of its points. w: thickness.
void curve(int i, out vec4 A, out vec4 B, out vec4 C) {
  int part = i % ${POINTS - 2}, e = i / ${POINTS - 2} * ${POINTS} + part;
  B = uTent[e + 1];
  A = part == 0 ? uTent[e] : 0.5 * (uTent[e] + B);
  C = part == ${POINTS - 3} ? uTent[e + 2] : 0.5 * (B + uTent[e + 2]);
}
// It melts into the rest: far at the root, hardly at the tip. at: where on the tentacle, 0..1.
float soft(float at) { return mix(0.2, 0.05, sqrt(at)); }

// Distance to its middle line; r: how thick it is there. Further away than most: only that.
float curveF(int i, vec3 p, float most, out float at, out float r) {
  vec4 A, B, C;
  curve(i, A, B, C);
  vec3 b = B.xyz - A.xyz, c = A.xyz - 2.0 * B.xyz + C.xyz, q = C.xyz - A.xyz;
  // The closest point: from a straight line, a few steps to the curve.
  float t = clamp(dot(p - A.xyz, q) / (dot(q, q) + 1e-6), 0.0, 1.0);
  if (length(A.xyz + q * t - p) - 0.25 * length(c) - max(max(A.w, B.w), C.w) - 0.04 > most) { at = r = 0.0; return 1e3; }
  for (int k = 0; k < 3; k++) {
    vec3 v = 2.0 * (b + c * t), w = A.xyz + (2.0 * b + c * t) * t - p;
    float vv = dot(v, v) + 1e-6;
    t = clamp(t - dot(w, v) / max(vv + 2.0 * dot(w, c), 0.4 * vv), 0.0, 1.0);
  }
  int part = i % ${POINTS - 2};
  at = (float(part) + t) / ${POINTS - 2}.0;
  r = mix(mix(A.w, B.w, t), mix(B.w, C.w, t), t);
  if (part == ${POINTS - 3}) {                      // the drop at its tip
    float drop = uTip[i / ${POINTS - 2}], g = (1.0 - t) * length(q) / (2.3 * drop + 1e-3);   // a long one, like a tear
    r += drop * exp(-g * g);
  }
  return length(A.xyz + (2.0 * b + c * t) * t - p);
}
#endif

// An arm widening into its site, 0..1. Level at the end, or it would leave a crease.
float widen(float t) { float c = t * t * t; return c * c * (7.0 - 6.0 * t); }

// at: where p is along the arm, not limited to 0..1.
float armF(int i, vec3 p, out float at) {
  vec4 a = uArm[i], u = uPull[i], b = uBend[i];
  vec3 A = uSite[i].xyz * u.w, d = uSite[i].xyz - A;
  float L2 = dot(d, d), L = sqrt(L2);
  at = dot(p - A, d) / L2;
  vec2 t = vec2(clamp(at, 0.0, a.x), clamp(at, a.y, 1.0)), s = 1.0 - t;   // the ball's half, the site's half
  vec2 drop = vec2(a.w, b.w), g = vec2(a.x - t.x, t.y - a.y) * L / (1.3 * drop + 1e-3);
  vec2 r = a.z + uBall.z * s * s * s + u.x * vec2(widen(t.x), widen(t.y)) + drop * exp(-g * g);
  return min(length(p - A - d * t.x - b.xyz * 4.0 * t.x * s.x) - r.x, length(p - A - d * t.y - b.xyz * 4.0 * t.y * s.y) - r.y);
}

float bodyF(vec3 p) {
  float f = ball ? ballF(p) : 1e3, at;
#ifdef CREATURE
  // Of the curves of one tentacle the one whose middle is closest counts. By the closest
  // surface, the round end of a curve would show as a scar where two of them join.
  float one = 1e3, thick = 0.0, k = 0.05, r;
  for (int j = 0; j < nCurves; j++) {
    float g = curveF(curves[j], p, f + 0.2, at, r);
    if (g < one) { one = g; thick = r; k = soft(at); }
    if (j == nCurves - 1 || curves[j + 1] / ${POINTS - 2} != curves[j] / ${POINTS - 2}) { f = melt(f, one - thick, k); one = 1e3; }
  }
#endif
  for (int j = 0; j < nArms; j++) f = melt(f, armF(arms[j], p, at), uBlend);
  for (int j = 0; j < nSites; j++) { int i = sites[j]; f = melt(f, length(p - uSite[i].xyz) - uSite[i].w, blendOf(i)); }
#ifdef CREATURE
  for (int j = 0; j < nDrops; j++) f = melt(f, length(p - uDrop[drops[j]].xyz) - uDrop[drops[j]].w, 0.09);
#endif
  return f;
}
`;

// Result per block: distance (as bits; 0: nothing here), sites and arms (16 bits each),
// curves of the tentacles 0-31, and: whether the big ball matters (1 bit), curves 32-55, drops.
export const findFrag = (camera, creature) => FIELD(camera, creature) + /* glsl */ `
uniform float uBound;        // everything is within this distance of the middle
out uvec4 o;
void main() {
  o = uvec4(0u);
  vec3 ro = vec3(0.0, 0.0, CAM_Z), rd = ray(gl_FragCoord.xy * 4.0);
  float wide = 2.9 * pixel();                              // half the block's diagonal at distance 1
  float bound = uBound + wide * CAM_Z, b = -dot(ro, rd), h = bound * bound - dot(ro, ro) + b * b;
  if (h < 0.0) return;
  float t = b - sqrt(h), end = b + sqrt(h), room = wide * end;

  // What comes near these rays: the blend counts, or shapes get cut off.
  float pad = uBlend + 0.02 + room, high = 3.0 * uBall.y;   // high: how far the ball's surface can stick out
  uint near = 0u;
  nSites = nArms = 0;
  for (int i = 0; i < uRipples; i++) high += uRippleAmp[i] * exp(-1.7 * uRipple[i].w);
  ball = length(cross(ro, rd)) - uBall.x - high < pad;
#ifdef CREATURE
  uint low = 0u, high2 = 0u;
  nCurves = nDrops = 0;
  high += 0.13 * uGoo.x;
  ball = length(cross(ro, rd)) - uBall.x - high < pad;
  // Where the ray is surely inside the body for this whole block: what is further is hidden.
  float core = max(uBall.x - high - room, 0.0), away = length(cross(ro, rd));
  float hidden = away < core ? -dot(ro, rd) - sqrt(core * core - away * away) + 0.03 : 1e3;
  for (int i = 0; i < uCurves; i++) {
    vec4 A, B, C;
    curve(i, A, B, C);
    // Closest the ray gets to the line from A to C; the curve is never further from that than off.
    vec3 u = C.xyz - A.xyz, w = A.xyz - ro;
    float b = dot(u, rd), s = clamp((b * dot(rd, w) - dot(u, w)) / max(dot(u, u) - b * b, 1e-5), 0.0, 1.0), off = 0.25 * length(A.xyz - 2.0 * B.xyz + C.xyz);
    float r = max(max(A.w, B.w), C.w) + (i % ${POINTS - 2} == ${POINTS - 3} ? uTip[i / ${POINTS - 2}] : 0.0);
    float k = soft(float(i % ${POINTS - 2}) / ${POINTS - 2}.0) + 0.03;
    if (length(cross(w + u * s, rd)) - r - off < k + room && min(min(dot(A.xyz, rd), dot(B.xyz, rd)), dot(C.xyz, rd)) - dot(ro, rd) - r - k < hidden) {
      curves[nCurves++] = i;
      if (i < 32) low |= 1u << i; else high2 |= 1u << (i - 31);
    }
  }
  for (int i = 0; i < uDrops; i++)
    if (length(cross(uDrop[i].xyz - ro, rd)) - uDrop[i].w < 0.12 + room && dot(uDrop[i].xyz - ro, rd) - uDrop[i].w - 0.12 < hidden) { drops[nDrops++] = i; high2 |= 1u << (i + 25); }
#endif
  for (int i = 0; i < uCount; i++) {
    vec3 S = uSite[i].xyz;
    if (length(cross(S - ro, rd)) - uSite[i].w < blendOf(i) + 0.07 + room) { sites[nSites++] = i; near |= 1u << i; }
    // Closest the ray gets to the arm's line.
    vec3 A = S * uPull[i].w, u = (S - A) * (uArm[i].y < 0.999 ? 1.0 : uArm[i].x), w = A - ro;
    float b = dot(u, rd), s = clamp((b * dot(rd, w) - dot(u, w)) / max(dot(u, u) - b * b, 1e-5), 0.0, 1.0);
    float thickest = max(uArm[i].z, 0.0) + uBall.z + max(uPull[i].x, uArm[i].w) + length(uBend[i].xyz);
    if (length(cross(A + u * s - ro, rd)) - thickest < pad) { arms[nArms++] = i; near |= 65536u << i; }
  }
#ifdef CREATURE
  if (!ball && nSites + nArms + nCurves + nDrops == 0) return;
  o.b = low; o.a = high2;
#else
  if (!ball && nSites + nArms == 0) return;
#endif
  // As far as the whole block can go without touching anything.
#ifdef CREATURE
  const int most = 28;       // stopping early is fine: the next pass goes on from there
#else
  const int most = 64;
#endif
  for (int i = 0; i < most && t < end; i++) {
    float f = bodyF(ro + rd * t) - wide * t;
    if (f < 0.25 * wide * t) break;
    t += f * uCare;
  }
  if (t < end) { o.r = floatBitsToUint(t); o.g = near; o.a |= ball ? 1u : 0u; }
}`;

// The black creature takes long to compile, so its second pass is split in two that compile next
// to each other: shapeFrag finds the surface, lightFrag lights it. The green does both at once.
const FOUND = /* glsl */ `
uniform usampler2D uFound;
void unpack(uvec4 found) {
  nSites = nArms = 0;
  ball = (found.a & 1u) == 1u;
  for (int i = 0; i < uCount; i++) {
    if ((found.g >> i & 1u) == 1u) sites[nSites++] = i;
    if ((found.g >> (i + 16) & 1u) == 1u) arms[nArms++] = i;
  }
#ifdef CREATURE
  nCurves = nDrops = 0;
  for (int i = 0; i < uCurves; i++) if (((i < 32 ? found.b >> i : found.a >> (i - 31)) & 1u) == 1u) curves[nCurves++] = i;
  for (int i = 0; i < uDrops; i++) if ((found.a >> (i + 25) & 1u) == 1u) drops[nDrops++] = i;
#endif
}
`;

const LIGHTING = /* glsl */ `
uniform vec2  uCoat;         // the black: it reaches out this far from the middle, and has gone again up to here
uniform float uFlash;
${LIGHTS}

${STUDIO}
#ifdef CREATURE
// What the black mirrors: a big window up left with a bar in it, a tall one on the right, a
// low one underneath. Hard edges, nothing in between.
float windows(vec3 r) {
  vec2 d = turn(dome(r), 0.16), a = d - vec2(-0.5, 0.62), b = d - vec2(0.95, 0.12), c = d - vec2(0.1, -1.05);
  float s = 0.008 + 0.5 * length(vec2(length(hx), length(hy))) / uStrip.z;
  float big = smoothstep(s, -s, stripD(a, vec2(0.36, 0.27), 0.05)) * smoothstep(-s, s, abs(a.x - 0.08) - 0.018) * (0.86 + 0.5 * a.y);
  float tall = smoothstep(s, -s, stripD(b, vec2(0.1, 0.5), 0.04)) * 0.7;
  float under = smoothstep(s, -s, stripD(c, vec2(0.6, 0.07), 0.04)) * 0.4;
  return big + tall + under;
}
#endif

vec2 reflected(vec3 p, vec3 r) { return 0.95 * p.xy + uStrip.z * dome(r); }   // where on the lights' plane

vec3 lit(vec3 p, vec3 rd, vec3 n) {
  vec3 r = reflect(rd, n);
  vec2 h = reflected(p, r);
  vec3 strips = mainStrips(h);
  float v = clamp(dot(n, -rd), 0.0, 1.0), side = dot(n.xy, vec2(-0.55, 0.83)) / (length(n.xy) + 1e-4);
  float up = max(side, 0.0), down = max(-side, 0.0), room = studio(r);
  bool ahead = r.z > -0.8;
  float away = mix(0.45, 1.0, smoothstep(-1.5, 0.6, p.z));   // farther is darker
#ifdef CREATURE
  // The border between chrome and black runs outward from the middle, uneven like a liquid.
  float reach = length(p) + 0.05 * sin(9.0 * p.x + uBall.w) + 0.05 * sin(8.0 * p.y - 1.3 * uBall.w) + 0.04 * sin(10.0 * p.z);
  float black = smoothstep(uCoat.x, uCoat.x - 0.12, reach) * smoothstep(uCoat.y, uCoat.y + 0.08, reach);
#else
  const float black = 0.0;
#endif
  vec3 col = vec3(0.0);
  if (black < 1.0) {
    // The green that flows through the metal: up to the front along each arm, then through its site.
    float green = 0.0, wave = 0.0;
    for (int j = 0; j < nArms; j++) {
      vec4 u = uPull[arms[j]];
      if (u.z < 0.01) continue;
      float at, d = min(armF(arms[j], p, at), length(p - uSite[arms[j]].xyz) - uSite[arms[j]].w);
      float here = u.z * smoothstep(0.07, 0.0, d) * smoothstep(uBall.x, uBall.x + 0.2, length(p));
      green = max(green, here * smoothstep(u.y, u.y - 0.12, at));
      wave = max(wave, here * smoothstep(0.1, 0.0, abs(at - u.y + 0.05)));
    }
    float top = max(dot(n, normalize(vec3(-0.45, 0.65, 0.6))), 0.0);
    // Edges on two sides only, so it is no outline.
    float rim = smoothstep(0.5, 0.25, v) * smoothstep(0.0, 0.2, v) * (0.06 + 0.8 * up * up * up + 0.6 * pow(down, 5.0));
    vec3 c = shade(p, n, r, h, strips, ahead ? smoothstep(4.5, 2.5, length(h - p.xy)) : 0.0, vec3(0.0, 0.0, 1.0), rim, vec3(room + green * (0.1 + 0.55 * top * top) + 0.5 * wave));
    c *= away;
#ifdef CREATURE
    c += step(0.0, uCoat.y) * 0.5 * smoothstep(0.14, 0.0, abs(reach - uCoat.y));   // where the green pushes the black away
#endif
    col += (1.0 - black) * min(tinted(c), 1.0);
  }
#ifdef CREATURE
  if (black > 0.0) {         // wet: deep black, large sharp windows, and a thin cold light on some edges
    float edge = smoothstep(0.34, 0.2, v);
    edge *= edge * (0.08 + 0.5 * up * up + 0.3 * down * down * down);
    vec3 c = vec3(windows(r) + (ahead ? strips.g : 0.0)) + vec3(0.62, 0.8, 1.0) * edge;
    col += black * min(c * uBright * max(away, 0.8), 1.0);
  }
#endif
  return col;
}
void sizes(vec3 p, vec3 rd, vec3 n) {                         // of a pixel, on the lights' plane
  vec2 h = reflected(p, reflect(rd, n));
  hx = dFdx(h); hy = dFdy(h);
  hx *= min(1.0, 0.25 / (length(hx) + 1e-5)); hy *= min(1.0, 0.25 / (length(hy) + 1e-5));   // next to another shape these say nothing
}
`;

const MARCHING = /* glsl */ `
uniform float uBound;
uniform int   uSteps;        // most steps per pixel
uniform int   uZero;         // always 0: a loop up to 4 + uZero stays a loop. Written out four times, the driver needs longer for it
vec3 corner(int i) { return 2.0 * vec3(float(((i + 3) >> 1) & 1), float((i >> 1) & 1), float(i & 1)) - 1.0; }
// Never quite edge-on: a pixel on the edge shows a little of what faces the camera, too.
vec3 facing(vec3 n, vec3 rd) {
  n = normalize(n);
  return normalize(n - max(0.2 + dot(n, rd), 0.0) * rd);
}
`;

export const liquidFrag = (camera) => FIELD(camera, false) + FOUND + LIGHTING + MARCHING + /* glsl */ `
out vec4 o;
vec3 normalAt(vec3 p, vec3 rd) {
  vec3 n = vec3(0.0);
  for (int i = 0; i < 4 + uZero; i++) { vec3 e = corner(i); n += e * bodyF(p + 0.002 * e); }
  return facing(n, rd);
}

void main() {
  o = vec4(0.0);
  uvec4 found = texelFetch(uFound, ivec2(gl_FragCoord.xy) >> 2, 0);
  if (found.r == 0u) return;
  unpack(found);

  // Every shape is drawn half a pixel smaller, and a ray that passes one within a pixel
  // still gets that much of it: smooth edges without more rays.
  vec3 ro = vec3(0.0, 0.0, CAM_Z), rd = ray(gl_FragCoord.xy);
  float b = -dot(ro, rd), end = b + sqrt(max(uBound * uBound - dot(ro, ro) + b * b, 0.0));
  float t = uintBitsToFloat(found.r), before = t, last = 1e3, edge = 0.0, edgeAt = 0.0;
  bool hit = false;
  for (int i = 0; i < uSteps && t < end; i++) {
    float px = pixel() * t, f = bodyF(ro + rd * t) / px + 0.5;   // in pixels
    if (f < 0.02) { hit = true; t = mix(before, t, last < 1e3 ? clamp(last / (last - f), 0.0, 1.0) : 1.0); break; }
    if (f > last && last < 1.0 && edge == 0.0) { edge = 1.0 - last; edgeAt = before; }
    last = f; before = t;
    t += max(f * uCare, edge > 0.0 ? 4.0 : 1.4) * px;         // past an edge: away from it quickly
  }
  // What the pixel shows: the surface, and the edge in front of it if it has one. In loops,
  // so the long parts are only there once: that halves the time it takes to compile.
  int parts = hit && edge > 0.0 ? 2 : 1;
  vec3 p[2] = vec3[2](ro + rd * (hit ? t : edgeAt), ro + rd * edgeAt), n[2];
  for (int k = 0; k < parts; k++) n[k] = normalAt(p[k], rd);
  sizes(p[0], rd, n[0]);
  if (!hit && edge == 0.0) return;
  vec3 col = vec3(0.0);
  for (int k = 0; k < parts; k++) col = mix(col, lit(p[k], rd, n[k]), k == 0 && hit ? 1.0 : edge);
  o = vec4(dithered(col * (1.0 - uFlash)), hit ? 1.0 : edge);
}`;

// The creature's surface: how far it is, which way it faces, and the same for the edge in front of
// it. The steps are those of liquidFrag, but the loop goes on for the normals: with the distance
// field in it only once it compiles in half the time.
export const shapeFrag = (camera) => FIELD(camera, true) + FOUND + MARCHING + /* glsl */ `
out uvec4 o;
uint packed(vec3 n) {         // a direction as two numbers: folded out from an octahedron
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  return packSnorm2x16(n.z < 0.0 ? (1.0 - abs(n.yx)) * vec2(n.x < 0.0 ? -1.0 : 1.0, n.y < 0.0 ? -1.0 : 1.0) : n.xy);
}
void main() {
  o = uvec4(0u);
  uvec4 found = texelFetch(uFound, ivec2(gl_FragCoord.xy) >> 2, 0);
  if (found.r == 0u) return;
  unpack(found);

  vec3 ro = vec3(0.0, 0.0, CAM_Z), rd = ray(gl_FragCoord.xy), first = vec3(0.0), second = vec3(0.0), e = vec3(0.0);
  float b = -dot(ro, rd), end = b + sqrt(max(uBound * uBound - dot(ro, ro) + b * b, 0.0));
  float t = uintBitsToFloat(found.r), before = t, last = 1e3, edge = 0.0, edgeAt = 0.0;
  bool hit = false;
  int taps = 0, tap = 0;      // taps: 4 per normal, 0 while still looking for the surface
  for (int i = 0; i < uSteps + 8; i++) {
    float at = t;
    if (taps > 0) { at = tap < 4 ? t : edgeAt; e = corner(tap & 3); }
    float f = bodyF(ro + rd * at + 0.002 * e);
    if (taps > 0) {
      if (tap < 4) first += e * f; else second += e * f;
      if (++tap == taps) break;
      continue;
    }
    float px = pixel() * t;
    f = f / px + 0.5;
    // Rays that graze it need many steps: those settle for less and less, or they take half the time.
    if (f < 0.02 + 0.03 * float(max(i - 16, 0))) { hit = true; t = mix(before, t, last < 1e3 && f < last ? clamp(last / (last - f), 0.0, 1.0) : 1.0); }
    else {
      if (f > last && last < 1.0 && edge == 0.0) { edge = 1.0 - last; edgeAt = before; }
      last = f; before = t;
      t += max(f * uCare, edge > 0.0 ? 4.0 : 1.4) * px;
    }
    if (hit || t >= end || i >= uSteps - 1) {
      if (!hit && edge == 0.0) return;
      if (!hit) t = edgeAt;
      taps = hit && edge > 0.0 ? 8 : 4;
    }
  }
  if (taps == 0) return;
  o = uvec4(floatBitsToUint(t), packed(facing(first, rd)), taps == 8 ? packed(facing(second, rd)) : 0u, packHalf2x16(vec2(t - edgeAt, hit ? edge : -edge)));
}`;

export const lightFrag = (camera) => FIELD(camera, true) + FOUND + LIGHTING + /* glsl */ `
uniform usampler2D uShape;
out vec4 o;
vec3 unpacked(uint u) {
  vec2 e = unpackSnorm2x16(u);
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float k = max(-n.z, 0.0);
  return normalize(vec3(n.x + (n.x < 0.0 ? k : -k), n.y + (n.y < 0.0 ? k : -k), n.z));
}
void main() {
  o = vec4(0.0);
  ivec2 at = ivec2(gl_FragCoord.xy);
  uvec4 shape = texelFetch(uShape, at, 0);
  unpack(texelFetch(uFound, at >> 2, 0));
  vec2 more = unpackHalf2x16(shape.a);
  float t = uintBitsToFloat(shape.r), edge = abs(more.y);
  bool hit = more.y >= 0.0;
  vec3 ro = vec3(0.0, 0.0, CAM_Z), rd = ray(gl_FragCoord.xy), col = vec3(0.0);
  vec3 p[2] = vec3[2](ro + rd * t, ro + rd * (t - more.x)), n[2] = vec3[2](unpacked(shape.g), unpacked(shape.b));
  sizes(p[0], rd, n[0]);
  if (shape.r == 0u) return;
  int parts = hit && edge > 0.0 ? 2 : 1;
  for (int k = 0; k < parts; k++) col = mix(col, lit(p[k], rd, n[k]), k == 0 && hit ? 1.0 : edge);
  o = vec4(dithered(col * (1.0 - uFlash)), hit ? 1.0 : edge);
}`;

// Puts the finished picture on the canvas, enlarged if it was drawn smaller.
export const COPY = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uPicture;
uniform vec4 uFrom;          // from canvas px to a place in the picture (0..1): offset, scale
out vec4 o;
void main() { o = texture(uPicture, (gl_FragCoord.xy - uFrom.xy) * uFrom.zw); }`;
