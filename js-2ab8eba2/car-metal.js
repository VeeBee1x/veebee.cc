// The garage's shaders: the cars, and the room around them. Lengths in metres: x along the car,
// y up from the floor, z toward the viewer.
//
// A car is drawn into a picture of its own first (twice: as it is, and upside down for the floor).
// ROOM_FRAG then puts those on the canvas, with the edge of light around the whole car: only there
// is it known where the car ends, whatever its panels look like.
import { LIGHTS } from './lights.js';

export const CAR_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec4 a;     // place, material (js-2ab8eba2/car-file.js)
layout(location = 1) in vec2 b;     // normal, octahedral
uniform vec4 uPart;          // where the part sits (a wheel: its axle), and the size of the numbers in a
uniform vec3 uSpin;          // a wheel's turn: cos, sin; 1 = near side, -1 = far side
uniform vec3 uPitch;         // the body's nodding: cos, sin; height it turns around
uniform vec4 uCar;           // turned toward the mouse: cos, sin; how far it has driven; size
uniform vec4 uView;          // metres to the picture: across, up; the height in its middle; -1 = upside down
uniform vec2 uEye;           // the camera: height, distance
out vec3 vP, vN;
flat out int vMaterial;
vec2 spun(vec2 p, vec2 t) { return vec2(t.x * p.x - t.y * p.y, t.y * p.x + t.x * p.y); }
void main() {
  vec3 p = a.xyz * uPart.w, n = vec3(b, 1.0 - abs(b.x) - abs(b.y));
  n.xy -= sign(n.xy) * max(-n.z, 0.0);
  p.xz *= uSpin.z; n.xz *= uSpin.z;                       // the far wheel is the near one, half round
  p.xy = spun(p.xy, uSpin.xy); n.xy = spun(n.xy, uSpin.xy);
  p += uPart.xyz * vec3(1.0, 1.0, uSpin.z);
  p.y -= uPitch.z; p.xy = spun(p.xy, uPitch.xy); p.y += uPitch.z; n.xy = spun(n.xy, uPitch.xy);
  p *= uCar.w; p.x += uCar.z;
  p.xz = spun(p.xz, uCar.xy); n.xz = spun(n.xz, uCar.xy);
  vP = p; vN = n;
  vMaterial = int(a.w * 32767.0 + 0.5);
  float w = (uEye.y - p.z) / uEye.y;                      // 1 at z = 0: there a metre is a metre
  gl_Position = vec4(p.x * uView.x, (p.y * uView.w - uEye.x + (uEye.x - uView.z) * w) * uView.y, -p.z / 9.0 * w, w);
}`;

export const CAR_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vP, vN;
flat in int vMaterial;
out vec4 o;
uniform vec2  uEye;
uniform vec4  uView;
uniform vec3  uOn;           // how far each strip is on: behind, above, low
uniform vec2  uArc[2];       // light that slides over the car, the mouse's and the slow sweep: where, brightness
uniform vec2  uLean;         // the mouse: moves the strips a little
uniform float uThere;        // 0..1: the car appears
${LIGHTS}

// What the surface mirrors: three long strips, each on a plane of its own (behind, above, in front),
// and arcs of light across all three. r: the reflected ray, own: how blurred the metal is.
vec3 studio(vec3 p, vec3 r, float own) {
  vec3 to = vec3(r.z < 0.0 ? (-5.0 - p.z) / min(r.z, -0.04) : 0.0, (3.0 - p.y) / max(r.y, 0.04), (5.0 - p.z) / max(r.z, 0.04));
  vec2 back = p.xy + r.xy * to.x, top = p.xz + r.xz * to.y, front = p.xy + r.xy * to.z;
  vec3 seen = smoothstep(0.0, 0.1, vec3(-r.z, r.y, r.z));
  vec3 soft = min(vec3(fwidth(back.y), fwidth(top.y), fwidth(front.y)), 6.0);
  soft = sqrt(own * own + soft * soft);
  vec3 ends = smoothstep(vec3(4.6), vec3(2.6), abs(vec3(back.x, top.x, front.x)));
  vec3 at = vec3(back.y - 1.75, top.y - 0.7 - 0.5 * uLean.y, front.y - 0.98 - 0.12 * uLean.y), split = 0.6 * vec3(-uSplit.y, 0.0, uSplit.y);
  vec3 col = seen.x * uOn.x * ends.x * (1.1 * across(at.x + split, 0.3, soft.x) + 0.1 * exp(-at.x * at.x * 0.7));
  col += seen.y * uOn.y * ends.y * (1.5 * across(at.y + split, 0.24, soft.y) + 0.11 * exp(-at.y * at.y * 0.35));
  col += seen.z * uOn.z * ends.z * (1.5 * across(at.z + split, 0.07, soft.z) + 0.13 * exp(-at.z * at.z * 0.9));
  for (int i = 0; i < 2; i++) {
    // Leaning, and long enough to run from the doors over the roof.
    vec3 x = vec3(back.x, top.x, front.x) - uArc[i].x - vec3(0.35, 0.2, 0.25) * vec3(back.y - 1.0, 0.7 - top.y, front.y - 1.0);
    vec3 wide = sqrt(own * own + 0.03 + min(vec3(fwidth(back.x), fwidth(top.x), fwidth(front.x)), 6.0) * vec3(0.7));
    vec3 lit = smoothstep(0.13 + wide, 0.13 - wide, abs(x)) * smoothstep(vec3(3.2, 3.4, 2.7), vec3(1.6, 1.4, 1.2), abs(vec3(back.y - 1.0, top.y, front.y - 1.0)));
    col += uArc[i].y * dot(seen * lit, vec3(0.8, 0.9, 1.1));
  }
  return col;
}

void main() {
  vec3 eye = vec3(0.0, uEye.x * uView.w, uEye.y), d = normalize(vP - eye), n = normalize(vN);
  if (dot(n, d) > 0.0) n = -n;                            // some panels face the wrong way
  float facing = -dot(n, d), edge = pow(1.0 - facing, 5.0), all = max(uOn.x, max(uOn.y, uOn.z));
  vec3 r = reflect(d, n);
  bool matt = vMaterial == 2, bright = vMaterial == 3;
  // Rounded within a pixel (the gaps between panels): that mirrors everything at once, or it gets dotted.
  float bend = min(length(fwidth(n)) * 1.5, 1.0);
  vec3 light = studio(vP, r, (bright ? 0.35 : 0.05) + 1.5 * bend * bend), glow = vec3(0.0);
  float above = uOn.y * max(n.y, 0.0) + 0.6 * uOn.z * max(n.z, 0.0);   // for what doesn't mirror
  if (vMaterial == 1) light *= 0.1 + 0.9 * edge;          // glass
  else if (matt) light = vec3(0.012 * all + 0.035 * above) + light * 0.25 * edge;
  else if (bright) light = light * 0.85 + 0.03 * all + 0.16 * above;
  else if (vMaterial == 4) { glow = vec3(0.5, 0.012, 0.008) * (0.3 * all + 0.5 * above + 0.5 * light.g); light *= 0.1 + 0.6 * edge; }
  else if (vMaterial == 5) light = light * 0.45 + 0.05 * all + 0.1 * above;
  else light = light * (0.62 + 0.38 * edge) + 0.008 * all;             // paint
  vec3 col = tinted(light * uBright) + glow * uBright;
  if (uView.w < 0.0) { float down = clamp(1.0 - vP.y / 0.75, 0.0, 1.0); col *= down * down; }
  o = vec4(min(col, 1.0), 1.0) * uThere;
}`;

