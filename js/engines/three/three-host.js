// three.js inside MapLibre: one custom layer shares the map's WebGL context and
// draws every 3D layer (point clouds, models) in its own local metre frame.
// three.js loads only when the first 3D layer is added (import map in index.html).
import { mercator, mercatorScale } from "../../geo-frame.js?v=0.108.0-captures";
import { createAnimationClock } from "../../animation-clock.js?v=0.1.0";
import { splitView, viewRay } from "./view-camera.js?v=0.108.0-captures";

export const THREE_LAYER_ID = "gismap-three";
/** MapLibre sizes heights on a sphere of 6371008.8 m, but Web Mercator distances are on 6378137 m. Drawn without this, everything stands 0.11% too low in the terrain: 1.7 m at 1,500 m. */
export const HEIGHT_RATIO = 6378137 / 6371008.8;
let threeLoading = null;

/** three.js and the addons it needs, from the pinned CDN build in the import map. */
export function loadThree() {
  threeLoading ??= import("three").catch((error) => {
    threeLoading = null;
    throw new Error(`three.js could not be loaded (${error.message}).`);
  });
  return threeLoading;
}

export async function loadThreeAddon(path) {
  return import(`three/addons/${path}`);
}

/**
 * Draws three.js scenes on a MapLibre map. Each item: { scene, origin: [mercX, mercY], origins?: [[mercX, mercY]], scale, update?(time, { map, matrix }), animated?, xray?, dispose? }.
 * `xray` items (below-ground layers) draw last, over a cleared depth buffer, so terrain and buildings do not hide them.
 * `clock` is the shared animation clock: items read its time; the map repaints while it plays.
 * An `animated` item (a cinematic effect) keeps the map repainting while it is visible.
 * A `trueCamera` item is drawn with a separate view and projection instead of their product; `last` items draw
 * after the solid ones, which they blend over. A `held` item is drawn by another one: the host only keeps its state,
 * calls `attach()` once it is added, tells it `setState({ visible, opacity })` and asks its `bytes()`.
 */
export class ThreeHost {
  #items = new Map();
  #renderer = null;
  #camera = null;
  #viewCamera = null;
  #matrix = null;
  #drawing = false;
  #warnedGlobe = false;
  // Frame timing while items animate: smoothed interval and render cost in ms.
  #frames = { last: 0, interval: 0, render: 0, samples: 0 };
  // Draw calls and triangles of the last frame (three.js counts per render call, so they are summed).
  #drawn = { calls: 0, triangles: 0 };

