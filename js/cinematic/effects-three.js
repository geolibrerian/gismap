// three.js renderers for the cinematic visual effects (see cinematic-effects.js
// for the catalogue and geometry). Every effect is a ShaderMaterial whose size
// is set in screen pixels each frame, so a glow is the same width at zoom 4 and
// zoom 16, and whose motion reads one continuous clock, so stepping to the next
// observation never restarts a flame or a ripple. Newly observed features
// (`fresh`) flare when they appear; older ones in a build-up settle down.
import { CINEMATIC_EFFECTS, EFFECT_QUALITY, areaBuffers, areaSeeds, chosenEffectColor, discBuffers, effectFields, effectFrame, effectParts, interiorShown, particleSeeds, partsBounds, quadBuffers, ribbonBuffers } from "./cinematic-effects.js?v=0.102.2-umd-loader";
import { sizeFactor } from "./effect-data.js?v=0.2.0";
import { trackTime } from "./clock.js?v=0.1.0";

const EPOCH = globalThis.performance?.now?.() ?? 0;
const wallSeconds = () => ((globalThis.performance?.now?.() ?? Date.now()) - EPOCH) / 1000;
// null: real time. A function: frames rendered on request (movie export).
// An object { seconds(), playing }: the Cinematic master clock.
let externalClock = null;
const nowSeconds = () => (!externalClock ? wallSeconds() : typeof externalClock === "function" ? externalClock() : externalClock.seconds());
// Effects ask the map to repaint only while their clock runs on its own.
const clockRunning = () => !externalClock || (typeof externalClock === "object" && externalClock.playing === true);

/**
 * Drive every effect from a clock instead of the wall clock: a function of
 * seconds renders frame f at exactly f / fps for a movie export (effects then
 * stop repainting on their own); a master clock { seconds(), playing } pauses,
 * seeks and changes speed for all of them. null restores real time. Returns
 * the clock it replaced, so a temporary one can be undone.
 */
export function setEffectClock(clock) {
  const previous = externalClock;
  externalClock = typeof clock === "function" || (clock && typeof clock.seconds === "function") ? clock : null;
  return previous;
}

/** The effects clock's time in seconds, and whether it runs on its own (for native effects animated beside these). */
export const effectSeconds = () => nowSeconds();
export const effectClockRunning = () => clockRunning();

