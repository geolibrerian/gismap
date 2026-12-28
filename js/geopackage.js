// Reads the vector layers of an OGC GeoPackage (.gpkg, an SQLite database) as GeoJSON in
// longitude and latitude. The file stays in the browser: SQLite runs here as WebAssembly, and
// the only thing ever looked up is the public definition of a coordinate system, by its code.
import { builtinProjection, loadProj4 } from "./geo-frame.js?v=0.108.0-captures";
import { wktCrs } from "./pointcloud-las.js?v=0.108.0-captures";
import { loadUmdLibrary } from "./umd-loader.js?v=0.102.2-umd-loader";

const SQLITE_URL = "https://cdn.jsdelivr.net/npm/sql.js@1.17.0/dist/";
const quoted = (name) => `"${String(name).replaceAll('"', '""')}"`;
export const plural = (count, noun) => `${count.toLocaleString("en-US")} ${noun}${count === 1 ? "" : "s"}`;

/** Opens SQLite file bytes: { rows(sql) → iterator of row objects, close() }. */
export async function openSqlite(bytes) {
  const init = await loadUmdLibrary({ url: `${SQLITE_URL}sql-wasm.js`, name: "initSqlJs", ready: (value) => typeof value === "function", failure: "The GeoPackage reader could not be downloaded. Check your connection and try again." });
  const { Database } = await init({ locateFile: (name) => SQLITE_URL + name });
  const database = new Database(bytes);
  return {
    *rows(sql) {
      const statement = database.prepare(sql);
      try { while (statement.step()) yield statement.getAsObject(); } finally { statement.free(); }
    },
    close: () => database.close(),
  };
}

/** A multi-part shape in WKB: how its parts join into one GeoJSON geometry. */
const COLLECTIONS = {
  4: (parts) => ({ type: "MultiPoint", coordinates: parts.map((part) => part.coordinates) }),
  5: (parts) => ({ type: "MultiLineString", coordinates: parts.map((part) => part.coordinates) }),
  6: (parts) => ({ type: "MultiPolygon", coordinates: parts.map((part) => part.coordinates) }),
  7: (parts) => ({ type: "GeometryCollection", geometries: parts }),
};
// The curve types hold plain lines and polygons in many files; a true arc inside one is refused below.
COLLECTIONS[11] = COLLECTIONS[5]; // MultiCurve
COLLECTIONS[12] = COLLECTIONS[6]; // MultiSurface
COLLECTIONS[15] = COLLECTIONS[6]; // PolyhedralSurface
COLLECTIONS[16] = COLLECTIONS[6]; // TIN

/** One geometry from ISO or extended WKB. Empty shapes are null; `forward(x, y)` gives [lon, lat]. */
export function readWkb(view, start, forward) {
  let offset = start;
  const read = () => {
    const little = view.getUint8(offset) === 1;
    const code = view.getUint32(offset + 1, little);
    offset += 5;
    if (code & 0x20000000) offset += 4; // an SRID, which GeoPackage gives per table instead
    const iso = code & 0x0fffffff;
    const type = iso % 1000;
    const dimensions = Math.floor(iso / 1000);
    const hasZ = Boolean(code & 0x80000000) || dimensions === 1 || dimensions === 3;
    const hasM = Boolean(code & 0x40000000) || dimensions === 2 || dimensions === 3;
    const count = () => { const value = view.getUint32(offset, little); offset += 4; return value; };
    const position = () => {
      const x = view.getFloat64(offset, little);
      const y = view.getFloat64(offset + 8, little);
      const z = hasZ ? view.getFloat64(offset + 16, little) : NaN;
      offset += 16 + (hasZ ? 8 : 0) + (hasM ? 8 : 0);
      if (Number.isNaN(x) || Number.isNaN(y)) return null;
      const point = forward(x, y);
      if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) throw new Error("A position could not be converted to longitude and latitude.");
      return Number.isFinite(z) ? [point[0], point[1], z] : [point[0], point[1]];
    };
    const positions = () => { const list = []; for (let left = count(); left > 0; left--) list.push(position()); return list; };
    if (type === 1) { const coordinates = position(); return coordinates && { type: "Point", coordinates }; }
    if (type === 2) { const coordinates = positions(); return coordinates.length ? { type: "LineString", coordinates } : null; }
    if (type === 3 || type === 17) {
      const coordinates = [];
      for (let left = count(); left > 0; left--) coordinates.push(positions());
      return coordinates[0]?.length ? { type: "Polygon", coordinates } : null;
    }
    if (type === 9 || type === 10) { // a line made of lines, and a polygon made of closed lines
      const parts = [];
      for (let left = count(); left > 0; left--) { const part = read(); if (part) parts.push(part.coordinates); }
      if (!parts.length) return null;
      return type === 10 ? { type: "Polygon", coordinates: parts } : { type: "LineString", coordinates: parts.flatMap((part, index) => (index ? part.slice(1) : part)) };
    }
    if (COLLECTIONS[type]) {
      const parts = [];
      for (let left = count(); left > 0; left--) { const part = read(); if (part) parts.push(part); }
      return parts.length ? COLLECTIONS[type](parts) : null;
    }
    throw new Error(`Shape type ${type} cannot be shown.`);
  };
  return read();
}