  constructor({ map, THREE, notify = () => {} }) {
    Object.assign(this, { map, THREE, notify });
    this.clock = createAnimationClock({ start: 0, end: 8000, loop: true, reducedMotion: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true });
    this.clock.onTick(() => this.map.triggerRepaint());
    this.layer = {
      id: THREE_LAYER_ID,
      type: "custom",
      renderingMode: "3d",
      onAdd: (map, gl) => {
        this.#camera = new THREE.Camera();
        // After a lost graphics context the layer is added again without having been removed.
        this.#renderer?.dispose();
        this.#renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
        this.#renderer.autoClear = false;
      },
      render: (gl, options) => this.#render(gl, options),
      onRemove: () => { this.#renderer?.dispose(); this.#renderer = null; },
    };
    this.attach();
    // A background tab neither repaints nor counts as a slow frame.
    globalThis.document?.addEventListener?.("visibilitychange", () => {
      this.#frames.last = 0;
      if (globalThis.document.visibilityState === "visible") this.map.triggerRepaint();
    });
  }

  /** The WebGLRenderer in use; a basemap change can replace it. */
  get renderer() { return this.#renderer; }

  /** Whether a map frame is being drawn now, when three.js already owns the graphics state. */
  get drawing() { return this.#drawing; }

  /** The last frame's view: `matrix` from Mercator units to clip space, `rise` from a scale to its height units, and the map's size on the page. Null before one is drawn, and on the globe. */
  get frame() {
    const { clientWidth: width, clientHeight: height } = this.map.getCanvas();
    return this.#matrix && width > 0 && height > 0 ? { matrix: this.#matrix, rise: HEIGHT_RATIO, width, height } : null;
  }

  /** The ray through a spot on the page, in the local metres of an `origin` and `scale`: { origin, direction }, or null. */
  ray(x, y, [ox, oy], s) {
    const { frame } = this;
    if (!frame) return null;
    const m = frame.matrix, local = [0, 1, 2, 3].map((r) => [m[r] * s, -m[4 + r] * s, m[8 + r] * s * frame.rise, m[r] * ox + m[4 + r] * oy + m[12 + r]]);
    const view = splitView([0, 1, 2, 3].flatMap((c) => local.map((row) => row[c])));
    return view && viewRay(view, (x / frame.width) * 2 - 1, 1 - (y / frame.height) * 2);
  }

  /** Where [longitude, latitude, height] is on the page: { x, y, ahead }, or null when it is behind the viewer. */
  project([lon, lat, height = 0]) {
    const { frame } = this;
    if (!frame) return null;
    const m = frame.matrix, [px, py] = mercator(lon, lat), pz = height * mercatorScale(lat) * frame.rise, at = (r) => m[r] * px + m[4 + r] * py + m[8 + r] * pz + m[12 + r];
    const ahead = at(3);
    return ahead > 0 ? { x: (at(0) / ahead + 1) * frame.width / 2, y: (1 - at(1) / ahead) * frame.height / 2, ahead } : null;
  }

  /** (Re)adds the custom layer, e.g. after a basemap style change removed it. */
  attach() {
    if (this.map.getLayer?.(THREE_LAYER_ID)) return;
    this.map.addLayer(this.layer);
  }

  add(uid, item) {
    // Replacing an observed snapshot must free the prior GPU resources.
    this.remove(uid);
    // Kept as-is (not copied) so live getters such as `animated` stay live.
    if (item.held) item.scene ??= new this.THREE.Group();
    this.#items.set(uid, Object.assign(item, { visible: item.visible ?? true, opacity: item.opacity ?? 1, vertices: countVertices(item.scene) }));
    item.attach?.();
    this.attach();
    this.map.triggerRepaint();
  }

  remove(uid) {
    const item = this.#items.get(uid);
    if (!item) return;
    item.dispose?.();
    disposeScene(item.scene);
    this.#items.delete(uid);
    this.map.triggerRepaint();
  }

  set(uid, { visible, opacity } = {}) {
    const item = this.#items.get(uid);
    if (!item) return;
    if (visible !== undefined) item.visible = Boolean(visible);
    if (opacity !== undefined) item.opacity = opacity;
    if (item.setState) item.setState({ visible: item.visible, opacity: item.opacity });
    else if (opacity !== undefined) {
      item.scene.traverse((object) => [object.material].flat().forEach((material) => {
        if (!material) return;
        // Shader effects blend premultiplied colour and read opacity as a uniform.
        if (material.uniforms?.uOpacity) { material.uniforms.uOpacity.value = opacity; return; }
        material.transparent = opacity < 1; material.opacity = opacity;
      }));
    }
    this.map.triggerRepaint();
  }

  /** Estimated bytes of an item: its arrays and pictures, held here and again by the graphics card. */
  bytes(uid) {
    const seen = new Set();
    let bytes = this.#items.get(uid)?.bytes?.() || 0;
    const add = (key, size) => { if (key && !seen.has(key)) { seen.add(key); bytes += size || 0; } };
    this.#items.get(uid)?.scene?.traverse?.((object) => {
      for (const attribute of [...Object.values(object.geometry?.attributes || {}), object.geometry?.index]) { const array = attribute?.array ?? attribute?.data?.array; add(array, 2 * (array?.byteLength || 0)); }
      for (const texture of texturesOf(object)) add(texture, (texture.image?.width || 0) * (texture.image?.height || 0) * 8);
    });
    return bytes;
  }

  /** Frees the graphics copies of items that are hidden; three.js makes them again when one is drawn. */
  releaseHidden() {
    const hidden = [...this.#items.values()].filter((item) => !item.visible);
    hidden.forEach((item) => disposeScene(item.scene));
    // Streamed clouds also let go of parts that are not on screen; they load again when needed.
    this.#items.forEach((item) => item.trim?.());
    return hidden.length;
  }

  get size() { return this.#items.size; }

  has(uid) { return this.#items.has(uid); }

  /** What is drawn and how fast: items, vertices, smoothed frame interval and render cost (ms). `reset` restarts the frame sample. */
  stats({ reset = false } = {}) {
    const items = [...this.#items.values()].filter((item) => item.visible);
    const { interval, render, samples } = this.#frames;
    const result = {
      items: items.length, vertices: items.reduce((sum, item) => sum + (item.vertices || 0), 0),
      frameMs: samples ? Math.round(interval * 10) / 10 : null, fps: samples && interval ? Math.round(1000 / interval) : null,
      renderMs: samples ? Math.round(render * 100) / 100 : null, samples,
      drawCalls: this.#drawn.calls, triangles: this.#drawn.triangles,
    };
    if (reset) this.#frames = { last: 0, interval: 0, render: 0, samples: 0 };
    return result;
  }

  clear() {
    [...this.#items.keys()].forEach((uid) => this.remove(uid));
  }

  #render(gl, options) {
    if (!this.#renderer || !this.#items.size) return;
    if (this.map.getProjection?.()?.type === "globe") {
      this.#matrix = null;
      if (!this.#warnedGlobe) { this.#warnedGlobe = true; this.notify("Point clouds, 3D models and captures draw on the flat (Mercator) map; switch off the globe to see them."); }
      return;
    }
    // MapLibre 5: mainMatrix takes 0–1 Mercator units (modelViewProjectionMatrix takes world pixels).
    // MapLibre 4 passed the Mercator matrix itself.
    const matrix = options?.defaultProjectionData?.mainMatrix ?? options;
    const { Matrix4 } = this.THREE;
    const projection = new Matrix4().fromArray(matrix);
    this.#matrix = matrix;
    const time = this.clock.time;
    const view = paddedView(this.map);
    const started = globalThis.performance?.now?.() ?? Date.now();
    let animating = false, calls = 0, triangles = 0, cleared = false;
    const items = [...this.#items.values()], order = (item) => (item.xray ? 2 : item.last ? 1 : 0);
    this.#drawing = true;
    try {
      for (const item of items.sort((a, b) => order(a) - order(b))) {
        if (!item.visible || item.held) continue;
        // Off-screen effects are neither drawn nor kept repainting.
        if (view && item.bounds && !overlaps(item.bounds, view)) continue;
        if (item.update?.(time, { map: this.map, matrix, view, renderer: this.#renderer }) === false) continue;
        animating ||= item.animated === true;
        // Ground-relative layers stand on the terrain when it is on (0 on a flat map).
        const ground = item.onTerrain && this.map.getTerrain?.() ? this.map.queryTerrainElevation?.(item.lngLat) || 0 : 0;
        const s = item.scale;
        const origins = item.origins?.length ? item.origins : [item.origin];
        for (const [x, y] of origins) {
          // Local metres (east, north, up) to Mercator units: north is −y on the map.
          const local = new Matrix4().makeTranslation(x, y, ground * s * HEIGHT_RATIO).scale(new this.THREE.Vector3(s, -s, s * HEIGHT_RATIO));
          const camera = item.trueCamera ? this.#trueCamera(projection.clone().multiply(local)) : this.#camera;
          if (!camera) continue;
          if (!item.trueCamera) this.#camera.projectionMatrix = projection.clone().multiply(local);
          if (item.xray && !cleared && gl?.clear) {
            cleared = true;
            gl.depthMask(true);
            gl.clear(gl.DEPTH_BUFFER_BIT);
          }
          this.#renderer.resetState();
          this.#renderer.render(item.scene, camera);
          calls += this.#renderer.info?.render?.calls || 0;
          triangles += this.#renderer.info?.render?.triangles || 0;
        }
      }
    } finally { this.#drawing = false; }
    this.#drawn = { calls, triangles };
    if (animating) this.#sample(started);
    if (animating && globalThis.document?.visibilityState !== "hidden") this.map.triggerRepaint();
  }

  /** The map's view as a camera with its own place and direction, or null when it has none. */
  #trueCamera(combined) {
    const view = splitView(combined.elements);
    if (!view) return null;
    const camera = this.#viewCamera ??= Object.assign(new this.THREE.PerspectiveCamera(), { matrixAutoUpdate: false });
    camera.matrix.fromArray(view.world);
    camera.matrix.decompose(camera.position, camera.quaternion, camera.scale);
    camera.updateMatrixWorld(true);
    camera.projectionMatrix.fromArray(view.projection);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    Object.assign(camera, { near: view.near, far: view.far });
    return camera;
  }

  #sample(started) {
    const now = globalThis.performance?.now?.() ?? Date.now();
    const frames = this.#frames, gap = frames.last ? started - frames.last : 0;
    frames.last = started;
    // Gaps over half a second are a stall or a hidden tab, not frame time.
    if (!gap || gap > 500) return;
    const weight = frames.samples < 10 ? 1 / (frames.samples + 1) : 0.1;
    frames.interval += (gap - frames.interval) * weight;
    frames.render += ((now - started) - frames.render) * weight;
    frames.samples += 1;
  }
}

function texturesOf(object) {
  return [object.material].flat().filter(Boolean).flatMap((material) => Object.values(material).filter((value) => value?.isTexture));
}

/** Frees what the graphics card holds for a scene. Disposing a material does not free its pictures. */
function disposeScene(scene) {
  scene?.traverse?.((object) => {
    texturesOf(object).forEach((texture) => texture.dispose?.());
    object.geometry?.dispose?.();
    [object.material].flat().forEach((material) => material?.dispose?.());
  });
}

/** The view's [west, south, east, north] grown by half its size each way (glow, terrain, pitch), or null when it can't be judged. */
function paddedView(map) {
  try {
    const bounds = map.getBounds?.();
    if (!bounds) return null;
    const west = bounds.getWest(), east = bounds.getEast(), south = bounds.getSouth(), north = bounds.getNorth();
    const width = east - west, height = north - south;
    // Wide or wrapped views (world copies) are treated as showing everything.
    if (!(width > 0) || width >= 180 || west < -180 || east > 180) return null;
    return [west - width / 2, south - height / 2, east + width / 2, north + height / 2];
  } catch { return null; }
}

/** Whether two [west, south, east, north] boxes meet. */
export function overlaps(a, b) {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

function countVertices(scene) {
  let count = 0;
  scene?.traverse?.((object) => { count += object.geometry?.attributes?.position?.count || 0; });
  return count;
}
