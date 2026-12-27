// World's drawing code for the graphics card (WGSL). Everything is counted from the eye, so
// numbers stay small and exact from a step away to the whole Earth.
import { ELEVATION_RAMP, rgbOf } from "../js/pointcloud-color.js?v=0.108.0-captures";

/** What a drawn pixel is, kept beside its colour: LiDAR points add their class to `point`. */
export const KIND = Object.freeze({ sky: 0, ground: 1, survey: 2, estimated: 3, building: 4, assumed: 5, data: 6, line: 7, point: 16 });
const stops = ELEVATION_RAMP.map((hex) => `vec3f(${rgbOf(hex).map((value) => value.toFixed(4)).join(",")})`).join(", ");

const COMMON = /* wgsl */`
struct Frame {
  clip: mat4x4f, shade: mat4x4f,
  right: vec4f, up: vec4f, forward: vec4f, // the view's axes; right and up reach the picture's edge
  sun: vec4f,     // direction; 1 when shadows are on
  eye: vec4f,     // from the Earth's centre; the Earth's radius here
  size: vec4f,    // pixels across and down, near plane, how wide a pixel is one metre away
  look: vec4f,    // ground, point and building colouring; point size
  range: vec4f,   // heights the colours span; height above ground they span to; vertical exaggeration
  light: vec4f,   // shadow map's texel in metres, point relief, haze, how far ground gives way to points
  bright: vec4f,  // intensities the greys span; whether to mark assumed heights; whether to show estimated ground
  site: vec4f, siteEast: vec4f, siteNorth: vec4f, // where a survey ground replaces the terrain: middle and half width, axes
  classes: array<vec4u, 64>,
};
@group(0) @binding(0) var<uniform> frame: Frame;
const PI = 3.14159265;
fn ramp(t: f32) -> vec3f { let stops = array<vec3f, 7>(${stops}); let x = clamp(t, 0.0, 1.0) * 6.0; let i = min(u32(x), 5u); return linear(mix(stops[i], stops[i + 1u], x - f32(i))); }
fn linear(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn encode(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
fn zenith(rel: vec3f) -> vec3f { return normalize(frame.eye.xyz + rel); }
fn raised(rel: vec3f, height: f32) -> vec3f { if (frame.range.w == 1.0) { return rel; } return rel + zenith(rel) * height * (frame.range.w - 1.0); }
`;

const LIT = /* wgsl */`
@group(0) @binding(1) var shadowMap: texture_depth_2d;
@group(0) @binding(2) var shadowSampler: sampler_comparison;
@group(0) @binding(3) var smooth_: sampler;
@group(0) @binding(4) var siteMask: texture_2d<f32>;
fn shadowAt(rel: vec3f, normal: vec3f) -> f32 {
  if (frame.sun.w < 0.5) { return 1.0; }
  let p = frame.shade * vec4f(rel + normal * frame.light.x * 1.6, 1.0);
  let uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); let edge = max(abs(p.x), abs(p.y));
  if (edge > 0.98 || p.z < 0.0 || p.z > 1.0) { return 1.0; }
  let texel = 1.0 / f32(textureDimensions(shadowMap).x); var sum = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { sum += textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(f32(x), f32(y)) * texel * 1.2, p.z - 0.0004); } }
  return mix(sum / 9.0, 1.0, smoothstep(0.85, 0.98, edge));
}
// How bright the day is and what colour the sun has, where the sun stands \`s\` (sine of its height).
fn sunlight(s: f32) -> vec3f { let air = 1.0 / (max(s, 0.0) + 0.12); return exp(-vec3f(0.045, 0.10, 0.22) * air) * smoothstep(-0.06, 0.05, s) * 1.32; }
fn skylight(s: f32) -> vec3f { return mix(vec3f(0.035, 0.045, 0.075), vec3f(0.44, 0.47, 0.52), smoothstep(-0.18, 0.28, s)); }
fn lit(color: vec3f, n: vec3f, rel: vec3f) -> vec3f {
  let up = zenith(rel); let s = dot(up, frame.sun.xyz);
  let facing = max(dot(n, frame.sun.xyz), 0.0);
  return color * (skylight(s) * (0.72 + 0.28 * dot(n, up)) + sunlight(s) * facing * shadowAt(rel, n) * 0.78);
}
fn inSite(rel: vec3f) -> bool {
  if (frame.site.w <= 0.0) { return false; }
  let p = rel - frame.site.xyz; let e = frame.siteEast.xyz; let n = frame.siteNorth.xyz; let at = vec2f(dot(p, e) / dot(e, e), dot(p, n) / dot(n, n)) / frame.site.w;
  if (max(abs(at.x), abs(at.y)) >= 1.0 || length(p) > frame.site.w * 3.0) { return false; }
  let wide = vec2f(textureDimensions(siteMask)); return textureLoad(siteMask, vec2i((at * 0.5 + 0.5) * (wide - 1.0) + 0.5), 0).r > 0.5;
}
fn hatched(color: vec3f, at: vec4f, strength: f32) -> vec3f { let stripe = step(0.5, fract((at.x + at.y) / 12.0)); return mix(color, linear(vec3f(0.90, 0.58, 0.10)), strength * (0.35 + 0.65 * stripe)); }
`;
const OBJECT = /* wgsl */`
struct Thing { offset: vec4f, extra: vec4f };
@group(1) @binding(0) var<uniform> thing: Thing;
`;

