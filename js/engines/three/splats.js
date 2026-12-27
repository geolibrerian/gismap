// Photographic captures (Gaussian splats) on the map, drawn by Spark (MIT, World Labs).
// Spark loads from a pinned CDN build when the first capture is added. All captures share one
// Spark renderer, so they are sorted together and share one budget of splats.
import { captureTurn, placementQuality, turned } from "../../capture-align.js?v=0.108.0-captures";
import { mercator, mercatorScale } from "../../geo-frame.js?v=0.108.0-captures";
import { megabytes, readBuffer } from "../../data/bounded-read.js?v=0.103.0-memory";
import { pickSplat } from "./splat-pick.js?v=0.108.0-captures";
import { overlaps } from "./three-host.js?v=0.108.0-captures";

const SPARK_URL = "https://cdn.jsdelivr.net/npm/@sparkjsdev/spark@2.5.0/dist/spark.module.min.js";
const STAGE_ID = "gismap-splats";
const SAMPLE = 40_000;
const METERS_PER_DEGREE = 111320;
const RAD = Math.PI / 180;
let sparkLoading = null;

export function loadSpark() {
  sparkLoading ??= import(SPARK_URL).catch((error) => {
    sparkLoading = null;
    throw new Error(`The capture viewer (Spark) could not be loaded (${error.message}).`);
  });
  return sparkLoading;
}

/**
 * The map's renderer as Spark sees it. Spark reads back and uploads between map frames, on the graphics
 * context MapLibre also uses, and each library remembers the state it last set. So before each run of such
 * work three.js forgets what it remembers, and straight after it `after` makes MapLibre do the same.
 */
export function guardRenderer(renderer, { drawing, after }) {
  let open = false;
  return new Proxy(renderer, {
    get(target, key) {
      if (!open && !drawing()) {
        open = true;
        target.resetState();
        queueMicrotask(() => { open = false; after(); });
      }
      return Reflect.get(target, key);
    },
  });
}

/**
 * The span of a placed capture in metres from its anchor: { low: [e, n, up], high }. The outer 2% each way is
 * left out, because captures carry stray splats far from the subject. `sample` is x, y, z in the file's units.
 */
export function captureSpan(sample, options) {
  const turn = captureTurn(options), axes = [[], [], []];
  for (let i = 0; i + 2 < sample.length; i += 3) turned([sample[i], sample[i + 1], sample[i + 2]], turn).forEach((value, axis) => axes[axis].push(value * options.scale));
  axes.forEach((values) => values.sort((a, b) => a - b));
  const at = (share) => axes.map((values) => values[Math.round((values.length - 1) * share)] ?? 0);
  return { low: at(0.02), high: at(0.98) };
}

function described(capture) {
  const { sample, options } = capture, { low, high } = captureSpan(sample, options), [lon, lat] = options.anchor;
  const across = METERS_PER_DEGREE * Math.max(0.01, Math.cos(lat * RAD)), round = (value) => Math.round(value * 100) / 100;
  capture.bounds = [lon + low[0] / across, lat + low[1] / METERS_PER_DEGREE, lon + high[0] / across, lat + high[1] / METERS_PER_DEGREE];
  capture.info = { kind: "splat", splats: capture.count, detail: capture.detail, size: high.map((value, axis) => round(value - low[axis])), lowest: round(low[2]) };
}

/** The height of a capture's anchor in metres, as drawn: above sea level, or above the map's ground where it is on. */
const standing = ({ heightReference, anchor, zOffset }, map) => anchor[2] + zOffset + groundUnder({ heightReference, anchor }, map);

/** The map's ground under an anchor whose heights count from it; 0 on a flat map. */
const groundUnder = ({ heightReference, anchor }, map) => (heightReference === "ground" && map.getTerrain?.() ? map.queryTerrainElevation?.(anchor.slice(0, 2)) || 0 : 0);

/** From this zoom the terrain under the map's middle is in its full detail; further out it can be meters off. */
const GROUND_ZOOM = 16;
/**
 * The map's ground under an anchor as { ground, zoom }, or null where the view is too far off to know it. MapLibre does not
 * say so itself: it answers with a coarse height from afar, and with 0 for ground it has not loaded.
 */
