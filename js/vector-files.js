// Reads GPX, FlatGeobuf, TopoJSON, GML and DXF files as GeoJSON in longitude and latitude. DuckDB's
// spatial extension (GDAL inside it) does the parsing, in a database of its own that closes afterwards,
// so a file never appears among the tables of the SQL workspace and its memory is given back.
import { plural, readWkb, tableProjection } from "./geopackage.js?v=0.114.1-vector-files";
import { DuckDBBrowserClient } from "./duckdb-client.js?v=0.104.0-memory";

const text = (bytes, length = 65536) => new TextDecoder().decode(bytes.subarray(0, length));
const literal = (value) => `'${String(value).replaceAll("'", "''")}'`;
const identifier = (value) => `"${String(value).replaceAll('"', '""')}"`;

/**
 * The formats: their GDAL driver, and a check of the content. GDAL picks a driver by what a file holds,
 * not by its name, and some drivers only point at other files, so a file must be what its name says.
 */
const FORMATS = {
  gpx: { label: "GPX", driver: "GPX", matches: (bytes) => /<(?:\w+:)?gpx[\s>]/i.test(text(bytes)) },
  fgb: { label: "FlatGeobuf", driver: "FlatGeobuf", matches: (bytes) => text(bytes, 3) === "fgb" },
  topojson: { label: "TopoJSON", driver: "TopoJSON", matches: () => true }, // readTopology checks it
  gml: { label: "GML", driver: "GML", options: ["DOWNLOAD_SCHEMA=NO"], matches: (bytes) => /^\s*</.test(text(bytes)) && /opengis\.net\/gml/.test(text(bytes)) },
  dxf: { label: "DXF", driver: "DXF", matches: (bytes) => /^\s*(?:999\r?\n.*\r?\n\s*)*0\s*\r?\n\s*SECTION/.test(text(bytes)) },
};
export const isVectorFileExtension = (extension) => Object.hasOwn(FORMATS, extension);

/** TopoJSON as GDAL expects it: the driver looks for the type at the start of the file. */
function readTopology(bytes) {
  let topology;
  try { topology = JSON.parse(text(bytes, bytes.length)); } catch { /* Refused below. */ }
  if (topology?.type !== "Topology" || !topology.objects) throw new Error("This file is not TopoJSON.");
  const { type, ...rest } = topology;
  return new TextEncoder().encode(JSON.stringify({ type, ...rest }));
}

/**
 * A FlatGeobuf file's coordinate system, read from its header and then hidden from GDAL (in this copy
 * only): DuckDB fails on about one national system in ten, the British and old Swiss ones among them.
 */
function takeFlatGeobufSystem(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // FlatBuffers: a table starts with the distance back to its list of field positions.
  const table = (at) => ({ at, slots: at - view.getInt32(at, true) });
  const slot = ({ slots }, index) => (4 + index * 2 < view.getUint16(slots, true) ? slots + 4 + index * 2 : 0);
  const field = (owner, index) => { const place = slot(owner, index); const offset = place && view.getUint16(place, true); return offset ? owner.at + offset : 0; };
  const follow = (at) => at + view.getUint32(at, true);
  const string = (owner, index) => { const at = field(owner, index); if (!at) return ""; const start = follow(at); return text(bytes.subarray(start + 4), view.getUint32(start, true)); };
  const header = table(follow(12));
  const at = field(header, 10);
  if (!at) return null;
  const crs = table(follow(at));
  const code = field(crs, 1) ? view.getInt32(field(crs, 1), true) : 0;
  const system = { id: 1, organization: string(crs, 0) || "EPSG", code: code || null, definition: string(crs, 4) };
  view.setUint16(slot(header, 10), 0, true);
  return system.code || system.definition ? system : null;
}

/** The layers and coordinate system of a GML file that DuckDB can read but not describe, from its text. */
function describeGml(bytes) {
  const source = text(bytes, bytes.length);
  const code = source.match(/srsName\s*=\s*["'][^"']*?(\d{4,6})["']/)?.[1];
  const names = new Set([...source.matchAll(/<(?!gml:)(?:[\w.-]+:)?([\w.-]+)\s[^>]*?(?:gml:id|fid)\s*=/g)].map((match) => match[1]));
  return [...names].map((name) => ({ name, guessed: true, geometry_fields: [{ crs: code ? { auth_name: "EPSG", auth_code: code, wkt: "" } : null }] }));
}