export const GROUND = COMMON + LIT + OBJECT + /* wgsl */`
@group(2) @binding(0) var picture: texture_2d<f32>;
struct In { @location(0) place: vec4f, @location(1) uv: vec2f, @location(2) normal: vec4f };
struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) normal: vec3f, @location(2) rel: vec3f, @location(3) height: f32 };
@vertex fn vertex(in: In) -> Out {
  var out: Out; let rel = raised(thing.offset.xyz + in.place.xyz, in.place.w);
  out.at = frame.clip * vec4f(rel, 1.0);
  // Where LiDAR shows, the ground is drawn as if a little farther away, so points on it are not half buried.
  out.at.z = out.at.z * out.at.w / (out.at.w + thing.extra.x * frame.light.w);
  let up = zenith(rel); let n = in.normal.xyz;
  out.normal = normalize(n - up * dot(n, up) * (1.0 - 1.0 / frame.range.w)); out.uv = in.uv; out.rel = rel; out.height = in.place.w; return out;
}
@fragment fn fragment(in: Out) -> @location(0) vec4f {
  let photo = textureSample(picture, smooth_, in.uv).rgb;
  if (inSite(in.rel)) { discard; }
  let n = normalize(in.normal); var color = photo;
  if (frame.look.x == 1.0) { color = ramp((in.height - frame.range.x) / max(frame.range.y - frame.range.x, 0.1)) * 0.9; }
  if (frame.look.x == 2.0) { let steep = degrees(acos(clamp(dot(n, zenith(in.rel)), 0.0, 1.0))); color = ramp(steep / 60.0) * 0.9; }
  return vec4f(lit(color, n, in.rel), ${KIND.ground}.0);
}
@vertex fn shadowVertex(in: In) -> Out { var out: Out; let rel = raised(thing.offset.xyz + in.place.xyz, in.place.w); out.at = frame.shade * vec4f(rel, 1.0); out.rel = rel; return out; }
`;

