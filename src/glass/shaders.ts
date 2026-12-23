/**
 * GLSL ES 3.00 sources for the WebGL2 glass renderer.
 *
 * A frame is a short chain of full-screen passes:
 *   pass 0  : studio environment + contact shadows of layer 0 + `under` content
 *   pass k  : previous pass refracted by layer k-1 glass + shadows of layer k
 *             + content above layer k-1
 * Each glass layer therefore refracts everything beneath it, including other
 * glass, and the optical surface is computed from the same uniforms as the
 * outline, so deformation can never detach a highlight from its refraction.
 */

export const VERT = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAG = /* glsl */ `#version 300 es
precision highp float;

#define MAXS 6
const float PI = 3.14159265;
const float HALF_PI = 1.57079633;

uniform vec2 uRes;        // device px
uniform float uScale;     // device px per design unit
uniform vec2 uSize;       // design units
uniform int uIsEnv;
uniform sampler2D uPrev;

// environment
uniform int uEnvKind;     // 0 pearl, 1 midnight, 2 atmosphere, 3 optics
uniform vec3 uGlowColor;
uniform vec2 uGlowPos;
uniform float uGlowRadius;
uniform float uGlowStrength;
uniform float uBrightness;
uniform float uTime;

// glass shapes for this pass
uniform int uCount;
uniform vec4 uGeom[MAXS];   // cx, cy, hw, hh
uniform vec4 uGeom2[MAXS];  // radius, skew, bevel, thickness
uniform vec4 uMat[MAXS];    // refraction, frost, aberration, specular
uniform vec4 uTint[MAXS];
uniform vec4 uGlow[MAXS];
uniform vec4 uMat2[MAXS];   // shadow, exposure, milk (rim), halo (outer glow)
uniform vec4 uEdge[MAXS];   // head, intensity, direction, width
uniform vec4 uEdge2[MAXS];  // rgb, trail
uniform vec4 uWin[MAXS];   // tile window per shape: dx, dy (design units), half-size, on
uniform vec4 uBlock[MAXS];  // glass block per shape: pattern (0 wave, 1 diamond, 2 reeds, 3 clear), seed, -, on
uniform vec4 uGlaze[MAXS];  // glazed ceramic per shape: glaze rgb, w: 0 off, 1 raised tile, 2 recessed tray
uniform int uLook;         // 0 liquid glass, 1 frosted tile, 2 reeded tile, 3 frosted tile with a clear window, 4 glass block, 5 glazed ceramic
uniform float uUnionK;      // > 0: shapes fuse into one surface with this fillet width
uniform vec4 uRad[MAXS];    // per-corner radii (local y-up: +x+y, +x-y, -x-y, -x+y); x < 0 = uniform radius

// shadows of the next layer
uniform int uShadowCount;
uniform vec4 uSGeom[MAXS];
uniform vec4 uSGeom2[MAXS]; // radius, skew, opacity, softness
uniform float uShadowUnionK;

// content composited at the end of the pass
uniform int uHasContent;
uniform sampler2D uContent;

// global tuning (inspector)
uniform vec4 uTune;  // refraction, frost, aberration, specular multipliers
uniform vec4 uTune2; // edge light, shadow softness, bevel, thickness multipliers
uniform float uAttention; // 0..1 hover/focus engagement of the stage
uniform vec2 uTune3;      // milk, bloom multipliers

out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
vec3 screenBlend(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - b); }

float sdRR(vec2 p, vec2 h, float r) {
  vec2 q = abs(p) - (h - r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Mirrors perimeterParam() in geometry.ts.
float perimU(vec2 p, vec2 h, float r) {
  float ax = h.x - r, ay = h.y - r;
  float total = 4.0 * (ax + ay) + 2.0 * PI * r;
  vec2 q = p;
  if (abs(q.x) <= ax && abs(q.y) <= ay) {
    if (ax - abs(q.x) < ay - abs(q.y)) q.x = sign(q.x + 1e-6) * (ax + 1e-4);
    else q.y = sign(q.y + 1e-6) * (ay + 1e-4);
  }
  float qc = 2.0 * ay + r * HALF_PI;
  float s;
  if (q.x > ax && abs(q.y) <= ay) s = q.y + ay;
  else if (abs(q.x) <= ax && q.y > ay) s = qc + (ax - q.x);
  else if (q.x < -ax && abs(q.y) <= ay) s = qc + 2.0 * ax + r * HALF_PI + (ay - q.y);
  else if (abs(q.x) <= ax && q.y < -ay) s = 4.0 * ay + 3.0 * r * HALF_PI + 2.0 * ax + (q.x + ax);
  else {
    vec2 c = vec2(q.x > 0.0 ? ax : -ax, q.y > 0.0 ? ay : -ay);
    float a = atan(q.y - c.y, q.x - c.x);
    if (a < 0.0) a += 2.0 * PI;
    float quad = q.x > 0.0 ? (q.y > 0.0 ? 0.0 : 3.0) : (q.y > 0.0 ? 1.0 : 2.0);
    float lo = quad * HALF_PI;
    a = clamp(a, lo, lo + HALF_PI);
    float st = quad < 0.5 ? 2.0 * ay
             : quad < 1.5 ? 2.0 * ay + r * HALF_PI + 2.0 * ax
             : quad < 2.5 ? 4.0 * ay + r * PI + 2.0 * ax
             : 4.0 * ay + 3.0 * r * HALF_PI + 4.0 * ax;
    s = st + r * (a - lo);
  }
  return fract(s / max(total, 1e-4));
}

vec2 outwardRR(vec2 p, vec2 h, float r) {
  vec2 q = abs(p) - (h - r);
  vec2 n;
  if (q.x > 0.0 && q.y > 0.0) n = normalize(q);
  else n = q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  return n * sign(p + 1e-6);
}

// ---------------------------------------------------------------- environment

// ---------------------------------------------------------------- glazed ceramic (V4 prototype)
// Opaque handmade tiles: a pillowed edge where the glaze thins to pale clay,
// a slightly wavy surface, mottled glaze with iron speckles and faint crazing,
// and a clear glossy coat that reflects a studio window fixed in the room.
float gCover = 0.0; // how much of this pixel is opaque ceramic (the content is glazed in, not laid over)

float ceramicH(vec2 lp, vec2 h, float r, float bev, float rec, float seed) {
  float e = max(-sdRR(lp, h, r), 0.0);
  float k = clamp(e / bev, 0.0, 1.0);
  float prof = sqrt(max(1.0 - (1.0 - k) * (1.0 - k), 0.0));
  // handmade: the face is never quite flat
  float wav = (vnoise(lp * 0.016 + seed) - 0.5) * 0.5 + (vnoise(lp * 0.05 + seed * 2.7) - 0.5) * 0.14;
  return (rec > 0.5 ? -prof : prof) + wav * 0.6 * k;
}

// distance to the nearest crack of a voronoi network (crazing in the glaze)
float crackle(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 pt = vec2(hash(i + o), hash(i + o + 7.13));
      float dd = length(o + pt - f);
      if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) d2 = dd;
    }
  }
  return d2 - d1;
}

// a studio window reflected in the glaze; fixed in the room, so it slides over a moving tile
float roomWindow(vec2 d, vec3 n) {
  vec2 q = d + vec2(n.x, -n.y) * 220.0;
  vec2 c = vec2(uSize.x * 0.24, uSize.y * 0.16);
  vec2 p = q - c;
  p = vec2(p.x * 0.97 + p.y * 0.24, p.y * 0.97 - p.x * 0.24);
  vec2 hs = vec2(170.0, 105.0);
  vec2 dd = abs(p) - hs;
  float box = 1.0 - smoothstep(-12.0, 12.0, max(dd.x, dd.y));
  // mullions: the cross of the window frame
  float mull = 1.0 - 0.85 * exp(-pow(p.x / 5.0, 2.0)) - 0.85 * exp(-pow((p.y + 18.0) / 4.5, 2.0));
  return box * clamp(mull, 0.0, 1.0);
}

vec3 glazeShade(vec2 d, vec2 lp, vec2 h, float r, vec3 glaze, float rec, float seed, vec4 inl, vec2 inlG, float bev) {
  float e = max(-sdRR(lp, h, r), 0.0);
  float k = clamp(e / bev, 0.0, 1.0);
  float ep = 0.8;
  vec2 g = vec2(ceramicH(lp + vec2(ep, 0.0), h, r, bev, rec, seed) - ceramicH(lp - vec2(ep, 0.0), h, r, bev, rec, seed),
                ceramicH(lp + vec2(0.0, ep), h, r, bev, rec, seed) - ceramicH(lp - vec2(0.0, ep), h, r, bev, rec, seed)) / (2.0 * ep);
  float hs = bev * 0.5;
  // glazed-in pixels stand a hair proud of the surface
  vec3 n = normalize(vec3(-g * hs - inlG * 1.4, 1.0));
  bool dark = uEnvKind == 1;
  // glaze colour: handmade mottling, a drifting tone and the odd iron speck
  float mot = fbm(lp * 0.03 + seed * 5.1);
  vec3 gl = glaze * (0.95 + mot * 0.09);
  gl = mix(gl, gl * vec3(1.035, 1.0, 0.955), vnoise(lp * 0.012 + seed));
  float speck = smoothstep(0.93, 0.97, vnoise(lp * 0.7 + seed * 13.0)) * 0.22;
  gl *= 1.0 - speck * vec3(0.45, 0.52, 0.6);
  gl = mix(gl, inl.rgb, clamp(inl.a, 0.0, 1.0));
  // the glaze runs thin over the rounded edge and the pale clay shows through
  float brk = (1.0 - smoothstep(0.08, 0.75, k)) * (rec > 0.5 ? 0.35 : 1.0);
  vec3 clay = dark ? vec3(0.42, 0.38, 0.35) : vec3(0.93, 0.88, 0.81);
  gl = mix(gl, mix(gl, clay, 0.55), brk * 0.6);
  // and pools, deeper and richer, at the foot of a tray's wall
  float pool = rec > 0.5 ? exp(-pow((e - bev) / (bev * 0.6), 2.0)) : 0.0;
  gl = mix(gl, gl * gl * 1.15, pool * 0.35);
  // crazing: a fine network of hairline cracks, only visible on pale glazes
  float lum = dot(gl, vec3(0.3, 0.55, 0.15));
  float craze = 1.0 - smoothstep(0.0, 0.035, crackle(lp * 0.055 + seed));
  gl *= 1.0 - craze * 0.018 * smoothstep(0.5, 0.85, lum);
  // diffuse light from the upper left, normalised so a flat face keeps its colour
  vec3 L = normalize(vec3(-0.45, 0.6, 0.66));
  float lamb = clamp(dot(n, L) / L.z, 0.0, 1.7);
  vec3 col = gl * mix(1.0, lamb, 0.85);
  // a tray is darker toward its walls
  if (rec > 0.5) col *= 1.0 - 0.22 * exp(-max(e - bev * 0.6, 0.0) / (bev * 1.6));
  // the clear glaze coat: Fresnel reflections of the room, the window and the lamp
  float F = 0.045 + 0.955 * pow(1.0 - n.z, 5.0);
  vec3 Rv = reflect(vec3(0.0, 0.0, -1.0), n);
  vec3 room = dark ? vec3(0.08, 0.085, 0.11) : mix(vec3(0.8, 0.8, 0.84), vec3(1.0), 0.5 + 0.5 * Rv.y);
  float win = roomWindow(d, n);
  col += (room * 0.5 + win * (dark ? vec3(0.55, 0.6, 0.8) : vec3(1.0, 0.99, 0.96)) * 2.4) * F;
  float rl = max(dot(Rv, L), 0.0);
  col += vec3(pow(rl, 260.0) * 1.3 + pow(rl, 28.0) * 0.07) * (dark ? 0.8 : 1.0);
  return col;
}

// a wall of small handmade tiles behind the controls, in the same glaze
vec3 ceramicWall(vec2 d) {
  float cell = 72.0;
  float gap = 3.0;
  vec2 id = floor(d / cell);
  vec2 q = d - (id + 0.5) * cell;
  vec2 lp = vec2(q.x, -q.y);
  vec2 h = vec2(cell * 0.5 - gap * 0.5);
  bool dark = uEnvKind == 1;
  vec3 glaze = dark ? vec3(0.115, 0.12, 0.155) : vec3(0.935, 0.925, 0.915);
  glaze *= 0.975 + hash(id + 3.0) * 0.05;
  float sd = sdRR(lp, h, 3.5);
  vec3 grout = dark ? vec3(0.05, 0.05, 0.062) : vec3(0.80, 0.79, 0.775);
  grout *= 0.94 + vnoise(d * 0.35) * 0.1;
  // grout sits in shadow right against each tile's edge
  grout *= 1.0 - 0.18 * exp(-max(sd, 0.0) / 1.2);
  if (sd > 1.0) return grout;
  vec3 t = glazeShade(d, lp, h, 3.5, glaze, 0.0, hash(id) * 10.0, vec4(0.0), vec2(0.0), 5.0);
  return mix(t, grout, smoothstep(-0.6, 0.6, sd * uScale) );
}

vec3 envColor(vec2 d) {
  vec2 n = d / uSize;
  vec3 col;
  if (uLook == 5 && uEnvKind <= 1) {
    col = ceramicWall(d);
  } else if (uEnvKind == 0) {
    // Pearl: neutral lavender-pearl studio, soft vignette, faint prismatic streaks
    col = mix(vec3(0.957, 0.950, 0.957), vec3(0.918, 0.910, 0.940), smoothstep(0.0, 1.0, n.y * 0.8 + n.x * 0.2));
    col += vec3(0.018, 0.014, 0.010) * exp(-dot(n - vec2(0.3, 0.15), n - vec2(0.3, 0.15)) * 5.0);
    col -= vec3(0.030, 0.030, 0.012) * smoothstep(0.35, 1.25, length((n - 0.5) * vec2(1.25, 1.0)));
    float s1 = exp(-pow((n.x * 0.9 + n.y - 0.20) * 16.0, 2.0)) * smoothstep(0.55, 0.0, n.y);
    float s2 = exp(-pow((n.x * 0.9 + n.y - 1.72) * 13.0, 2.0)) * smoothstep(0.45, 1.0, n.y);
    vec3 prism = 0.5 + 0.5 * cos(6.2831 * (n.x * 1.4 + vec3(0.0, 0.33, 0.67)));
    col = screenBlend(col, (prism * 0.6 + 0.4) * (s1 * 0.10 + s2 * 0.08));
    col += (fbm(d * 0.010 + uTime * 0.02) - 0.5) * 0.012;
  } else if (uEnvKind == 1) {
    col = mix(vec3(0.085, 0.088, 0.115), vec3(0.045, 0.046, 0.062), smoothstep(0.0, 1.0, n.y));
    col += vec3(0.14, 0.16, 0.24) * 0.28 * exp(-dot(n - vec2(0.8, 0.1), n - vec2(0.8, 0.1)) * 5.0);
    col += vec3(0.20, 0.10, 0.30) * 0.10 * exp(-dot(n - vec2(0.1, 0.95), n - vec2(0.1, 0.95)) * 4.0);
    col += (fbm(d * 0.012 + uTime * 0.02) - 0.5) * 0.02;
  } else if (uEnvKind == 2) {
    col = mix(vec3(0.56, 0.69, 0.90), vec3(0.95, 0.88, 0.88), smoothstep(0.0, 1.0, n.y));
    float c = fbm(vec2(d.x * 0.006 + uTime * 0.015, d.y * 0.011));
    float c2 = fbm(vec2(d.x * 0.012 - uTime * 0.01, d.y * 0.02) + 4.0);
    col = mix(col, vec3(1.0, 0.99, 0.98), smoothstep(0.48, 0.78, c) * 0.85);
    col = mix(col, vec3(0.97, 0.95, 0.99), smoothstep(0.55, 0.8, c2) * 0.5);
  } else {
    // optics diagnostic: checker, fine lines, spectrum band, moving bar
    vec2 g = floor(d / 24.0);
    float chk = mod(g.x + g.y, 2.0);
    col = mix(vec3(0.94), vec3(0.13), chk);
    if (n.y > 0.62 && n.y < 0.74) {
      float l = step(0.5, fract(d.x / 6.0));
      col = mix(vec3(0.96), vec3(0.1), l);
    }
    if (n.y > 0.78) {
      float hue = n.x * 6.0;
      col = clamp(abs(mod(hue + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
      col = mix(col, vec3(1.0), 0.15);
    }
    float bx = fract(uTime * 0.08) * (uSize.x + 80.0) - 40.0;
    col = mix(col, vec3(0.95, 0.35, 0.2), smoothstep(14.0, 12.0, abs(d.x - bx)) * 0.9);
  }
  // state-driven light pool
  float gd = length(d - uGlowPos) / max(uGlowRadius, 1.0);
  vec3 pool = uGlowColor * uGlowStrength * exp(-gd * gd * 1.6);
  col = uEnvKind == 1 ? col + pool * 0.8 : screenBlend(col, pool);
  col *= uBrightness;
  col += (hash(d * uScale + fract(uTime)) - 0.5) / 255.0; // dither
  return col;
}

// ---------------------------------------------------------------- glass
vec2 toUv(vec2 dDesign) {
  return vec2(dDesign.x, uSize.y - dDesign.y) / uSize;
}

vec3 samplePrev(vec2 dDesign) { return texture(uPrev, toUv(dDesign)).rgb; }

vec3 sampleFrost(vec2 dDesign, float radius) {
  if (radius < 0.15) return samplePrev(dDesign);
  vec3 acc = samplePrev(dDesign) * 0.2;
  float w = 0.2;
  for (int k = 0; k < 10; k++) {
    float fk = float(k);
    float a = fk * 2.39996;
    float rr = radius * sqrt((fk + 0.5) / 10.0);
    acc += samplePrev(dDesign + vec2(cos(a), sin(a)) * rr);
    w += 1.0;
  }
  return acc / w;
}

struct Mat {
  vec4 m;     // refraction, frost, aberration, specular
  vec4 tint;
  vec4 glow;
  vec4 m2;    // shadow, exposure, milk, halo
  float bevel;
  float thick;
  vec4 e;     // edge: head, intensity, direction, width
  vec4 e2;    // edge: rgb, trail
};

Mat matOf(int i) {
  return Mat(uMat[i], uTint[i], uGlow[i], uMat2[i], uGeom2[i].z, uGeom2[i].w, uEdge[i], uEdge2[i]);
}

Mat mixMat(Mat a, Mat b, float k) {
  return Mat(mix(a.m, b.m, k), mix(a.tint, b.tint, k), mix(a.glow, b.glow, k), mix(a.m2, b.m2, k),
             mix(a.bevel, b.bevel, k), mix(a.thick, b.thick, k), a.e, a.e2);
}

// rounded box with an independent radius per corner (Inigo Quilez's formulation)
float sdRR4(vec2 p, vec2 h, vec4 rad) {
  vec2 rr = p.x > 0.0 ? rad.xy : rad.wz;
  float r = p.y > 0.0 ? rr.x : rr.y;
  r = min(r, min(h.x, h.y));
  vec2 q = abs(p) - h + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// signed distance of shape i at design point d; also returns its local frame
float shapeSd(int i, vec2 d, out vec2 lp, out vec2 h, out float r) {
  vec4 g = uGeom[i];
  h = g.zw;
  r = min(uGeom2[i].x, min(h.x, h.y));
  lp = vec2(d.x - g.x, -(d.y - g.y));   // local, y up
  lp.x -= uGeom2[i].y * lp.y;          // lean
  if (uRad[i].x >= 0.0) return sdRR4(lp, h, uRad[i]);
  return sdRR(lp, h, r);
}

// polynomial smooth minimum: a single continuous surface with a fillet of width k
float smin(float a, float b, float k) {
  float hh = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - hh * hh * k * 0.25;
}

/**
 * Shades one optical surface. sd and outward describe the surface (from a
 * single shape or from a fused union), lp/h/r the frame of the nearest shape
 * (used for perimeter-locked effects), skew its lean.
 */
vec3 shade(vec2 d, vec3 base, float sd, vec2 outward, vec2 lp, vec2 h, float r, float skew, Mat M) {
  float edgeOn = M.e.y * uTune2.x;
  float haloAmt = M.m2.w * M.glow.a * uTune3.y;
  if (sd > (haloAmt > 0.001 || edgeOn > 0.001 ? 70.0 : 16.0)) return base;

  float px = 1.0 / uScale;
  float inside = 1.0 - smoothstep(-0.7 * px, 0.7 * px, sd);
  vec3 col = base;

  if (inside > 0.0) {
    float bevel = max(M.bevel * uTune2.z, 1.0);
    float thick = M.thick * uTune2.w;
    float depth = max(-sd, 0.0);
    float t = clamp(depth / bevel, 0.0, 1.0);
    float om = 1.0 - t;
    float om4 = om * om * om * om;
    float hgt = pow(max(1.0 - om4, 0.0), 0.25);                    // convex squircle profile
    float slope = min(om * om * om * pow(max(1.0 - om4, 1e-4), -0.75), 6.0);
    float s = slope * thick / bevel;

    vec3 n3 = normalize(vec3(outward * s, 1.0));
    vec3 rr = refract(vec3(0.0, 0.0, -1.0), n3, 1.0 / 1.52);
    float travel = thick * (0.35 + 0.65 * hgt);
    vec2 disp = rr.xy / max(-rr.z, 0.25) * travel * M.m.x * uTune.x;
    disp.y = -disp.y; // back to design space (y down)
    // the lean is part of the geometry: shear the displacement with it
    disp.x += skew * -disp.y;

    // V2.1: on light studios the glass is clearer in the centre and keeps its
    // optical activity (frost, absorption) near the perimeter
    float pearl = uEnvKind == 1 ? 0.0 : 1.0;
    float ab = M.m.z * uTune.z;
    float frost = M.m.y * uTune.y * mix(0.35 + 0.65 * om, 0.18 + 0.82 * om, pearl) * 7.0;
    vec3 refr;
    refr.r = sampleFrost(d + disp * (1.0 - 0.35 * ab), frost).r;
    refr.g = sampleFrost(d + disp, frost).g;
    refr.b = sampleFrost(d + disp * (1.0 + 0.55 * ab), frost).b;

    // reflected surroundings in the thick rim
    vec2 od = vec2(outward.x, -outward.y);
    vec3 refl = samplePrev(d + od * (bevel * (0.4 + 1.6 * om)));
    float fres = pow(1.0 - n3.z, 1.6);
    refr = mix(refr, screenBlend(refr, refl * 0.55), clamp(fres * 1.2, 0.0, 0.75));

    // Body: the slab absorbs and scatters toward its body colour, more where it is
    // deepest – a calm, tinted centre framed by a bright, thin-walled rim.
    vec4 tint = M.tint;
    float absorb = tint.a * mix(0.30 + 0.70 * hgt, 0.42 + 0.30 * om, pearl);
    refr = mix(refr, refr * (tint.rgb * 1.1), absorb * 0.8);
    refr = mix(refr, tint.rgb, absorb * 0.6);
    refr *= M.m2.y;
    vec4 gl = M.glow;
    refr = screenBlend(refr, gl.rgb * gl.a * (0.30 + 0.70 * hgt));

    // lighting
    vec3 L = normalize(vec3(-0.5, 0.62, 0.62));
    vec2 Ld = normalize(L.xy);
    float facing = dot(outward, Ld);
    float att = 1.0 + 0.35 * uAttention;
    float specK = M.m.w * uTune.w * att;
    vec3 refv = reflect(vec3(0.0, 0.0, -1.0), n3);
    float spec = pow(max(dot(refv, L), 0.0), 60.0) * specK;
    float rimLit = fres * (0.50 * max(facing, 0.0) + 0.20 * max(-facing, 0.0));
    float rimShade = fres * (0.08 + 0.12 * max(-facing, 0.0)) * (1.0 - 0.6 * pearl);

    // milky rim: the thick wall scatters light; brighter toward the key light
    float milk = M.m2.z * uTune3.x;
    float band = 1.0 - smoothstep(0.0, 0.46, t);
    float lit = 0.28 + 0.72 * pow(facing * 0.5 + 0.5, 1.4);
    refr = screenBlend(refr, vec3(1.0, 0.995, 1.0) * milk * band * band * lit * 0.6);
    // a soft separation ring where the wall meets the body
    float ring = exp(-pow((t - 0.64) / 0.12, 2.0));
    refr *= 1.0 - ring * mix(0.05, 0.015, pearl) * milk;

    // narrow studio-light streak along the upper edge, attached to the geometry
    float topness = smoothstep(0.05, 0.85, outward.y * 0.85 + facing * 0.35);
    float streak = exp(-pow((t - 0.17) / mix(0.065, 0.05, pearl), 2.0)) * topness * (1.0 + 0.25 * pearl);
    // light studios: a delicate glint in the lit corner and a soft internal sweep
    vec2 cornerDir = normalize(vec2(-0.72, 0.69));
    float glint = pearl * exp(-pow((t - 0.12) / 0.05, 2.0)) * pow(max(dot(outward, cornerDir), 0.0), 28.0) * 0.55;
    float sweep = pearl * exp(-pow((dot(lp / h, vec2(0.62, 0.78)) - 0.42) / 0.09, 2.0)) * hgt * 0.014;
    // a soft secondary reflection on the lower wall
    float lowGlint = exp(-pow((t - 0.22) / 0.12, 2.0)) * smoothstep(0.2, 0.9, -outward.y) * 0.35;
    float sheen = 0.05 * smoothstep(-0.1, 1.0, lp.y / h.y) * hgt * M.m.w;
    // light focused through the slab pools on the rim opposite the light
    vec3 caustic = (gl.rgb * gl.a * 2.2 + 0.08) * fres * max(-facing, 0.0) * 0.5;
    // restrained spectral fringe confined to the rim wall (cyan / lilac / peach)
    float uu = perimU(lp, h, r);
    vec3 film = 0.5 + 0.5 * cos(6.2831 * (uu * 2.0 + facing * 0.3 + vec3(0.55, 0.78, 0.0)));
    float fringe = exp(-pow((t - 0.08) / 0.07, 2.0)) * (0.5 + 0.5 * abs(outward.x)) * M.m.z * uTune.z;
    vec3 rimCol = mix(vec3(1.0), film, 0.35);
    refr = refr * (1.0 - rimShade) + vec3(spec * 0.9 + sheen) + vec3(streak * 0.62 + lowGlint + glint + sweep) * specK
         + rimCol * rimLit * 0.5 + caustic + (film - 0.45) * fringe * 0.28;
    // crisp manufactured hairline
    float line = exp(-pow(sd * uScale / 1.1, 2.0));
    refr += vec3(line * (0.22 + 0.36 * max(facing, 0.0)));

    // traveling edge light: inner band
    if (edgeOn > 0.001) {
      float dl = fract(uu - M.e.x + 0.5) - 0.5;
      float along = dl * M.e.z;
      float core = exp(-pow(dl / max(M.e.w, 1e-3), 2.0));
      float trailv = along < 0.0 ? exp(along / max(M.e2.w, 1e-3)) * 0.6 : 0.0;
      float k = max(core, trailv) * edgeOn;
      float bandE = exp(-depth / (bevel * 0.22));
      refr = screenBlend(refr, mix(M.e2.rgb, vec3(1.0), 0.35 * core) * k * bandE * 1.35);
    }
    col = mix(base, refr, inside);
  }

  if (sd > 0.0) {
    // luminous halo of lit glass (e.g. the sunlit thumb): soft colour spill outside
    if (haloAmt > 0.001) {
      vec4 gl = M.glow;
      float k = haloAmt * (exp(-sd / 7.0) * 0.55 + exp(-sd / 26.0) * 0.45);
      col = mix(col, col * gl.rgb * 1.04 + gl.rgb * 0.12, clamp(k, 0.0, 1.0));
    }
    // bloom of the traveling edge light, following the same perimeter coordinate
    if (edgeOn > 0.001) {
      float u = perimU(lp, h, r);
      float dl = fract(u - M.e.x + 0.5) - 0.5;
      float along = dl * M.e.z;
      float core = exp(-pow(dl / max(M.e.w * 1.5, 1e-3), 2.0));
      float trailv = along < 0.0 ? exp(along / max(M.e2.w, 1e-3)) * 0.45 : 0.0;
      float k = max(core, trailv) * edgeOn * (exp(-sd / 3.0) * 0.6 + exp(-sd / 12.0) * 0.35 * uTune3.y);
      col = mix(col, col * M.e2.rgb + M.e2.rgb * 0.5, clamp(k, 0.0, 1.0));
    }
  }
  return col;
}

// ---------------------------------------------------------------- tile looks (V4 prototype)
// Even, pattern-free frost: golden-angle spiral with a per-pixel rotation
// (the approach WebLG uses), so large radii never show rings or banding.
vec3 frostHQ(vec2 dd, float radius) {
  if (radius < 0.25) return samplePrev(dd);
  float rot = hash(dd * uScale) * 6.2831;
  vec3 acc = vec3(0.0);
  for (int k = 0; k < 24; k++) {
    float fk = float(k);
    float a = fk * 2.39996 + rot;
    float rr = radius * sqrt((fk + 0.5) / 24.0);
    acc += samplePrev(dd + vec2(cos(a), sin(a)) * rr);
  }
  return acc / 24.0;
}

/**
 * A solid tile of frosted acrylic instead of a liquid slab: a flat, evenly
 * frosted face, a narrow polished quarter-round edge that bends light only at
 * the rim, sandblasted grain, a studio reflection fixed in the room (so it
 * slides across a moving tile) and the same travelling edge light and halo
 * as the liquid glass. Looks: 1 frosted, 2 reeded (vertical ribs that slice
 * what is behind), 3 frosted with a clear polished window.
 */
vec3 shadeTile(vec2 d, vec3 base, float sd, vec2 outward, vec2 lp, vec2 h, float r, Mat M, vec4 win) {
  float edgeOn = M.e.y * uTune2.x;
  float haloAmt = M.m2.w * M.glow.a * uTune3.y;
  if (sd > (haloAmt > 0.001 || edgeOn > 0.001 ? 70.0 : 16.0)) return base;
  float px = 1.0 / uScale;
  float inside = 1.0 - smoothstep(-0.7 * px, 0.7 * px, sd);
  vec3 col = base;
  float pearl = uEnvKind == 1 ? 0.0 : 1.0;
  vec2 Ld = normalize(vec2(-0.5, 0.62));
  float facing = dot(outward, Ld);
  float lit = max(facing, 0.0);
  float unlit = max(-facing, 0.0);
  if (inside > 0.0) {
    float bevel = clamp(min(h.x, h.y) * 0.18, 4.0, 10.0);
    float depth = max(-sd, 0.0);
    float t = clamp(depth / bevel, 0.0, 1.0);
    float om = 1.0 - t;
    // quarter-round edge: slope only inside the bevel, the face is flat
    float slope = min(om / max(sqrt(max(1.0 - om * om, 0.0)), 0.2), 5.0);
    vec3 n3 = normalize(vec3(outward * slope, 1.0));
    vec3 rv = refract(vec3(0.0, 0.0, -1.0), n3, 1.0 / 1.49);
    vec2 disp = rv.xy / max(-rv.z, 0.3) * 9.0 * om * M.m.x;
    disp.y = -disp.y;
    vec2 face = vec2(0.0);
    float frostR = 9.0;
    float clearK = 0.0;
    float ribU = 0.0;
    float wsd = 1e3;
    if (uLook == 2) {
      // reeded: vertical ribs that move with the tile; each rib is a small convex lens
      float w = 7.0;
      ribU = fract((lp.x + h.x) / w) - 0.5;
      face.x -= ribU * 2.0 * 5.0;
      frostR = 2.2;
    } else if (uLook == 3 && win.w > 0.5) {
      // a clear polished window where the shape asks for one (over its icon)
      vec2 wp = lp - vec2(win.x, -win.y);
      wsd = sdRR(wp, vec2(win.z), win.z * 0.42);
      clearK = 1.0 - smoothstep(-1.2, 1.2, wsd);
      frostR = mix(9.0, 0.0, clearK);
      face += vec2(-wp.x, wp.y) * 0.05 * clearK;
    }
    vec3 body = frostHQ(d + disp + face, frostR * uTune.y * (0.4 + 0.6 * t));
    // frosted acrylic scatters light: a calm milky body toward the tint
    vec4 tint = M.tint;
    body = mix(body, body * tint.rgb * 1.05, tint.a * 0.4);
    float milk = mix(0.2, 0.04, clearK) * (pearl > 0.5 ? 1.0 : 0.45);
    body = mix(body, mix(vec3(1.0), tint.rgb, 0.4), milk);
    body *= M.m2.y;
    body = screenBlend(body, M.glow.rgb * M.glow.a * (0.6 - 0.4 * clearK));
    // sandblasted grain and a few sparkles toward the light
    float grain = hash(floor(d * uScale));
    body += (grain - 0.5) * 0.014 * (1.0 - clearK);
    float towardLight = 0.5 + 0.5 * dot(normalize(lp / h + 1e-4), Ld);
    body += vec3(pow(hash(floor(d * uScale * 0.5) + 17.0), 140.0) * 0.07 * towardLight * (1.0 - clearK));
    // the face catches more light on the side toward the lamp
    body = screenBlend(body, vec3(0.045 * towardLight * t));
    // a studio reflection fixed in the room: it slides across the tile as the tile moves
    vec2 nd = d / uSize;
    float glare = exp(-pow((nd.x * 0.75 + nd.y - 0.6) / 0.09, 2.0)) * mix(0.07, 0.11, pearl);
    body = screenBlend(body, vec3(glare * (0.6 + 0.4 * t)));
    if (uLook == 2) {
      // rib crests catch the light, troughs fall a little darker
      body = screenBlend(body, vec3(exp(-pow((ribU + 0.22) / 0.08, 2.0)) * 0.14));
      body *= 1.0 - smoothstep(0.38, 0.5, abs(ribU)) * 0.07;
    }
    if (uLook == 3 && win.w > 0.5) {
      // the window's polished rim: lit on the lamp side, shaded opposite
      vec2 wn = normalize(lp - vec2(win.x, -win.y) + 1e-4);
      float wl = dot(wn, -Ld);
      float rim = exp(-pow(wsd / 1.3, 2.0));
      body = screenBlend(body, vec3(rim * 0.35 * max(wl, 0.0)));
      body *= 1.0 - rim * 0.12 * max(-wl, 0.0);
    }
    // polished edge: bright toward the lamp, a thickness shade away from it
    float band = om * om;
    body = screenBlend(body, vec3(1.0, 0.995, 0.99) * band * (0.5 * lit + 0.06));
    body *= 1.0 - band * unlit * mix(0.22, 0.14, pearl);
    body += vec3(exp(-pow((t - 0.32) / 0.12, 2.0)) * lit * 0.24);
    body += vec3(exp(-pow(sd * uScale / 1.1, 2.0)) * (0.16 + 0.32 * lit));
    // the travelling edge light, as on the liquid glass
    if (edgeOn > 0.001) {
      float uu = perimU(lp, h, r);
      float dl = fract(uu - M.e.x + 0.5) - 0.5;
      float along = dl * M.e.z;
      float core = exp(-pow(dl / max(M.e.w, 1e-3), 2.0));
      float trailv = along < 0.0 ? exp(along / max(M.e2.w, 1e-3)) * 0.6 : 0.0;
      float k = max(core, trailv) * edgeOn;
      body = screenBlend(body, mix(M.e2.rgb, vec3(1.0), 0.35 * core) * k * exp(-depth / (bevel * 0.5)) * 1.35);
    }
    col = mix(base, body, inside);
  }
  if (sd > 0.0) {
    if (haloAmt > 0.001) {
      vec4 gl = M.glow;
      float k = haloAmt * (exp(-sd / 7.0) * 0.55 + exp(-sd / 26.0) * 0.45);
      col = mix(col, col * gl.rgb * 1.04 + gl.rgb * 0.12, clamp(k, 0.0, 1.0));
    }
    if (edgeOn > 0.001) {
      float u = perimU(lp, h, r);
      float dl = fract(u - M.e.x + 0.5) - 0.5;
      float along = dl * M.e.z;
      float core = exp(-pow(dl / max(M.e.w * 1.5, 1e-3), 2.0));
      float trailv = along < 0.0 ? exp(along / max(M.e2.w, 1e-3)) * 0.45 : 0.0;
      float k = max(core, trailv) * edgeOn * (exp(-sd / 3.0) * 0.6 + exp(-sd / 12.0) * 0.35 * uTune3.y);
      col = mix(col, col * M.e2.rgb + M.e2.rgb * 0.5, clamp(k, 0.0, 1.0));
    }
  }
  return col;
}


// ---------------------------------------------------------------- glass blocks (V4 prototype)
// A pressed glass brick seen face-on: a rounded outer rim, a flat thick frame,
// a stepped recess and a patterned inner face. Height is in [0, 1] (block units).
float blockPattern(vec2 p, float pattern, float seed) {
  if (pattern < 0.5) {
    // wavy "cloud" glass: soft, large undulations
    // ripples with soft ridges, like the cast "cloud" face of a glass brick
    vec2 q = p * 0.04 + seed * 7.3;
    float n = vnoise(q) * 0.6 + vnoise(q * 2.3 + 3.1) * 0.3 + vnoise(q * 5.1 - 1.7) * 0.1;
    float ridge = 1.0 - abs(n * 2.0 - 1.0);
    return mix(n, ridge, 0.55);
  } else if (pattern < 1.5) {
    // diamond prisms: a 45° grid of pyramids with crisp facets
    vec2 r = vec2(p.x + p.y, p.x - p.y) * 0.7071 / 15.0;
    vec2 f = fract(r) - 0.5;
    return 1.0 - 2.0 * max(abs(f.x), abs(f.y));
  } else if (pattern < 2.5) {
    // vertical reeds: convex ribs
    float f = fract(p.x / 13.0) - 0.5;
    return sqrt(max(1.0 - 4.0 * f * f, 0.0));
  }
  // clear: almost flat, the faintest ripple
  return vnoise(p * 0.02 + seed) * 0.25;
}

float blockHeight(vec2 lp, vec2 h, float r, vec4 blk) {
  float sd = sdRR(lp, h, r);
  float e = max(-sd, 0.0);
  float m = min(h.x, h.y);
  float a = clamp(m * 0.05, 2.0, 6.0);    // rounded outer rim
  float b = clamp(m * 0.2, 7.0, 22.0);    // end of the flat frame
  float c = b + clamp(m * 0.09, 3.0, 10.0); // end of the step down
  if (e < a) {
    float k = e / a;
    return sqrt(max(1.0 - (1.0 - k) * (1.0 - k), 0.0));
  }
  if (e < b) return 1.0 - 0.04 * (e - a) / max(b - a, 1.0);
  float amp = blk.x < 0.5 ? 0.3 : blk.x < 1.5 ? 0.16 : blk.x < 2.5 ? 0.14 : 0.06;
  float face = 0.42 + amp * blockPattern(lp, blk.x, blk.y);
  if (e < c) {
    float k = smoothstep(0.0, 1.0, (e - b) / max(c - b, 1.0));
    return mix(0.96, face, k);
  }
  return face;
}

/**
 * Glass block. Refraction follows the gradient of the block's own height
 * field (rim, frame, step and pattern), split into three wavelengths for a
 * little dispersion. The thick frame looks through the side walls, so it
 * shows the content behind pulled toward the edge, faintly green the way
 * thick soda-lime glass is. Sharp highlights sit on the pattern's crests.
 */
vec3 shadeBlock(vec2 d, vec3 base, float sd, vec2 outward, vec2 lp, vec2 h, float r, Mat M, vec4 blk) {
  float edgeOn = M.e.y * uTune2.x;
  if (sd > (edgeOn > 0.001 ? 70.0 : 16.0)) return base;
  float px = 1.0 / uScale;
  float inside = 1.0 - smoothstep(-0.7 * px, 0.7 * px, sd);
  vec3 col = base;
  float pearl = uEnvKind == 1 ? 0.0 : 1.0;
  if (inside > 0.0) {
    float m = min(h.x, h.y);
    float e = max(-sd, 0.0);
    float b = clamp(m * 0.2, 7.0, 22.0);
    float c = b + clamp(m * 0.09, 3.0, 10.0);
    float hc = blockHeight(lp, h, r, blk);
    float ep = 0.75;
    vec2 g = vec2(blockHeight(lp + vec2(ep, 0.0), h, r, blk) - blockHeight(lp - vec2(ep, 0.0), h, r, blk),
                  blockHeight(lp + vec2(0.0, ep), h, r, blk) - blockHeight(lp - vec2(0.0, ep), h, r, blk)) / (2.0 * ep);
    // block thickness in design units: the height field is scaled by it
    float thick = m * 0.55;
    vec3 n3 = normalize(vec3(-g * thick, 1.0));
    vec2 slope2 = vec2(g.x, -g.y) * thick;          // design space (y down)
    // through the thick frame you look along the side walls: content is pulled from the centre outward
    float frame = 1.0 - smoothstep(b * 0.9, c, e);
    vec2 od = vec2(outward.x, -outward.y);
    vec2 wall = -od * frame * (b - e * 0.6) * 1.4;
    float strength = 1.15 * M.m.x;
    vec2 disp = -slope2 * strength * 6.0 + wall;
    vec3 body;
    body.r = samplePrev(d + disp * 0.96).r;
    body.g = samplePrev(d + disp).g;
    body.b = samplePrev(d + disp * 1.05).b;
    // a touch of scatter in the frame, the face stays clear
    body = mix(body, frostHQ(d + disp, 3.0), frame * 0.35);
    // glass seen through: a little more contrast, as the bricks in daylight
    body = clamp((body - 0.5) * 1.12 + 0.5, 0.0, 1.0);
    // soda-lime glass: grey with a whisper of green, stronger where it is thick (the frame)
    vec3 glassTint = mix(vec3(0.95, 0.985, 0.975), vec3(0.88, 0.94, 0.93), frame);
    body *= glassTint;
    body = mix(body, body * M.tint.rgb * 1.05, M.tint.a * 0.25);
    body = screenBlend(body, M.glow.rgb * M.glow.a * 0.5);
    // steep walls of the step turn dark and green: light leaves through the side
    float steep = clamp(length(g) * thick * 0.18, 0.0, 1.0);
    body = mix(body, body * vec3(0.5, 0.58, 0.58), steep * 0.55);
    // the pressed step reads as two lines: a dark one where the frame breaks, a bright one at the face
    body *= 1.0 - exp(-pow((e - b) / 1.4, 2.0)) * 0.28;
    // lighting: sharp highlights on crests, a soft sheen on the frame toward the lamp
    vec3 L = normalize(vec3(-0.5, 0.62, 0.62));
    vec3 refv = reflect(vec3(0.0, 0.0, -1.0), n3);
    float spec = pow(max(dot(refv, L), 0.0), 90.0) * 1.1 * M.m.w;
    float spec2 = pow(max(dot(refv, L), 0.0), 12.0) * 0.12 * M.m.w;
    vec2 Ld = normalize(L.xy);
    float nearRim = 1.0 - smoothstep(0.0, b * 0.5, e);
    float rimLit = nearRim * max(dot(outward, Ld), 0.0);
    body += vec3(spec + spec2) + vec3(0.95, 1.0, 0.98) * rimLit * 0.2;
    body *= 1.0 - nearRim * max(-dot(outward, Ld), 0.0) * 0.25;
    // the outermost edge is glass seen end-on: a thin dark green-grey line
    body = mix(body, vec3(0.32, 0.4, 0.38), exp(-pow(e / 1.6, 2.0)) * 0.55);
    // the moulded seam between frame and face catches a thin line of light
    body += vec3(exp(-pow((e - c) / 1.2, 2.0)) * 0.18);
    body += vec3(exp(-pow(sd * uScale / 1.1, 2.0)) * 0.22);
    // travelling edge light on the outer rim, as on the other looks
    if (edgeOn > 0.001) {
      float uu = perimU(lp, h, r);
      float dl = fract(uu - M.e.x + 0.5) - 0.5;
      float along = dl * M.e.z;
      float core = exp(-pow(dl / max(M.e.w, 1e-3), 2.0));
      float trailv = along < 0.0 ? exp(along / max(M.e2.w, 1e-3)) * 0.6 : 0.0;
      body = screenBlend(body, mix(M.e2.rgb, vec3(1.0), 0.35 * core) * max(core, trailv) * edgeOn * exp(-e / 6.0) * 1.3);
    }
    col = mix(base, body, inside);
  }
  return col;
}


/**
 * Glazed ceramic tile (or a recessed tray in a tiled wall). Opaque: the
 * layer's own content (the pixel icon, ticks) is glazed into the surface,
 * so the gloss, the window reflection and the edge light pass over it.
 */
vec3 shadeCeramic(vec2 d, vec3 base, float sd, vec2 lp, vec2 h, float r, Mat M, vec4 gz, int i) {
  float px = 1.0 / uScale;
  float inside = 1.0 - smoothstep(-0.7 * px, 0.7 * px, sd);
  if (inside <= 0.0) return base;
  float rec = gz.w > 1.5 ? 1.0 : 0.0;
  float m = min(h.x, h.y);
  float bev = rec > 0.5 ? clamp(m * 0.14, 5.0, 14.0) : clamp(m * 0.16, 5.0, 12.0);
  vec4 c = vec4(0.0);
  vec2 inlG = vec2(0.0);
  if (uHasContent == 1) {
    c = texture(uContent, toUv(d));
    float ep = 0.9;
    float ax = texture(uContent, toUv(d + vec2(ep, 0.0))).a - texture(uContent, toUv(d - vec2(ep, 0.0))).a;
    float ay = texture(uContent, toUv(d - vec2(0.0, ep))).a - texture(uContent, toUv(d + vec2(0.0, ep))).a;
    inlG = vec2(ax, ay) / (2.0 * ep);
  }
  vec3 ic = c.a > 0.002 ? c.rgb / c.a : vec3(0.0);
  vec3 col = glazeShade(d, lp, h, r, gz.rgb, rec, float(i) * 3.7 + gz.r * 11.0, vec4(ic, c.a), inlG, bev);
  // the state light falls on the glaze and is caught by its gloss
  float gd = length(d - uGlowPos) / max(uGlowRadius, 1.0);
  col = screenBlend(col, uGlowColor * uGlowStrength * exp(-gd * gd * 1.6) * 0.9);
  // the travelling edge light glints along the glazed rim
  float edgeOn = M.e.y * uTune2.x;
  if (edgeOn > 0.001) {
    float e = max(-sd, 0.0);
    float uu = perimU(lp, h, r);
    float dl = fract(uu - M.e.x + 0.5) - 0.5;
    float along = dl * M.e.z;
    float core = exp(-pow(dl / max(M.e.w, 1e-3), 2.0));
    float trailv = along < 0.0 ? exp(along / max(M.e2.w, 1e-3)) * 0.6 : 0.0;
    col = screenBlend(col, mix(M.e2.rgb, vec3(1.0), 0.4 * core) * max(core, trailv) * edgeOn * exp(-e / (bev * 0.45)) * 1.2);
  }
  gCover = max(gCover, inside);
  return mix(base, col, inside);
}

// light focused by the blocks of the next layer: rippling caustics inside their shadow
float blockCaustic(vec2 d) {
  float acc = 0.0;
  for (int i = 0; i < MAXS; i++) {
    if (i >= uShadowCount) break;
    vec4 g = uSGeom[i];
    vec2 lp = vec2(d.x - g.x - 7.0, -(d.y - g.y - 10.0));
    float s = sdRR(lp, g.zw, min(uSGeom2[i].x, min(g.z, g.w)));
    float inside = 1.0 - smoothstep(-6.0, 6.0, s);
    float n = vnoise(lp * 0.05 + 2.0) * 0.6 + vnoise(lp * 0.11 - 4.0) * 0.4;
    float ridge = 1.0 - abs(n * 2.0 - 1.0);
    acc = max(acc, pow(ridge, 10.0) * inside * 0.7);
  }
  return acc;
}

vec3 applyGlass(int i, vec2 d, vec3 base) {
  vec2 lp, h;
  float r;
  float sd = shapeSd(i, d, lp, h, r);
  if (uLook == 5 && uGlaze[i].w > 0.5) return shadeCeramic(d, base, sd, lp, h, r, matOf(i), uGlaze[i], i);
  if (uLook == 4 && uBlock[i].w > 0.5) return shadeBlock(d, base, sd, outwardRR(lp, h, r), lp, h, r, matOf(i), uBlock[i]);
  if (uLook > 0 && uLook < 4) return shadeTile(d, base, sd, outwardRR(lp, h, r), lp, h, r, matOf(i), uWin[i]);
  return shade(d, base, sd, outwardRR(lp, h, r), lp, h, r, uGeom2[i].y, matOf(i));
}

// combined smooth-union distance of every shape in the pass
float unionSd(vec2 d) {
  vec2 lp, h;
  float r;
  float acc = 1e5;
  for (int i = 0; i < MAXS; i++) {
    if (i >= uCount) break;
    acc = smin(acc, shapeSd(i, d, lp, h, r), uUnionK);
  }
  return acc;
}

/**
 * Fused layer: all shapes form ONE continuous optical surface. Refraction,
 * highlights and the hairline all follow the gradient of the combined field,
 * so the liquid neck between two bodies bends light like the bodies do.
 */
vec3 applyUnion(vec2 d, vec3 base) {
  float sd = unionSd(d);
  if (sd > 70.0) return base;
  // nearest and second-nearest shapes, for the material blend
  int n0 = 0;
  float s0 = 1e5, s1 = 1e5;
  int n1 = 0;
  // one shared frame for the whole fused body (its bounding box), so the
  // perimeter-locked highlights are continuous across the neck: no seams
  vec2 bmin = vec2(1e5), bmax = vec2(-1e5);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uCount) break;
    vec2 lp, h;
    float r;
    float si = shapeSd(i, d, lp, h, r);
    if (si < s0) { s1 = s0; n1 = n0; s0 = si; n0 = i; }
    else if (si < s1) { s1 = si; n1 = i; }
    bmin = min(bmin, uGeom[i].xy - uGeom[i].zw);
    bmax = max(bmax, uGeom[i].xy + uGeom[i].zw);
  }
  vec2 bc = (bmin + bmax) * 0.5;
  vec2 h0 = max((bmax - bmin) * 0.5, vec2(1.0));
  vec2 lp0 = vec2(d.x - bc.x, -(d.y - bc.y));
  float r0 = min(h0.x, h0.y);
  float e = 0.75 / uScale + 0.25;
  // gradient in design space (y down) -> outward in local y-up frame
  vec2 gr = vec2(unionSd(d + vec2(e, 0.0)) - unionSd(d - vec2(e, 0.0)),
                 unionSd(d + vec2(0.0, e)) - unionSd(d - vec2(0.0, e)));
  vec2 outward = length(gr) > 1e-5 ? normalize(vec2(gr.x, -gr.y)) : vec2(0.0, 1.0);
  Mat M = matOf(n0);
  if (uCount > 1) M = mixMat(M, matOf(n1), 0.5 * (1.0 - smoothstep(0.0, uUnionK, s1 - s0)));
  return shade(d, base, sd, outward, lp0, h0, r0, 0.0, M);
}

float shadowOf(int i, vec2 d) {
  vec4 g = uSGeom[i];
  vec4 g2 = uSGeom2[i];
  float soft = max(g2.w * uTune2.y, 0.5);
  vec2 lp = vec2(d.x - g.x, -(d.y - g.y - soft * 0.45));
  lp.x -= g2.y * lp.y;
  float r = min(g2.x, min(g.z, g.w));
  float sd = sdRR(lp, g.zw * vec2(0.97, 0.95), r);
  float broad = 1.0 - smoothstep(-soft * 1.2, soft * 2.0, sd);
  vec2 lp2 = vec2(d.x - g.x, -(d.y - g.y - 1.5));
  lp2.x -= g2.y * lp2.y;
  float tight = exp(-max(sdRR(lp2, g.zw, r), 0.0) / 2.2) * step(0.0, sdRR(lp2, g.zw, r) + 2.0);
  return clamp((broad * 0.55 + tight * 0.35) * g2.z, 0.0, 1.0);
}

// one soft shadow under a fused layer, so the neck casts shadow too
float unionShadow(vec2 d) {
  float acc = 1e5, accT = 1e5, soft = 0.0, op = 0.0;
  for (int i = 0; i < MAXS; i++) {
    if (i >= uShadowCount) break;
    vec4 g = uSGeom[i];
    vec4 g2 = uSGeom2[i];
    float si = max(g2.w * uTune2.y, 0.5);
    float r = min(g2.x, min(g.z, g.w));
    vec2 lp = vec2(d.x - g.x, -(d.y - g.y - si * 0.45));
    vec2 lp2 = vec2(d.x - g.x, -(d.y - g.y - 1.5));
    acc = smin(acc, sdRR(lp, g.zw * vec2(0.97, 0.95), r), uShadowUnionK);
    accT = smin(accT, sdRR(lp2, g.zw, r), uShadowUnionK);
    soft = max(soft, si);
    op = max(op, g2.z);
  }
  float broad = 1.0 - smoothstep(-soft * 1.2, soft * 2.0, acc);
  float tight = exp(-max(accT, 0.0) / 2.2) * step(0.0, accT + 2.0);
  return clamp((broad * 0.55 + tight * 0.35) * op, 0.0, 1.0);
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  vec2 d = vec2(fc.x, uRes.y - fc.y) / uScale;  // design units, y down
  vec3 col;
  if (uIsEnv == 1) {
    col = envColor(d);
  } else {
    col = texture(uPrev, fc / uRes).rgb;
    if (uUnionK > 0.0 && uCount > 0) col = applyUnion(d, col);
    else {
      for (int i = 0; i < MAXS; i++) {
        if (i >= uCount) break;
        col = applyGlass(i, d, col);
      }
    }
  }
  float sh = 0.0;
  if (uShadowUnionK > 0.0) sh = unionShadow(d);
  else {
    for (int i = 0; i < MAXS; i++) {
      if (i >= uShadowCount) break;
      sh = max(sh, shadowOf(i, d));
    }
  }
  col *= 1.0 - sh * vec3(0.26, 0.26, 0.19); // cool lavender-grey shadow
  if (uLook == 4 && uShadowCount > 0) col = screenBlend(col, vec3(1.0, 0.98, 0.9) * blockCaustic(d) * (uEnvKind == 1 ? 0.18 : 0.32));
  if (uHasContent == 1) {
    vec4 c = texture(uContent, fc / uRes);
    // over ceramic the content is already glazed into the tile
    col = col * (1.0 - c.a * (1.0 - gCover)) + c.rgb * (1.0 - gCover);
  }
  outColor = vec4(col, 1.0);
}
`;
