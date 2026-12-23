// deck.gl inside MapLibre: one overlay shares the map's WebGL context, so 3D
// data views hide behind terrain and buildings, and prints and movies include
// them. deck.gl loads from a pinned build only when the first view is added.
const VERSION = "9.4.3";
const SCRIPT_URL = `https://cdn.jsdelivr.net/npm/deck.gl@${VERSION}/dist.min.js`;
const INTEGRITY = "sha384-i1oEksWcnrBq2c6M9ZD1WeS/+NNIeLYtazbzBSrlSCJrzS75zOAlZxpJJ+DJdLNq";
let loading = null;

export function loadDeck() {
  if (globalThis.deck?.MapLibreOverlay) return Promise.resolve(globalThis.deck);
  loading ??= new Promise((resolve, reject) => {
    // An ArcGIS AMD loader left on the page would swallow the UMD build (see maplibre-loader.js).
    const amdDefine = globalThis.define?.amd ? globalThis.define : null;
    if (amdDefine) globalThis.define = undefined;
    const restore = () => { if (amdDefine && globalThis.define === undefined) globalThis.define = amdDefine; };
    const fail = (message) => { restore(); loading = null; reject(new Error(message)); };
    const script = document.createElement("script");
    Object.assign(script, { src: SCRIPT_URL, integrity: INTEGRITY, crossOrigin: "anonymous" });
    script.addEventListener("load", () => {
      if (!globalThis.deck?.MapLibreOverlay) return fail("deck.gl loaded without its map overlay.");
      restore();
      resolve(globalThis.deck);
    }, { once: true });
    script.addEventListener("error", () => fail("deck.gl did not load. Check the network connection."), { once: true });
    document.head.append(script);
  });
  return loading;
}

// Above this many shapes each stands on the ground at its middle only.
const FINE_GROUND_LIMIT = 4000;

/** Draws built 3D views (js/view3d.js) and keeps them standing on the terrain. */
export class DeckHost {
  #views = new Map();
  #timers = [];

  constructor({ map, deck }) {
    Object.assign(this, { map, deck });
    this.overlay = new deck.MapLibreOverlay({ interleaved: true, layers: [] });
    map.addControl(this.overlay);
    map.on("moveend", () => this.#settle());
    map.on("terrain", () => this.#settle());
  }

  get size() { return this.#views.size; }

  /** Draws (or redraws) a view. */
  set(uid, built, { visible = true, opacity = 1 } = {}) {
    const entry = this.#views.get(uid)?.built === built ? this.#views.get(uid) : { built, data: built.items };
    Object.assign(entry, { visible, opacity });
    if (!this.#views.has(uid) || this.#views.get(uid) !== entry) { this.#views.set(uid, entry); this.#stand(entry); this.#settle(); }
    this.#draw();
  }

  update(uid, { visible, opacity }) {
    const entry = this.#views.get(uid);
    if (!entry || (entry.visible === visible && entry.opacity === opacity)) return;
    Object.assign(entry, { visible, opacity });
    this.#draw();
  }

  remove(uid) { if (this.#views.delete(uid)) this.#draw(); }

  clear() { this.#timers.forEach(clearTimeout); this.#views.clear(); this.#draw(); }

  /** The item under a screen point: { uid, item }, or null. */
  pick(x, y) {
    if (!this.#views.size) return null;
    const hit = this.overlay.pickObject({ x, y, radius: 3 });
    return hit?.object ? { uid: hit.layer.id.slice(hit.layer.id.indexOf(":") + 1), item: hit.object } : null;
  }

  // Terrain arrives and sharpens after the map stops, and "idle" never comes while something animates.
  #settle() {
    this.#timers.forEach(clearTimeout);
    this.#timers = [150, 1200, 4000].map((delay) => setTimeout(() => {
      let moved = false;
      for (const entry of this.#views.values()) if (entry.visible && this.#stand(entry)) moved = true;
      if (moved) this.#draw();
    }, delay));
  }

  /** Puts each item on the ground; true when any moved enough to redraw. */
  #stand(entry) {
    const terrain = this.map.getTerrain?.();
    const ground = (point) => (terrain ? this.map.queryTerrainElevation(point) ?? null : 0);
    const fine = entry.built.items.length <= FINE_GROUND_LIMIT;
    let moved = false;
    const place = (item, key, value) => { if (value !== null && Math.abs((item[key] ?? 0) - value) > 2) { item[key] = value; moved = true; } };
    for (const item of entry.built.items) {
      if (item.from) { place(item, "fromZ", ground(item.from)); place(item, "toZ", ground(item.to)); continue; }
      const middle = ground(item.center);
      // On a slope a cell starts at its lowest corner, so no edge hangs in the air; its top stays where the middle puts it.
      const corners = fine && item.ring && middle !== null ? item.ring.map(ground).filter((value) => value !== null) : [];
      place(item, "z", middle === null ? null : Math.min(middle, ...corners));
      place(item, "skirt", middle === null ? null : middle - Math.min(middle, ...corners));
    }
    // A new array tells deck.gl the positions changed.
    if (moved) entry.data = [...entry.built.items];
    return moved;
  }

  // deck.gl updates a layer it knows by id in place, so each kind of shape needs its own.
  #draw() {
    this.overlay.setProps({ layers: [...this.#views].map(([uid, entry]) => this.#layer(`gismap-deck-${entry.built.type}:${uid}`, entry)) });
  }

  #layer(id, { built, data, visible, opacity }) {
    const common = { id, data, visible, opacity, pickable: true };
    if (built.type === "arcs") {
      return new this.deck.ArcLayer({
        ...common, greatCircle: false, widthUnits: "pixels", getHeight: Math.min(3, 0.5 * built.arcHeight),
        getSourcePosition: (item) => [...item.from, item.fromZ || 0], getTargetPosition: (item) => [...item.to, item.toZ || 0],
        // Fainter where it starts, solid where it ends, so the direction shows.
        getSourceColor: (item) => [...item.color, 110], getTargetColor: (item) => [...item.color, 255], getWidth: (item) => item.width,
      });
    }
    const shape = { extruded: true, material: { ambient: 0.55, diffuse: 0.55, shininess: 24, specularColor: [40, 40, 40] }, getFillColor: (item) => item.color, getElevation: (item) => item.height + (item.skirt || 0) };
    return built.type === "columns"
      ? new this.deck.ColumnLayer({ ...common, ...shape, diskResolution: 16, radius: built.size / 2, getPosition: (item) => [...item.center, item.z || 0] })
      : new this.deck.SolidPolygonLayer({ ...common, ...shape, getPolygon: (item) => item.ring.map((point) => [...point, item.z || 0]) });
  }
}
