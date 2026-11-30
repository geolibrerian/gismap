// Flow Map → live map: the flows the editor resolved, drawn as 3D arcs on the
// MapLibre map by the shared three.js host (engines/three/three-host.js).
//
// flowArcsModel is pure (tested in Node): Web Mercator positions, longitudes
// unwrapped so a Pacific crossing stays one arc, arc heights from distance and
// zero-based tube widths from weight. buildFlowArcsItem turns that model into
// a ThreeHost item: tubes whose pulses run from origin to destination, a
// reveal that grows each arc out of its origin, and a highlight for one flow.

import { greatCircle } from "./flow-map.js";

export const FLOW_OVERLAY_ID = "infographic-flows";
const PI = Math.PI;

/** Longitude and latitude to Web Mercator units (0–1, y down), as MapLibre's custom layers use. */
export function toMercator([lon, lat]) {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const sin = Math.sin((clamped * PI) / 180);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * PI)];
}

/** The neighbouring copies of a Mercator world; used for maps that wrap at the dateline. */
export function worldCopies([x, y]) {
  return [[x - 1, y], [x, y], [x + 1, y]];
}

/** Shift longitudes by whole turns so consecutive points never jump across the ±180° seam. */
export function unwrapLongitudes(points) {
  const out = [];
  let offset = 0;
  points.forEach(([lon, lat], index) => {
    if (index) {
      const previous = points[index - 1][0];
      if (lon - previous > 180) offset -= 360;
      else if (previous - lon > 180) offset += 360;
    }
    out.push([lon + offset, lat]);
  });
  return out;
}

/** The longitude opposite the widest gap between the given longitudes: the middle of the set, the short way round. */
export function setCenterLongitude(longitudes) {
  const sorted = longitudes.map((lon) => ((((lon + 180) % 360) + 360) % 360) - 180).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  // The gap that wraps from the last longitude round to the first, then every gap in between.
  let gapStart = sorted[sorted.length - 1], gapEnd = sorted[0] + 360, widest = gapEnd - gapStart;
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] - sorted[i - 1] > widest) { widest = sorted[i] - sorted[i - 1]; gapStart = sorted[i - 1]; gapEnd = sorted[i]; }
  }
  // The set runs from the gap's end, eastward, to its start: its middle is half of what remains past gapEnd.
  const center = gapEnd + (360 - widest) / 2;
  return ((((center + 180) % 360) + 360) % 360) - 180;
}

/**
 * The arcs for the flows a graphic draws. Returns
 * { origin: [x, y], arcs: [{ key, color, weight, radius, length, points: [[x, y, z]] }],
 *   endpoints: [{ id, name, x, y, destination }], bounds: [w, s, e, n], rMax }
 * with points relative to `origin` in Mercator units (z up, also Mercator units).
 */
