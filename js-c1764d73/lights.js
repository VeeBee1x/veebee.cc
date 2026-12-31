// The light, the same for all chrome (metal.js and liquid.js): a main strip light (the
// mouse), two soft strips that drift, a large dim softbox that shades the faces, and what
// each surface adds itself. Every light is softened by the size of a pixel in its
// reflection, so thin reflections turn dimmer instead of flickering.
// Units: world units, from the object's centre (the opening is 3.6 high at z = 0).

export const LIGHTS = /* glsl */ `
uniform vec3  uTint;         // colour of the light
uniform float uHot;          // how quickly light that is brighter than full turns white
uniform float uBright;       // overall brightness
uniform float uTime;
uniform vec2  uMain;         // main light, world xy: lights the edges and letters
uniform vec2  uMainHit;      // where its strip hangs (shifted while gathering, so it reflects at the mouse)
uniform vec4  uStrip;        // half width, half length, distance in front, angle
uniform vec2  uExtra;        // two thinner strips beside it: spacing, brightness
uniform vec4  uDrift[2];     // drifting strips: xy, angle, brightness
uniform vec2  uDriftSize;    // half width, half length
uniform float uFill;         // softbox brightness
uniform vec2  uEdge;         // edge reflections: from the studio, extra near a light
uniform vec2  uFall;         // light falloff radius: on the edges, on the letters
uniform vec2  uSplit;        // red/blue offset of the main light, world units
uniform float uHint;         // the same, always, on the drifting strips
uniform float uGather;       // 0..1: light gathered at the mouse
uniform float uRainbow;      // rainbow strength

// Red to violet for x in 0..1.
vec3 spectrum(float x) {
  return clamp(abs(mod(clamp(x, 0.0, 1.0) * 4.8 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
}
vec2 turn(vec2 d, float a) { float c = cos(a), s = sin(a); return vec2(c * d.x + s * d.y, -s * d.x + c * d.y); }

// Distance to a rounded box's edge, d from its centre (negative inside).
float stripD(vec2 d, vec2 half_, float round_) {
  vec2 a = abs(d) - half_ + round_;
  return length(max(a, 0.0)) + min(max(a.x, a.y), 0.0) - round_;
}

// How much of a pixel a strip fills, for red, green and blue at once: x, y from its centre,
// soft: how wide its edges are.
vec3 across(vec3 x, float half_, float soft) {
  return smoothstep(-0.5, 0.5, (x + half_) / soft) - smoothstep(-0.5, 0.5, (x - half_) / soft);
}
vec2 hx, hy;                 // how far the reflection moves on the lights' plane from pixel to pixel
vec2 softer(float own, float angle) {   // a strip's own softness and the pixel's size, along both its sides
  vec2 a = turn(hx, angle), b = turn(hy, angle);
  return sqrt(own * own + a * a + b * b);
}

// The main strip and the two beside it, split into colours by movement. h: where the
// reflected ray meets the lights' plane.
vec3 mainStrips(vec2 h) {
  vec2 d = turn(h - uMainHit, uStrip.w), s = turn(uSplit, uStrip.w), soft = softer(0.03, uStrip.w);
  vec3 off = vec3(-1.0, 0.0, 1.0), x = d.x + off * s.x, y = d.y + off * s.y;
  vec3 bar = across(x, uStrip.x + 0.005, soft.x) * across(y, uStrip.y + 0.005, soft.y);
  if (uGather > 0.0) {       // gathered: a round pool
    float b = 0.5 * max(soft.x, soft.y), round_ = 0.12 * uGather;
    vec2 size = mix(uStrip.xy, vec2(0.13, 0.2), uGather) - round_;
    vec3 ax = abs(x) - size.x, ay = abs(y) - size.y, mx = max(ax, 0.0), my = max(ay, 0.0);
    vec3 D = sqrt(mx * mx + my * my) + min(max(ax, ay), 0.0) - round_;
    bar = mix(bar, smoothstep(0.005 + b, 0.005 - b, D), min(5.0 * uGather, 1.0));
  }
  float thin = 0.4 * uStrip.x + 0.005;
  return bar + uExtra.y * (1.0 - uGather) * across(y, 0.8 * uStrip.y + 0.005, soft.y)
             * (across(x - uExtra.x, thin, soft.x) + across(x + uExtra.x, thin, soft.x));
}

// How much a light at L brightens an edge at p that faces direction az.
float edgeLight(vec2 p, vec2 az, vec2 L) {
  vec2 d = L - p;
  return exp(-dot(d, d) / (uFall.x * uFall.x)) * (0.25 + 0.75 * max(dot(az, d / (length(d) + 0.05)), 0.0));
}

// Metal at p with normal n. r: the reflected ray, h: where that meets the lights' plane,
// strips: mainStrips(h), shown: how much of the lights it shows, front: where the object faces, rim: how much this
// is an edge, extra: what the surface adds itself.
vec3 shade(vec3 p, vec3 n, vec3 r, vec2 h, vec3 strips, float shown, vec3 front, float rim, vec3 extra) {
  // Large dim softbox, up left, and a weaker one low right: grey gradients over the faces,
  // one side of every bevel lighter than the other. They follow most of the object's turn,
  // so the front never goes empty.
  vec3 r0 = 2.0 * front.z * front - vec3(0.0, 0.0, 1.0);
  vec2 hf = p.xy + r.xy / max(r.z, 0.25) * uStrip.z - 0.75 * r0.xy / max(r0.z, 0.3) * uStrip.z;
  vec2 f1 = (hf - vec2(-1.3 + 0.3 * sin(uTime * 0.13), 1.2)) / 1.5, f2 = (hf - vec2(1.6, -1.5 + 0.3 * sin(uTime * 0.17))) / 1.1;
  float fill = uFill * (exp(-dot(f1, f1)) + 0.5 * exp(-dot(f2, f2)) + 0.1 + 0.08 * r.y);

  // Edges: the rim mirrors the dark studio to the sides, where two far lights slowly
  // circle. Bright where it faces them, black where it doesn't.
  vec2 az = n.xy / (length(n.xy) + 1e-4);
  float a1 = 2.2 + 0.5 * sin(uTime * 0.19), a2 = -0.7 + 0.6 * sin(uTime * 0.13 + 1.0);
  vec2 A1 = vec2(cos(a1), sin(a1)), A2 = vec2(cos(a2), sin(a2));
  vec2 e1 = p.xy - A1 * 0.9, e2 = p.xy - A2 * 0.8;
  float e = 0.05 + pow(max(dot(az, A1), 0.0), 3.0) * (0.12 + exp(-dot(e1, e1) * 1.6))
                 + 0.7 * pow(max(dot(az, A2), 0.0), 3.0) * (0.1 + exp(-dot(e2, e2) * 1.8));
  float lit = 0.0;
  vec3 drift = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec4 D = uDrift[i];
    lit += D.w * edgeLight(p.xy, az, D.xy);
    vec2 d = turn(h - D.xy, D.z), soft = softer(0.14, D.z), size = uDriftSize + 0.02;
    drift += D.w * across(d.x + uHint * vec3(1.0, 0.0, -1.0), size.x, soft.x) * across(vec3(d.y), size.y, soft.y);
  }
  vec3 col = vec3(fill + rim * (uEdge.x * e + uEdge.y * lit)) + shown * drift + extra;

  // The main light, split into colours by movement.
  vec3 m = strips * 1.5 * shown;
  m += rim * uEdge.y * vec3(edgeLight(p.xy, az, uMain + uSplit), edgeLight(p.xy, az, uMain), edgeLight(p.xy, az, uMain - uSplit));
  // Gathered: a thin rainbow edge around the pool of light.
  if (uGather > 0.0) {
    float sd = stripD(turn(h - uMainHit, uStrip.w), mix(uStrip.xy, vec2(0.13, 0.2), uGather), 0.12 * uGather), s = 0.5 * length(vec2(length(hx), length(hy)));
    m += shown * uGather * min(uRainbow, 1.0) * spectrum(1.0 - sd / 0.06) * smoothstep(-0.005 - s, 0.005 + s, sd) * smoothstep(0.065 + s, 0.055 - s, sd);
  }
  return (col + m) * uBright;
}

// Light of another colour: tints the white, leaves most of the rainbow.
vec3 tinted(vec3 c) {
  float white = min(c.r, min(c.g, c.b));
  float over = max(white - 1.0, 0.0);                      // brighter than full: turns whiter
  return (white - over) * uTint + (1.0 - uTint) * (1.0 - exp(-over * uHot)) + (c - white) * mix(vec3(1.0), uTint, 0.4);
}

// Half a step of noise hides banding in the dark greys. The page stays pure black.
vec3 dithered(vec3 c) {
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  return c + noise / 255.0 * step(0.004, c.g);
}
`;