/**
 * Opens a file in DuckDB: { layers(), table(layer, { only }), close() }. `table` gives
 * { columns: [{ name, type }], rows }, each row an array in column order, with shapes as WKB bytes;
 * `only` names the columns wanted.
 */
export async function openWithDuckdb(bytes, extension, { client = new DuckDBBrowserClient() } = {}) {
  const { driver, options = [] } = FORMATS[extension];
  const file = `gismap-${crypto.randomUUID()}.${extension}`;
  const size = bytes.length; // DuckDB takes the bytes over, and leaves the array empty
  const query = (sql) => client.connection.query(sql);
  try {
    await client.checkSpatial();
    await client.db.registerFileBuffer(file, bytes);
  } catch (cause) {
    await client.close();
    throw new Error("The reader for this file could not be started. Check your connection and try again.", { cause });
  }
  return {
    async layers() {
      const [row] = (await query(`SELECT layers::JSON::VARCHAR AS layers FROM st_read_meta(${literal(file)})`)).toArray();
      return row ? JSON.parse(row.layers) : null;
    },
    async table(layer, { only = null } = {}) {
      const settings = `layer=${literal(layer)}, keep_wkb=true, allowed_drivers=[${literal(driver)}]${options.length ? `, open_options=[${options.map(literal).join(", ")}]` : ""}`;
      let source = `st_read(${literal(file)}, ${settings})`;
      const described = (await query(`DESCRIBE SELECT * FROM ${source}`)).toArray().map((row) => ({ name: row.column_name, type: row.column_type }));
      if (extension === "fgb") {
        // One record without a shape scrambles the others read with it. Such records show up as shapes of
        // an impossible length, and reading one record at a time, which is slower, keeps the rest intact.
        const shape = described.find(({ type }) => type === "WKB_BLOB");
        const [{ total }] = shape ? (await query(`SELECT count(*)::INTEGER AS total FROM ${source} WHERE octet_length(${identifier(shape.name)}::BLOB) NOT BETWEEN 5 AND ${size}`)).toArray() : [{ total: 0 }];
        if (total) source = `st_read(${literal(file)}, ${settings}, max_batch_size=1)`;
      }
      const columns = described.filter(({ name, type }) => type !== "BLOB" && (!only || only.includes(name)));
      const selected = columns.map(({ name, type }, index) => {
        const column = identifier(name);
        const value = type === "WKB_BLOB" ? `${column}::BLOB`
          : /^TIMESTAMP/.test(type) ? `strftime(${column}::TIMESTAMP, '%Y-%m-%dT%H:%M:%S')`
            : /\[\]$/.test(type) ? `array_to_string(${column}, ', ')`
              : /^(?:DATE|TIME|STRUCT|MAP)/.test(type) ? `${column}::VARCHAR`
                : column;
        return `${value} AS c${index}`;
      });
      const result = await query(`SELECT ${selected.join(", ")} FROM ${source}`);
      return {
        columns,
        rows: (function* () {
          for (const batch of result.batches) {
            const vectors = columns.map((_, index) => batch.getChildAt(index));
            for (let row = 0; row < batch.numRows; row++) yield vectors.map((vector) => vector.get(row));
          }
        }()),
      };
    },
    async close() {
      // After a crash inside DuckDB its own closing may never answer, so the worker is ended regardless.
      const { worker } = client;
      await Promise.race([client.close().catch(() => {}), new Promise((resolve) => { setTimeout(resolve, 1500); })]);
      worker?.terminate();
    },
  };
}