export function flowArcsModel(flows, { colorOf = () => "#2f6db5", steps = 48, lift = 0.22 } = {}) {
  if (!flows.length) return { origin: [0.5, 0.5], arcs: [], endpoints: [], bounds: null, rMax: 0 };
  const paths = flows.map((flow) => {
    const lonLat = unwrapLongitudes(greatCircle([flow.origin.lon, flow.origin.lat], [flow.destination.lon, flow.destination.lat], steps));
    return { flow, lonLat, merc: lonLat.map(toMercator) };
  });
  // Centre the whole set across the widest empty stretch of longitude, then move each arc by whole
  // turns so its middle lies within half a turn of that centre. A Pacific network stays in one piece
  // and a world network is framed once, the short way round.
  const center = setCenterLongitude(paths.map((path) => path.lonLat[Math.floor(steps / 2)][0]));
  for (const path of paths) {
    const middle = path.lonLat[Math.floor(steps / 2)][0];
    const turns = Math.round((center - middle) / 360);
    if (turns) { path.lonLat = path.lonLat.map(([lon, lat]) => [lon + turns * 360, lat]); path.merc = path.lonLat.map(toMercator); }
  }
  const xs = paths.flatMap((path) => path.merc.map(([x]) => x)), ys = paths.flatMap((path) => path.merc.map(([, y]) => y));
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const origin = [(minX + maxX) / 2, (minY + maxY) / 2];
  const extent = Math.max(maxX - minX, maxY - minY, 1e-6);
  // Tube radius: zero-based in weight, sized to the drawing; the thinnest flows keep a visible floor.
  const rMax = Math.min(0.004, Math.max(2e-6, extent * 0.012));
  const maxWeight = Math.max(...flows.map((flow) => flow.weight), 1);
  const arcs = paths.map(({ flow, merc }) => {
    let length = 0;
    for (let i = 1; i < merc.length; i += 1) length += Math.hypot(merc[i][0] - merc[i - 1][0], merc[i][1] - merc[i - 1][1]);
    // Height grows with distance; a short hop stays low, an ocean crossing rises.
    const height = length * lift;
    const points = merc.map(([x, y], i) => [x - origin[0], -(y - origin[1]), height * Math.sin((PI * i) / (merc.length - 1))]);
    return { key: flow.key, color: colorOf(flow), weight: flow.weight, radius: Math.max(rMax * 0.12, (rMax * flow.weight) / maxWeight), length, points };
  });
  const endpoints = new Map();
  for (const { flow, merc } of paths) {
    const ends = [[flow.origin, merc[0], false], [flow.destination, merc[merc.length - 1], true]];
    for (const [point, [x, y], destination] of ends) {
      const existing = endpoints.get(point.id);
      if (existing) { existing.destination ||= destination; continue; }
      endpoints.set(point.id, { id: point.id, name: point.name, x: x - origin[0], y: -(y - origin[1]), destination });
    }
  }
  const lons = paths.flatMap((path) => path.lonLat.map(([lon]) => lon)), lats = paths.flatMap((path) => path.lonLat.map(([, lat]) => lat));
  return { origin, arcs, endpoints: [...endpoints.values()], bounds: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], rMax };
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// Pulses run along the tube from origin (uv.x = 0) to destination (uv.x = 1).
// uTime is the host clock in ms, looping every 8 s; 0.00025 gives two whole cycles per loop, so it never jumps.
const FRAGMENT = /* glsl */ `
uniform vec3 uColor; uniform float uTime, uReveal, uDim, uOpacity, uPulses, uAnimate;
varying vec2 vUv;
void main() {
  if (vUv.x > uReveal) discard;
  float phase = fract(vUv.x * uPulses - uTime * 0.00025 * uPulses);
  float pulse = uAnimate * pow(phase, 8.0);
  float head = smoothstep(uReveal - 0.04, uReveal, vUv.x) * step(uReveal, 0.999);
  vec3 color = mix(uColor, vec3(1.0), clamp(pulse * 0.8 + head * 0.6, 0.0, 1.0));
  gl_FragColor = vec4(color, (0.7 + 0.3 * pulse) * uDim * uOpacity);
}`;

/**
 * A ThreeHost item for the arcs model. `reducedMotion` shows every arc at once with no pulses.
 * The returned item has setSelected(key | null) to highlight one flow.
 */
export function buildFlowArcsItem(THREE, model, { reducedMotion = false, revealMs = 1600, now = () => globalThis.performance?.now?.() ?? Date.now() } = {}) {
  if (!model.arcs.length) return null;
  const scene = new THREE.Scene();
  const meshes = [];
  // Wider flows draw first so thin ones stay visible on top.
  const ordered = [...model.arcs].sort((a, b) => b.weight - a.weight);
  ordered.forEach((arc, index) => {
    const curve = new THREE.CatmullRomCurve3(arc.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const geometry = new THREE.TubeGeometry(curve, Math.max(24, arc.points.length * 2), arc.radius, 8, false);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color(arc.color) }, uTime: { value: 0 }, uReveal: { value: reducedMotion ? 1 : 0 }, uDim: { value: 1 },
        uOpacity: { value: 1 }, uPulses: { value: Math.max(1, Math.min(6, Math.round(arc.length / 0.03))) }, uAnimate: { value: reducedMotion ? 0 : 1 },
      },
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = index;
    mesh.userData.flowKey = arc.key;
    scene.add(mesh);
    meshes.push(mesh);
  });
  // Endpoints: filled discs for destinations, rings for places that only send.
  const disc = model.rMax * 0.9;
  for (const point of model.endpoints) {
    const geometry = point.destination ? new THREE.CircleGeometry(disc, 24) : new THREE.RingGeometry(disc * 0.55, disc, 24);
    const material = new THREE.MeshBasicMaterial({ color: point.destination ? 0x23211d : 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(point.x, point.y, 0);
    mesh.renderOrder = meshes.length + 1;
    scene.add(mesh);
  }
  const started = now();
  let revealing = !reducedMotion;
  const item = {
    scene, origin: model.origin, origins: worldCopies(model.origin), scale: 1,
    get animated() { return !reducedMotion; },
    update(time) {
      const progress = revealing ? Math.min(1, (now() - started) / revealMs) : 1;
      if (progress >= 1) revealing = false;
      const eased = 1 - (1 - progress) ** 3;
      for (const mesh of meshes) {
        mesh.material.uniforms.uTime.value = time;
        mesh.material.uniforms.uReveal.value = reducedMotion ? 1 : eased;
      }
    },
    setSelected(key) {
      for (const mesh of meshes) mesh.material.uniforms.uDim.value = !key || mesh.userData.flowKey === key ? 1 : 0.15;
    },
  };
  return item;
}
