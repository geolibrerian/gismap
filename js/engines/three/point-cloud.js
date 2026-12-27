// Point clouds on the map: whole files (LAS, LAZ, XYZ), and octrees (COPC, EPT) that stream the
// parts in view. Both are drawn, coloured and set on the ground by PointCloudView.
import { classInfo, classShown, percentileRange, pointLegend, resolveColorMode } from "../../pointcloud-color.js?v=0.108.0-captures";
import { RangeUnsupportedError, ROOT_KEY, isEptUrl, nodeBox, boxOnScreen, offCentre, openCopc, openEpt, selectNodes } from "../../pointcloud-octree.js?v=0.108.0-captures";
import { fromMercator, mercator, mercatorScale } from "../../geo-frame.js?v=0.108.0-captures";
import { blockedMessage, cloudProjection } from "../../pointcloud-read.js?v=0.108.0-captures";
import { createPointMaterial, pointsObject } from "./point-material.js?v=0.108.0-captures";
import { decodeNode, decodeWhole } from "./point-workers.js?v=0.108.0-captures";

const SAMPLE = 20000;
const GROUND = 2;

/**
 * Draws chunks of points around a moving origin: the item's origin follows the map's centre, so
 * coordinates near the viewer stay small and points hold still at street level, however large
 * the dataset. `item` is a ThreeHost item; `info` describes the layer and is kept up to date.
 */
export class PointCloudView {
  chunks = new Map();
  #fitted = [0, 1];
  #shift = 0;
  #terrain = null;

  constructor(THREE, { map, options, info, onChange = () => {} }) {
    Object.assign(this, { THREE, map, options, onChange });
    this.style = createPointMaterial(THREE);
    this.root = new THREE.Group();
    const scene = new THREE.Scene();
    scene.add(this.root);
    this.info = { kind: "pointcloud", points: 0, total: 0, step: 1, colorMode: "elevation", legend: [], heightReference: options.heightReference, ...info };
    this.summary = { has: {}, classCounts: new Array(256).fill(0) };
    const view = this;
    this.item = {
      scene, origin: [0.5, 0.5], scale: 1, lngLat: [0, 0], onTerrain: false,
      get animated() { return Boolean(view.options.animate); },
      update: (time, frame) => this.update(time, frame),
      trim: () => this.trim(),
      dispose: () => this.dispose(),
    };
    this.onTerrain = () => this.alignSoon();
    map.on?.("terrain", this.onTerrain);
  }

  addChunk(key, chunk) {
    const object = pointsObject(this.THREE, chunk, this.style.material);
    this.chunks.set(key, { ...chunk, object });
    this.root.add(object);
    for (const [name, value] of Object.entries(chunk.has)) this.summary.has[name] ||= value;
    chunk.classCounts.forEach((count, code) => { this.summary.classCounts[code] += count; });
    const [low, high] = this.info.heightRange || [Infinity, -Infinity];
    this.info.heightRange = [Math.min(low, chunk.heights[0]), Math.max(high, chunk.heights[1])];
    return object;
  }

  removeChunk(key) {
    const chunk = this.chunks.get(key);
    if (!chunk) return;
    this.chunks.delete(key);
    this.root.remove(chunk.object);
    chunk.object.geometry.dispose();
    chunk.classCounts.forEach((count, code) => { this.summary.classCounts[code] -= count; });
  }

  shown() { return [...this.chunks.values()].filter((chunk) => chunk.object.visible); }

  /** Called before each frame: moves the origin to the map's centre and runs the reveal animation. */
  update(time) {
    const { lng, lat } = this.map.getCenter();
    const [x, y] = this.item.origin = mercator(lng, lat);
    const scale = this.item.scale = mercatorScale(lat);
    for (const { object, origin, scale: unit } of this.chunks.values()) {
      if (!object.visible) continue;
      object.position.set((origin[0] - x) / scale, (y - origin[1]) / scale, 0);
      object.scale.set(unit / scale, unit / scale, 1);
    }
    const { animate, verticalExaggeration, zOffset } = this.options;
    this.root.scale.z = verticalExaggeration;
    this.root.position.z = this.#shift + zOffset;
    const { uReveal } = this.style.material.uniforms;
    if (animate) {
      const [low, high] = this.info.heightRange;
      uReveal.value = low + (high - low) * (animate.loop ? (time % animate.durationMs) / animate.durationMs : Math.min(1, time / animate.durationMs));
    } else uReveal.value = 1e9;
  }

