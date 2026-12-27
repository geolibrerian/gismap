// Place names: chosen, laid out and written over the picture, upright at any tilt. The names and
// peak heights are OpenStreetMap's, from the same tiles as the buildings.
import { focal, sightOf } from "./camera.js";
import { dot, sub, tileKey, tileLat, tileLon, tilePlace, tileWidth, toEcef } from "./globe.js";
import { readTileLayer } from "./shapes.js";

/** How early each kind gets its room (lower first), and how it is written. */
const KINDS = {
  country: { first: 0, size: 15, weight: 700, spaced: true, from: 1_200_000 }, state: { first: 5, size: 12, weight: 600, spaced: true, from: 150_000, soft: true },
  city: { first: 2, size: 15, weight: 700 }, town: { first: 3, size: 13, weight: 600 }, village: { first: 4, size: 12, weight: 600 }, small: { first: 9, size: 12, weight: 500, upTo: 40_000 },
  district: { first: 7, size: 12, weight: 500, upTo: 20_000, soft: true }, peak: { first: 6, size: 12, weight: 600, upTo: 120_000 }, water: { first: 8, size: 12, weight: 500, slanted: true },
};
const PLACE = { country: "country", state: "state", province: "state", city: "city", town: "town", village: "village", hamlet: "small", island: "small", suburb: "district", quarter: "district", neighbourhood: "district" };

/** The names in a vector tile: [{ text, kind, rank, capital, lon, lat, height? }]. */
export function namesIn(bytes, { z, x, y }) {
  const out = [];
  const add = (layer, kindOf) => {
    const read = readTileLayer(bytes, layer);
    for (const { properties, rings, type } of read?.features || []) {
      const kind = kindOf(properties), text = properties["name:en"] || properties.name_en || properties.name;
      if (!kind || !text) continue;
      // Tiles repeat what lies just outside them, and the coarsest repeat each place on both sides.
      const at = rings.map((line) => (type === 1 ? line[0] : line[line.length >> 1])).find(([px, py]) => px >= 0 && py >= 0 && px < read.extent && py < read.extent);
      if (!at) continue;
      const [px, py] = at;
      const elevation = Number(properties.ele);
      out.push({ text: String(text), kind, rank: Number(properties.rank) || 5, capital: Number(properties.capital) === 2, lon: tileLon(x + px / read.extent, z), lat: tileLat(y + py / read.extent, z), ...(kind === "peak" && elevation ? { height: elevation } : {}) });
    }
  };
  add("place", ({ class: name }) => PLACE[name]);
  add("mountain_peak", ({ class: name }) => (name === "peak" || name === "volcano" ? "peak" : null));
  // Fountains and pools would crowd out the city around them.
  add("water_name", ({ name = "", name_en: english = "" }) => (/\b(fountain|pool)\b/i.test(`${name} ${english}`) ? null : "water"));
  return out;
}

/** The tiles whose names a view needs: the four around the place looked at, and four coarser ones for what lies far off. */
export function tilesFor({ lon, lat, distance }) {
  const near = Math.max(0, Math.min(14, Math.floor(Math.log2(tileWidth(0, 0) * Math.cos((lat * Math.PI) / 180) / Math.max(500, distance))))), out = new Map();
  for (const level of new Set([near, Math.max(0, near - 3)])) {
    // Level 2 is several times heavier than its neighbours and says little more.
    const z = level === 2 ? 1 : level, n = 2 ** z, [px, py] = tilePlace(lon, lat, z);
    for (const dy of [-0.5, 0.5]) for (const dx of [-0.5, 0.5]) { const y = Math.floor(py + dy), x = ((Math.floor(px + dx) % n) + n) % n; if (y >= 0 && y < n) out.set(tileKey(z, x, y), { z, x, y }); }
  }
  return [...out.values()];
}
/** Lower is more important. */
export const importance = ({ kind, rank, capital }) => KINDS[kind].first + rank * (kind === "country" ? 1 : 0.9) - (capital ? 4 : 0);
/** Whether a kind is worth naming from this far. */
export const suits = (kind, distance) => distance >= (KINDS[kind].from || 0) && distance <= (KINDS[kind].upTo || Infinity);

export class Names {
  #tiles = new Map(); #widths = new Map(); #frame = 0; loading = 0;
  constructor({ canvas, crew, settings, onChange }) { Object.assign(this, { canvas, crew, settings, onChange, paper: canvas.getContext("2d") }); }