// For balls (liquid.js, and Aim in metal.js).
export const STUDIO = /* glsl */ `
// A ball mirrors everything around it. On a flat plane of lights that would shrink to
// a dot in its middle, so here they hang on a dome: strips bend along with the surface.
vec2 dome(vec3 r) { return r.xy / (1.02 + r.z); }

// The dark studio in the metal: a dim window up left, a narrow one low right, and
// a floor that starts at a sharp horizon. This is what makes it look like chrome.
float studio(vec3 r) {
  vec2 d = turn(dome(r), 0.12), a = d - vec2(-0.62, 0.72), b = d - vec2(0.85, -0.62);
  float s = 0.5 * length(vec2(length(hx), length(hy))) / uStrip.z;   // softened by the pixel, like the lights
  float window = smoothstep(0.02 + s, -0.02 - s, stripD(a, vec2(0.34, 0.3), 0.06)) * (0.65 + 0.9 * a.y + 0.5 * a.x);
  float slit = smoothstep(0.02 + s, -0.02 - s, stripD(turn(b, -0.5), vec2(0.07, 0.42), 0.05)) * (0.6 + 0.6 * b.y);
  float y = -0.16 - r.y, ground = smoothstep(-s, 0.03 + s, y) * exp(-3.2 * max(y, 0.0));
  float sky = smoothstep(-0.1, 1.0, r.y);
  return 0.5 * window + 0.42 * slit + 0.2 * ground + 0.16 * sky * sky;
}
`;