export function knownGround([lon, lat], map) {
  const terrain = map.getTerrain?.(), zoom = map.getZoom?.();
  if (!terrain || !(zoom >= GROUND_ZOOM)) return null;
  const center = map.getCenter(), { clientWidth, clientHeight } = map.getContainer(), pixels = (512 * 2 ** zoom) / 360;
  if (Math.hypot((lon - center.lng) * pixels, ((lat - center.lat) * pixels) / Math.cos(lat * RAD)) > Math.max(clientWidth, clientHeight)) return null;
  const ground = map.queryTerrainElevation?.([lon, lat]);
  return Number.isFinite(ground) && map.isSourceLoaded?.(terrain.source) ? { ground, zoom } : null;
}

/** The one scene all captures are drawn in. */
class SplatStage {
  #captures = new Set();
  #spark = null;
  #renderer = null;

  constructor({ THREE, spark, host, limits }) {
    Object.assign(this, { THREE, spark, host, limits });
    this.item = { scene: new THREE.Scene(), origin: [0, 0], scale: 1, trueCamera: true, last: true, update: (time, frame) => this.#update(frame), dispose: () => { this.#dropSpark(); stages.delete(host); } };
  }

  add(capture) {
    this.#captures.add(capture);
    this.item.scene.add(capture.mesh);
    if (!this.host.has(STAGE_ID)) this.host.add(STAGE_ID, this.item);
  }

  remove(capture) {
    if (!this.#captures.delete(capture)) return;
    this.item.scene.remove(capture.mesh);
    capture.mesh.dispose();
    if (!this.#captures.size) this.host.remove(STAGE_ID);
  }

  #dropSpark() {
    if (!this.#spark) return;
    this.item.scene.remove(this.#spark);
    this.#spark.dispose();
    this.#spark = this.#renderer = null;
  }

  /** Spark keeps the renderer it was made with, and a basemap change makes a new one. */
  #ensureSpark(renderer, map) {
    if (this.#renderer === renderer) return;
    this.#dropSpark();
    this.#renderer = renderer;
    this.#spark = new this.spark.SparkRenderer({
      renderer: guardRenderer(renderer, { drawing: () => this.host.drawing, after: () => map.painter?.context?.setDirty?.() }),
      onDirty: () => map.triggerRepaint(),
      lodSplatCount: this.limits().points,
    });
    // Spark asks for a faster vertex order that every shader on the context would then get.
    const vertexOrder = renderer.getContext().getExtension("WEBGL_provoking_vertex");
    vertexOrder?.provokingVertexWEBGL(vertexOrder.LAST_VERTEX_CONVENTION_WEBGL);
    this.item.scene.add(this.#spark);
  }

  /** Before each frame: which captures are in view, and where they stand. False when there is nothing to draw. */
  #update({ map, view, renderer }) {
    const shown = [...this.#captures].filter((capture) => {
      capture.mesh.visible = capture.visible && capture.opacity > 0 && (!view || overlaps(capture.bounds, view));
      return capture.mesh.visible;
    });
    if (!shown.length) return false;
    this.#ensureSpark(renderer, map);
    this.#spark.lodSplatCount = this.limits().points;
    // Metres are counted from the capture nearest the middle of the map, where they need to be exact.
    const center = map.getCenter(), [cx, cy] = mercator(center.lng, center.lat);
    const distance = ({ mercator: [x, y] }) => Math.hypot(x - cx, y - cy);
    const first = shown.reduce((near, capture) => (distance(capture) < distance(near) ? capture : near));
    this.item.origin = first.mercator;
    this.item.scale = first.unit;
    for (const { mesh, mercator: [x, y], unit, options, opacity } of shown) {
      const stretch = unit / first.unit;
      mesh.position.set((x - first.mercator[0]) / first.unit, -(y - first.mercator[1]) / first.unit, standing(options, map) * stretch);
      mesh.quaternion.fromArray(captureTurn(options));
      mesh.scale.setScalar(options.scale * stretch);
      mesh.opacity = opacity;
    }
    return true;
  }
}

const stages = new WeakMap();

/** The file's splats as Spark holds them: whole, or as levels of detail. */
const heldSplats = (mesh) => (mesh.splats?.getNumSplats?.() ? mesh.splats : mesh.packedSplats?.lodSplats);

/** Calls `visit` for each splat of a capture as it is drawn: all of them, or the levels of detail now on screen. */
function drawnSplats(mesh, visit) {
  const splats = heldSplats(mesh), chosen = splats === mesh.splats ? null : mesh.raycastIndices;
  const count = chosen ? chosen.numSplats : splats.getNumSplats();
  for (let i = 0; i < count; i++) {
    const { center, scales, quaternion, opacity } = splats.getSplat(chosen ? chosen.indices[i] : i);
    visit(center, scales, quaternion, opacity);
  }
}

/** A capture ready for ThreeHost: { item, bounds, info, capture }. `options` are normalized scene3d options; `limits` answers the memory limits now. */
export async function buildSplats(THREE, { url, file }, options, { host, limits }) {
  const maxBytes = limits().pointFileBytes;
  const tooLarge = `This capture is larger than the ${megabytes(maxBytes)} this device can open safely. Use a smaller copy, such as SPZ or SOG, or allow more under Tools → Memory & performance.`;
  if (file?.size > maxBytes) throw new Error(tooLarge);
  const [spark, bytes] = await Promise.all([loadSpark(), file ? file.arrayBuffer() : fetch(url).then((response) => {
    if (!response.ok) throw new Error(`The capture could not be downloaded (HTTP ${response.status}).`);
    return readBuffer(response, { maxBytes, tooLarge });
  })]);
  const name = (file?.name || url).split(/[?#]/)[0];
  const mesh = new spark.SplatMesh({ fileBytes: new Uint8Array(bytes), fileName: name, lod: true, lodAbove: limits().points });
  try { await mesh.initialized; } catch (error) { mesh.dispose(); throw new Error(`The capture could not be read (${error?.message || error}). It must be SPZ, SOG, PLY, .splat or .ksplat.`); }
  const splats = heldSplats(mesh), held = splats?.getNumSplats?.() || 0;
  if (!held) { mesh.dispose(); throw new Error("The capture holds no splats."); }
  const every = Math.max(1, Math.floor(held / SAMPLE)), sample = [];
  splats.forEachSplat((index, center) => { if (index % every === 0) sample.push(center.x, center.y, center.z); });
  let stage = null;
  const capture = { mesh, sample: Float32Array.from(sample), count: held, detail: splats !== mesh.splats, visible: true, opacity: 1 };
  const place = (next) => {
    capture.options = next;
    capture.mercator = mercator(next.anchor[0], next.anchor[1]);
    capture.unit = mercatorScale(next.anchor[1]);
    described(capture);
  };
  place(options);
  return {
    get bounds() { return capture.bounds; },
    get info() { return capture.info; },
    capture: {
      setOptions: (next) => { place(next); host.map.triggerRepaint(); return { bounds: capture.bounds, info: capture.info }; },
      /** The map's height under the anchor, for heights counted from it. */
      ground: () => groundUnder(capture.options, host.map),
      /** How well it stands on the spots it was lined up on (js/capture-align.js). */
      quality: () => {
        const { anchor } = capture.options, at = anchor.slice(0, 2).join(), seen = knownGround(anchor, host.map);
        if (capture.stood?.at !== at) capture.stood = null;
        // The closest look is the one to trust, also once the map has moved away.
        if (seen && !(capture.stood?.zoom > seen.zoom)) capture.stood = { at, ...seen };
        const terrainOn = Boolean(host.map.getTerrain?.());
        return placementQuality(capture.options, terrainOn ? capture.stood?.ground ?? null : null, terrainOn);
      },
      /** The spot of the capture under a point of the page, in the file's own coordinates, or null. */
      pick: (x, y) => {
        const ray = host.ray(x, y, capture.mercator, capture.unit);
        if (!ray) return null;
        // From metres around the anchor back to the file's own axes and units.
        const [qx, qy, qz, qw] = captureTurn(capture.options), back = [-qx, -qy, -qz, qw], [east, north, up] = ray.origin;
        const origin = turned([east, north, up - standing(capture.options, host.map)], back).map((value) => value / capture.options.scale);
        return pickSplat((visit) => drawnSplats(mesh, visit), { origin, direction: turned(ray.direction, back) });
      },
    },
    item: {
      held: true,
      setState: ({ visible, opacity }) => Object.assign(capture, { visible, opacity }),
      bytes: () => heldBytes(mesh),
      attach: () => {
        stage = stages.get(host);
        if (!stage) stages.set(host, stage = new SplatStage({ THREE, spark, host, limits }));
        stage.add(capture);
      },
      dispose: () => (stage ? stage.remove(capture) : mesh.dispose()),
    },
  };
}

/** What a capture holds here, and again on the graphics card. */
function heldBytes(mesh) {
  const seen = new Set();
  let bytes = 0;
  for (const splats of [mesh.packedSplats, mesh.packedSplats?.lodSplats]) for (const array of [splats?.packedArray, ...Object.values(splats?.extra || {})]) {
    if (!ArrayBuffer.isView(array) || seen.has(array.buffer)) continue;
    seen.add(array.buffer);
    bytes += array.byteLength * 2;
  }
  return bytes;
}