export const SOLID = COMMON + LIT + OBJECT + /* wgsl */`
struct In { @location(0) place: vec4f, @location(1) normal: vec4f, @location(2) color: vec4f };
struct Out { @builtin(position) at: vec4f, @location(0) normal: vec3f, @location(1) color: vec3f, @location(2) rel: vec3f, @location(3) height: f32, @location(4) @interpolate(flat) flag: f32 };
@vertex fn vertex(in: In) -> Out {
  var out: Out; let rel = raised(thing.offset.xyz + in.place.xyz, in.place.w);
  out.at = frame.clip * vec4f(rel, 1.0); out.normal = in.normal.xyz; out.color = linear(in.color.rgb); out.rel = rel; out.height = in.place.w; out.flag = in.normal.w; return out;
}
@fragment fn fragment(in: Out) -> @location(0) vec4f {
  let assumed = in.flag > 0.3 && in.flag < 0.8; let mine = in.flag > 0.8; var color = in.color; let n = normalize(in.normal);
  if (!mine && frame.look.z == 1.0) { color = linear(vec3f(0.80, 0.78, 0.73)); }
  if (!mine && frame.look.z == 2.0) { color = ramp((in.height - frame.range.x) / max(frame.range.y - frame.range.x, 0.1)); }
  color = lit(color, n, in.rel);
  if (assumed && frame.bright.z > 0.5) { color = hatched(color, in.at, 0.22); }
  return vec4f(color, select(select(${KIND.building}.0, ${KIND.assumed}.0, assumed), ${KIND.data}.0, mine));
}
@vertex fn shadowVertex(in: In) -> @builtin(position) vec4f { return frame.shade * vec4f(raised(thing.offset.xyz + in.place.xyz, in.place.w), 1.0); }
`;

export const DOTS = COMMON + LIT + OBJECT + /* wgsl */`
struct In { @location(0) place: vec4f, @location(1) color: vec4f, @location(2) more: vec2u };
struct Out { @builtin(position) at: vec4f, @location(0) disc: vec2f, @location(1) @interpolate(flat) color: vec4f };
fn classOf(code: u32) -> vec4f { return unpack4x8unorm(frame.classes[code >> 2u][code & 3u]); }
fn corner(i: u32) -> vec2f { return vec2f(f32(i & 1u) * 2.0 - 1.0, f32(i >> 1u) * 2.0 - 1.0); }
@vertex fn vertex(in: In, @builtin(vertex_index) i: u32) -> Out {
  var out: Out; let code = u32(round(in.color.a * 255.0)); let kind = classOf(code);
  if (kind.a < 0.5) { out.at = vec4f(0.0, 0.0, -1.0, 1.0); return out; }
  let rel = raised(thing.offset.xyz + in.place.xyz, in.place.w); let mode = u32(frame.look.y); let over = f32(in.more.y & 16383u) * 0.1;
  var color = linear(in.color.rgb);
  switch (mode) {
    case 1u: { color = ramp((in.place.w - frame.range.x) / max(frame.range.y - frame.range.x, 0.1)); }
    case 2u: { color = select(ramp(pow(over / max(frame.range.z, 1.0), 0.7)), linear(vec3f(0.55, 0.50, 0.43)), over < 0.4); }
    case 3u: { color = linear(kind.rgb); }
    case 4u: { let grey = clamp((f32(in.more.x) - frame.bright.x) / max(frame.bright.y - frame.bright.x, 1.0), 0.0, 1.0); color = linear(vec3f(0.08 + 0.92 * pow(grey, 0.7))); }
    case 5u: { let returned = in.more.y >> 14u; let kinds = array<vec3f, 4>(vec3f(0.553, 0.600, 0.682), vec3f(0.184, 0.620, 0.267), vec3f(0.961, 0.624, 0.0), vec3f(0.612, 0.400, 0.267)); color = linear(kinds[returned]); }
    default: {}
  }
  let up = zenith(rel); let s = dot(up, frame.sun.xyz);
  // A point has no side to light, so it takes the light of a half-turned surface.
  let shaded = shadowAt(rel + up * 0.3, normalize(up + frame.sun.xyz));
  color *= skylight(s) + sunlight(s) * (0.30 + 0.34 * max(s, 0.0)) * shaded;
  out.at = frame.clip * vec4f(rel, 1.0);
  let pixels = clamp(thing.offset.w * frame.look.w / (max(out.at.w, 0.01) * frame.size.w), 0.75, thing.extra.x * frame.look.w);
  out.disc = corner(i); out.at = vec4f(out.at.xy + out.disc * pixels * 2.0 / frame.size.xy * out.at.w, out.at.zw);
  out.color = vec4f(color, ${KIND.point}.0 + f32(code)); return out;
}
@fragment fn fragment(in: Out) -> @location(0) vec4f { if (dot(in.disc, in.disc) > 1.0) { discard; } return in.color; }
struct Cast { @builtin(position) at: vec4f, @location(0) disc: vec2f };
@vertex fn shadowVertex(in: In, @builtin(vertex_index) i: u32) -> Cast {
  var out: Cast; let kind = classOf(u32(round(in.color.a * 255.0)));
  if (kind.a < 0.5) { out.at = vec4f(0.0, 0.0, -1.0, 1.0); return out; }
  out.at = frame.shade * vec4f(raised(thing.offset.xyz + in.place.xyz, in.place.w), 1.0); out.disc = corner(i);
  out.at = vec4f(out.at.xy + out.disc * max(thing.offset.w / frame.light.x, 0.7) * 2.0 / f32(SHADOW), out.at.zw); return out;
}
@fragment fn shadowFragment(in: Cast) { if (dot(in.disc, in.disc) > 1.0) { discard; } }
`;

