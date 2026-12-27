// Solid shapes for the scene: walls and roofs from outlines, and the reader for the vector tiles
// that carry OpenStreetMap's buildings. No page needed.
import earcut from "../js/vendor/earcut-3.0.2.js";
import { frameAt, sub, toEcef } from "./globe.js";

/** Bytes for one corner: place (3 floats, counted from `center`), height, normal and flag, colour. */
export const CORNER = 24;
/** What the flag of a corner says: a height that nobody recorded is marked. */
export const FLAG = Object.freeze({ plain: 0, assumed: 64, data: 127 });

export class Solid {
  #size = 4096; #bytes = new ArrayBuffer(4096 * CORNER); #view = new DataView(this.#bytes); #index = [];
  count = 0;
  constructor(center) { this.center = center; }
  corner(place, height, normal, color, flag) {
    if (this.count === this.#size) { this.#size *= 2; const next = new ArrayBuffer(this.#size * CORNER); new Uint8Array(next).set(new Uint8Array(this.#bytes)); this.#bytes = next; this.#view = new DataView(next); }
    const at = this.count * CORNER, v = this.#view, p = sub(place, this.center);
    v.setFloat32(at, p[0], true); v.setFloat32(at + 4, p[1], true); v.setFloat32(at + 8, p[2], true); v.setFloat32(at + 12, height, true);
    for (let i = 0; i < 3; i++) { v.setInt8(at + 16 + i, Math.round(normal[i] * 127)); v.setUint8(at + 20 + i, Math.max(0, Math.min(255, Math.round(color[i])))); }
    v.setInt8(at + 19, flag); v.setUint8(at + 23, 255);
    return this.count++;
  }
  face(a, b, c) { this.#index.push(a, b, c); }

  /** Walls and a roof over an outline: rings of [lon, lat], the first one the outside. Heights are above sea level. */
  block(rings, bottom, top, { wall, roof, flag = FLAG.plain }) {
    const clean = rings.map((ring) => { const last = ring.length - 1; return last > 0 && ring[0][0] === ring[last][0] && ring[0][1] === ring[last][1] ? ring.slice(0, -1) : ring; }).filter((ring) => ring.length >= 3);
    if (!clean.length) return;
    const { east, north, up } = frameAt(...clean[0][0]), narrow = Math.max(0.05, Math.cos((clean[0][0][1] * Math.PI) / 180));
    const flat = [], holes = [], first = this.count;
    clean.forEach((ring, i) => { if (i) holes.push(flat.length / 2); for (const [lon, lat] of ring) { flat.push(lon * narrow, lat); this.corner(toEcef(lon, lat, top), top, up, roof, flag); } });
    const faces = earcut(flat, holes);
    for (let i = 0; i < faces.length; i += 3) this.face(first + faces[i], first + faces[i + 1], first + faces[i + 2]);
    if (!(top > bottom)) return;
    clean.forEach((ring, r) => {
      let area = 0;
      ring.forEach(([x, y], i) => { const [nx, ny] = ring[(i + 1) % ring.length]; area += x * ny - nx * y; });
      // Outside walls look away from the block; a courtyard's look into it.
      const sign = (area > 0) === (r === 0) ? 1 : -1;
      ring.forEach(([lon, lat], i) => {
        const [lon2, lat2] = ring[(i + 1) % ring.length], dx = (lon2 - lon) * narrow, dy = lat2 - lat, l = Math.hypot(dx, dy);
        if (!l) return;
        const e = (dy / l) * sign, n = (-dx / l) * sign, normal = [0, 1, 2].map((c) => east[c] * e + north[c] * n);
        const a = this.corner(toEcef(lon, lat, bottom), bottom, normal, wall, flag), b = this.corner(toEcef(lon2, lat2, bottom), bottom, normal, wall, flag);
        const c = this.corner(toEcef(lon2, lat2, top), top, normal, wall, flag), d = this.corner(toEcef(lon, lat, top), top, normal, wall, flag);
        this.face(a, b, c); this.face(a, c, d);
      });
    });
  }
  /** { corners, faces, center, radius } ready to hand to the graphics card. */
  done() {
    let radius = 0;
    for (let i = 0; i < this.count; i++) radius = Math.max(radius, Math.hypot(this.#view.getFloat32(i * CORNER, true), this.#view.getFloat32(i * CORNER + 4, true), this.#view.getFloat32(i * CORNER + 8, true)));
    return { corners: this.#bytes.slice(0, this.count * CORNER), faces: Uint32Array.from(this.#index), center: this.center, radius };
  }
}

/** A column with `sides` sides standing on a place. */
export function columnRing([lon, lat], radius, sides = 12) {
  const narrow = Math.max(0.05, Math.cos((lat * Math.PI) / 180));
  return Array.from({ length: sides }, (_, i) => { const a = (i / sides) * 2 * Math.PI; return [lon + (Math.cos(a) * radius) / (111_320 * narrow), lat + (Math.sin(a) * radius) / 111_132]; });
}

/* ---------------- Vector tiles ---------------- */

function reader(bytes) {
  let at = 0; const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), text = new TextDecoder();
  const self = {
    get more() { return at < bytes.length; },
    varint() { let value = 0, scale = 1, byte; do { byte = bytes[at++]; value += (byte & 127) * scale; scale *= 128; } while (byte & 128); return value; },
    part() { const length = self.varint(), out = bytes.subarray(at, at + length); at += length; return out; },
    text() { return text.decode(self.part()); },
    float() { const value = view.getFloat32(at, true); at += 4; return value; },
    double() { const value = view.getFloat64(at, true); at += 8; return value; },
    skip(wire) { if (wire === 0) self.varint(); else if (wire === 1) at += 8; else if (wire === 2) self.part(); else if (wire === 5) at += 4; else throw new Error("This tile is damaged."); },
  };
  return self;
}
const fields = (bytes, use) => { const r = reader(bytes); while (r.more) { const tag = r.varint(), field = Math.floor(tag / 8), wire = tag & 7; if (!use(field, r, wire)) r.skip(wire); } };
const signed = (value) => (value % 2 ? -(value + 1) / 2 : value / 2);

/** One layer of a vector tile: { extent, features: [{ type, properties, rings }] }, rings in tile units; null when the tile has no such layer. */
export function readTileLayer(bytes, wanted) {
  let found = null;
  fields(bytes, (field, r) => {
    if (field !== 3) return false;
    const part = r.part(); let name = "";
    fields(part, (f, inner) => (f === 1 ? ((name = inner.text()), true) : false));
    if (name === wanted) found = part;
    return true;
  });
  if (!found) return null;
  const keys = [], values = [], raw = []; let extent = 4096;
  fields(found, (field, r) => {
    if (field === 2) raw.push(r.part());
    else if (field === 3) keys.push(r.text());
    else if (field === 4) { let value = null; fields(r.part(), (f, v) => { if (f === 1) value = v.text(); else if (f === 2) value = v.float(); else if (f === 3) value = v.double(); else if (f === 4 || f === 5) value = v.varint(); else if (f === 6) value = signed(v.varint()); else if (f === 7) value = Boolean(v.varint()); else return false; return true; }); values.push(value); }
    else if (field === 5) extent = r.varint();
    else return false;
    return true;
  });
  const features = raw.map((part) => {
    const feature = { type: 0, properties: {}, rings: [] };
    fields(part, (field, r) => {
      if (field === 3) feature.type = r.varint();
      else if (field === 2) { const tags = reader(r.part()); while (tags.more) { const key = keys[tags.varint()]; feature.properties[key] = values[tags.varint()]; } }
      else if (field === 4) {
        const g = reader(r.part()); let x = 0, y = 0, ring = null;
        while (g.more) {
          const command = g.varint(), id = command & 7, count = Math.floor(command / 8);
          if (id === 7) continue;
          for (let i = 0; i < count; i++) { x += signed(g.varint()); y += signed(g.varint()); if (id === 1) feature.rings.push(ring = [[x, y]]); else ring?.push([x, y]); }
        }
      } else return false;
      return true;
    });
    return feature;
  });
  return { extent, features };
}

/** A tile polygon's rings sorted into shapes: each an outside ring followed by its holes. */
export function shapesOf(rings) {
  const shapes = [];
  for (const ring of rings) {
    if (ring.length < 3) continue;
    let area = 0;
    ring.forEach(([x, y], i) => { const [nx, ny] = ring[(i + 1) % ring.length]; area += x * ny - nx * y; });
    if (area > 0 || !shapes.length) shapes.push([ring]); else shapes.at(-1).push(ring);
  }
  return shapes;
}