  /** Up to SAMPLE drawn points as [x, y, elevation, class, intensity], those in the view when `inView`. */
  #sample({ inView = false } = {}) {
    const chunks = this.shown(), rows = [];
    const total = chunks.reduce((sum, chunk) => sum + chunk.count, 0);
    // An uneven stride does not fall into step with scan lines.
    const step = Math.max(1, Math.floor(total / SAMPLE)) | 1;
    const bounds = inView ? this.map.getBounds?.() : null;
    const [x0, y1] = bounds ? mercator(bounds.getWest(), bounds.getSouth()) : [-Infinity, Infinity];
    const [x1, y0] = bounds ? mercator(bounds.getEast(), bounds.getNorth()) : [Infinity, -Infinity];
    for (const chunk of chunks) for (let i = 0; i < chunk.count; i += step) {
      const x = chunk.origin[0] + chunk.positions[i * 3] * chunk.scale, y = chunk.origin[1] - chunk.positions[i * 3 + 1] * chunk.scale;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      rows.push([x, y, chunk.positions[i * 3 + 2], chunk.colors[i * 4 + 3], chunk.details[i * 4] * 256 + chunk.details[i * 4 + 1]]);
    }
    return rows;
  }

  /**
   * The drawn point under a spot on the page, or null. `frame` is ThreeHost's, `reach` in pixels, and points farther
   * than `behind` are hidden by the ground. Of the points in reach the nearest surface counts, then the closest to the spot.
   */
  pick(x, y, { matrix: m, rise, width, height }, { reach = 5, behind = Infinity } = {}) {
    const { verticalExaggeration: stretch, zOffset, elevationRange } = this.options, [from, to] = [elevationRange?.[0] ?? -Infinity, elevationRange?.[1] ?? Infinity];
    const radius = Math.max(reach, this.options.pointSize / 2 + 2) ** 2, lift = this.#shift + zOffset, unit = this.item.scale * rise;
    const near = [];
    for (const chunk of this.shown()) {
      const { positions, colors, origin, scale, count } = chunk;
      for (let i = 0; i < count; i++) {
        const z = positions[i * 3 + 2];
        if (z < from || z > to) continue;
        const px = origin[0] + positions[i * 3] * scale, py = origin[1] - positions[i * 3 + 1] * scale, pz = (z * stretch + lift) * unit;
        const ahead = m[3] * px + m[7] * py + m[11] * pz + m[15];
        if (!(ahead > 0) || ahead > behind) continue;
        const dx = ((m[0] * px + m[4] * py + m[8] * pz + m[12]) / ahead + 1) * width / 2 - x;
        if (dx * dx > radius) continue;
        const dy = (1 - (m[1] * px + m[5] * py + m[9] * pz + m[13]) / ahead) * height / 2 - y, off = dx * dx + dy * dy;
        if (off <= radius && classShown(this.options, colors[i * 4 + 3])) near.push([ahead, off, px, py, z * stretch + lift]);
      }
    }
    if (!near.length) return null;
    const front = near.reduce((least, [ahead]) => Math.min(least, ahead), Infinity) * 1.01;
    const [, , px, py, up] = near.filter(([ahead]) => ahead <= front).reduce((best, point) => (point[1] < best[1] ? point : best));
    return [...fromMercator(px, py), up];
  }

  /** Spreads the colours over the points shown in the view (all of them when none are). Returns the [low, high] used. */
  fitColors() {
    const [from, to] = this.options.elevationRange || [null, null];
    const drawn = (row) => classShown(this.options, row[3]) && !(from !== null && row[2] < from) && !(to !== null && row[2] > to);
    let rows = this.#sample({ inView: true }).filter(drawn);
    if (rows.length < 50) rows = this.#sample().filter(drawn);
    const mode = resolveColorMode(this.summary, this.options.colorBy);
    this.#fitted = percentileRange(rows.map((row) => row[mode === "intensity" ? 4 : 2]));
    this.restyle();
    return this.#fitted;
  }

  restyle() {
    const mode = resolveColorMode(this.summary, this.options.colorBy);
    const range = this.options.colorRange || this.#fitted;
    this.style.apply(this.options, mode, range);
    this.info.colorMode = mode;
    this.info.colorRange = range;
    this.describe();
    this.map.triggerRepaint();
  }

  describe() {
    const kept = (chunk) => chunk.classCounts.reduce((sum, count, code) => sum + (count && classShown(this.options, code) ? count : 0), 0);
    this.info.points = this.shown().reduce((sum, chunk) => sum + kept(chunk), 0);
    this.item.vertices = this.shown().reduce((sum, chunk) => sum + chunk.count, 0);
    this.info.has = { ...this.summary.has };
    this.info.classes = this.summary.classCounts.flatMap((count, code) => (count > 0 && this.summary.has.classification ? [classInfo(code)] : []));
    this.info.legend = pointLegend(this.summary, this.info.colorMode, this.info.colorRange || this.#fitted, this.options);
    this.onChange();
  }

  setOptions(options) {
    const previous = this.options;
    this.options = options;
    this.info.heightReference = options.heightReference;
    if (options.colorBy !== previous.colorBy && !options.colorRange) this.fitColors(); else this.restyle();
    if (options.heightReference !== previous.heightReference || options.verticalExaggeration !== previous.verticalExaggeration) this.align();
  }

  /**
   * Stands the cloud on the map. "ground": the points classed as ground (the lowest ones when
   * there are none) near the middle of the view sit just clear of the terrain, or at height 0 on a flat map.
   * One shift moves the whole cloud, so heights within it stay as surveyed.
   */
  align() {
    const { heightReference, verticalExaggeration: stretch } = this.options;
    this.#terrain = Boolean(this.map.getTerrain?.());
    // Close to the far plane this is centimetres; near the viewer it is less.
    this.style.material.uniforms.uLift.value = this.#terrain ? 2e-5 : 0;
    if (heightReference !== "ground") this.#shift = 0;
    else {
      const { lng, lat } = this.map.getCenter();
      const [x, y] = mercator(lng, lat);
      const near = this.#sample().map((row) => [(row[0] - x) ** 2 + (row[1] - y) ** 2, row]).sort((a, b) => a[0] - b[0]).slice(0, 2000).map(([, row]) => row);
      if (!near.length) return;
      let ground = near.filter((row) => row[3] === GROUND);
      if (ground.length < 20) ground = near.sort((a, b) => a[2] - b[2]).slice(Math.floor(near.length * 0.01), Math.max(1, Math.ceil(near.length * 0.06)));
      const level = percentileRange(ground.map((row) => row[2]), 0.02, 0.5)[0];
      this.info.groundElevation = level;
      // Spread over the ground nearby, not only the middle: a pit or a bank there would sink or lift the rest.
      const every = Math.max(1, Math.floor(ground.length / 300));
      const gaps = this.#terrain ? ground.filter((_, i) => i % every === 0).flatMap((row) => {
        const height = this.map.queryTerrainElevation?.(fromMercator(row[0], row[1]));
        return Number.isFinite(height) ? [height - row[2] * stretch] : [];
      }) : [];
      // Terrain is smoother than a survey, so a median would bury half the ground; this keeps most of it in sight.
      this.#shift = gaps.length ? percentileRange(gaps, 0.8, 0.8)[0] : -level * stretch;
    }
    this.map.triggerRepaint();
  }

  /** Aligns now and again once the terrain in view has loaded. */
  alignSoon() {
    this.align();
    this.map.off?.("idle", this.onIdle);
    this.onIdle = () => this.align();
    this.map.once?.("idle", this.onIdle);
  }

  trim() {}

  dispose() {
    this.map.off?.("terrain", this.onTerrain);
    if (this.onIdle) this.map.off?.("idle", this.onIdle);
    this.style.dispose();
    this.chunks.clear();
  }
}