export const LINES = COMMON + OBJECT + /* wgsl */`
struct In { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) color: vec4f, @location(3) height: f32 };
struct Out { @builtin(position) at: vec4f, @location(0) @interpolate(linear) p: vec2f, @location(1) @interpolate(flat) long: f32, @location(2) @interpolate(flat) half_: f32, @location(3) @interpolate(flat) color: vec3f };
@vertex fn vertex(in: In, @builtin(vertex_index) i: u32) -> Out {
  var out: Out; var a = frame.clip * vec4f(raised(thing.offset.xyz + in.a.xyz, in.b.w), 1.0); var b = frame.clip * vec4f(raised(thing.offset.xyz + in.b.xyz, in.height), 1.0);
  let near = frame.size.z;
  if (a.w < near && b.w < near) { out.at = vec4f(0.0, 0.0, -1.0, 1.0); return out; }
  if (a.w < near) { a = mix(a, b, (near - a.w) / (b.w - a.w)); } if (b.w < near) { b = mix(b, a, (near - b.w) / (a.w - b.w)); }
  let pa = a.xy / a.w * frame.size.xy * 0.5; let pb = b.xy / b.w * frame.size.xy * 0.5; let long = distance(pa, pb);
  let dir = select((pb - pa) / max(long, 1e-6), vec2f(1.0, 0.0), long < 1e-4); let side = vec2f(-dir.y, dir.x); let w = in.a.w * 0.5 + 1.0;
  let end = f32(i & 1u); let s = f32(i >> 1u) * 2.0 - 1.0; let p = select(a, b, end > 0.5);
  let moved = (dir * (end * 2.0 - 1.0) + side * s) * w;
  out.at = vec4f(p.xy + moved * 2.0 / frame.size.xy * p.w, p.z * 1.0008, p.w);
  out.p = vec2f(select(-w, long + w, end > 0.5), s * w); out.long = long; out.half_ = in.a.w * 0.5; out.color = linear(in.color.rgb); return out;
}
@fragment fn fragment(in: Out) -> @location(0) vec4f {
  let d = length(vec2f(in.p.x - clamp(in.p.x, 0.0, in.long), in.p.y)); if (d > in.half_ + 0.5) { discard; }
  return vec4f(in.color, ${KIND.line}.0);
}
`;