const NOISE = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
vec3 fireRamp(float heat) {
  vec3 col = mix(vec3(0.5, 0.04, 0.02), vec3(0.98, 0.3, 0.03), smoothstep(0.0, 0.45, heat));
  col = mix(col, vec3(1.0, 0.68, 0.16), smoothstep(0.45, 0.8, heat));
  col = mix(col, vec3(1.0, 0.93, 0.7), smoothstep(0.88, 1.0, heat));
  // The same steps from dark to nearly white, in a chosen colour.
  vec3 own = mix(uTint * 0.4, uTint, smoothstep(0.0, 0.45, heat));
  own = mix(own, mix(uTint, vec3(1.0), 0.42), smoothstep(0.45, 0.8, heat));
  own = mix(own, mix(uTint, vec3(1.0), 0.85), smoothstep(0.88, 1.0, heat));
  return mix(col, own, uTinted);
}
// A fixed fire colour, or the chosen colour at that brightness (0 black, 1 itself, 2 white).
vec3 tinted(vec3 natural, float shade) {
  return mix(natural, mix(uTint * min(shade, 1.0), vec3(1.0), max(shade - 1.0, 0.0)), uTinted);
}`;

// Premultiplied output: rgb carries colour × alpha, and alpha < coverage makes
// the light partly additive. That keeps a glow saturated on a pale basemap
// (pure additive washes orange out to white) yet luminous on a dark one.
const OUTPUT = "gl_FragColor = vec4(col * a, a * (1.0 - uAdd));";

const RIBBON_VERTEX = /* glsl */ `
attribute vec2 aOffset; attribute float aSide, aDist, aFresh, aSeed, aSize;
uniform float uPx, uWidth;
varying float vSide, vDistPx, vFresh, vSeed;
void main() {
  vec3 p = position;
  // A ring smaller than the ribbon on screen would draw as crossed sticks; fade it in as it grows.
  float visible = smoothstep(1.0, 3.0, aSize / (uWidth * uPx));
  p.xy += aOffset * aSide * uWidth * uPx * visible;
  vSide = aSide; vDistPx = aDist / uPx; vFresh = aFresh * visible; vSeed = aSeed;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const WALL_VERTEX = /* glsl */ `
attribute float aSide, aDist, aFresh, aSeed, aSize;
uniform float uPx, uHeight, uSince;
varying float vUp, vDistPx, vFresh, vSeed;
void main() {
  vec3 p = position;
  float up = aSide * 0.5 + 0.5;
  float flare = 1.0 + 0.9 * aFresh * exp(-uSince * 0.9);
  float visible = smoothstep(4.0, 24.0, aSize / uPx);
  p.z += up * uHeight * uPx * mix(0.4, 1.0, aFresh) * flare * visible;
  vUp = up; vDistPx = aDist / uPx; vFresh = aFresh; vSeed = aSeed;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const QUAD_VERTEX = /* glsl */ `
attribute vec2 aCorner; attribute float aMagnitude, aHeading, aSpeed, aFresh, aSeed;
uniform float uPx, uRadius, uStretch;
varying vec2 vCorner; varying float vMagnitude, vSpeed, vFresh, vSeed;
void main() {
  vec3 p = position;
  float radius = uRadius * (0.9 + aMagnitude * 1.8) * (1.0 + 0.5 * aFresh);
  vec2 q = vec2(aCorner.x * radius * (1.0 + uStretch * (0.8 + aSpeed)), aCorner.y * radius);
  float c = cos(aHeading), s = sin(aHeading);
  p.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c) * uPx;
  vCorner = aCorner; vMagnitude = aMagnitude; vSpeed = aSpeed; vFresh = aFresh; vSeed = aSeed;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

// A disc already laid on the ground in metres (its vertices carry terrain heights).
const DISC_VERTEX = /* glsl */ `
attribute vec2 aRadial; attribute float aMagnitude, aFresh, aSeed;
varying vec2 vRadial; varying float vMagnitude, vFresh, vSeed;
void main() {
  vRadial = aRadial; vMagnitude = aMagnitude; vFresh = aFresh; vSeed = aSeed;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// An area's ground pattern. Like fireGround it keeps its size on screen by
// blending between two scales, so zooming never slides it across the ground.
const areaFragment = (body) => /* glsl */ `
varying vec2 vGround; varying float vFresh;
float drift(vec2 q, float grain, float rate) { return fbm(q * grain + vec2(uTime * rate, -uTime * rate * 0.7) + fbm(q * grain * 0.5) * 0.8); }
float blend(float grain, float rate) {
  float level = log2(uPx * 60.0), whole = floor(level);
  vec2 q = vGround / exp2(whole);
  return mix(drift(q, grain, rate), drift(q * 0.5, grain, rate), smoothstep(0.0, 1.0, level - whole));
}
void main() {${body}
  a = clamp(a * mix(0.6, 1.0, vFresh) * (1.0 + 0.5 * vFresh * exp(-uSince * 1.1)) * uIntensity * uOpacity, 0.0, 1.0);
  ${OUTPUT}
}`;

const FRAGMENTS = {
  // A soft Gaussian halo around a bright core, breathing slowly, with light
  // drifting along the line. A newly observed outline flashes and widens.
  glow: /* glsl */ `
varying float vSide, vDistPx, vFresh, vSeed;
void main() {
  float d = abs(vSide);
  float flash = vFresh * exp(-uSince * 1.3);
  float breathe = 0.8 + 0.2 * sin(uTime * 1.6 + vSeed * 6.283);
  float drift = 0.55 + 0.45 * sin(vDistPx / 80.0 - uTime * 2.2);
  float halo = exp(-d * d * (6.0 - 3.5 * flash));
  float core = smoothstep(0.17, 0.02, d);
  vec3 col = mix(uColor, vec3(1.0, 0.95, 0.88), core * 0.6 + flash * 0.25);
  float a = (halo * 0.7 * breathe * drift + core * 0.9) * mix(0.45, 1.0, vFresh) * (1.0 + flash) * uIntensity * uOpacity;
  a = clamp(a, 0.0, 1.0);
  ${OUTPUT}
}`,
  // The burning edge at ground level: flickering heat along the line.
  fireEdge: /* glsl */ `
varying float vSide, vDistPx, vFresh, vSeed;
void main() {
  float d = abs(vSide);
  float flick = fbm(vec2(vDistPx / 18.0, uTime * 2.4 + vSeed * 13.0));
  float heat = (exp(-d * d * 30.0) * 0.6 + exp(-d * d * 5.0) * 0.3) * (0.45 + 0.75 * flick);
  heat *= mix(0.5, 1.0, vFresh);
  vec3 col = mix(tinted(vec3(0.45, 0.04, 0.02), 0.35), fireRamp(clamp(heat, 0.0, 0.85)), vFresh * 0.7 + 0.3);
  float a = clamp(heat * 1.5, 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  // Flame tongues on a curtain standing on the edge: two octaves of noise
  // scrolling upward, cut by height, with uneven heights along the line.
  fireWall: /* glsl */ `
varying float vUp, vDistPx, vFresh, vSeed;
void main() {
  // Tongues sway more the higher they reach.
  float x = vDistPx / 20.0 + sin(vUp * 5.0 - uTime * 3.0 + vDistPx * 0.01) * 0.25 * vUp;
  // Each column of the curtain gets its own, constantly changing height.
  float column = noise(vec2(x * 1.2, uTime * 0.9 + vSeed * 5.0)) * 0.65 + noise(vec2(x * 3.3 + 3.1, uTime * 1.7)) * 0.35;
  float height = min(0.92, 0.1 + 1.25 * pow(column, 1.8));
  float n = fbm(vec2(x * 1.8, vUp * 2.6 - uTime * 2.4));
  float flame = 1.0 - vUp / max(height, 0.05) + (n - 0.5) * 0.9;
  float heat = clamp(flame * 1.2, 0.0, 1.0);
  vec3 col = fireRamp(heat * 0.92 + n * 0.08);
  float a = smoothstep(0.08, 0.5, heat) * smoothstep(1.0, 0.72, vUp) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  // Ground alight across a whole area: dark scorch with embers glowing through
  // in drifting patches, under the flames. The pattern keeps its size on screen by blending between
  // two scales, so zooming never slides it across the ground.
  fireGround: /* glsl */ `
varying vec2 vGround; varying float vFresh;
float burn(vec2 q) {
  float patches = fbm(q * 0.6 + vec2(uTime * 0.05, -uTime * 0.07));
  float grain = fbm(q * 2.6 + patches * 1.6 + vec2(-uTime * 0.12, uTime * 0.2));
  return smoothstep(0.28, 0.78, patches * 0.55 + grain * 0.5);
}
void main() {
  float level = log2(uPx * 60.0), whole = floor(level), part = level - whole;
  vec2 q = vGround / exp2(whole);
  float heat = mix(burn(q), burn(q * 0.5), smoothstep(0.0, 1.0, part));
  heat *= 0.88 + 0.12 * sin(uTime * 5.0 + heat * 17.0);
  heat *= mix(0.55, 1.0, vFresh) * (1.0 + 0.6 * vFresh * exp(-uSince * 1.1));
  vec3 col = mix(tinted(vec3(0.16, 0.02, 0.01), 0.12), fireRamp(clamp(heat * 0.62, 0.0, 0.6)), smoothstep(0.05, 0.6, heat));
  float a = clamp(0.4 + heat * 0.42, 0.0, 0.85) * mix(0.6, 1.0, vFresh) * clamp(uIntensity, 0.0, 1.2) * uOpacity;
  ${OUTPUT}
}`,
  // Soft light drifting over an area's ground, for effects without a surface of their own.
  areaGlow: areaFragment(`
  float n = blend(0.7, 0.05);
  vec3 col = mix(uColor * 0.75, mix(uColor, vec3(1.0), 0.35), smoothstep(0.35, 0.8, n));
  float a = (0.16 + 0.34 * smoothstep(0.3, 0.75, n)) * (0.88 + 0.12 * sin(uTime * 1.6));`),
  // The same, fainter, under symbols such as snow or rain.
  areaHaze: areaFragment(`
  float n = blend(0.7, 0.05);
  vec3 col = uColor;
  float a = 0.07 + 0.13 * smoothstep(0.3, 0.75, n);`),
  // Dark crust drifting over molten rock that shows in the cracks.
  areaLava: areaFragment(`
  float n = blend(1.1, 0.03);
  float crack = pow(1.0 - abs(n * 2.0 - 1.0), 5.0);
  vec3 hot = mix(tinted(vec3(0.75, 0.05, 0.0), 0.7), tinted(vec3(1.0, 0.72, 0.12), 1.35), crack);
  vec3 col = mix(tinted(vec3(0.09, 0.02, 0.01), 0.1), hot, smoothstep(0.25, 0.8, crack));
  float a = 0.62 + 0.33 * crack;`),
  // One flame standing inside an area: a swaying tongue, broad at its base.
  fireTongue: /* glsl */ `
varying vec2 vFlame; varying float vSeed, vFresh;
void main() {
  float x = vFlame.x, y = vFlame.y;
  float sway = (noise(vec2(vSeed * 37.0, y * 1.8 - uTime * 1.5)) - 0.5) * 0.7 * y;
  float n = noise(vec2(x * 5.0 + vSeed * 53.0, y * 3.2 - uTime * 2.6)) * 0.65 + noise(vec2(x * 11.0 + vSeed * 91.0, y * 7.0 - uTime * 4.3)) * 0.35;
  float width = 0.03 + 0.4 * pow(max(0.0, 1.0 - y), 0.75) * smoothstep(-0.06, 0.22, y);
  float heat = clamp((1.0 - abs(x + sway) / width) * 0.95 + (n - 0.5) * 1.1 - y * 0.2, 0.0, 1.0);
  vec3 col = fireRamp(heat);
  float a = smoothstep(0.06, 0.5, heat) * smoothstep(0.0, 0.2, y) * smoothstep(1.0, 0.7, y) * smoothstep(0.5, 0.4, abs(x)) * mix(0.55, 1.0, vFresh) * uIntensity * uOpacity;
  a = clamp(a, 0.0, 1.0);
  ${OUTPUT}
}`,
  // Cars in two lanes: one lane travels with the line's drawn direction, the
  // other against it. Each car is a dark body (reads on light maps) with a light
  // at one end — headlights on one lane, tail lights on the other (reads on dark
  // maps). Seeded per car, so seek and export repeat exactly.
  traffic: /* glsl */ `
varying float vSide, vDistPx, vFresh, vSeed;
void main() {
  float lane = vSide >= 0.0 ? 1.0 : -1.0;
  float d = abs(vSide);
  float across = (d - 0.52) / 0.3;
  float laneShape = smoothstep(1.0, 0.55, abs(across));
  float speed = uSpeed * (0.8 + 0.4 * hash(vec2(lane * 7.0, vSeed * 3.0)));
  float s = (vDistPx - lane * uTime * speed) / uSpacing;
  float cell = floor(s), f = fract(s);
  float present = step(hash(vec2(cell, vSeed * 13.0 + lane * 5.0)), 0.62);
  float start = hash(vec2(cell + 3.1, vSeed + lane)) * 0.5;
  float x = (f - start) / (16.0 / uSpacing);
  float body = step(0.0, x) * step(x, 1.0) * present * laneShape;
  // The lit end: the front for headlights (with the line), the back for tail lights.
  float lit = lane > 0.0 ? smoothstep(0.72, 0.95, x) : smoothstep(0.28, 0.05, x);
  vec3 lights = lane > 0.0 ? vec3(1.0, 0.96, 0.78) : vec3(1.0, 0.13, 0.08);
  vec3 bodyColor = mix(vec3(0.11, 0.13, 0.17), uColor * 0.35, 0.25);
  vec3 col = mix(bodyColor, lights, lit);
  float glow = 0.1 * exp(-d * d * 1.4);
  float a = clamp(body * mix(0.88, 1.0, lit) + glow * (1.0 - body), 0.0, 1.0) * uIntensity * uOpacity;
  col = mix(uColor, col, body);
  ${OUTPUT}
}`,
  // Trains on two tracks running opposite ways: a consist of four cars in the
  // line's colour with a white headlight at the front and a red light at the
  // back. Sparse and seeded per train, so seek and export repeat exactly.
  trains: /* glsl */ `
varying float vSide, vDistPx, vFresh, vSeed;
void main() {
  float track = vSide >= 0.0 ? 1.0 : -1.0;
  float d = abs(vSide);
  float rail = smoothstep(1.0, 0.6, abs((d - 0.5) / 0.32));
  float speed = uSpeed * (0.85 + 0.3 * hash(vec2(track * 3.0, vSeed * 7.0)));
  float s = (vDistPx - track * uTime * speed) / uSpacing;
  float cell = floor(s), f = fract(s);
  float present = step(hash(vec2(cell, vSeed * 17.0 + track * 9.0)), 0.7);
  float start = hash(vec2(cell + 5.3, vSeed + track)) * 0.45;
  float consist = 76.0 / uSpacing;
  float x = (f - start) / consist;
  // Four cars with small gaps between them.
  float carX = fract(x * 4.0);
  float coupled = smoothstep(0.0, 0.06, carX) * smoothstep(1.0, 0.94, carX);
  float body = step(0.0, x) * step(x, 1.0) * present * rail * coupled;
  // Its front is the end it travels towards.
  float front = track > 0.0 ? x : 1.0 - x;
  float head = smoothstep(0.93, 0.995, front), tail = smoothstep(0.07, 0.005, front);
  vec3 bodyColor = mix(uColor, vec3(0.12, 0.14, 0.18), 0.28);
  vec3 col = mix(bodyColor, vec3(1.0, 0.97, 0.85), head);
  col = mix(col, vec3(1.0, 0.15, 0.1), tail);
  float bed = 0.16 * exp(-d * d * 1.2);
  float a = clamp(body + bed * (1.0 - body), 0.0, 1.0) * uIntensity * uOpacity;
  col = mix(uColor * 0.8, col, body);
  ${OUTPUT}
}`,
  // A bright, broken pulse that races along a line. The short gaps and tiny
  // forks read as energy without claiming a measured electrical quantity.
  electricity: /* glsl */ `
varying float vSide, vDistPx, vFresh, vSeed;
void main() {
  float d = abs(vSide);
  float phase = fract((vDistPx - uTime * uSpeed) / uSpacing + vSeed);
  float bolt = smoothstep(0.08, 0.22, phase) * smoothstep(0.72, 0.48, phase);
  float jag = noise(vec2(vDistPx * 0.08, floor(uTime * 8.0) + vSeed * 21.0));
  float strand = exp(-pow((vSide + (jag - 0.5) * 0.36) * 4.5, 2.0));
  float spark = exp(-pow((phase - 0.64) * 15.0, 2.0)) * exp(-d * d * 7.0);
  vec3 col = mix(uColor, vec3(1.0), clamp(bolt + spark, 0.0, 1.0));
  float a = clamp((bolt * strand * 1.35 + spark + exp(-d * d * 20.0) * 0.12), 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  lava: /* glsl */ `
varying float vSide, vDistPx, vSeed;
void main() {
  float d = abs(vSide);
  float stream = fbm(vec2(vDistPx * 0.045 - uTime * uSpeed * 0.035, vSeed * 9.0));
  float vein = exp(-d * d * (10.0 + stream * 14.0));
  float crust = smoothstep(0.35, 0.78, stream) * exp(-d * d * 3.0);
  vec3 hot = mix(tinted(vec3(0.55, 0.015, 0.0), 0.5), tinted(vec3(1.0, 0.66, 0.06), 1.3), stream);
  vec3 col = mix(hot, tinted(vec3(0.08, 0.02, 0.01), 0.08), crust * 0.6);
  float a = clamp(vein * 1.3 + 0.13 * exp(-d * d * 1.6), 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  walkers: /* glsl */ `
varying float vSide, vDistPx, vSeed;
void main() {
  float s = fract((vDistPx - uTime * uSpeed) / uSpacing + vSeed);
  float x = (s - 0.5) * 8.0;
  float head = exp(-pow(x, 2.0) * 18.0) * exp(-pow(vSide - 0.30, 2.0) * 90.0);
  float body = exp(-pow(x, 2.0) * 22.0) * smoothstep(-0.35, 0.12, vSide) * smoothstep(0.38, 0.04, vSide);
  float legs = (exp(-pow(x - vSide * 0.32, 2.0) * 100.0) + exp(-pow(x + vSide * 0.32, 2.0) * 100.0)) * smoothstep(-0.72, -0.18, vSide);
  float person = (head + body + legs) * smoothstep(0.50, 0.44, abs(s - 0.5));
  float a = clamp(person, 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  // Small sailing silhouettes with a triangular white sail. These travel on
  // the supplied line, never assert vessel location, heading, or speed.
  sailboats: /* glsl */ `
varying float vSide, vDistPx, vSeed;
void main() {
  float d = abs(vSide), s = fract((vDistPx - uTime * uSpeed) / uSpacing + vSeed);
  float x = (s - 0.5) * 6.0;
  float hull = smoothstep(0.12, 0.02, abs(vSide + 0.34)) * smoothstep(1.0, 0.65, abs(x));
  float sail = step(-0.2, vSide) * smoothstep(0.75, 0.05, abs(vSide - 0.25) + abs(x) * 0.28) * smoothstep(1.1, 0.7, abs(x));
  float boat = (hull + sail) * smoothstep(0.50, 0.44, abs(s - 0.5));
  vec3 col = mix(uColor * 0.55, vec3(1.0), sail);
  float a = clamp(boat + 0.08 * exp(-d * d * 12.0), 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  // Broader merchant-vessel marks, including a warm bridge light. The route
  // itself remains the observed geometry; the ship is intentionally symbolic.
  ships: /* glsl */ `
varying float vSide, vDistPx, vSeed;
void main() {
  float d = abs(vSide), s = fract((vDistPx - uTime * uSpeed) / uSpacing + vSeed);
  float x = (s - 0.5) * 5.0;
  float hull = smoothstep(0.30, 0.08, abs(vSide)) * smoothstep(1.0, 0.60, abs(x));
  float bridge = smoothstep(0.22, 0.05, abs(vSide - 0.33)) * smoothstep(0.5, 0.10, abs(x + 0.25));
  float present = smoothstep(0.49, 0.42, abs(s - 0.5));
  vec3 col = mix(uColor * 0.45, vec3(1.0, 0.78, 0.38), bridge);
  float a = clamp((hull + bridge) * present + 0.05 * exp(-d * d * 10.0), 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  // A generic airborne marker used by the four flight presets. It moves along
  // a supplied corridor; point layers use the matching flight-point glyph.
  flight: /* glsl */ `
varying float vSide, vDistPx, vSeed;
void main() {
  float d = abs(vSide), s = fract((vDistPx - uTime * uSpeed) / uSpacing + vSeed);
  float x = (s - 0.5) * 6.0;
  float fuselage = smoothstep(0.13, 0.03, abs(vSide)) * smoothstep(1.0, 0.5, abs(x));
  float wings = smoothstep(0.12, 0.02, abs(x + 0.08)) * smoothstep(0.80, 0.25, abs(vSide));
  float present = smoothstep(0.50, 0.43, abs(s - 0.5));
  vec3 col = mix(uColor, vec3(1.0), fuselage * 0.45);
  float a = clamp((fuselage + wings) * present + 0.04 * exp(-d * d * 10.0), 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  // Comets running along the line in its drawn order over a faint base line.
  flow: /* glsl */ `
varying float vSide, vDistPx, vFresh, vSeed;
void main() {
  float d = abs(vSide);
  float gust = uGust > 0.5 ? 0.6 + 0.8 * noise(vec2(vSeed * 9.0, uTime * 0.6)) : 1.0;
  float phase = fract((vDistPx - uTime * uSpeed * gust) / uSpacing + vSeed);
  // A long fading tail behind a bright head; the head is hot white at the centre line.
  float comet = pow(phase, 2.6) * smoothstep(1.0, 0.975, phase);
  float head = smoothstep(0.82, 0.97, phase) * smoothstep(1.0, 0.975, phase);
  float across = exp(-d * d * (4.0 + 10.0 * (1.0 - comet)));
  float base = exp(-d * d * 14.0) * 0.3;
  vec3 col = mix(uColor, vec3(1.0), clamp(head * smoothstep(0.45, 0.0, d), 0.0, 1.0) * 0.9);
  float a = clamp(comet * across * 1.3 + head * 0.6 * across + base, 0.0, 1.0) * mix(0.5, 1.0, vFresh) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  // Rings travel out from the point; a newly observed point sends one strong
  // shockwave. Colour follows magnitude (amber → red → magenta).
  pulse: /* glsl */ `
varying vec2 vCorner; varying float vMagnitude, vSpeed, vFresh, vSeed;
void main() {
  float r = length(vCorner);
  if (r > 1.0) discard;
  vec3 ramp = mix(vec3(1.0, 0.5, 0.06), vec3(0.95, 0.12, 0.08), smoothstep(0.0, 0.6, vMagnitude));
  ramp = mix(ramp, vec3(0.85, 0.08, 0.45), smoothstep(0.65, 1.0, vMagnitude));
  vec3 base = uPalette > 0.5 ? uColor : ramp;
  float rings = 0.0;
  for (int k = 0; k < 3; k++) {
    float phase = fract(uTime * uRate * (0.7 + vMagnitude * 0.6) + float(k) / 3.0 + vSeed);
    float width = 0.05 + 0.08 * phase;
    float ring = (r - phase) / width;
    rings += exp(-ring * ring) * pow(1.0 - phase, 1.2);
  }
  rings *= mix(0.65, 1.0, vFresh);
  float spread = clamp(uSince * 0.6, 0.0, 1.0);
  float front = (r - spread) / 0.07;
  float shock = vFresh * exp(-front * front) * (1.0 - spread) * 2.2;
  float core = exp(-r * r * 70.0) * (0.85 + 1.2 * vFresh * exp(-uSince * 2.0));
  float halo = exp(-r * r * 10.0) * 0.3 * mix(0.6, 1.0, vFresh);
  vec3 col = mix(base, vec3(1.0, 0.98, 0.94), clamp(core * 0.7 + shock * 0.25, 0.0, 1.0));
  float a = clamp(rings * 1.2 + shock + core + halo, 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  // Light pooled on the ground where a quake struck. A fresh quake flares
  // white-hot and sends one shock front out across the terrain; older ones
  // keep a dim warm glow, stronger for larger magnitudes.
  quakeGround: /* glsl */ `
varying vec2 vRadial; varying float vMagnitude, vFresh, vSeed;
void main() {
  float r = length(vRadial);
  if (r > 1.0) discard;
  float flash = vFresh * exp(-uSince * 1.1);
  float pool = exp(-r * r * 5.0) * mix(0.45, 0.9, vMagnitude);
  float core = exp(-r * r * 40.0) * (0.8 + 1.6 * flash);
  float spread = clamp(uSince * 0.45, 0.0, 1.0);
  float front = (r - spread) / (0.04 + 0.05 * spread);
  float shock = vFresh * exp(-front * front) * (1.0 - spread) * 1.4;
  float bloom = flash * exp(-r * r * 3.5) * 0.9;
  float flicker = 0.9 + 0.1 * sin(uTime * 2.3 + vSeed * 6.283);
  vec3 col = mix(uColor, vec3(1.0, 0.96, 0.86), clamp(core * 0.8 + flash * 0.5, 0.0, 1.0));
  float a = clamp((pool * flicker + core + shock + bloom) * smoothstep(1.0, 0.85, r), 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  // The epicentre itself: a small hot dot of constant screen size, so every
  // quake stays visible when zoomed out; new ones flash larger.
  quakeDot: /* glsl */ `
varying vec2 vCorner; varying float vMagnitude, vSpeed, vFresh, vSeed;
void main() {
  float r = length(vCorner);
  if (r > 1.0) discard;
  float flash = vFresh * exp(-uSince * 1.5);
  float core = exp(-r * r * 16.0);
  float halo = exp(-r * r * 4.0) * 0.5;
  vec3 col = mix(uColor, vec3(1.0, 0.97, 0.9), core * (0.35 + 0.6 * flash));
  float a = clamp((core * 1.2 + halo) * mix(0.85, 1.0, vFresh) * (1.0 + flash), 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  // A soft breathing spot under a point.
  spot: /* glsl */ `
varying vec2 vCorner; varying float vMagnitude, vSpeed, vFresh, vSeed;
void main() {
  float r = length(vCorner);
  if (r > 1.0) discard;
  float flash = vFresh * exp(-uSince * 1.4);
  float breathe = 0.78 + 0.22 * sin(uTime * 1.8 + vSeed * 6.283);
  float halo = exp(-r * r * (7.0 - 3.0 * flash)) * breathe;
  float core = exp(-r * r * 90.0);
  vec3 col = mix(uColor, vec3(1.0, 0.97, 0.92), core * 0.8 + flash * 0.3);
  float a = clamp((halo * 0.7 + core) * mix(0.45, 1.0, vFresh) * (1.0 + flash), 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  // A quiet particulate halo around a fixed monitoring station. Phase is
  // staggered per station; neither speed nor radius encodes concentration.
  "air-quality": /* glsl */ `
varying vec2 vCorner; varying float vMagnitude, vSpeed, vFresh, vSeed;
void main() {
  float r = length(vCorner);
  float phase = fract(uTime * 0.24 + vSeed);
  float radius = 0.2 + phase * 0.65;
  float distanceToRing = (r - radius) / 0.1;
  float ring = exp(-distanceToRing * distanceToRing) * (1.0 - phase);
  float haze = exp(-r * r * 5.5) * 0.04;
  float a = (ring * 0.45 + haze) * (1.0 - smoothstep(0.8, 1.0, r)) * uIntensity * uOpacity;
  vec3 col = uColor;
  ${OUTPUT}
}`,
  // Streaks in lanes blowing downwind, faster for higher speeds, in gusts.
  wind: /* glsl */ `
varying vec2 vCorner; varying float vMagnitude, vSpeed, vFresh, vSeed;
void main() {
  float s = vCorner.x * 0.5 + 0.5;
  float a = 0.0;
  float gust = 0.55 + 0.45 * noise(vec2(vSeed * 17.0, uTime * 0.5));
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    float lane = (hash(vec2(fk, vSeed * 31.0)) * 2.0 - 1.0) * 0.75;
    float speed = 0.28 + vSpeed * 0.75 + hash(vec2(fk, 3.1)) * 0.2;
    float head = fract(uTime * speed + hash(vec2(fk, 7.7) + vSeed)) * 1.5 - 0.15;
    float tail = 0.22 + 0.25 * vSpeed;
    float t = (s - (head - tail)) / tail;
    float streak = smoothstep(0.0, 1.0, t) * smoothstep(head + 0.015, head - 0.01, s);
    float across = (vCorner.y - lane) / (0.045 + 0.02 * vSpeed);
    float thick = exp(-across * across);
    a += streak * thick;
  }
  a *= smoothstep(0.0, 0.18, s) * smoothstep(1.0, 0.8, s) * gust * mix(0.4, 1.0, vFresh);
  vec3 col = mix(uColor, vec3(0.92, 0.98, 1.0), clamp(a - 0.4, 0.0, 1.0));
  a = clamp(a, 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  snow: /* glsl */ `
varying vec2 vCorner; varying float vSpeed, vSeed;
void main() {
  vec2 q = vCorner;
  float a = 0.0;
  for (int k = 0; k < 9; k++) {
    float fk = float(k);
    vec2 p = vec2(hash(vec2(fk, vSeed)) * 1.8 - 0.9, fract(uTime * (0.18 + hash(vec2(vSeed, fk)) * 0.25) + hash(vec2(fk, 11.0))) * 2.0 - 1.0);
    p.x += sin(uTime * 1.6 + fk * 7.0) * 0.16;
    a += exp(-dot(q - p, q - p) * 240.0);
  }
  vec3 col = mix(uColor, vec3(1.0), 0.7);
  a = clamp(a, 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  rain: /* glsl */ `
varying vec2 vCorner; varying float vSeed;
void main() {
  vec2 q = vCorner; float a = 0.0;
  for (int k = 0; k < 12; k++) {
    float fk = float(k);
    float x = hash(vec2(fk, vSeed)) * 1.9 - 0.95;
    float y = fract(uTime * (0.6 + hash(vec2(vSeed, fk)) * 0.45) + hash(vec2(fk, 7.0))) * 2.3 - 1.15;
    float streak = exp(-pow(q.x - x - (q.y - y) * 0.12, 2.0) * 900.0) * smoothstep(0.24, 0.0, abs(q.y - y));
    a += streak;
  }
  vec3 col = mix(uColor, vec3(0.9, 0.97, 1.0), 0.45);
  a = clamp(a, 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  fog: /* glsl */ `
varying vec2 vCorner; varying float vSeed;
void main() {
  float r = length(vCorner); if (r > 1.0) discard;
  float n = fbm(vCorner * 2.5 + vec2(uTime * 0.045, -uTime * 0.02) + vSeed * 5.0);
  float wisp = smoothstep(0.34, 0.82, n) * smoothstep(1.0, 0.35, r);
  vec3 col = mix(uColor * 0.75, vec3(1.0), 0.42);
  float a = wisp * 0.48 * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  lightning: /* glsl */ `
varying vec2 vCorner; varying float vSeed;
void main() {
  float flash = step(0.91, fract(uTime * (0.55 + vSeed * 0.35) + vSeed));
  float x = vCorner.x - sin(vCorner.y * 18.0 + vSeed * 30.0) * 0.12 - sin(vCorner.y * 47.0) * 0.04;
  float bolt = exp(-x * x * 850.0) * smoothstep(-0.92, 0.65, vCorner.y) * smoothstep(0.98, 0.70, vCorner.y);
  float branch = exp(-pow(vCorner.x + vCorner.y * 0.32, 2.0) * 700.0) * smoothstep(-0.15, -0.45, vCorner.y);
  vec3 col = mix(uColor, vec3(1.0), 0.85);
  float a = clamp((bolt + branch) * flash * 1.35, 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  tornado: /* glsl */ `
varying vec2 vCorner; varying float vSeed;
void main() {
  vec2 q = vCorner; float y = q.y * 0.5 + 0.5;
  float width = mix(0.10, 0.65, y) * (0.8 + 0.2 * sin(uTime * 2.0 + vSeed * 8.0));
  float spiral = sin(atan(q.y, q.x) * 5.0 - uTime * 4.0 + y * 15.0) * 0.5 + 0.5;
  float funnel = smoothstep(width, width * 0.55, abs(q.x)) * smoothstep(-0.92, 0.85, q.y) * (0.35 + 0.65 * spiral);
  vec3 col = mix(uColor * 0.55, vec3(0.92), y);
  float a = clamp(funnel * 0.72, 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  hurricane: /* glsl */ `
varying vec2 vCorner; varying float vSeed;
void main() {
  float r = length(vCorner), a = atan(vCorner.y, vCorner.x);
  float spiral = abs(sin(a * 2.0 + r * 18.0 - uTime * 1.8 + vSeed * 6.0));
  float band = smoothstep(0.94, 0.54, r) * smoothstep(0.18, 0.28, r) * smoothstep(0.72, 0.93, spiral);
  float eye = smoothstep(0.18, 0.28, r) * exp(-r * r * 8.0);
  vec3 col = mix(uColor * 0.55, vec3(0.95), band);
  float alpha = clamp(band * 0.88 + eye * 0.12, 0.0, 1.0) * uIntensity * uOpacity;
  gl_FragColor = vec4(col * alpha, alpha);
}`,
  storm: /* glsl */ `
varying vec2 vCorner; varying float vSeed;
void main() {
  float r = length(vCorner); if (r > 1.0) discard;
  float cloud = fbm(vCorner * 3.5 + vec2(uTime * 0.08, -uTime * 0.04) + vSeed);
  float rim = exp(-pow(r - 0.72, 2.0) * 38.0) * (0.5 + 0.5 * sin(uTime * 1.3 + vSeed * 9.0));
  vec3 col = mix(uColor * 0.32, uColor, cloud) + rim * vec3(0.42, 0.55, 1.0);
  float a = clamp((0.15 + cloud * 0.5 + rim * 0.5) * smoothstep(1.0, 0.78, r), 0.0, 1.0) * uIntensity * uOpacity;
  ${OUTPUT}
}`,
  // Moving caustic ridges over a deep-to-shallow tint.
  water: /* glsl */ `
varying vec2 vPx; varying float vFresh;
void main() {
  vec2 q = vPx / 110.0;
  float n = fbm(q + vec2(uTime * 0.05, uTime * 0.035));
  float n2 = fbm(q * 1.8 - vec2(uTime * 0.045, -uTime * 0.06) + n * 1.4);
  float ridge = pow(1.0 - abs(n2 * 2.0 - 1.0), 7.0);
  vec3 col = mix(uColor * 0.6, mix(uColor, vec3(0.62, 0.9, 1.0), 0.4), n) + ridge * vec3(0.8, 0.96, 1.0) * 0.7;
  float rise = mix(1.0, smoothstep(0.0, 1.4, uSince), vFresh);
  float a = clamp((0.28 + ridge * 0.42) * mix(0.55, 1.0, vFresh) * rise, 0.0, 1.0) * uIntensity * uOpacity;
  gl_FragColor = vec4(col * a, a);
}`,
};

const COMMON_UNIFORMS = "uniform float uTime, uSince, uPx, uOpacity, uIntensity, uAdd, uSpeed, uSpacing, uGust, uRate, uPalette, uTinted;\nuniform vec3 uColor, uTint;\n";

/**
 * Colour or size per feature. A set of uniforms marked here (see
 * buildCinematicEffect) has its colour uniforms replaced by the vertex's own
 * colour, and its heights and widths multiplied by the vertex's own size. The
 * shaders themselves are written once; plain effects compile as they are.
 */
const LOOKS = new WeakMap();
const DATA_COLOR = "varying vec3 vTint;\n#define uTint vTint\n#define uTinted 1.0\n#define uPalette 1.0\n#define uColor pow(vTint, vec3(2.2))\n";
function shaders(uniforms, vertexShader, fragmentShader) {
  const { tinted = false, sized = false } = LOOKS.get(uniforms) || {};
  if (sized) {
    const main = vertexShader.indexOf("void main()");
    vertexShader = `attribute float aScale;\n${vertexShader.slice(0, main)}${vertexShader.slice(main).replace(/\b(uHeight|uWidth)\b/g, "($1 * aScale)")}`;
  }
  if (tinted) {
    vertexShader = `attribute vec3 aTint;\nvarying vec3 vTint;\n${vertexShader.replace(/void main\(\) \{/, "void main() {\n  vTint = aTint;")}`;
    fragmentShader = DATA_COLOR + fragmentShader.replace(/uniform (float|vec3) ([^;]+);/g, (_, type, names) => {
      const kept = names.split(",").map((name) => name.trim()).filter((name) => !["uTint", "uTinted", "uPalette", "uColor"].includes(name));
      return kept.length ? `uniform ${type} ${kept.join(", ")};` : "";
    });
  }
  return { vertexShader, fragmentShader };
}

/** Per-vertex colour and size for a set of uniforms that uses them; `Attribute` is instanced for flames. */
function addLooks(THREE, shape, uniforms, looks, Attribute = THREE.BufferAttribute) {
  const { tinted, sized, side = "border" } = LOOKS.get(uniforms) || {};
  if (tinted) shape.setAttribute("aTint", new Attribute(new Float32Array(looks.flatMap((look) => look?.[side] || [0.55, 0.59, 0.64])), 3));
  if (sized) shape.setAttribute("aScale", new Attribute(new Float32Array(looks.map((look) => sizeFactor(look?.size))), 1));
}

function material(THREE, uniforms, vertexShader, fragment, overrides = {}) {
  const own = Object.fromEntries(Object.entries(overrides).map(([key, value]) => [key, { value: key === "uColor" ? new THREE.Color(value) : value }]));
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, ...own },
    ...shaders(uniforms, vertexShader, `${COMMON_UNIFORMS}${NOISE}\n${FRAGMENTS[fragment]}`),
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
}

function geometry(THREE, buffers, attributes, uniforms) {
  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(buffers.position, 3));
  for (const [name, [key, size]] of Object.entries(attributes)) result.setAttribute(name, new THREE.Float32BufferAttribute(buffers[key], size));
  if (uniforms) addLooks(THREE, result, uniforms, buffers.look);
  if (buffers.index) result.setIndex(buffers.index);
  result.userData.lngLat = buffers.lngLat;
  return result;
}

const RIBBON_ATTRIBUTES = { aOffset: ["offset", 2], aSide: ["side", 1], aDist: ["distance", 1], aFresh: ["fresh", 1], aSeed: ["seed", 1], aSize: ["size", 1] };
const DISC_ATTRIBUTES = { aRadial: ["radial", 2], aMagnitude: ["magnitude", 1], aFresh: ["fresh", 1], aSeed: ["seed", 1] };
const QUAD_ATTRIBUTES = { aCorner: ["corner", 2], aMagnitude: ["magnitude", 1], aHeading: ["heading", 1], aSpeed: ["speed", 1], aFresh: ["fresh", 1], aSeed: ["seed", 1] };

function emberPoints(THREE, uniforms, seeds) {
  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(seeds.position, 3));
  result.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds.seed, 2));
  addLooks(THREE, result, uniforms, seeds.look || []);
  result.userData.lngLat = seeds.lngLat;
  const shader = new THREE.ShaderMaterial({
    uniforms,
    ...shaders(uniforms, /* glsl */ `
attribute vec2 aSeed;
uniform float uTime, uPx, uHeight, uDpr;
varying float vLife, vTwinkle;
void main() {
  float life = fract(uTime * (0.16 + aSeed.x * 0.22) + aSeed.y);
  vec3 p = position;
  p.z += life * uHeight * 2.4 * uPx;
  p.x += (sin(uTime * 1.3 + aSeed.y * 40.0) * 0.6 + (aSeed.x - 0.5)) * life * 30.0 * uPx;
  p.y += cos(uTime * 1.1 + aSeed.x * 40.0) * 0.6 * life * 30.0 * uPx;
  gl_PointSize = mix(4.0, 1.4, life) * uDpr;
  vLife = life; vTwinkle = 0.55 + 0.45 * sin(uTime * 13.0 + aSeed.x * 91.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`, /* glsl */ `
uniform float uOpacity, uIntensity, uTinted;
uniform vec3 uTint;
varying float vLife, vTwinkle;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  vec3 col = mix(mix(vec3(1.0, 0.9, 0.5), vec3(1.0, 0.28, 0.04), vLife), mix(mix(uTint, vec3(1.0), 0.6), uTint, vLife), uTinted);
  float a = smoothstep(0.5, 0.0, d) * (1.0 - vLife) * vTwinkle * uIntensity * uOpacity;
  gl_FragColor = vec4(col * a, a * 0.4);
}`),
    transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  return new THREE.Points(result, shader);
}

function flamePoints(THREE, uniforms, quads) {
  // One compact, upright incident flame per point (four quad vertices share a point; keep one).
  const position = [], seed = [], magnitude = [], fresh = [], lngLat = [], looks = [];
  for (let i = 0; i < quads.position.length / 3; i += 4) {
    position.push(...quads.position.slice(i * 3, i * 3 + 3));
    seed.push(quads.seed[i]); magnitude.push(quads.magnitude[i]); fresh.push(quads.fresh[i]);
    looks.push(quads.look[i]);
    lngLat.push(quads.lngLat[i * 2], quads.lngLat[i * 2 + 1]);
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  result.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
  result.setAttribute("aMagnitude", new THREE.Float32BufferAttribute(magnitude, 1));
  result.setAttribute("aFresh", new THREE.Float32BufferAttribute(fresh, 1));
  result.userData.lngLat = lngLat;
  // A marker's size already follows its magnitude; from data it spans a wider range.
  const { tinted = false, sized = false, side } = LOOKS.get(uniforms) || {};
  const own = { ...uniforms };
  LOOKS.set(own, { tinted, side });
  addLooks(THREE, result, own, looks);
  const shader = new THREE.ShaderMaterial({
    uniforms,
    ...shaders(own, /* glsl */ `
attribute float aSeed, aMagnitude, aFresh;
uniform float uPx, uHeight, uDpr, uSince;
varying float vSeed, vFresh;
void main() {
  // Incident points need a readable marker, not the large fire curtain used
  // for a perimeter. Keep this intentionally compact so clustered events do
  // not turn into a field of triangular hats at small map scales.
  float size = uHeight * (0.42 + aMagnitude * 0.34) * mix(0.64, 1.0, aFresh) * (1.0 + 0.35 * aFresh * exp(-uSince));
  vec3 p = position;
  p.z += size * 0.31 * uPx;
  gl_PointSize = size * uDpr;
  vSeed = aSeed; vFresh = aFresh;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`.replace("0.34", sized ? "1.1" : "0.34"), `${COMMON_UNIFORMS}${NOISE}
varying float vSeed, vFresh;
void main() {
  // gl_PointCoord starts at the marker's base. The previous implementation
  // inverted this axis, tapering points downward into a yellow hat. A real
  // flame is broad and warm at its base, then narrows to a flickering tip.
  float y = gl_PointCoord.y;
  float x = gl_PointCoord.x - 0.5;
  float n = fbm(vec2(x * 5.0 + vSeed * 11.0, y * 3.0 - uTime * 2.1));
  float sway = (n - 0.5) * (0.035 + 0.075 * y);
  float outerWidth = 0.035 + 0.29 * pow(max(0.0, 1.0 - y), 0.56) * (0.9 + 0.16 * n);
  float outer = 1.0 - smoothstep(outerWidth, outerWidth + 0.022, abs(x + sway));
  float base = smoothstep(-0.02, 0.08, y);
  float tip = 1.0 - smoothstep(0.82, 1.0, y);
  float flame = outer * base * tip;
  float innerWidth = 0.018 + 0.155 * pow(max(0.0, 1.0 - y), 0.78);
  float inner = (1.0 - smoothstep(innerWidth, innerWidth + 0.024, abs(x + sway - 0.035 * sin(uTime * 3.0 + vSeed * 29.0))))
    * smoothstep(0.02, 0.13, y) * (1.0 - smoothstep(0.52, 0.88, y));
  vec3 outerColor = mix(tinted(vec3(0.82, 0.06, 0.015), 0.6), tinted(vec3(1.0, 0.36, 0.025), 1.0), smoothstep(0.05, 0.72, y));
  vec3 coreColor = mix(tinted(vec3(1.0, 0.42, 0.025), 1.1), tinted(vec3(1.0, 0.91, 0.36), 1.65), smoothstep(0.0, 0.7, y));
  vec3 col = mix(outerColor, coreColor, inner);
  float a = flame * (0.76 + 0.24 * n) * uIntensity * uOpacity;
  ${OUTPUT}
}`),
    transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  return new THREE.Points(result, shader);
}

// A flame faces the screen at any pitch, on its own spot of ground, sized by
// its distance to its neighbours.
const TONGUE_VERTEX = /* glsl */ `
attribute vec3 aBase; attribute float aSpacing, aSeed, aFresh;
uniform float uPx, uHeight, uSince;
uniform vec2 uViewport;
varying vec2 vFlame; varying float vSeed, vFresh;
vec2 screen(vec4 p) { return p.xy / p.w * 0.5 * uViewport; }
void main() {
  mat4 view = projectionMatrix * modelViewMatrix;
  vec4 base = view * vec4(aBase, 1.0);
  vFlame = position.xy; vSeed = aSeed; vFresh = aFresh;
  if (base.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // How large one map pixel is drawn here: smaller towards the horizon.
  vec2 origin = screen(base);
  float near = clamp(max(distance(screen(view * vec4(aBase + vec3(uPx, 0.0, 0.0), 1.0)), origin), distance(screen(view * vec4(aBase + vec3(0.0, uPx, 0.0), 1.0)), origin)), 0.0, 3.0);
  float size = aSpacing / uPx * uHeight * (0.55 + 0.9 * aSeed) * near * mix(0.6, 1.0, aFresh) * (1.0 + 0.5 * aFresh * exp(-uSince * 0.9));
  base.xy += position.xy * vec2(0.8, 1.0) * size * 2.0 / uViewport * base.w;
  gl_Position = base;
}`;

const AREA_VERTEX = /* glsl */ `
attribute float aFresh;
varying vec2 vGround; varying float vFresh;
void main() { vGround = position.xy; vFresh = aFresh; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** Flames (and embers) planted on `seeds`: { objects: [[mesh, order]], plant(seeds) }. */
function flameField(THREE, uniforms, { embers, size }) {
  const tongues = new THREE.Mesh(new THREE.InstancedBufferGeometry(), material(THREE, uniforms, TONGUE_VERTEX, "fireTongue", { uAdd: 0.3, uHeight: 1.9 * size }));
  const sparks = embers > 0 ? emberPoints(THREE, uniforms, { position: [], seed: [] }) : null;
  const plant = (seeds) => {
    const shape = new THREE.InstancedBufferGeometry();
    shape.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    shape.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, key, width] of [["aBase", "position", 3], ["aSpacing", "spacing", 1], ["aSeed", "seed", 1], ["aFresh", "fresh", 1]]) shape.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(seeds[key]), width));
    addLooks(THREE, shape, uniforms, seeds.look, THREE.InstancedBufferAttribute);
    shape.instanceCount = seeds.seed.length;
    tongues.geometry.dispose();
    tongues.geometry = shape;
    if (!sparks) return;
    // Embers rise from some of the flames, chosen by each flame's own number so they stay put.
    const position = [], seed = [], look = [], share = Math.min(0.3, embers / seeds.seed.length);
    seeds.seed.forEach((value, i) => { if ((value * 97.3) % 1 < share) { position.push(...seeds.position.slice(i * 3, i * 3 + 3)); seed.push(value, (value * 31.7) % 1); look.push(seeds.look[i]); } });
    const points = new THREE.BufferGeometry();
    points.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    points.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 2));
    addLooks(THREE, points, uniforms, look);
    sparks.geometry.dispose();
    sparks.geometry = points;
    sparks.visible = seed.length > 0;
  };
  return { objects: [[tongues, 2], [sparks, 3]], plant, sparks: Boolean(sparks) };
}

/** An effect's own point symbol (a snow flurry, a pulse…) scattered on `seeds`. */
function symbolField(THREE, uniforms, fragment, overrides) {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material(THREE, uniforms, QUAD_VERTEX, fragment, overrides));
  const plant = (seeds) => {
    const buffers = { position: [], corner: [], magnitude: [], heading: [], speed: [], fresh: [], seed: [], index: [], look: [] };
    seeds.seed.forEach((seed, i) => {
      for (const corner of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        buffers.position.push(...seeds.position.slice(i * 3, i * 3 + 3)); buffers.corner.push(...corner);
        buffers.magnitude.push(seeds.look[i]?.size ?? seed * 0.6); buffers.heading.push(0); buffers.speed.push(0.5); buffers.fresh.push(seeds.fresh[i]); buffers.seed.push(seed); buffers.look.push(seeds.look[i]);
      }
      buffers.index.push(...[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k));
    });
    mesh.geometry.dispose();
    mesh.geometry = geometry(THREE, buffers, QUAD_ATTRIBUTES, uniforms);
  };
  return { objects: [[mesh, 1]], plant };
}

/**
 * The inside of each polygon: a ground mesh over the terrain, and what stands
 * on it (`field`). `follow(map, px)` replants the field around the view
 * whenever it has moved or zoomed enough, at an even density on screen:
 * `gap` pixels apart at its closest. Null without polygons.
 */
function areaInterior(THREE, uniforms, polygons, frame, { fragment, add = 0.1, field = null, gap = 14, max = 0, freshOnly = false, density = 1, simplify = 0 }) {
  const vectors = (ring) => ring.map(([x, y]) => new THREE.Vector2(x, y));
  const area = polygons.length ? areaBuffers(polygons, frame, (outer, holes) => THREE.ShapeUtils.triangulateShape(vectors(outer), holes.map(vectors)), { simplify }) : null;
  if (!area) return null;
  const ground = new THREE.Mesh(geometry(THREE, area, { aFresh: ["fresh", 1] }, uniforms), material(THREE, uniforms, AREA_VERTEX, fragment, { uAdd: add }));
  ground.geometry.userData.scatteredFrom = area.outline;
  const standing = (field?.objects || []).filter(([object]) => object);
  const show = (visible) => standing.forEach(([object]) => { object.visible = visible; });
  show(false);
  let planted = null;
  return {
    objects: [[ground, 0], ...standing],
    sparks: field?.sparks === true,
    follow(map, px, { force = false } = {}) {
      if (!field) return;
      const { lng, lat } = map.getCenter();
      const center = frame.toLocal([lng, lat]).slice(0, 2);
      const { x: width, y: height } = uniforms.uViewport.value;
      // Grid steps double, so a small zoom keeps everything where it is: `gap` to twice that apart.
      const spacing = 2 ** Math.ceil(Math.log2((gap / Math.sqrt(density)) * px));
      const radius = Math.hypot(width, height) * 0.75 * px;
      if (!force && planted && planted.spacing === spacing && Math.hypot(center[0] - planted.center[0], center[1] - planted.center[1]) < planted.radius * 0.2) return;
      planted = { center, radius, spacing };
      const seeds = areaSeeds(area, { center, radius, spacing, max, freshOnly, heights: ground.geometry.getAttribute("position").array });
      show(Boolean(seeds));
      if (seeds) field.plant(seeds);
    },
  };
}

// Effects whose own symbol fills an area: pixels apart, and the symbol's size.
const AREA_SYMBOLS = {
  snow: { gap: 24, radius: 13, stretch: 1.1 }, rain: { gap: 24, radius: 13, stretch: 1.25 }, fog: { gap: 36, radius: 26, stretch: 0.8 }, wind: { gap: 32, radius: 13, stretch: 1.1 },
  "air-quality": { gap: 40, radius: 7, stretch: 0 }, pulse: { gap: 44, radius: 20, stretch: 0 }, lightning: { gap: 48, radius: 22, stretch: 1 },
  storm: { gap: 60, radius: 22, stretch: 0.6 }, tornado: { gap: 60, radius: 24, stretch: 0.6 }, hurricane: { gap: 80, radius: 28, stretch: 0.4 },
};
const WATER_SURFACES = ["water", "water-flow", "sailboats", "ships"];

function waterFill(THREE, uniforms, polygons, frame) {
  const position = [], fresh = [], index = [], lngLat = [], looks = [];
  for (const polygon of polygons) {
    const [outer, ...holes] = polygon.rings.map((ring) => ring.slice(0, -1));
    if (!outer || outer.length < 3) continue;
    const base = position.length / 3;
    const all = [outer, ...holes].flat();
    all.forEach((coordinate) => { position.push(...frame.toLocal(coordinate)); fresh.push(polygon.fresh); looks.push(polygon.look); lngLat.push(coordinate[0], coordinate[1]); });
    const toVector = (ring) => ring.map((coordinate) => { const [x, y] = frame.toLocal(coordinate); return new THREE.Vector2(x, y); });
    const triangles = THREE.ShapeUtils.triangulateShape(toVector(outer), holes.map(toVector));
    triangles.forEach(([a, b, c]) => index.push(base + a, base + b, base + c));
  }
  if (!index.length) return null;
  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  result.setAttribute("aFresh", new THREE.Float32BufferAttribute(fresh, 1));
  addLooks(THREE, result, uniforms, looks);
  result.setIndex(index);
  result.userData.lngLat = lngLat;
  const shader = material(THREE, uniforms, /* glsl */ `
attribute float aFresh;
uniform float uPx;
varying vec2 vPx; varying float vFresh;
void main() { vPx = position.xy / uPx; vFresh = aFresh; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, "water");
  return new THREE.Mesh(result, shader);
}

/**
 * Terrain heights for every vertex from at most `budget` lookups (each costs
 * ~20 µs): vertices between samples are interpolated along the path, and a
 * sample is always taken on both sides of a jump to another path. Vertices
 * from `scatteredFrom` on follow no path, so each is looked up.
 */
export function sampledHeights(lngLat, heightAt, { budget = 5000, jump = 0.01, scatteredFrom = Infinity } = {}) {
  const count = lngLat.length / 2;
  const heights = new Float64Array(count);
  const step = Math.max(1, Math.ceil(Math.min(count, scatteredFrom) / budget));
  const coordinate = (i) => [lngLat[i * 2], lngLat[i * 2 + 1]];
  let last = -1;
  for (let i = 0; i < count; i += 1) {
    const breaks = i > 0 && Math.abs(lngLat[i * 2] - lngLat[i * 2 - 2]) + Math.abs(lngLat[i * 2 + 1] - lngLat[i * 2 - 1]) > jump;
    if (breaks && last !== i - 1) { heights[i - 1] = heightAt(coordinate(i - 1)); fill(heights, last, i - 1); last = i - 1; }
    if (i % step === 0 || i === count - 1 || i >= scatteredFrom || breaks) {
      heights[i] = heightAt(coordinate(i));
      if (!breaks) fill(heights, last, i);
      last = i;
    }
  }
  return heights;
}

function fill(heights, from, to) {
  if (from < 0) return;
  for (let i = from + 1; i < to; i += 1) heights[i] = heights[from] + ((heights[to] - heights[from]) * (i - from)) / (to - from);
}

/**
 * Terrain heights shared across rebuilds: stepping a build-up re-samples the
 * same perimeters again and again, and each lookup costs ~20 µs. Keyed by
 * terrain state and zoom level (tile detail), so a change starts afresh; a
 * height of 0 (tile not loaded yet, or sea level) is looked up again.
 */
const HEIGHT_CACHE_LIMIT = 250000;
let heightCache = new Map(), heightCacheKey = "";
export function cachedHeights(key, heightAt) {
  if (key !== heightCacheKey || heightCache.size > HEIGHT_CACHE_LIMIT) { heightCache = new Map(); heightCacheKey = key; }
  return (coordinate) => {
    const id = `${coordinate[0].toFixed(5)},${coordinate[1].toFixed(5)}`;
    const known = heightCache.get(id);
    if (known) return known;
    const height = heightAt(coordinate);
    if (height) heightCache.set(id, height);
    return height;
  };
}

/**
 * Build a ThreeHost item for one observation snapshot. `items` are
 * [{ feature, fresh }] (or bare features), `effect` a CINEMATIC_EFFECTS key.
 * Returns null when nothing drawable was observed.
 */
export function buildCinematicEffect(THREE, items, { effect = "glow", color, intensity = 1, opacity = 1, style = "balanced", speed = 1, density = 1, fields = [], ranges = {}, elevationAt = () => 0, reducedMotion = false, quality = "cinematic", simplify = 0, timing = null, border = true, interior, interiorColor = null, data = null } = {}) {
  const tier = EFFECT_QUALITY[quality] || EFFECT_QUALITY.cinematic;
  const parts = effectParts(items, { maxPaths: tier.maxPaths, maxVertices: tier.maxVertices, maxPoints: tier.maxPoints, simplify, borders: border !== false });
  const inside = parts.polygons.length > 0 && interiorShown({ type: effect, interior });
  const origin = parts.paths[0]?.coordinates[0] || parts.points[0]?.coordinates || (inside ? parts.polygons[0].rings[0][0] : null);
  if (!origin || effect === "none") return null;
  // Geometry is built flat; heights come from the strided, cached terrain sampler below.
  const frame = effectFrame(origin);
  const preset = CINEMATIC_EFFECTS[effect] || CINEMATIC_EFFECTS.glow;
  const tint = color || preset.color;
  const chosen = chosenEffectColor(color);
  // The chosen colour exactly as picked (sRGB), for effects whose own colours are fixed.
  const colorUniforms = (own, shown) => ({ uColor: { value: new THREE.Color(shown) }, uPalette: { value: own ? 1 : 0 }, uTinted: { value: own ? 1 : 0 },
    uTint: { value: new THREE.Vector3(...[1, 3, 5].map((at) => parseInt((own || "#ffffff").slice(at, at + 2), 16) / 255)) } });
  const found = effectFields(fields, parts.points[0]?.attributes);
  // A track's own time (its rate, cycle, offset and policy) on the shared clock.
  const localTime = () => (timing ? trackTime(nowSeconds(), timing) : { seconds: nowSeconds(), settled: false });
  const builtAt = localTime().seconds, builtWall = wallSeconds();
  const styleTone = { soft: 0.72, balanced: 1, crisp: 0.92, vivid: 1.2 }[style] || 1;
  const styleSize = { soft: 1.22, balanced: 1, crisp: 0.82, vivid: 1.08 }[style] || 1;
  const motion = Math.min(3, Math.max(0.1, Number(speed) || 1));
  const spacing = Math.min(2.5, Math.max(0.25, Number(density) || 1));
  const uniforms = {
    uTime: { value: 0 }, uSince: { value: 0 }, uPx: { value: 1 }, uDpr: { value: globalThis.devicePixelRatio || 1 },
    uOpacity: { value: Math.min(1, Math.max(0.05, Number(opacity) || 1)) }, uIntensity: { value: Math.min(2, Math.max(0.25, Number(intensity) || 1)) * styleTone },
    ...colorUniforms(chosen, tint), uAdd: { value: 0.45 }, uWidth: { value: 14 }, uHeight: { value: 44 },
    uRadius: { value: 26 }, uStretch: { value: 0 }, uSpeed: { value: 70 }, uSpacing: { value: 120 }, uGust: { value: 0 }, uRate: { value: 0.32 },
    uViewport: { value: new THREE.Vector2(1024, 768) },
  };
  if (data) LOOKS.set(uniforms, { tinted: data.tinted, sized: data.sized, side: "border" });
  const scene = new THREE.Scene();
  const add = (object, order) => { if (!object) return; object.renderOrder = order; object.frustumCulled = false; scene.add(object); };
  const ribbon = parts.paths.length ? ribbonBuffers(parts.paths, frame) : null;
  const quads = parts.points.length ? quadBuffers(parts.points, frame, { magnitudeField: found.magnitude, directionField: found.direction, speedField: found.speed, ranges }) : null;
  const ribbonGeometry = ribbon && geometry(THREE, ribbon, RIBBON_ATTRIBUTES, uniforms);
  const quadGeometry = quads && geometry(THREE, quads, QUAD_ATTRIBUTES, uniforms);
  const tune = (overrides = {}) => ({ ...overrides,
    ...(overrides.uSpeed !== undefined ? { uSpeed: overrides.uSpeed * motion } : {}),
    ...(overrides.uSpacing !== undefined ? { uSpacing: overrides.uSpacing / spacing } : {}),
    ...(overrides.uWidth !== undefined ? { uWidth: overrides.uWidth * styleSize } : {}),
    ...(overrides.uRadius !== undefined ? { uRadius: overrides.uRadius * styleSize } : {}),
  });
  const ribbonMesh = (fragment, overrides) => ribbonGeometry && new THREE.Mesh(ribbonGeometry, material(THREE, uniforms, RIBBON_VERTEX, fragment, tune(overrides)));
  const quadMesh = (fragment, overrides) => quadGeometry && new THREE.Mesh(quadGeometry, material(THREE, uniforms, QUAD_VERTEX, fragment, tune(overrides)));

  // The inside of areas shares every setting but colour. An interior nobody set follows the effect's colour.
  let filled = null;
  if (inside) {
    const insideColor = interior === undefined ? color : interiorColor;
    const insideUniforms = { ...uniforms, ...colorUniforms(chosenEffectColor(insideColor), insideColor || preset.color) };
    if (data) LOOKS.set(insideUniforms, { tinted: data.insideTinted, sized: data.sized, side: "inside" });
    const symbol = AREA_SYMBOLS[effect], common = { density: spacing, simplify, freshOnly: tier.walls === "fresh" };
    if (WATER_SURFACES.includes(effect)) add(waterFill(THREE, insideUniforms, parts.polygons, frame), 0);
    else if (effect === "fire") filled = areaInterior(THREE, insideUniforms, parts.polygons, frame, { ...common, fragment: "fireGround", max: tier.flames, field: tier.flames > 0 ? flameField(THREE, insideUniforms, { embers: tier.embers, size: styleSize }) : null });
    else if (symbol) filled = areaInterior(THREE, insideUniforms, parts.polygons, frame, { ...common, fragment: "areaHaze", gap: symbol.gap, max: 900, field: tier.flames > 0 ? symbolField(THREE, insideUniforms, effect, { uRadius: symbol.radius * styleSize, uStretch: symbol.stretch, uAdd: effect === "air-quality" ? 0 : 0.2 }) : null });
    else filled = areaInterior(THREE, insideUniforms, parts.polygons, frame, { ...common, fragment: effect === "lava" ? "areaLava" : "areaGlow", add: effect === "lava" ? 0.1 : 0.3 });
    filled?.objects.forEach(([object, order]) => add(object, order));
  }
  if (effect === "fire") {
    add(ribbonMesh("fireEdge", { uWidth: 9, uAdd: 0.3 }), 1);
    // Flame curtains are the costliest part (fill rate): every edge, only the newest, or none.
    const wallPaths = tier.walls === "all" ? null : tier.walls === "fresh" ? parts.paths.filter((path) => path.fresh) : [];
    const wallGeometry = wallPaths === null ? ribbonGeometry : wallPaths.length ? geometry(THREE, ribbonBuffers(wallPaths, frame), RIBBON_ATTRIBUTES, uniforms) : null;
    add(wallGeometry && new THREE.Mesh(wallGeometry, material(THREE, uniforms, WALL_VERTEX, "fireWall", { uAdd: 0.35, uHeight: 36 })), 2);
    // Embers rise from the flames inside a burning area, else from the edge.
    const seeds = !filled?.sparks && ribbon && tier.embers > 0 && particleSeeds(parts.paths, frame, { count: Math.min(tier.embers, 200 + parts.paths.length * 120) });
    add(seeds && emberPoints(THREE, uniforms, seeds), 3);
    add(quadMesh("spot", { uColor: chosen || "#ff5a14", uRadius: 22 }), 1);
    add(quads && flamePoints(THREE, uniforms, quads), 2);
  } else if (effect === "quake") {
    // Ground glows drape over the terrain under constant-size epicentre dots.
    const discs = parts.points.length ? discBuffers(parts.points, frame, { magnitudeField: found.magnitude, ranges, maxDiscs: tier.discs ?? 48 }) : null;
    add(discs && new THREE.Mesh(geometry(THREE, discs, DISC_ATTRIBUTES, uniforms), material(THREE, uniforms, DISC_VERTEX, "quakeGround", { uAdd: 0.4 })), 1);
    add(quadMesh("quakeDot", { uRadius: 6, uAdd: 0.35 }), 2);
    add(ribbonMesh("glow", { uWidth: 10 }), 1);
  } else if (effect === "pulse") {
    add(quadMesh("pulse", { uRadius: 26, uAdd: 0.2 }), 1);
    add(ribbonMesh("glow", { uWidth: 14 }), 1);
  } else if (effect === "air-quality") {
    add(quadMesh("air-quality", { uRadius: 7, uStretch: 0, uAdd: 0 }), 1);
  } else if (effect === "wind") {
    add(quadMesh("wind", { uRadius: 20, uStretch: 1.1, uAdd: 0.25 }), 1);
    add(ribbonMesh("flow", { uWidth: 9, uSpeed: 150, uSpacing: 90, uGust: 1 }), 1);
  } else if (effect === "water") {
    add(ribbonMesh("flow", { uWidth: 7, uSpeed: 28, uSpacing: 60, uColor: chosen || "#bfefff" }), 1);
    add(quadMesh("pulse", { uRadius: 30, uPalette: 1, uRate: 0.18 }), 1);
  } else if (effect === "water-flow") {
    add(ribbonMesh("flow", { uWidth: 11, uSpeed: 64, uSpacing: 130, uColor: chosen || "#4dcaff", uAdd: 0.24 }), 1);
    add(quadMesh("pulse", { uRadius: 18, uPalette: 1, uRate: 0.24 }), 1);
  } else if (effect === "electricity") {
    add(ribbonMesh("electricity", { uWidth: 9, uSpeed: 180, uSpacing: 96, uAdd: 0.5 }), 1);
    add(quadMesh("spot", { uRadius: 13, uColor: chosen || "#d9fbff" }), 1);
  } else if (effect === "lava") {
    add(ribbonMesh("lava", { uWidth: 15, uSpeed: 32, uSpacing: 120, uAdd: 0.5 }), 1);
    add(quadMesh("spot", { uRadius: 18, uColor: chosen || "#ff5a18" }), 1);
  } else if (effect === "traffic") {
    add(ribbonMesh("traffic", { uWidth: 10, uSpeed: 55, uSpacing: 70, uAdd: 0.08 }), 1);
    add(quadMesh("spot", { uRadius: 12 }), 1);
  } else if (effect === "trains") {
    add(ribbonMesh("trains", { uWidth: 9, uSpeed: 42, uSpacing: 520, uAdd: 0.06 }), 1);
    // Stations (points on the layer) glow softly.
    add(quadMesh("spot", { uRadius: 14 }), 1);
  } else if (effect === "sailboats") {
    add(ribbonMesh("sailboats", { uWidth: 13, uSpeed: 18, uSpacing: 260, uAdd: 0.08 }), 1);
    add(quadMesh("spot", { uRadius: 18 }), 1);
  } else if (effect === "ships") {
    add(ribbonMesh("ships", { uWidth: 14, uSpeed: 24, uSpacing: 480, uAdd: 0.08 }), 1);
    add(quadMesh("spot", { uRadius: 20 }), 1);
  } else if (["birds", "drones", "airplanes", "helicopters"].includes(effect)) {
    const flight = {
      birds: { speed: 55, spacing: 160, width: 9, radius: 18 },
      drones: { speed: 34, spacing: 220, width: 9, radius: 17 },
      airplanes: { speed: 150, spacing: 560, width: 11, radius: 24 },
      helicopters: { speed: 42, spacing: 300, width: 10, radius: 21 },
    }[effect];
    add(ribbonMesh("flight", { uWidth: flight.width, uSpeed: flight.speed, uSpacing: flight.spacing, uAdd: 0.1 }), 1);
    add(quadMesh("spot", { uRadius: flight.radius }), 1);
  } else if (effect === "walkers") {
    add(ribbonMesh("walkers", { uWidth: 12, uSpeed: 14, uSpacing: 90, uAdd: 0.08 }), 1);
    add(quadMesh("spot", { uRadius: 12 }), 1);
  } else if (["snow", "rain", "fog", "lightning", "tornado", "hurricane", "storm"].includes(effect)) {
    const weather = {
      snow: { radius: 28, stretch: 1.1 }, rain: { radius: 30, stretch: 1.25 }, fog: { radius: 46, stretch: 1.15 }, lightning: { radius: 38, stretch: 1.35 }, tornado: { radius: 34, stretch: 1.15 }, hurricane: { radius: 42, stretch: 1 }, storm: { radius: 38, stretch: 1 },
    }[effect];
    add(quadMesh(effect, { uRadius: weather.radius, uStretch: weather.stretch, uAdd: 0.2 }), 1);
    // Weather line layers retain a subtle motion direction as context.
    add(ribbonMesh(["snow", "rain"].includes(effect) ? "flow" : "glow", { uWidth: 8, uSpeed: 50, uSpacing: 110, uAdd: 0.18 }), 1);
  } else if (effect === "flow") {
    add(ribbonMesh("flow", { uWidth: 10, uSpeed: 90, uSpacing: 160, uAdd: 0.3 }), 1);
    add(quadMesh("spot", { uRadius: 16 }), 1);
  } else {
    add(ribbonMesh("glow", { uWidth: 14 }), 1);
    add(quadMesh("spot", { uRadius: 20 }), 1);
  }
  if (!scene.children.length) return null;

  // Terrain heights are sampled per vertex (not once at the origin) so the
  // effect sits on the observed edge across ridges and valleys. Terrain tiles
  // arrive after the first frame, so heights are refreshed while they load and
  // after each completed camera move.
  let sampledKey = "", sampledAt = -Infinity, loadingRefreshes = 0;
  const refreshElevation = (map) => {
    const geometries = new Set();
    scene.traverse((object) => { if (object.geometry?.userData.lngLat) geometries.add(object.geometry); });
    // The cache holds metres; this effect's frame scales them by latitude (as MapLibre does).
    const metresAt = cachedHeights(`${Boolean(map?.getTerrain?.())}:${Math.round(map?.getZoom?.() || 0)}`, ([longitude, latitude]) => Number(elevationAt(longitude, latitude)) || 0);
    const cosOrigin = Math.cos((origin[1] * Math.PI) / 180);
    const heightAt = (coordinate) => metresAt(coordinate) * (cosOrigin / Math.cos((coordinate[1] * Math.PI) / 180));
    for (const shape of geometries) {
      const heights = sampledHeights(shape.userData.lngLat, heightAt, { scatteredFrom: shape.userData.scatteredFrom });
      const positions = shape.getAttribute("position");
      for (let i = 0; i < positions.count; i += 1) positions.setZ(i, heights[i]);
      positions.needsUpdate = true;
    }
    sampledKey = `${Boolean(map?.getTerrain?.())}:${Math.round(map?.getZoom?.() || 0)}`;
  };
  refreshElevation(null);
  return {
    scene,
    origin: frame.mercatorOrigin,
    scale: frame.mercatorScale,
    lngLat: { lng: origin[0], lat: origin[1] },
    // Where the effect is, so the host can skip it (and stop repainting) when it is off screen.
    bounds: partsBounds(parts),
    onTerrain: false,
    opacity: Math.min(1, Math.max(0.05, Number(opacity) || 1)),
    // Still while the clock is paused, the track has settled (a finished "once", a "hold") or motion is reduced.
    get animated() { return !reducedMotion && clockRunning() && !localTime().settled; },
    effect,
    note: preset.note,
    update(_time, { map } = {}) {
      const now = localTime().seconds, wall = wallSeconds();
      const still = reducedMotion && clockRunning();
      uniforms.uTime.value = still ? 4 : now;
      uniforms.uSince.value = still ? 10 : Math.max(0, now - builtAt);
      // At continental scales thousands of halos overlap. Fade the decoration
      // back until individual stations can be read, retaining every base marker.
      if (effect === "air-quality") uniforms.uIntensity.value = Math.min(2, Math.max(0.25, Number(intensity) || 1)) * styleTone * Math.min(1, Math.max(0.12, ((map?.getZoom?.() ?? 7) - 3) / 4));
      // Local units per CSS pixel: MapLibre's world is 512 × 2^zoom pixels per Mercator unit.
      if (map?.getZoom) uniforms.uPx.value = 1 / (512 * 2 ** map.getZoom()) / frame.mercatorScale;
      uniforms.uDpr.value = globalThis.devicePixelRatio || 1;
      if (!map) return;
      const canvas = map.getCanvas?.();
      if (canvas?.clientWidth && canvas.clientHeight) uniforms.uViewport.value.set(canvas.clientWidth, canvas.clientHeight);
      const key = `${Boolean(map.getTerrain?.())}:${Math.round(map.getZoom?.() || 0)}`;
      // Terrain tiles arrive after the first frames: a few refreshes while they load, then only on change.
      // Terrain loading is real time, whatever the animation clock is doing.
      const loading = wall - builtWall < 8 && loadingRefreshes < 4;
      if ((key !== sampledKey || loading) && wall - sampledAt > 0.75 && !map.isMoving?.()) {
        sampledAt = wall;
        if (loading) loadingRefreshes += 1;
        refreshElevation(map);
        filled?.follow?.(map, uniforms.uPx.value, { force: true });
      } else filled?.follow?.(map, uniforms.uPx.value);
    },
  };
}
