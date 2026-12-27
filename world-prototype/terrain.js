// Chooses and keeps the ground tiles and building tiles a view needs.
import { focal, sightOf } from "./camera.js";
import { fromEcef, raisedBall, sub, tileBox, tileKey, tilePlace, tileWidth, toEcef } from "./globe.js";
import { GRID, SIDE } from "./ground-grid.js";

const COARSEST = 3, FINEST = 20, KEPT = 520, RECORDS = 12_000, AHEAD = 2;

export class Ground {
  #tiles = new Map(); #frame = 0; #version = 0;
  drawn = []; loading = 0; failed = 0; held = 0;
  /** Above 1, tiles are used coarser, because the view asks for more than the card should hold. */
  thrift = 1;
  constructor({ crew, renderer, settings, onChange }) { Object.assign(this, { crew, renderer, settings, onChange }); }

  /** Draws every tile anew, showing the old ones until then. */
  refresh() { this.#version++; this.onChange(); }

  #tile(z, x, y) {
    const key = tileKey(z, x, y); let tile = this.#tiles.get(key);
    if (!tile) this.#tiles.set(key, tile = { key, z, x, y, box: tileBox(z, x, y), width: tileWidth(z, y), item: null, state: "idle", version: -1, low: 0, high: 0, seen: 0, pixels: 0, ball: null });
    return tile;
  }
  #want(tile) {
    if (tile.state === "busy" || (tile.item && tile.version === this.#version) || tile.state === "failed") return;
    const version = this.#version;
    tile.state = "busy"; this.loading++;
    this.crew.run("ground", { z: tile.z, x: tile.x, y: tile.y, base: this.settings.base, labels: this.settings.labels }, {
      rank: () => (tile.seen >= this.#frame - 1 ? -tile.pixels : null), near: (tile.x >> 3) * 31 + (tile.y >> 3) * 17 + tile.z,
    }).then((mesh) => {
      if (this.#tiles.get(tile.key) !== tile) { mesh.image.close(); return; }
      const item = this.renderer.ground(mesh);
      if (tile.item) this.renderer.free(tile.item); else this.held++;
      Object.assign(tile, { item, state: "idle", version, low: mesh.low, high: mesh.high, heights: mesh.heights, ball: { center: mesh.center, radius: mesh.radius }, dem: mesh.dem });
    }, (error) => { tile.state = error.name === "AbortError" ? "idle" : "failed"; if (tile.state === "failed") { this.failed++; console.warn(`Ground ${tile.key}: ${error.message}`); setTimeout(() => { tile.state = "idle"; this.onChange(); }, 8000); } })
      .finally(() => { this.loading--; this.onChange(); });
  }

  /** The tiles to draw for a view. `height` is the picture's height in pixels, `size` how many of them a tile may span before finer ones are used. */
  select(pose, aspect, height, size) {
    if (this.drawn.length > 620) this.thrift = Math.min(3, this.thrift * 1.08); else if (this.drawn.length < 380) this.thrift = Math.max(1, this.thrift / 1.04);
    size *= this.thrift;
    const frame = ++this.#frame, sight = sightOf(pose, aspect), [eyeLon, eyeLat, eyeHeight] = fromEcef(pose.eye), scale = focal(height), drawn = [], raise = this.settings.exaggeration;
    const visit = (z, x, y, low, high, blind) => {
      const tile = this.#tile(z, x, y), [west, south, east, north] = tile.box;
      // Until a tile is here, its heights are guessed from the ground that is, no wider than its parent's.
      if (!tile.ball && tile.from !== blind) {
        const middle = this.heightAt((west + east) / 2, (south + north) / 2) ?? 0, about = Math.min(4000, tile.width * 0.2);
        Object.assign(tile, { from: blind, low: Math.max(low, middle - about), high: Math.max(Math.max(low, middle - about), Math.min(high, middle + about)), guess: null });
      }
      const ball = raisedBall(tile.ball || (tile.guess ??= { center: toEcef((west + east) / 2, (south + north) / 2, (tile.low + tile.high) / 2), radius: tile.width * (z < 3 ? 1.2 : 0.78) + (tile.high - tile.low) / 2 + 50 }), raise), high0 = tile.high * raise, low0 = tile.low * raise;
      if (z >= COARSEST && !sight(ball.center, ball.radius, high0)) return true;
      let lon = eyeLon; const middle = (west + east) / 2;
      if (lon - middle > 180) lon -= 360; else if (middle - lon > 180) lon += 360;
      const near = toEcef(Math.min(east, Math.max(west, lon)), Math.min(north, Math.max(south, eyeLat)), Math.min(high0, Math.max(low0, eyeHeight)));
      tile.pixels = (tile.width * scale) / Math.max(1, Math.hypot(...sub(near, pose.eye))); tile.seen = frame;
      if (z >= COARSEST) this.#want(tile);
      const missing = tile.item ? 0 : blind + 1;
      // Not far past what has arrived: its shape is what tells which finer tiles are needed.
      if (z < COARSEST || (tile.pixels > size && z < FINEST && missing <= AHEAD)) {
        const mark = drawn.length; let whole = true;
        for (let i = 0; i < 4; i++) whole = visit(z + 1, x * 2 + (i & 1), y * 2 + (i >> 1), z < COARSEST ? 0 : tile.low, z < COARSEST ? 9000 : tile.high, z < COARSEST ? 0 : missing) && whole;
        if (whole || z < COARSEST) return whole;
        if (tile.item) { drawn.length = mark; drawn.push(tile); return true; }
        return false;
      }
      if (tile.item) drawn.push(tile);
      return Boolean(tile.item);
    };
    visit(0, 0, 0, 0, 9000, 0);
    this.drawn = drawn;
    this.#tidy(frame);
    return drawn;
  }

  /** Gives back the pictures of tiles long out of view. What a tile measured stays, so whether it is in view never has to be guessed twice. */
  #tidy(frame) {
    if (this.held <= KEPT * 1.4 && this.#tiles.size <= RECORDS) return;
    const old = [...this.#tiles.values()].filter((tile) => tile.seen < frame - 2 && tile.state !== "busy").sort((a, b) => a.seen - b.seen);
    for (const tile of old) {
      if (this.held <= KEPT) break;
      if (tile.item) { this.renderer.free(tile.item); Object.assign(tile, { item: null, heights: null, version: -1 }); this.held--; }
    }
    if (this.#tiles.size > RECORDS) for (const tile of old.slice(0, RECORDS / 2)) if (!tile.item) this.#tiles.delete(tile.key);
  }

  /** The ground's height at a place from the finest tile at hand, or null. */
  heightAt(lon, lat) {
    for (let z = FINEST; z >= COARSEST; z--) {
      const [px, py] = tilePlace(lon, lat, z), x = Math.floor(px), y = Math.floor(py), heights = this.#tiles.get(tileKey(z, x, y))?.heights;
      if (!heights) continue;
      const u = (px - x) * GRID, v = (py - y) * GRID, c = Math.min(GRID - 1, Math.floor(u)), r = Math.min(GRID - 1, Math.floor(v)), fx = u - c, fy = v - r, at = r * SIDE + c;
      return (heights[at] * (1 - fx) + heights[at + 1] * fx) * (1 - fy) + (heights[at + SIDE] * (1 - fx) + heights[at + SIDE + 1] * fx) * fy;
    }
    return null;
  }
  /** The heights the drawn ground spans, without its extremes. */
  span() {
    const all = this.drawn.flatMap(({ low, high }) => [low, high]).sort((a, b) => a - b);
    return all.length ? [all[Math.floor(all.length * 0.05)], all[Math.min(all.length - 1, Math.floor(all.length * 0.95))]] : [0, 100];
  }
}

const LEVEL = 14, FAR = 14_000;

/** OpenStreetMap's buildings around the place looked at. */
export class Buildings {
  #tiles = new Map(); #frame = 0; failed = 0; loading = 0;
  constructor({ crew, renderer, settings, onChange }) { Object.assign(this, { crew, renderer, settings, onChange }); }
  refresh() { this.#tiles.forEach((tile) => this.renderer.free(tile.item)); this.#tiles.clear(); this.onChange(); }

  select(camera, pose, aspect, hidden = () => false) {
    const frame = ++this.#frame, drawn = [];
    this.count = 0; this.assumed = 0;
    if (!this.settings.buildings || (!camera.walking && camera.distance > FAR)) return drawn;
    const sight = sightOf(pose, aspect), reach = Math.min(6000, Math.max(1600, camera.walking ? 1600 : camera.distance * 1.8)), width = tileWidth(LEVEL, tilePlace(camera.lon, camera.lat, LEVEL)[1]);
    const [cx, cy] = tilePlace(camera.lon, camera.lat, LEVEL), r = reach / width;
    for (let y = Math.floor(cy - r); y <= Math.floor(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.floor(cx + r); x++) {
      if (y < 0 || y >= 2 ** LEVEL) continue;
      const wrapped = ((x % 2 ** LEVEL) + 2 ** LEVEL) % 2 ** LEVEL, key = `${wrapped}/${y}`, away = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      let tile = this.#tiles.get(key);
      if (!tile) this.#tiles.set(key, tile = { x: wrapped, y, box: tileBox(LEVEL, wrapped, y), state: "idle", item: null });
      tile.seen = frame; tile.away = away;
      if (hidden(tile.box)) continue;
      if (tile.state === "idle") this.#load(tile);
      if (!tile.item) continue;
      const ball = raisedBall({ center: tile.item.center, radius: tile.radius }, this.settings.exaggeration);
      if (!sight(ball.center, ball.radius, 9000 * this.settings.exaggeration)) continue;
      drawn.push(tile.item); this.count += tile.count; this.assumed += tile.assumed;
    }
    if (this.#tiles.size > 60) for (const [key, tile] of [...this.#tiles].sort((a, b) => a[1].seen - b[1].seen).slice(0, 15)) if (tile.seen < frame - 2 && tile.state !== "busy") { this.renderer.free(tile.item); this.#tiles.delete(key); }
    return drawn;
  }
  /** Whether a building stands at a place; false where none is loaded. */
  inside(lon, lat) {
    const [px, py] = tilePlace(lon, lat, LEVEL), x = Math.floor(px), y = Math.floor(py), prints = this.#tiles.get(`${x}/${y}`)?.prints;
    if (!prints) return false;
    const wide = Math.sqrt(prints.length);
    return Boolean(prints[Math.floor((py - y) * wide) * wide + Math.floor((px - x) * wide)]);
  }
  /** The nearest place with `room` metres free of buildings all round, or the place itself when there is none close by. */
  outside(lon, lat, room = 5) {
    const east = 111_320 * Math.cos((lat * Math.PI) / 180), at = (r, a) => [lon + (Math.sin(a) * r) / east, lat + (Math.cos(a) * r) / 111_132];
    const free = ([x, y]) => { for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; if (this.inside(x + (Math.sin(a) * room) / east, y + (Math.cos(a) * room) / 111_132)) return false; } return !this.inside(x, y); };
    for (let r = 0; r <= 240; r += 4) { const steps = Math.max(1, Math.round((r * 2 * Math.PI) / 5)); for (let i = 0; i < steps; i++) { const place = at(r, (i / steps) * 2 * Math.PI); if (free(place)) return place; } }
    return [lon, lat];
  }
  #load(tile) {
    tile.state = "busy"; this.loading++;
    this.crew.run("buildings", { x: tile.x, y: tile.y, base: this.settings.base }, { rank: () => (tile.seen >= this.#frame - 1 ? -150 + tile.away * 40 : null) }).then((built) => {
      tile.state = "ready";
      if (built?.faces.length) Object.assign(tile, { item: this.renderer.solid(built), radius: built.radius, count: built.count, assumed: built.assumed, prints: built.prints });
    }, (error) => { tile.state = error.name === "AbortError" ? "idle" : "failed"; if (tile.state === "failed") { this.failed++; console.warn(`Buildings: ${error.message}`); setTimeout(() => { tile.state = "idle"; this.onChange(); }, 15000); } })
      .finally(() => { this.loading--; this.onChange(); });
  }
}
