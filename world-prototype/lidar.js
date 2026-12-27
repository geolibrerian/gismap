// LiDAR in the scene: surveys that stream (COPC, EPT) at any size, and whole LAS or LAZ files.
import { nodeBox, openCopc, openEpt, isEptUrl, ROOT_KEY, selectNodes } from "../js/pointcloud-octree.js?v=0.108.0-captures";
import { cloudProjection } from "../js/pointcloud-read.js?v=0.108.0-captures";
import { focal, sightOf } from "./camera.js";
import { dot, raisedBall, sub, toEcef } from "./globe.js";

const FEET = 0.3048;
/** Whether heights that should match the terrain are in feet although the survey did not say so: `off` is how far they are from it as metres, `level` the terrain. */
export const looksLikeFeet = (off, level) => { const raw = level + off; return Math.abs(off) > 25 && Math.abs(raw * FEET - level) < Math.min(20, Math.abs(off) * 0.2); };
/** The part of a shuffled cell to draw when its points would lie `px` pixels apart. */
export const shareToDraw = (px, wanted = 1.2) => Math.min(1, Math.max(0.01, (px / wanted) ** 2));

class Cloud {
  classCounts = new Float64Array(256); has = { rgb: false, intensity: false, returns: false }; off = null; bright = null;
  drawn = 0; loading = 0; failed = 0; notes = [];
  count(result) { result.classCounts.forEach((n, code) => { this.classCounts[code] += n; }); for (const key of Object.keys(this.has)) this.has[key] ||= result.has[key]; }
  covers([lon, lat]) { const [west, south, east, north] = this.box; return lon >= west && lon <= east && lat >= south && lat <= north; }
}