/** A person's answer about a file's coordinates ("EPSG:26910", "26910" or WKT) as a coordinate system. */
function namedSystem(value) {
  const answer = String(value ?? "").trim();
  if (!answer) return null;
  const code = answer.match(/^(?:EPSG:\s*)?(\d{4,6})$/i)?.[1];
  if (!code && !/^(?:PROJ|GEOG|GEOD|COMP|BOUND)\w*\[/i.test(answer)) throw new Error(`“${answer.slice(0, 40)}” is not a coordinate system. Enter its EPSG code, such as EPSG:26910.`);
  return { id: 1, organization: code ? "EPSG" : null, code, definition: code ? null : answer };
}

const FAMILIES = { Point: "points", LineString: "lines", MultiLineString: "lines", Polygon: "areas", MultiPolygon: "areas" };
/** A shape as pieces both map engines can draw: ArcGIS shows neither collections nor multipoints in 3D. */
function simpleParts(geometry) {
  if (geometry?.type === "GeometryCollection") return geometry.geometries.flatMap(simpleParts);
  if (geometry?.type === "MultiPoint") return geometry.coordinates.filter(Boolean).map((coordinates) => ({ type: "Point", coordinates }));
  return geometry ? [geometry] : [];
}

/** One set of features for each kind of shape, as a map layer holds only one: [["points", features], …]. */
function splitByShape(features) {
  const groups = new Map();
  const shapeless = [];
  for (const feature of features) {
    const parts = simpleParts(feature.geometry);
    if (!parts.length) shapeless.push(feature);
    for (const geometry of parts) {
      const family = FAMILIES[geometry.type];
      if (!groups.has(family)) groups.set(family, []);
      groups.get(family).push(parts.length === 1 && geometry === feature.geometry ? feature : { ...feature, properties: { ...feature.properties }, geometry });
    }
  }
  // Records without a shape keep their place in the table, in the first layer.
  const split = ["points", "lines", "areas"].filter((family) => groups.has(family)).map((family) => [family, groups.get(family)]);
  if (split.length) split[0][1].push(...shapeless);
  return split;
}

/** GDAL gives GPX routes and tracks without heights, so they are filled in from the table of their points. */
async function addGpxHeights(reader, layer, features) {
  const [table, parent] = { routes: ["route_points", "route_fid"], tracks: ["track_points", "track_fid"] }[layer] || [];
  if (!table) return;
  const heights = new Map();
  for (const [fid, height] of (await reader.table(table, { only: [parent, "ele"] })).rows) {
    if (!heights.has(fid)) heights.set(fid, []);
    heights.get(fid).push(height);
  }
  features.forEach((feature, index) => {
    const found = heights.get(index);
    const positions = feature.geometry?.type === "MultiLineString" ? feature.geometry.coordinates.flat() : feature.geometry?.coordinates;
    if (!found || found.length !== positions?.length || found.some((height) => !Number.isFinite(height))) return;
    positions.forEach((position, at) => { position[2] = found[at]; });
  });
}

/**
 * The layers of a file: { collections: [{ key, data }], warnings }. `key` is null for a file with one
 * layer; give a key as `only` to read just that one. `crs` is the coordinate system a person named for
 * a file that has none. Without it such a file is refused with a message that asks which one it uses.
 */
export async function readVectorFile(buffer, extension, { only = null, crs = null, open = openWithDuckdb, ...lookup } = {}) {
  const format = FORMATS[extension];
  let bytes = new Uint8Array(buffer);
  if (extension === "dxf" && /^AutoCAD Binary DXF/.test(text(bytes, 32))) throw new Error("This is a binary DXF. Save it as an ASCII (text) DXF, then open it again.");
  if (!format.matches(bytes)) throw new Error(`This file is not ${format.label}.`);
  if (extension === "topojson") bytes = readTopology(bytes);
  const named = namedSystem(crs);
  const system = extension === "fgb" ? takeFlatGeobufSystem(bytes) : null;
  const reader = await open(extension === "gml" ? bytes.slice() : bytes, extension); // describeGml may still need them
  try {
    let all = await reader.layers().catch(() => null);
    if (!all?.length && extension === "gml") all = describeGml(bytes);
    if (!all?.length) throw new Error(`This ${format.label} file could not be read. It may be damaged or incomplete.`);
    // Every point of a track is also listed on its own; the lines are what belongs on a map.
    const layers = all.filter((layer) => layer.geometry_fields.length && !(extension === "gpx" && /_points$/.test(layer.name)));
    const collections = [];
    const warnings = [];
    for (const layer of layers) {
      const { name } = layer;
      if (only != null && layers.length > 1 && only !== name && !only.startsWith(`${name} (`)) continue;
      const declared = layer.geometry_fields[0].crs;
      const own = system || declared && { id: 1, organization: declared.auth_name, code: declared.auth_code, definition: declared.wkt };
      const degrees = !own && !named && extension === "topojson"; // TopoJSON is longitude and latitude, by its specification
      if (!own && !named && !degrees) throw new Error("This file does not say which coordinate system it uses.");
      let table;
      try { table = await reader.table(name); } catch (error) { if (layer.guessed) continue; throw error; }
      const { columns, rows } = table;
      let outside = false;
      const asDegrees = (x, y) => { outside ||= Math.abs(x) > 360 || Math.abs(y) > 90.001; return [x, y]; };
      let projection;
      try { projection = degrees ? { forward: asDegrees, note: null } : await tableProjection(own || named, lookup); } catch (error) { warnings.push(`“${name}” ${error.message}.`); continue; }
      const shape = columns.findIndex((column) => column.type === "WKB_BLOB");
      const paper = extension === "dxf" ? columns.findIndex((column) => column.name === "PaperSpace") : -1;
      const time = extension === "gpx" ? columns.findIndex((column) => column.name === "time") : -1;
      // GDAL lists each feature's bounding box as if it were data.
      const skip = new Set(columns.flatMap((column, index) => (index === shape || index === paper || (extension === "gml" && /^(?:lower|upper)Corner$/.test(column.name)) ? [index] : [])));
      const used = new Set();
      const features = [];
      let unread = 0;
      let layouts = 0;
      for (const row of rows) {
        if (paper >= 0 && row[paper]) { layouts += 1; continue; }
        const properties = {};
        let geometry = null;
        row.forEach((value, index) => {
          if (skip.has(index)) return;
          properties[columns[index].name] = index === time && value ? `${value}Z` : value; // GPX times are UTC
          if (value != null && value !== "") used.add(columns[index].name);
        });
        const wkb = row[shape];
        if (wkb?.length) {
          try { geometry = readWkb(new DataView(wkb.buffer, wkb.byteOffset, wkb.byteLength), 0, projection.forward); } catch { unread += 1; }
        }
        features.push({ type: "Feature", geometry, properties });
      }
      if (extension === "gpx" && !features.length) continue; // GDAL lists all three kinds, used or not
      // These formats have a fixed set of columns, most of them empty in most files.
      if (extension === "gpx" || extension === "dxf") for (const { properties } of features) for (const column of Object.keys(properties)) if (!used.has(column)) delete properties[column];
      if (extension === "gpx") await addGpxHeights(reader, name, features);
      const parts = splitByShape(features);
      if (outside) throw new Error("This file is not in longitude and latitude, and does not say which coordinate system it uses.");
      if (layouts) warnings.push(`${plural(layouts, "shape")} on paper layouts ${layouts === 1 ? "was" : "were"} left out.`);
      if (unread) warnings.push(`${plural(unread, "shape")} in “${name}” could not be read, such as true curves.`);
      if (features.some(({ geometry }) => geometry?.type === "MultiPoint" && geometry.coordinates.length > 1)) warnings.push(`Groups of points in “${name}” were split into single points, each with the group’s values.`);
      if (!parts.length && unread) continue;
      if (!parts.length) { warnings.push(`“${name}” has no shapes to show.`); continue; }
      if (projection.note) warnings.push(`“${name}” ${projection.note}.`);
      const several = layers.length > 1;
      for (const [family, list] of parts) {
        const key = parts.length > 1 ? (several ? `${name} (${family})` : family) : several ? name : null;
        if (only == null || only === key) collections.push({ key, data: { type: "FeatureCollection", features: list } });
      }
    }
    if (!collections.length && !warnings.length && all[0].guessed && only == null) {
      const code = all[0].geometry_fields[0].crs?.auth_code;
      throw new Error(`This GML file could not be read${code ? `. Its coordinate system (EPSG:${code}) may be too new for the reader: export it again in WGS 84 (EPSG:4326)` : ""}.`);
    }
    if (!collections.length) throw new Error(warnings.join(" ") || (only != null ? `The layer “${only}” was not found in this file.` : `This ${format.label} file has no shapes to show.`));
    return { collections, warnings };
  } finally {
    await reader.close();
  }
}