/** The survey ground: splats blended by weight, with no sorting, then set into the scene with their depth. */
export const SPLATS = COMMON + LIT + /* wgsl */`
struct In { @location(0) place: vec4f, @location(1) normal: vec4f, @location(2) color: vec4f };
struct Out { @builtin(position) at: vec4f, @location(0) disc: vec2f, @location(1) @interpolate(flat) color: vec3f, @location(2) @interpolate(flat) normal: vec4f };
fn place(splat: In, i: u32, push: f32) -> Out {
  var out: Out; let estimated = splat.color.a > 0.5 / 255.0;
  if (estimated && frame.bright.w < 0.5) { out.at = vec4f(0.0, 0.0, -1.0, 1.0); return out; }
  let siteUp = cross(frame.siteEast.xyz, frame.siteNorth.xyz); let turn = mat3x3f(frame.siteEast.xyz, frame.siteNorth.xyz, siteUp);
  let n = turn * splat.normal.xyz; let rel = raised(frame.site.xyz + turn * splat.place.xyz, splat.place.z + frame.siteEast.w); let away = length(rel); let look = -rel / max(away, 1e-4);
  let c = vec2f(f32(i & 1u) * 2.0 - 1.0, f32(i >> 1u) * 2.0 - 1.0); let radius = max(splat.place.w, away * frame.size.w * 0.75);
  let side = normalize(cross(select(frame.siteEast.xyz, frame.siteNorth.xyz, abs(dot(n, frame.siteEast.xyz)) > 0.8), n));
  out.at = frame.clip * vec4f(rel + (side * c.x + cross(n, side) * c.y) * radius - look * push * splat.place.w, 1.0); out.disc = c;
  var color = linear(splat.color.rgb);
  if (frame.look.x == 1.0) { color = ramp((splat.place.z + frame.siteEast.w - frame.range.x) / max(frame.range.y - frame.range.x, 0.1)) * 0.9; }
  if (frame.look.x == 2.0) { color = ramp(degrees(acos(clamp(splat.normal.z, 0.0, 1.0))) / 60.0) * 0.9; }
  out.color = color; out.normal = vec4f(n, f32(estimated)); return out;
}
@vertex fn depthVertex(splat: In, @builtin(vertex_index) i: u32) -> Out { return place(splat, i, 0.8); }
@fragment fn depthFragment(in: Out) { if (dot(in.disc, in.disc) > 1.0) { discard; } }
@vertex fn blendVertex(splat: In, @builtin(vertex_index) i: u32) -> Out { return place(splat, i, 0.0); }
struct Sums { @location(0) color: vec4f, @location(1) normal: vec4f };
@fragment fn blendFragment(in: Out) -> Sums { let far = dot(in.disc, in.disc); if (far > 1.0) { discard; } let w = exp(-4.0 * far); return Sums(vec4f(in.color * w, w), in.normal * w); }
@group(1) @binding(0) var colors: texture_2d<f32>;
@group(1) @binding(1) var normals: texture_2d<f32>;
@group(1) @binding(2) var depths: texture_depth_2d;
struct Set { @location(0) color: vec4f, @builtin(frag_depth) depth: f32 };
@fragment fn setFragment(@builtin(position) at: vec4f) -> Set {
  let pixel = vec2i(at.xy); let sum = textureLoad(colors, pixel, 0); let depth = textureLoad(depths, pixel, 0);
  if (sum.a < 1e-4 || depth <= 0.0) { discard; }
  let n = textureLoad(normals, pixel, 0) / sum.a; let screen = vec2f(at.x / frame.size.x * 2.0 - 1.0, 1.0 - at.y / frame.size.y * 2.0);
  let rel = (frame.forward.xyz + frame.right.xyz * screen.x + frame.up.xyz * screen.y) * (frame.size.z / depth);
  var color = lit(sum.rgb / sum.a, normalize(n.xyz + 1e-5), rel); let estimated = n.w > 0.5;
  color = hatched(color, at, clamp(n.w, 0.0, 1.0) * 0.5);
  return Set(vec4f(color, select(${KIND.survey}.0, ${KIND.estimated}.0, estimated)), depth);
}
@vertex fn screenVertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
`;