/** A survey's name from its address: the file's, or the folder's for one kept in many files. */
export const titleOf = (url) => { const parts = url.split(/[?#]/)[0].split("/").filter(Boolean), name = parts.at(-1) === "ept.json" ? parts.at(-2) : parts.at(-1); try { return decodeURIComponent(name).replace(/(\.copc)?\.la[sz]$/i, "").replace(/_/g, " "); } catch { return name; } };
/** The range that colors by height should cover: what nearly all of the drawn points lie within. */
export function reachOf(pieces) {
  if (!pieces.length) return null;
  const at = (key, share) => { const sorted = [...pieces].sort((a, b) => a[key] - b[key]), total = sorted.reduce((sum, { count }) => sum + count, 0); let sum = 0; for (const piece of sorted) { sum += piece.count; if (sum >= total * share) return piece[key]; } return sorted.at(-1)[key]; };
  return { low: at("low", 0.02), high: at("high", 0.97), over: at("over", 0.95), count: pieces.reduce((sum, { count }) => sum + count, 0) };
}

/** A survey read a piece at a time. */
export class StreamedCloud extends Cloud {
  #chunks = new Map(); #places = new Map(); #pages = new Set(); #frame = 0; #abort = new AbortController(); #epoch = 0;
  nodes = new Map(); rgbMax = 0; #first = null;
  static async open({ url, file, crs, title, survey = null }, tools) {
    const source = url && isEptUrl(url) ? await openEpt(url) : await openCopc(file ? { file } : { url });
    if (!source) return null;
    const { projection, zFactor, label } = await cloudProjection(source.crs, crs), cloud = new StreamedCloud();
    const [x0, y0, z0, x1, y1, z1] = source.extent, at = [(x0 + x1) / 2, (y0 + y1) / 2], corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => projection.forward(x, y));
    const box = [Math.min(...corners.map(([lon]) => lon)), Math.min(...corners.map(([, lat]) => lat)), Math.max(...corners.map(([lon]) => lon)), Math.max(...corners.map(([, lat]) => lat))];
    if (!box.every(Number.isFinite)) throw new Error("This survey's coordinate system did not give longitude and latitude. Set its EPSG code.");
    // Metres in one unit of the survey's coordinates, measured in the middle: 1 for UTM, less for Web Mercator, a degree's length for degrees.
    const step = (x1 - x0) / 1000 || 1, metres = Math.hypot(...sub(toEcef(...projection.forward(at[0] + step, at[1])), toEcef(...projection.forward(...at)))) / step;
    Object.assign(cloud, { ...tools, source, projection, zFactor, label, metres, box, middle: projection.forward(...at), total: source.total, kind: source.kind, title: title || (file?.name ?? titleOf(url)), url, file, crs, survey, key: url || file?.name, range: [z0, z1] });
    cloud.nodes = await source.loadPage(source.rootPage, { signal: cloud.#abort.signal });
    return cloud;
  }
  #place(key) {
    let found = this.#places.get(key);
    if (found === undefined) {
      const box = nodeBox(this.source, key);
      if (box) {
        const [lon, lat] = this.projection.forward((box[0] + box[3]) / 2, (box[1] + box[4]) / 2), low = box[2] * this.zFactor, high = box[5] * this.zFactor;
        found = { center: toEcef(lon, lat, (low + high) / 2), radius: Math.hypot((box[3] - box[0]) * this.metres, (box[4] - box[1]) * this.metres, high - low) / 2, top: high };
      } else found = null;
      this.#places.set(key, found);
    }
    return found;
  }
  #spacing(key) { return (this.source.spacing * this.metres) / 2 ** Number(key.split("-", 1)[0]); }

  /** What to draw now: [{ item, count, radius }]. Asks for what is missing. */
  select(pose, aspect, height, { budget, spacingPx, base, raise = 1 }) {
    const frame = ++this.#frame, sight = sightOf(pose, aspect), scale = focal(height);
    const measure = (key) => {
      const place = this.#place(key);
      if (!place) return null;
      const ball = raisedBall(place, raise);
      if (!sight(ball.center, ball.radius, place.top * raise)) return null;
      return (this.#spacing(key) * scale) / Math.max(2, Math.hypot(...sub(ball.center, pose.eye)) - ball.radius);
    };
    // When points must be rationed, the middle of the picture gets them first.
    const rank = (key, px) => { const v = sub(this.#place(key).center, pose.eye), l = Math.hypot(...v), aside = 1 - Math.max(0, dot(v, pose.forward) / l); return px * (1 - Math.min(0.75, aside * 3)); };
    const { keys, pages } = selectNodes({ nodes: this.nodes, measure, rank, budget, spacingPx, maxNodes: 900 });
    pages.slice(0, 6).forEach(({ key, page }) => this.#page(key, page));
    const chosen = new Set(keys), out = []; this.drawn = 0;
    keys.forEach((key, order) => {
      let chunk = this.#chunks.get(key);
      if (!chunk) this.#chunks.set(key, chunk = { state: "idle" });
      chunk.seen = frame; chunk.order = order;
      if (chunk.state === "idle" && this.loading < 24 && this.nodes.get(key).count) this.#load(key, chunk, base);
    });
    // A point is drawn as wide as the finest spacing around it, so detail does not drown in large dots.
    const sizes = new Map(), sizeOf = (key) => {
      if (sizes.has(key)) return sizes.get(key);
      const [d, x, y, z] = key.split("-").map(Number), own = this.#spacing(key); let least = own, gaps = 0;
      for (let i = 0; i < 8; i++) {
        const kid = `${d + 1}-${x * 2 + (i & 1)}-${y * 2 + ((i >> 1) & 1)}-${z * 2 + (i >> 2)}`;
        if (chosen.has(kid) && this.#chunks.get(kid)?.item) least = Math.min(least, sizeOf(kid)); else if (this.nodes.get(kid)?.count && measure(kid)) gaps++;
      }
      // Where a finer piece is still to come, this one has to cover for it.
      const size = gaps > 2 ? own : gaps ? Math.min(own, least * 2) : least; sizes.set(key, size); return size;
    };
    // Coarse points lie among finer ones, so none is drawn wider than the gaps the finest level leaves.
    const ends = keys.filter((key) => this.#chunks.get(key)?.item && sizeOf(key) === this.#spacing(key)).map(measure).filter(Boolean).sort((a, b) => a - b), widest = Math.min(14, Math.max(1.6, (ends[ends.length >> 1] || 3) * 1.05));
    // The first pieces of a survey are dots far apart, which only speckle the ground; they wait until they make a surface.
    if (!ends.length) this.shown = false; else if (ends[ends.length >> 1] < 12 || !(this.loading || pages.length)) this.shown = true;
    if (this.shown) for (const key of keys) { const chunk = this.#chunks.get(key); if (chunk?.item) { out.push({ item: chunk.item, reach: chunk.reach, count: chunk.item.count, radius: sizeOf(key) * 0.6, widest }); this.drawn += chunk.item.count; } }
    if (this.#chunks.size > 700) for (const [key, chunk] of [...this.#chunks].filter(([, chunk]) => chunk.seen < frame - 30 && chunk.state !== "busy").sort((a, b) => a[1].seen - b[1].seen).slice(0, 150)) { this.renderer.free(chunk.item); this.#chunks.delete(key); }
    this.complete = !this.loading && !pages.length && out.length > 0;
    return out;
  }
  #page(key, page) {
    if (this.#pages.has(key)) return;
    this.#pages.add(key); this.loading++;
    this.source.loadPage(page, { signal: this.#abort.signal }).then((entries) => entries.forEach((entry, name) => { if (name === key || !this.nodes.has(name)) this.nodes.set(name, entry); }), (error) => { if (error.name !== "AbortError") { this.failed++; setTimeout(() => this.#pages.delete(key), 5000); } })
      .finally(() => { this.loading--; this.onChange(); });
  }
  #load(key, chunk, base) {
    const epoch = this.#epoch, run = () => this.crew.run("node", { request: this.source.request(key, this.nodes.get(key)), definition: this.projection.definition, zFactor: this.zFactor, lift: this.lift || 0, rgbMax: this.rgbMax, spacing: this.#spacing(key), base }, {
      rank: () => (chunk.seen >= this.#frame - 2 ? (chunk.order < 12 ? -400 : -260) + chunk.order : null), signal: this.#abort.signal,
    });
    chunk.state = "busy"; this.loading++;
    // The first piece settles how colours are stored and whether heights fit the terrain.
    const job = this.#first ? this.#first.catch(() => {}).then(run) : (this.#first = run().then((result) => { this.#settle(result); return result; }));
    job.then((result) => {
      if (epoch !== this.#epoch) { chunk.state = "idle"; return; }
      this.count(result);
      Object.assign(chunk, { state: "ready", reach: result.reach, item: this.renderer.dots(result) });
    }, (error) => { chunk.state = error.name === "AbortError" ? "idle" : "failed"; if (epoch === this.#epoch && chunk.state === "idle" && !this.rgbMax && !this.off) this.#first = null; if (chunk.state === "failed") { this.failed++; this.error = error.message; console.warn(`LiDAR ${key}: ${error.message}`); } })
      .finally(() => { this.loading--; this.onChange(); });
  }
  #settle({ rgbMax, off, level, checked }) {
    this.rgbMax = rgbMax || this.rgbMax;
    if (checked < 50 || off === null) return;
    if (!this.feet && this.zFactor === 1 && looksLikeFeet(off, level)) {
      this.feet = true; this.notes.push("Its heights are in feet although the file does not say so. They were converted.");
      this.zFactor = FEET; this.#places.clear(); this.reload();
    } else this.off = off;
  }
  /** Reads the points again, after a change to how they are placed or coloured. */
  reload() { this.#epoch++; this.#first = null; this.classCounts.fill(0); this.#chunks.forEach((chunk) => this.renderer.free(chunk.item)); this.#chunks.clear(); this.onChange(); }
  close() { this.#abort.abort(); this.#epoch++; this.#chunks.forEach((chunk) => this.renderer.free(chunk.item)); this.#chunks.clear(); }
}

/** A LAS or LAZ file read whole. Its points lie in shuffled cells, so far cells draw only a part of theirs. */
export class WholeCloud extends Cloud {
  static async open({ file, crs, title }, tools, { base, maxPoints = 9_000_000, tell }) {
    const { parts, total, step, spacing, label, zFactor } = await tools.crew.run("file", { file, crs, base, maxPoints }, { tell, rank: () => -1000 }), cloud = new WholeCloud();
    const box = [Math.min(...parts.map(({ box }) => box[0])), Math.min(...parts.map(({ box }) => box[1])), Math.max(...parts.map(({ box }) => box[2])), Math.max(...parts.map(({ box }) => box[3]))];
    Object.assign(cloud, { ...tools, total, step, spacing, label, zFactor, box, middle: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], kind: "File", title: title || file.name, file, crs, key: file.name, complete: true });
    parts.forEach((part) => cloud.count(part));
    const offs = parts.filter(({ checked }) => checked > 20).map(({ off }) => off).sort((a, b) => a - b);
    cloud.off = offs.length ? offs[offs.length >> 1] : null;
    if (step > 1) cloud.notes.push(`The file is large, so one point in ${step} is shown.`);
    if (cloud.off !== null && Math.abs(cloud.off) > 25) cloud.notes.push(`Its ground lies ${Math.round(Math.abs(cloud.off))} m ${cloud.off > 0 ? "above" : "below"} the terrain. Its heights may be in feet, or its coordinate system may be wrong.`);
    cloud.parts = parts.map((part) => ({ item: tools.renderer.dots(part), reach: part.reach, center: part.center, radius: part.radius, top: part.high }));
    return cloud;
  }
  select(pose, aspect, height, { budget, spacingPx, raise = 1 }) {
    const sight = sightOf(pose, aspect), scale = focal(height); this.drawn = 0;
    const seen = this.parts.filter((part) => { const ball = raisedBall(part, raise); return sight(ball.center, ball.radius, part.top * raise); }).map((part) => ({ part, share: shareToDraw((this.spacing * scale) / Math.max(2, Math.hypot(...sub(part.center, pose.eye)) - part.radius), spacingPx) }));
    const wanted = seen.reduce((sum, { part, share }) => sum + part.item.count * share, 0), ration = Math.min(1, budget / Math.max(1, wanted));
    return seen.map(({ part, share }) => { const count = Math.max(1, Math.floor(part.item.count * share * ration)); this.drawn += count; return { item: part.item, reach: part.reach, count, radius: (this.spacing * 0.7) / Math.sqrt(share * ration), widest: 14 }; });
  }
  close() { this.parts.forEach(({ item }) => this.renderer.free(item)); this.parts = []; }
}

/** Opens a survey by address or a file from this computer. */
export async function openCloud(source, tools, options) {
  const streamed = await StreamedCloud.open(source, tools);
  if (streamed) return streamed;
  if (source.file) return WholeCloud.open(source, tools, options);
  throw new Error("This address is not a point cloud that streams. World can stream COPC files (.copc.laz) and EPT datasets (ept.json). Download any other LAZ file and drop it here.");
}