export const ROOM_FRAG = /* glsl */ `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uCars, uFloor;
uniform vec4  uAt;           // the canvas: px of the middle and of the floor, metres per px, metres per CSS px
uniform vec4  uFrame, uDown; // where in metres the two pictures are: from, size
uniform vec4  uUsed;         // the part of each picture that is used
uniform vec3  uOn;
uniform vec4  uBars;         // the strips that are in view: height and half length, above and behind
uniform vec2  uArc[2];
${LIGHTS}
float bar(vec2 p, vec2 b, float thick) {
  float px = uAt.z, end = clamp((b.y - abs(p.x)) / 0.12, 0.0, 1.0);
  return end * smoothstep(-0.5, 0.5, (thick * sqrt(end) - abs(p.y - b.x)) / px);
}
void main() {
  vec2 p = (gl_FragCoord.xy - uAt.xy) * uAt.z, uv = (p - uFrame.xy) / uFrame.zw, down = (p - uDown.xy) / uDown.zw;
  vec4 car = vec4(0.0);
  vec3 col = vec3(0.0);
  if (uv.y > 0.0 && uv.y < 1.0) {
    car = texture(uCars, uv * uUsed.xy);
    // The edge of light: brightest where it faces up, never gone, and uneven: it follows the lights.
    vec2 out_ = vec2(0.0), far = 1.5 * uAt.w / uFrame.zw;
    float most = 0.0;
    if (car.a > 0.0) for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853982;
      vec2 to = vec2(cos(a), sin(a));
      float open = car.a - texture(uCars, clamp(uv + to * far, vec2(0.0), vec2(1.0)) * uUsed.xy).a;
      out_ += to * open; most = max(most, open);
    }
    float up = out_.y / (length(out_) + 1e-4), near = 0.0;
    for (int i = 0; i < 2; i++) { float x = (p.x - uArc[i].x) / 0.7; near += uArc[i].y * exp(-x * x); }
    float light = most * uOn.x * (mix(0.34, 0.8, smoothstep(-0.5, 0.8, up)) * (0.85 + 0.15 * sin(p.x * 2.3 + 0.6)) + 0.5 * near * smoothstep(-0.2, 0.6, up));
    col = car.rgb + tinted(vec3(light * uBright)) * (1.0 - car.rgb);
  }
  if (down.y > 0.0 && down.y < 1.0) {                     // the floor: blurrier further down
    float deep = clamp(-p.y / 0.7, 0.0, 1.0);
    vec2 size = (0.006 + 0.05 * deep) * vec2(1.0, 0.8) / uDown.zw;
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 9; i++) {
      float a = float(i) * 2.4, r = sqrt((float(i) + 0.5) / 9.0);
      sum += texture(uFloor, clamp(down + size * r * vec2(cos(a), sin(a)), vec2(0.0), vec2(1.0)) * uUsed.zw).rgb;
    }
    col += (1.0 - car.a) * 0.42 * sum / 9.0 * smoothstep(0.0, 0.1, down.y);
  }
  float strips = uOn.y * bar(p, uBars.xy, 0.011) + 0.55 * uOn.x * bar(p, uBars.zw, 0.007);
  col += (1.0 - car.a) * tinted(vec3(1.25 * strips * uBright));
  o = vec4(dithered(min(col, 1.0)), car.a);
}`;