const AIR = /* wgsl */`
@vertex fn screenVertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
const TOP = 90000.0; const THIN = 8200.0; const DUST = 1300.0; const BLUE = vec3f(5.8e-6, 13.5e-6, 33.1e-6);
fn dust() -> f32 { return 6.0e-6 * frame.light.z; }
fn viewRay(uv: vec2f) -> vec3f { return normalize(frame.forward.xyz + frame.right.xyz * (uv.x * 2.0 - 1.0) + frame.up.xyz * (1.0 - uv.y * 2.0)); }
fn meets(from_: vec3f, ray: vec3f, radius: f32) -> vec2f { let b = dot(from_, ray); let c = dot(from_, from_) - radius * radius; let d = b * b - c; if (d < 0.0) { return vec2f(1e12, -1e12); } let s = sqrt(d); return vec2f(-b - s, -b + s); }
`;
/** The sky, worked out at a quarter of the picture's size: light scattered along each ray, and how thick the air was. */
export const SKY = COMMON + AIR + /* wgsl */`
fn thickness(p: vec3f, ray: vec3f, far: f32, steps: i32) -> vec2f { var sum = vec2f(0.0); let step = far / f32(steps); for (var i = 0; i < steps; i++) { let h = max(length(p + ray * (f32(i) + 0.5) * step) - frame.eye.w, 0.0); sum += vec2f(exp(-h / THIN), exp(-h / DUST)) * step; } return sum; }
@fragment fn skyFragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let ray = viewRay(at.xy * 4.0 / frame.size.xy); let eye = frame.eye.xyz; let radius = frame.eye.w; let air = meets(eye, ray, radius + TOP);
  if (air.y < 0.0 || air.x > air.y) { return vec4f(0.0); }
  let near = max(air.x, 0.0); let land = meets(eye, ray, radius - 200.0); let far = select(air.y, land.x, land.x > 0.0 && land.x < 1e11);
  const STEPS = 18; var sum = vec2f(0.0); var blue = vec3f(0.0); var grey = vec3f(0.0); var t0 = near;
  for (var i = 1; i <= STEPS; i++) {
    let share = f32(i) / f32(STEPS); let t1 = near + (far - near) * mix(share, share * share, 0.6); let p = eye + ray * (t0 + t1) * 0.5; let h = max(length(p) - radius, 0.0);
    let here = vec2f(exp(-h / THIN), exp(-h / DUST)) * (t1 - t0); sum += here;
    let dark = meets(p, frame.sun.xyz, radius - 400.0); if (!(dark.x > 0.0 && dark.x < 1e11)) {
      let toSun = thickness(p, frame.sun.xyz, meets(p, frame.sun.xyz, radius + TOP).y, 5); let through = exp(-(BLUE * (sum.x + toSun.x) + dust() * 1.1 * (sum.y + toSun.y)));
      blue += here.x * through; grey += here.y * through;
    }
    t0 = t1;
  }
  let mu = dot(ray, frame.sun.xyz); let g = 0.76; let a = 3.0 / (16.0 * PI) * (1.0 + mu * mu); let b = 3.0 / (8.0 * PI) * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  let many = BLUE * sum.x * 0.02; // Light scattered more than once, roughly.
  return vec4f((blue * BLUE * a + grey * dust() * b) * 19.0 + many * smoothstep(-0.15, 0.2, dot(normalize(eye), frame.sun.xyz)), BLUE.g * sum.x + dust() * sum.y);
}
`;

