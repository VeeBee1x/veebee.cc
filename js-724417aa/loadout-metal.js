// The shaders of Loadout: my avatar, my skins, and the floor. All chrome in it mirrors the same dark studio with
// warm lamps (STUDIO). Colour comes through where the mouse was (coloured()).
//
// A skin is one flat rectangle; its shape comes from the picture made by tools/skin-pictures.mjs. Units: half its
// width = 1. The avatar is a model, its height = 1. x right, y up, z towards the viewer.

const STUDIO = /* glsl */ `
uniform vec3  uGold;         // colour of the light
uniform float uBright;
uniform float uDrift;        // moves the lights slowly
uniform vec3  uSpots[SPOTS]; // where the mouse was: canvas px from the bottom left, how strong its colour still is
uniform vec2  uReach;        // how far that colour reaches, and how wide the slow band is, px
uniform vec2  uBand;         // the slow band of colour: where it is, px, how strong
uniform vec2  uLamp;         // the mouse as a lamp: from the middle of this object, in its units
uniform float uLampOn;

float coloured() {
  float most = 0.0;
  for (int i = 0; i < SPOTS; i++) most = max(most, uSpots[i].z * (1.0 - smoothstep(0.3, 1.0, length(gl_FragCoord.xy - uSpots[i].xy) / uReach.x)));
  float x = (gl_FragCoord.x + 0.35 * gl_FragCoord.y - uBand.x) / uReach.y;
  return max(most, uBand.y * exp(-x * x));
}
// A light with straight sides, seen in direction x: from..to, its edges as soft as asked or as one pixel needs.
float band(float x, float from, float to, float soft) {
  float s = soft + 0.8 * fwidth(x);
  return smoothstep(from - s, from + s, x) * (1.0 - smoothstep(to - s, to + s, x));
}
vec3 studio(vec3 r) {
  float lean = r.x * 0.45 + r.y + uDrift;
  vec3 warm = mix(vec3(1.0), uGold, 0.36), white = mix(vec3(1.0), uGold, 0.16);
  vec3 col = warm * 0.035 * smoothstep(-1.0, 0.6, r.y);                                 // a dark room
  float wall = band(lean, -0.10, 0.34, 0.05);                                           // a wall behind the viewer,
  col += warm * wall * (0.10 + 0.78 * smoothstep(-0.10, 0.34, lean) * smoothstep(-0.10, 0.34, lean));   // brighter towards the top
  col += warm * 0.19 * smoothstep(-0.75, -0.16, lean) * (1.0 - smoothstep(-0.18, -0.12, lean));         // and the floor below it
  col += white * 1.25 * band(lean, 0.54, 0.86, 0.06) * (0.45 + 0.55 * smoothstep(0.5, 0.8, lean)) * band(r.x, -0.8, 0.8, 0.12);       // a long lamp above
  col += white * 0.9 * band(r.x - 0.3 * r.y, 0.60, 0.76, 0.05) * band(r.y, -0.7, 0.45, 0.1);   // one at the right
  col += uGold * 0.7 * band(r.y + 0.25 * r.x, -0.88, -0.66, 0.04);                      // gold from the floor
  return col;
}
`.replaceAll('SPOTS', '8');

export const SKIN_VERT = /* glsl */ `#version 300 es
uniform vec4 uPlace;         // on the canvas, -1..1: middle, half size of 1 unit
uniform vec2 uTurned;        // turned towards the side and up, radians
uniform float uTall;         // its height for a width of 1
out vec2 vUv;
out vec3 vP;
const float FAR = 5.0;       // the viewer's distance
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vUv = vec2(q.x, 1.0 - q.y);
  vec3 p = vec3((q * 2.0 - 1.0) * vec2(1.0, uTall), 0.0);
  float a = uTurned.x, b = uTurned.y;
  p = vec3(p.x * cos(a), p.y, -p.x * sin(a));
  p = vec3(p.x, p.y * cos(b) - p.z * sin(b), p.y * sin(b) + p.z * cos(b));
  vP = p;
  gl_Position = vec4(uPlace.xy * (FAR - p.z) / FAR + p.xy * uPlace.zw, 0.0, (FAR - p.z) / FAR);
}`;