/** A GeoPackage geometry value (its own header, then WKB) as GeoJSON, or null when it is empty. */
export function decodeGeometry(bytes, forward = (x, y) => [x, y]) {
  if (!bytes?.length) return null;
  if (bytes.length < 8 || bytes[0] !== 0x47 || bytes[1] !== 0x50) throw new Error("A shape is not in GeoPackage form.");
  const flags = bytes[3];
  if (flags & 0x20) throw new Error("A shape uses a private extension.");
  const envelope = [0, 32, 48, 48, 64][(flags >> 1) & 7];
  if (envelope === undefined) throw new Error("A shape has an unknown header.");
  return readWkb(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), 8 + envelope, forward);
}

// Some definitions need a correction grid that browsers do not have. These published average
// shifts for the same datums are good to a few metres, or about 10 m for NAD27.
const GRID_SHIFTS = [
  [/uk_os_/i, "446.448,-125.157,542.06,0.15,0.247,0.842,-20.489"], // OSGB36
  [/de_adv_/i, "598.1,73.7,418.2,0.202,0.045,-2.455,6.7"], // DHDN
  [/ca_nrc_ntv2_0|us_noaa_conus/i, "-8,160,176"], // NAD27
];
// The looked-up shift for the Dutch system has its rotations in the wrong unit (170 m off); this is the usual one.
const DUTCH = [/\+towgs84=565\.4171,50\.3319,\S+/, "+towgs84=565.2369,50.0087,465.658,-0.406857330322398,0.350732676542563,-1.8703473836068,4.0812"];
// National systems on older datums that were compared with GDAL or survey marks and land within a few metres.
const CHECKED = new Set([2056, 2100, 21781, 23700, 27700, 28992, 29903, 31370]);
const APPROXIMATE = "uses an older coordinate system. Compare it with the basemap, as it may be drawn some distance from its true place";

/**
 * How one table's coordinates become longitude and latitude: { forward, note }.
 * An EPSG definition comes before the file's own text, which leaves out the shift between an older
 * national datum and WGS84: without it British, German or Greek data lands 100 to 300 m away.
 */