/** Puts the picture together: relief for points, air in front of far things, sky behind. */
export const FINISH = COMMON + AIR + /* wgsl */`
@group(1) @binding(0) var scene: texture_2d<f32>;
@group(1) @binding(1) var depths: texture_depth_2d;
@group(1) @binding(2) var sky: texture_2d<f32>;
@group(1) @binding(3) var soft: sampler;
fn away(pixel: vec2i) -> f32 { let d = textureLoad(depths, clamp(pixel, vec2i(0), vec2i(frame.size.xy) - 1), 0); return select(1e8, frame.size.z / d, d > 0.0); }
fn path(from_: f32, to: f32, long: f32, scale: f32) -> f32 { let a = exp(-max(from_, 0.0) / scale); let b = exp(-max(to, 0.0) / scale); let d = to - from_; return long * select((a - b) * scale / d, a, abs(d) < 2.0); }
@fragment fn finishFragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let uv = at.xy / frame.look.xy; let pixel = vec2i(uv * frame.size.xy); let d = away(pixel); let ray = viewRay(uv);
  let air = textureSampleLevel(sky, soft, uv, 0.0); var color: vec3f;
  if (d > 5e7) {
    color = vec3f(1.0) - exp(-air.rgb);
    let land = meets(frame.eye.xyz, ray, frame.eye.w - 200.0);
    if (!(land.x > 0.0 && land.x < 1e11)) { let mu = dot(ray, frame.sun.xyz); color += vec3f(1.0, 0.93, 0.8) * (smoothstep(0.99996, 0.99999, mu) * 3.0 + exp((mu - 1.0) * 9000.0) * 0.5) * exp(-air.a * 1.5); }
  } else {
    let kind = textureLoad(scene, pixel, 0).a; color = textureSampleLevel(scene, soft, uv, 0.0).rgb;
    if (kind >= ${KIND.point}.0) {
      color = textureLoad(scene, pixel, 0).rgb; let mine = log2(d); var dip = 0.0;
      let ring = array<vec2f, 8>(vec2f(1.0, 0.0), vec2f(-1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0, -1.0), vec2f(0.7, 0.7), vec2f(-0.7, 0.7), vec2f(0.7, -0.7), vec2f(-0.7, -0.7));
      for (var i = 0; i < 8; i++) { dip += max(0.0, mine - log2(away(pixel + vec2i(round(ring[i] * frame.size.x / frame.look.x * 1.6))))); }
      color *= exp(-min(dip * 14.0, 2.2) * frame.light.y);
    }
    let long = d / max(dot(ray, frame.forward.xyz), 0.05); let from_ = length(frame.eye.xyz) - frame.eye.w; let to = length(frame.eye.xyz + ray * long) - frame.eye.w;
    let thin = path(from_, to, long, THIN); let grey = path(from_, to, long, DUST) * dust();
    let share = clamp((1.0 - exp(-(BLUE.g * thin + grey))) / max(1.0 - exp(-air.a), 1e-4), 0.0, 1.0);
    // Pictures from the air already hold some haze, so only part of the loss is applied.
    color = color * mix(vec3f(1.0), exp(-(BLUE * thin + grey)), 0.65) + (vec3f(1.0) - exp(-air.rgb)) * share * 0.55;
  }
  let shown = select(color, 0.8 + 0.2 * tanh((color - 0.8) / 0.2), color > vec3f(0.8));
  let noise = fract(52.9829189 * fract(dot(at.xy, vec2f(0.06711056, 0.00583715)))) / 255.0;
  return vec4f(encode(shown) + noise - 0.5 / 255.0, 1.0);
}
`;

/** What was drawn at a pixel: how far, and what kind. */
export const PICK = /* wgsl */`
@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var depths: texture_depth_2d;
@group(0) @binding(2) var<uniform> pixel: vec4u;
@group(0) @binding(3) var<storage, read_write> out: vec4f;
@compute @workgroup_size(1) fn pick() {
  var best = vec2f(0.0);
  // The nearest thing within two pixels, so a thin point can still be hit.
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) { let p = clamp(vec2i(pixel.xy) + vec2i(x, y), vec2i(0), vec2i(textureDimensions(depths)) - 1); let d = textureLoad(depths, p, 0); let k = textureLoad(scene, p, 0).a; if (d > best.x && (k >= 16.0 || (x == 0 && y == 0))) { best = vec2f(d, k); } } }
  out = vec4f(best, 0.0, 1.0);
}
`;
export const HALVE = /* wgsl */`
@group(0) @binding(0) var from_: texture_2d<f32>;
@group(0) @binding(1) var soft: sampler;
struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f };
@vertex fn vertex(@builtin(vertex_index) i: u32) -> Out { let c = vec2f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0); return Out(vec4f(c, 0.0, 1.0), vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5)); }
@fragment fn fragment(in: Out) -> @location(0) vec4f { return textureSampleLevel(from_, soft, in.uv, 0.0); }
`;