/** An octree drawn by view: nodes load, show and leave as the map moves, within a point budget. */
export class StreamedCloudView extends PointCloudView {
  static #open = new Set();
  #nodes = new Map();
  #boxes = new Map();
  #loading = new Map();
  #pages = new Set();
  #failed = new Map();
  #used = new Map();
  #matrix = null;
  #timer = 0;
  #clock = 0;
  #settled = false;
  #ended = false;

  constructor(THREE, { source, projection, zFactor, limits, notify, ...rest }) {
    super(THREE, rest);
    Object.assign(this, { source, projection, zFactor, limits, notify });
    Object.assign(this.info, { total: source.total, streaming: source.kind });
    const [x0, y0, , x1, y1] = source.extent;
    const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => projection.forward(x, y));
    const lons = corners.map(([lon]) => lon), lats = corners.map(([, lat]) => lat);
    this.bounds = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
    if (!this.bounds.every(Number.isFinite) || Math.abs(this.bounds[0]) > 180 || Math.abs(this.bounds[2]) > 180 || Math.abs(this.bounds[1]) > 90 || Math.abs(this.bounds[3]) > 90) throw new Error("The points did not reproject to valid longitude and latitude; check the CRS.");
    const [west] = mercator(this.bounds[0], 0), [east] = mercator(this.bounds[2], 0);
    // Mercator units between neighbouring points at the root; each level halves it.
    this.spacing = (source.spacing * (east - west)) / Math.max(x1 - x0, 1e-9);
    this.unit = mercatorScale((this.bounds[1] + this.bounds[3]) / 2);
  }

  async start() {
    this.#nodes = await this.source.loadPage(this.source.rootPage);
    if (!this.#nodes.get(ROOT_KEY)) throw new Error("The point cloud has no points.");
    // The root alone, so there is something to see and a colour scale before the detail arrives.
    const root = this.#nodes.get(ROOT_KEY);
    if (root.count) this.#add(ROOT_KEY, await this.#decode(ROOT_KEY, root));
    this.fitColors();
    this.alignSoon();
    StreamedCloudView.#open.add(this);
  }

  #decode(key, node, signal) {
    return decodeNode({ request: this.source.request(key, node), definition: this.projection.definition, zFactor: this.zFactor, scale: this.unit, rgbMax: this.rgbMax || 0 }, { workers: this.limits().workers, signal });
  }

  #add(key, chunk) {
    this.rgbMax ||= chunk.rgbMax;
    this.addChunk(key, chunk);
  }

  update(time, frame) {
    super.update(time, frame);
    const matrix = frame?.matrix;
    if (!matrix || (this.#matrix && this.#matrix.every((value, i) => value === matrix[i]))) return;
    this.#matrix = Array.from(matrix);
    this.#later();
  }

  #later(delay = 80) {
    if (!this.#timer && !this.#ended) this.#timer = setTimeout(() => { this.#timer = 0; this.#choose(); }, delay);
  }

  /** The node's Mercator box [x0, y0, x1, y1] with its elevations in metres, or null where there is no data. */
  #box(key) {
    let box = this.#boxes.get(key);
    if (box !== undefined) return box;
    const native = nodeBox(this.source, key);
    if (!native) box = null;
    else {
      const [x0, y0, z0, x1, y1, z1] = native;
      const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => mercator(...this.projection.forward(x, y)));
      const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y);
      box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), z0 * this.zFactor, z1 * this.zFactor];
      if (!box.every(Number.isFinite)) box = null;
    }
    this.#boxes.set(key, box);
    return box;
  }

  #choose() {
    // Hidden: the next frame drawn after it is shown again starts over.
    if (!this.item.visible) this.#matrix = null;
    if (this.#ended || !this.#matrix) return;
    const height = this.map.getCanvas().height;
    const { verticalExaggeration: stretch } = this.options;
    const lift = this.root.position.z, scale = this.item.scale;
    const { points, workers } = this.limits();
    const budget = Math.min(this.options.maxPoints, Math.floor(points / Math.max(1, StreamedCloudView.#open.size)));
    const placed = (key) => {
      const box = this.#box(key);
      return box && [box[0], box[1], (box[4] * stretch + lift) * scale, box[2], box[3], (box[5] * stretch + lift) * scale];
    };
    const chosen = selectNodes({
      nodes: this.#nodes, budget, spacingPx: Math.max(1.5, this.options.pointSize),
      measure: (key) => {
        const box = placed(key);
        const px = box && boxOnScreen(box, this.#matrix, height);
        return px === null ? null : (px * this.spacing) / 2 ** Number(key.split("-")[0]);
      },
      // When there are more points than the budget allows, the middle of the view gets the detail.
      rank: (key, px) => px * (1 - 0.6 * offCentre(placed(key), this.#matrix)),
    });
    const wanted = new Set(chosen.keys);
    this.#clock++;
    for (const [key, chunk] of this.chunks) { chunk.object.visible = wanted.has(key); if (chunk.object.visible) this.#used.set(key, this.#clock); }
    for (const [key, abort] of this.#loading) if (!wanted.has(key)) { abort.abort(); this.#loading.delete(key); }
    for (const { key, page } of chosen.pages) this.#loadPage(key, page);
    for (const key of chosen.keys) {
      if (this.#loading.size >= workers * 2) break;
      if (!this.chunks.has(key) && !this.#loading.has(key) && this.#nodes.get(key).count && !(this.#failed.get(key) > 2)) void this.#loadNode(key);
    }
    this.#evict(budget / 2);
    this.info.loading = this.#loading.size + this.#pages.size > 0;
    if (!this.info.loading) this.#settle();
    this.map.triggerRepaint();
  }

  #settle() {
    // Once, with the first full view: the root covers the whole dataset too thinly to judge from.
    if (!this.#settled) { this.#settled = true; this.alignSoon(); this.fitColors(); } else this.describe();
  }

  async #loadNode(key) {
    const abort = new AbortController();
    this.#loading.set(key, abort);
    try {
      const chunk = await this.#decode(key, this.#nodes.get(key), abort.signal);
      if (this.#ended || abort.signal.aborted) return;
      this.#add(key, chunk);
    } catch (error) {
      if (this.#ended || abort.signal.aborted || error?.name === "AbortError") return;
      const times = (this.#failed.get(key) || 0) + 1;
      this.#failed.set(key, times);
      if (times > 2 && !this.warned) { this.warned = true; this.notify(`Some of the point cloud could not be loaded: ${error.message}`); }
    } finally {
      if (this.#loading.get(key) === abort) this.#loading.delete(key);
      this.#later(this.#failed.has(key) ? 1000 : 16);
    }
  }

  async #loadPage(key, page) {
    if (this.#pages.has(key) || this.#pages.size >= 6) return;
    this.#pages.add(key);
    try {
      const entries = await this.source.loadPage(page);
      // A page lists its own first node; without it the view would ask for the page for ever.
      if (!entries.has(key) || entries.get(key).page) entries.set(key, { count: 0 });
      entries.forEach((node, name) => { if (name === key || !this.#nodes.has(name)) this.#nodes.set(name, node); });
    } catch (error) {
      const times = (this.#failed.get(key) || 0) + 1;
      this.#failed.set(key, times);
      if (times > 2) { this.#nodes.set(key, { count: 0 }); if (!this.warned) { this.warned = true; this.notify(`Some of the point cloud could not be loaded: ${error.message}`); } }
    } finally {
      this.#pages.delete(key);
      this.#later(16);
    }
  }

  /** Lets go of the longest unseen chunks beyond `spare` points. The root always stays. */
  #evict(spare) {
    const unseen = [...this.chunks].filter(([key, chunk]) => !chunk.object.visible && key !== ROOT_KEY).sort((a, b) => (this.#used.get(b[0]) || 0) - (this.#used.get(a[0]) || 0));
    for (const [key, chunk] of unseen) if ((spare -= chunk.count) < 0) { this.removeChunk(key); this.#used.delete(key); }
  }

  setOptions(options) { super.setOptions(options); this.#later(0); }

  trim() {
    if (!this.item.visible) for (const chunk of this.chunks.values()) chunk.object.visible = false;
    this.#evict(0);
    this.#matrix = null;
  }

  dispose() {
    this.#ended = true;
    clearTimeout(this.#timer);
    this.#loading.forEach((abort) => abort.abort());
    StreamedCloudView.#open.delete(this);
    super.dispose();
  }
}

/** The octree behind a source, or null for a file that has to be read whole. */
async function openOctree(source) {
  if (source.url && isEptUrl(source.url)) return openEpt(source.url).catch((error) => { throw error instanceof TypeError ? new Error(blockedMessage(source.url)) : error; });
  if (!/\.laz$/i.test(String(source.file?.name || source.url).split(/[?#]/)[0])) return null;
  try { return await openCopc(source); } catch (error) {
    // No byte ranges, or a request the browser refused: reading the file whole may still work, and says why if not.
    if (error instanceof RangeUnsupportedError || error instanceof TypeError) return null;
    throw error;
  }
}

/**
 * A point cloud ready for ThreeHost: { item, bounds: [w, s, e, n], info, cloud }.
 * `options` are normalized scene3d options (js/scene3d.js); `limits()` gives the memory budgets.
 */
export async function buildPointCloud(THREE, source, options, { map, limits, notify = () => {}, onChange } = {}) {
  const octree = await openOctree(source);
  if (octree) {
    const { projection, zFactor, label } = await cloudProjection(octree.crs, options.crs);
    const view = new StreamedCloudView(THREE, { map, options, onChange, notify, limits, source: octree, projection, zFactor, info: { crs: label } });
    try { await view.start(); } catch (error) { view.dispose(); throw error; }
    return { item: view.item, bounds: view.bounds, info: view.info, cloud: view };
  }
  const { points, pointFileBytes } = limits();
  const { total, step, crs, ...chunk } = await decodeWhole({ ...source, maxBytes: pointFileBytes }, { crs: options.crs, maxPoints: Math.min(options.maxPoints, points) });
  const view = new PointCloudView(THREE, { map, options, onChange, info: { total, step, crs } });
  view.addChunk(ROOT_KEY, chunk);
  view.fitColors();
  view.alignSoon();
  return { item: view.item, bounds: chunk.bounds, info: view.info, cloud: view };
}