export const SKIN_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vP;
out vec4 o;
uniform sampler2D uColours, uRelief;
uniform vec2  uTurned;
uniform float uAll;          // 0..1: all of it in its real colours
uniform float uThere;        // 0..1: out of the dark
${STUDIO}
void main() {
  vec4 skin = texture(uColours, vUv);
  if (skin.a < 0.004) discard;
  // The three parts of the relief, below each other.
  vec2 third = vec2(1.0, 1.0 / 3.0);
  vec3 relief = vec3(texture(uRelief, vUv * third).r, texture(uRelief, (vUv + vec2(0.0, 1.0)) * third).r, texture(uRelief, (vUv + vec2(0.0, 2.0)) * third).r);
  vec3 n = vec3(relief.xy * 2.0 - 1.0, 0.0);
  n.z = sqrt(max(1.0 - dot(n.xy, n.xy), 0.02));
  float thin = 1.0 - smoothstep(0.0, 0.10, n.z - 0.62);
  float a = uTurned.x, b = uTurned.y;
  n = vec3(n.x * cos(a) + n.z * sin(a), n.y, n.z * cos(a) - n.x * sin(a));
  n = normalize(vec3(n.x, n.y * cos(b) - n.z * sin(b), n.y * sin(b) + n.z * cos(b)));
  vec3 d = normalize(vP - vec3(0.0, 0.0, 5.0)), r = reflect(d, n);
  r = normalize(r + vec3(vP.xy * vec2(0.42, 0.55), 0.0));        // the studio is close by
  float open = smoothstep(0.05, 0.75, relief.b), edge = pow(1.0 - max(-dot(n, d), 0.0), 4.0);
  vec3 light = studio(r), metal = light * open * (0.86 + 0.5 * edge);
  metal += mix(uGold, vec3(1.0), 0.5) * uLampOn * 0.7 * smoothstep(0.93, 0.985, dot(r, normalize(vec3(uLamp, 0.7) - vP))) * open;
  // In colour it stays a piece of metal: the paint is lit by the same lamps, with a coat of varnish.
  vec3 paint = skin.rgb / max(skin.a, 0.004);
  paint = paint * (0.92 + 0.35 * dot(light, vec3(0.33))) + 0.10 * light * open;
  vec3 col = mix(metal, paint, max(coloured(), uAll));
  col += uGold * 0.16 * thin * (0.6 + 0.4 * n.y);                // a thin edge of light: the outline can always be read
  o = vec4(min(col * uBright, 1.0), 1.0) * skin.a * uThere;
}`;

export const FIGURE_VERT = /* glsl */ `#version 300 es
layout(location = 0) in vec3 aAt;
layout(location = 1) in float aPicture;
layout(location = 2) in vec2 aFaces;
layout(location = 3) in vec2 aUv;
uniform vec4 uPlace;         // on the canvas, -1..1: the middle of its feet, size of 1 unit
uniform vec3 uTurn;          // cos, sin, and 1 or -1: upside down, for the floor
uniform vec3 uShape;         // its size sideways and up, and how far it is off the ground
uniform float uUv;
out vec3 vP, vN, vUv;
out float vUp;
const float FAR = 4.5, EYE = 0.55;   // the viewer's distance and height
void main() {
  vec3 n = vec3(aFaces, 1.0 - abs(aFaces.x) - abs(aFaces.y));
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x < 0.0 ? -1.0 : 1.0, n.y < 0.0 ? -1.0 : 1.0);
  vec3 p = aAt * vec3(uShape.x, uShape.y, uShape.x);
  vUp = aAt.y;
  p = vec3(p.x * uTurn.x + p.z * uTurn.y, p.y + uShape.z, p.z * uTurn.x - p.x * uTurn.y);
  vN = vec3(n.x * uTurn.x + n.z * uTurn.y, n.y, n.z * uTurn.x - n.x * uTurn.y);
  vP = p; vUv = vec3(aUv * uUv, aPicture);
  float w = (FAR - p.z) / FAR;
  gl_Position = vec4(uPlace.xy * w + vec2(p.x, p.y * uTurn.z - EYE + EYE * w) * uPlace.zw, -0.4 * p.z * w, w);
}`;

export const FIGURE_FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 vP, vN, vUv;
in float vUp;
out vec4 o;
uniform sampler2DArray uPictures;
uniform float uFill;         // up to this height it is in its real colours
uniform float uThere;
uniform float uMirrored;     // 1: this is the reflection in the floor
${STUDIO}
void main() {
  vec3 d = normalize(vP - vec3(0.0, 0.55, 4.5)), n = normalize(vN);
  if (dot(n, d) > 0.0) n = -n;                                   // some parts face the wrong way
  vec3 r = reflect(d, n);
  r = normalize(r + vec3(vP.x * 0.9, (vP.y - 0.5) * 0.75, 0.0));
  float facing = -dot(n, d), edge = pow(1.0 - facing, 3.0);
  vec3 light = studio(r), metal = light * (0.80 + 0.5 * edge) + uGold * 0.012;
  metal += mix(uGold, vec3(1.0), 0.5) * uLampOn * 0.6 * smoothstep(0.90, 0.985, dot(r, normalize(vec3(uLamp + vec2(0.0, 0.5), 0.9) - vP)));
  vec3 paint = texture(uPictures, vUv).rgb;
  paint = paint * (0.62 + 0.30 * max(dot(n, normalize(vec3(-0.4, 0.7, 0.6))), 0.0) + 0.22 * dot(light, vec3(0.33))) + 0.05 * light;
  float all = max(smoothstep(0.05, -0.05, vUp - uFill), uMirrored > 0.5 ? 0.0 : coloured());
  vec3 col = mix(metal, paint, all) + uGold * 0.30 * edge * (0.65 + 0.35 * n.y);
  if (uMirrored > 0.5) { float down = clamp(1.0 - vP.y / 0.42, 0.0, 1.0); col *= down * down; }
  o = vec4(min(col * uBright, 1.0), 1.0) * uThere;
}`;

// The floor: the upside down picture, blurrier further down.
export const FLOOR_VERT = /* glsl */ `#version 300 es
uniform vec4 uRect;          // on the canvas, -1..1: left, bottom, right, top
out vec2 vUv;
void main() { vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(mix(uRect.xy, uRect.zw, vUv), 0.0, 1.0); }`;
export const FLOOR_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uPicture;
void main() {
  float deep = 1.0 - vUv.y;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.399963, far = sqrt((float(i) + 0.5) / 12.0) * (0.004 + 0.045 * deep);
    sum += texture(uPicture, vUv + vec2(cos(a), sin(a) * 0.8) * far);
  }
  o = vec4(sum.rgb / 12.0 * 0.6, 0.0);                          // only adds light
}`;