export async function tableProjection(srs, { fetchImpl = globalThis.fetch, loadProjection = loadProj4 } = {}) {
  const declared = wktCrs(/^undefined$/i.test(srs.definition || "") ? "" : srs.definition);
  const code = /^epsg$/i.test(srs.organization || "") ? Number(srs.code) : declared.epsg;
  if (!(Number(srs.id) > 0) || (!code && !declared.wkt)) throw new Error("has no coordinate system. Set one in the program that made the file, then export it again");
  let definition = code ? builtinProjection(code) : null;
  let note = null;
  if (!definition && code) {
    const text = await fetchImpl(`https://epsg.io/${code}.proj4`).then((response) => (response.ok ? response.text() : ""), () => "");
    if (text.trim().startsWith("+")) definition = text.trim();
    const grid = definition?.match(/\+nadgrids=(?!@null)(\S+)/);
    if (grid) {
      const shift = GRID_SHIFTS.find(([names]) => names.test(grid[1]))?.[1];
      definition = definition.replace(grid[0], shift ? `+towgs84=${shift}` : "");
    }
    definition = definition?.replace(...DUTCH) ?? null;
    // A system that needs a shift, or whose shift is not given, is only as good as the published value.
    const modern = /\+datum=WGS84|\+ellps=(?:GRS80|WGS84)/.test(definition || "") && !/\+towgs84=(?!0(?:,0)*(?:\s|$))/.test(definition || "");
    if (definition && !modern && !CHECKED.has(code)) note = APPROXIMATE;
  }
  if (!definition) {
    definition = declared.wkt;
    if (!definition) throw new Error(`uses EPSG:${code}, which could not be looked up. Check your connection and try again`);
    // WGS84, NAD83, ETRS89 and other modern datums share this ellipsoid radius and need no shift.
    if (!/(?:SPHEROID|ELLIPSOID)\["[^"]*",\s*6378137(?:\.0*)?\s*,/i.test(definition)) note = APPROXIMATE;
  }
  if (/^\+proj=longlat \+datum=WGS84 \+no_defs$/.test(definition)) return { forward: (x, y) => [x, y], note };
  // Longitudes in grads, or counted from Paris, would land hundreds of kilometres away.
  if (/^GEOG|^GEOD/i.test(declared.wkt || "") && !/UNIT\["degree/i.test(declared.wkt)) throw new Error("does not store its coordinates in degrees. Export it again in WGS 84 (EPSG:4326)");
  const refused = (cause) => new Error(`uses a coordinate system that cannot be converted here${code ? ` (EPSG:${code})` : ""}. Export it again in WGS 84 (EPSG:4326)`, { cause });
  // Coordinates counted westward (some Czech and South African systems) need a definition that says so.
  const flipped = /\+axis=/.test(definition);
  if (!flipped && /AXIS\["[^"]*",\s*WEST/i.test(declared.wkt || "")) throw refused();
  if (/\+units=(?!m\b|ft\b|us-ft\b)/.test(definition)) throw refused();
  try {
    const converter = (await loadProjection())(definition, "EPSG:4326");
    return { forward: (x, y) => converter.forward([x, y], flipped), note };
  } catch (cause) {
    throw refused(cause);
  }
}

/** The file's tables of features, and how many entries of other kinds it lists. */
function listTables(database) {
  const present = new Set([...database.rows("SELECT lower(name) AS name FROM sqlite_master")].map((row) => row.name));
  if (!present.has("gpkg_contents")) throw new Error("This file is not a GeoPackage: it has no list of contents.");
  const features = present.has("gpkg_geometry_columns") ? [...database.rows(`
    SELECT c.table_name AS name, g.column_name AS geometry, g.srs_id AS id, s.organization AS organization,
      s.organization_coordsys_id AS code, s.definition AS definition
    FROM gpkg_contents c JOIN gpkg_geometry_columns g ON lower(g.table_name) = lower(c.table_name)
    LEFT JOIN gpkg_spatial_ref_sys s ON s.srs_id = g.srs_id
    WHERE lower(c.data_type) = 'features' ORDER BY c.rowid`)] : [];
  const others = [...database.rows("SELECT lower(data_type) AS type, count(*) AS total FROM gpkg_contents WHERE lower(data_type) <> 'features' AND lower(table_name) <> 'layer_styles' GROUP BY 1")];
  const total = (tabular) => others.filter((row) => (row.type === "attributes") === tabular).reduce((sum, row) => sum + row.total, 0);
  return { features, tables: total(true), images: total(false) };
}

/**
 * The vector layers of a GeoPackage: { collections: [{ key, data }], warnings }. `key` is the table's
 * name; give one as `only` to read just that table. Layers that cannot be placed are left out and named.
 */
export async function readGeoPackage(buffer, { only = null, open = openSqlite, ...lookup } = {}) {
  const bytes = new Uint8Array(buffer);
  if (String.fromCharCode(...bytes.subarray(0, 15)) !== "SQLite format 3") throw new Error("This file is not a GeoPackage.");
  // QGIS often leaves a file in write-ahead mode, which SQLite cannot open from memory. The two
  // bytes say so; only this copy is changed.
  if (bytes[18] === 2) bytes[18] = 1;
  if (bytes[19] === 2) bytes[19] = 1;
  const database = await open(bytes);
  try {
    const { features: tables, tables: tabular, images } = listTables(database);
    const collections = [];
    const warnings = [];
    const wanted = only == null ? tables : tables.filter((table) => table.name === only);
    for (const table of wanted) {
      let projection;
      try { projection = await tableProjection(table, lookup); } catch (error) { warnings.push(`“${table.name}” ${error.message}.`); continue; }
      const features = [];
      let unread = 0;
      for (const row of database.rows(`SELECT * FROM ${quoted(table.name)}`)) {
        const properties = {};
        let geometry = null;
        for (const [name, value] of Object.entries(row)) {
          if (name.toLowerCase() === table.geometry.toLowerCase()) {
            try { geometry = decodeGeometry(value, projection.forward); } catch { unread += 1; }
          } else if (!(value instanceof Uint8Array)) properties[name] = value;
        }
        features.push({ type: "Feature", geometry, properties });
      }
      if (!features.some((feature) => feature.geometry)) { warnings.push(`“${table.name}” has no shapes to show.`); continue; }
      if (projection.note) warnings.push(`“${table.name}” ${projection.note}.`);
      if (unread) warnings.push(`${plural(unread, "shape")} in “${table.name}” could not be read, such as true curves.`);
      collections.push({ key: table.name, data: { type: "FeatureCollection", features } });
    }
    if (!collections.length) throw new Error(warnings.join(" ") || (only != null ? `The layer “${only}” was not found in this GeoPackage.` : "This GeoPackage has no vector layers. Tables and map images inside a GeoPackage cannot be added."));
    if (only == null && tabular) warnings.push(`${plural(tabular, "table")} without shapes ${tabular === 1 ? "was" : "were"} not added.`);
    if (only == null && images) warnings.push(`${plural(images, "image layer")} ${images === 1 ? "was" : "were"} not added.`);
    return { collections, warnings };
  } finally {
    database.close();
  }
}