  #gather(camera) {
    const frame = ++this.#frame, view = { lon: camera.lon, lat: camera.lat, distance: camera.walking ? 600 : camera.distance }, seen = new Set(), found = [];
    for (const { z, x, y } of tilesFor(view)) {
      const key = tileKey(z, x, y); let tile = this.#tiles.get(key);
      if (!tile) {
        this.#tiles.set(key, tile = { names: [], seen: frame });
        this.loading++;
        this.crew.run("names", { z, x, y }, { rank: () => (tile.seen >= this.#frame - 2 ? -300 : null) }).then((names) => { tile.names = names.map((name) => ({ ...name, first: importance(name) })); this.onChange(); }, (error) => { if (error.name !== "AbortError") setTimeout(() => this.#tiles.delete(key), 15000); else this.#tiles.delete(key); }).finally(() => { this.loading--; });
      }
      tile.seen = frame;
      for (const name of tile.names) { const id = `${name.text}|${name.kind}`; if (suits(name.kind, view.distance) && !(seen.has(id) && name.kind !== "peak")) { seen.add(id); found.push(name); } }
    }
    if (this.#tiles.size > 80) for (const [key, tile] of [...this.#tiles].sort((a, b) => a[1].seen - b[1].seen).slice(0, 30)) if (tile.seen < frame - 2) this.#tiles.delete(key);
    return found.sort((a, b) => a.first - b.first);
  }

  /** Writes the names a view shows. `heightAt(lon, lat)` reads the drawn ground, already raised as it is drawn. `rooms` are boxes [left, top, right, bottom] in page pixels to keep clear. */
  draw(camera, pose, heightAt, { raise = 1, rooms = [] } = {}) {
    const { canvas, paper } = this, ratio = Math.min(2, globalThis.devicePixelRatio || 1), wide = canvas.clientWidth, tall = canvas.clientHeight;
    if (canvas.width !== Math.round(wide * ratio) || canvas.height !== Math.round(tall * ratio)) { canvas.width = Math.round(wide * ratio); canvas.height = Math.round(tall * ratio); }
    paper.setTransform(ratio, 0, 0, ratio, 0, 0); paper.clearRect(0, 0, wide, tall);
    this.count = 0;
    if (!this.settings.labels || !wide) return;
    const sight = sightOf(pose, wide / tall), scale = focal(tall), taken = [...rooms], most = Math.max(10, Math.min(60, (wide * tall) / 20000));
    paper.textAlign = "center"; paper.textBaseline = "alphabetic"; paper.lineJoin = "round";
    for (const name of this.#gather(camera)) {
      if (this.count >= most) break;
      const ground = heightAt(name.lon, name.lat) ?? (name.height || 0) * raise, place = toEcef(name.lon, name.lat, ground);
      if (!sight(place, 0, Math.max(0, ground))) continue;
      const v = sub(place, pose.eye), deep = dot(v, pose.forward);
      if (deep < 1 || (camera.walking && deep > 2500)) continue;
      const kind = KINDS[name.kind], x = wide / 2 + (dot(v, pose.right) / deep) * scale, y = tall / 2 - (dot(v, pose.up) / deep) * scale - (name.kind === "water" || name.kind === "country" || name.kind === "state" ? 0 : 9);
      const size = kind.size + (name.kind === "city" ? Math.max(-2, 3 - name.rank * 0.6) : 0), font = `${kind.slanted ? "italic " : ""}${kind.weight} ${size}px "DM Sans", system-ui, sans-serif`, text = kind.spaced ? name.text.toUpperCase() : name.text;
      const id = font + text; let width = this.#widths.get(id);
      paper.letterSpacing = kind.spaced ? "1.5px" : "0px"; paper.font = font;
      if (width === undefined) { if (this.#widths.size > 3000) this.#widths.clear(); this.#widths.set(id, width = paper.measureText(text).width); }
      const second = name.height ? `▲ ${Math.round(name.height).toLocaleString("en-US")} m` : "", box = [x - width / 2 - 7, y - size - (second ? 13 : 0) - 3, x + width / 2 + 7, y + 6];
      if (box[0] < 4 || box[2] > wide - 4 || box[1] < 4 || box[3] > tall - 4 || taken.some((one) => box[0] < one[2] && box[2] > one[0] && box[1] < one[3] && box[3] > one[1])) continue;
      if (this.#behind(name, ground, camera, heightAt)) continue;
      taken.push(box); this.count++;
      const far = Math.hypot(...v), fade = camera.distance > 3e6 ? 1 : Math.max(0.55, Math.min(1, (camera.distance * 5) / far));
      const write = (words, at) => { paper.globalAlpha = fade; paper.strokeStyle = "rgb(12 22 20 / 78%)"; paper.lineWidth = 3.2; paper.strokeText(words, x, at); paper.fillStyle = kind.slanted ? "#cfe6f5" : kind.soft ? "#e6e3d6" : "#fff"; paper.fillText(words, x, at); };
      if (second) { write(text, y - 13); paper.font = `500 11px "DM Sans", system-ui, sans-serif`; write(second, y); } else write(text, y);
    }
    paper.globalAlpha = 1;
  }
  /** Whether a mountain stands between the eye and a place. */
  #behind(name, ground, camera, heightAt) {
    if (camera.tilt < 35 || camera.distance > 400_000) return false;
    const [lon, lat, height] = camera.eye;
    for (let i = 1; i < 14; i++) {
      const t = i / 14, over = heightAt(lon + (name.lon - lon) * t, lat + (name.lat - lat) * t);
      // The Earth's curve lowers the ground between two far places' straight line; a margin keeps near misses.
      if (over !== null && over > height + (ground - height) * t + 25 + camera.distance * 0.01) return true;
    }
    return false;
  }
}
