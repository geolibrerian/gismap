/**
 * Writes a zipped Shapefile a batch of GeoJSON features at a time, with no library or DOM.
 * Shapes are encoded as they arrive and their coordinates released; only the attributes are
 * kept, because a .dbf needs the width of every column before its first record.
 *
 * A Shapefile holds one kind of shape, so mixed input becomes points, multipoints, lines and
 * polygons, each only when it has records. The format is described in the ESRI Shapefile
 * Technical Description (1998); all of it is 2D here.
 */
const SHAPES = {
  Point: { file: "points", code: 1 }, MultiPoint: { file: "multipoints", code: 8 },
  LineString: { file: "lines", code: 3 }, MultiLineString: { file: "lines", code: 3 },
  Polygon: { file: "polygons", code: 5 }, MultiPolygon: { file: "polygons", code: 5 },
};
const WGS84 = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]]';
const HEADER = 100;
/** The most a .dbf can hold: bytes of text, digits of a number, columns, and bytes in a record. */
const TEXT_BYTES = 254;
const NUMBER_DIGITS = 18;
const MAX_COLUMNS = 2046;
const MAX_RECORD = 65535;

const encoder = new TextEncoder();
const byteLength = (text) => (text.length >= TEXT_BYTES ? TEXT_BYTES
  : /^[\x00-\x7f]*$/.test(text) ? text.length : Math.min(TEXT_BYTES, encoder.encode(text).length));
const isEmpty = (value) => value == null || (typeof value === "number" && !Number.isFinite(value));
const asText = (value) => (typeof value === "object" ? JSON.stringify(value) : String(value));

function decimalsOf(value) {
  if (Number.isInteger(value)) return 0;
  const [digits, exponent = 0] = String(value).split("e");
  return Math.max(0, (digits.split(".")[1]?.length || 0) - Number(exponent));
}

/** Twice the signed area: positive is counter-clockwise. Measured from the first point, to keep small rings exact. */
function windingOf(ring) {
  const [originX, originY] = ring[0];
  let area = 0;
  for (let index = 1; index < ring.length; index += 1) {
    area += (ring[index - 1][0] - originX) * (ring[index][1] - originY) - (ring[index][0] - originX) * (ring[index - 1][1] - originY);
  }
  return area;
}

/** The parts of a shape as [points, reversed]: a Shapefile wants outer rings clockwise and holes counter-clockwise. */
function partsOf({ type, coordinates }) {
  if (type === "Point") return coordinates?.length >= 2 ? [[[coordinates], false]] : [];
  if (type === "MultiPoint") return coordinates.length ? [[coordinates, false]] : [];
  if (type === "LineString" || type === "MultiLineString") {
    return (type === "LineString" ? [coordinates] : coordinates).filter((line) => line.length > 1).map((line) => [line, false]);
  }
  const parts = [];
  for (const rings of type === "Polygon" ? [coordinates] : coordinates) {
    rings.forEach((ring, index) => {
      if (ring.length > 3) parts.push([ring, index === 0 ? windingOf(ring) > 0 : windingOf(ring) < 0]);
    });
  }
  return parts;
}

class Dataset {
  constructor({ file, code }) {
    this.file = file; this.code = code;
    this.chunks = []; this.lengths = []; this.rows = [];
    this.columns = new Map();
    this.shapeBytes = 0;
    this.box = [Infinity, Infinity, -Infinity, -Infinity];
  }

  /** Bytes after the 8-byte record header. */
  #contentBytes(parts) {
    if (!parts.length) return 4;
    if (this.code === 1) return 20;
    const points = parts.reduce((sum, [part]) => sum + part.length, 0);
    return (this.code === 8 ? 40 : 44 + parts.length * 4) + points * 16;
  }

  add(records) {
    const sizes = records.map(({ parts }) => this.#contentBytes(parts));
    const view = new DataView(new ArrayBuffer(sizes.reduce((sum, size) => sum + size + 8, 0)));
    let start = 0;
    records.forEach(({ parts, properties }, index) => {
      this.lengths.push(sizes[index]);
      view.setInt32(start, this.lengths.length);
      view.setInt32(start + 4, sizes[index] / 2);
      if (parts.length) this.#writeShape(view, start + 8, parts);
      start += sizes[index] + 8;
      this.#measure(properties);
      this.rows.push(properties);
    });
    this.chunks.push(new Uint8Array(view.buffer));
    this.shapeBytes += start;
  }

  #writeShape(view, start, parts) {
    view.setInt32(start, this.code, true);
    let at = start + 4;
    if (this.code !== 1) {
      at = start + 36;
      if (this.code !== 8) { view.setInt32(at, parts.length, true); at += 4; }
      view.setInt32(at, parts.reduce((sum, [part]) => sum + part.length, 0), true); at += 4;
      if (this.code !== 8) {
        let first = 0;
        for (const [part] of parts) { view.setInt32(at, first, true); at += 4; first += part.length; }
      }
    }
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    for (const [part, reversed] of parts) {
      for (let index = 0; index < part.length; index += 1) {
        const point = part[reversed ? part.length - 1 - index : index];
        const x = point[0], y = point[1];
        if (x < west) west = x;
        if (x > east) east = x;
        if (y < south) south = y;
        if (y > north) north = y;
        view.setFloat64(at, x, true); view.setFloat64(at + 8, y, true); at += 16;
      }
    }
    if (this.code !== 1) [west, south, east, north].forEach((value, index) => view.setFloat64(start + 4 + index * 8, value, true));
    const box = this.box;
    this.box = [Math.min(box[0], west), Math.min(box[1], south), Math.max(box[2], east), Math.max(box[3], north)];
  }

  #measure(properties) {
    for (const name in properties) {
      let column = this.columns.get(name);
      if (!column) this.columns.set(name, column = { name, kind: null, digits: 1, decimals: 0, text: 1 });
      const value = properties[name];
      if (isEmpty(value)) continue;
      let kind = typeof value === "number" ? "N" : typeof value === "boolean" ? "L" : "C";
      if (kind === "N") {
        const digits = value.toFixed(0).length;
        if (digits > NUMBER_DIGITS) kind = "C"; // Too long for a number column: kept whole as text.
        column.digits = Math.max(column.digits, digits);
        column.decimals = Math.max(column.decimals, decimalsOf(value));
      }
      column.text = Math.max(column.text, byteLength(asText(value)));
      column.kind = column.kind && column.kind !== kind ? "C" : kind;
    }
  }

  /** Columns as they are written; a table needs at least one. */
  #layout() {
    const columns = this.columns.size ? [...this.columns.values()] : [{ name: "ID", kind: "N", digits: 10, decimals: 0, numbered: true }];
    return columns.map((column) => {
      if (column.kind === "L") return { ...column, width: 1, decimals: 0 };
      if (column.kind !== "N") return { ...column, kind: "C", width: column.text, decimals: 0 };
      const decimals = Math.max(0, Math.min(column.decimals, NUMBER_DIGITS - 1 - column.digits));
      return { ...column, decimals, width: column.digits + (decimals ? decimals + 1 : 0) };
    });
  }

  #tableSize(columns) {
    const record = columns.reduce((sum, column) => sum + column.width, 1);
    const header = 33 + columns.length * 32;
    return { record, header, total: header + record * this.rows.length + 1 };
  }

  get bytes() {
    return HEADER * 2 + this.shapeBytes + this.lengths.length * 8 + this.#tableSize(this.#layout()).total;
  }

  #header(bytes) {
    const view = new DataView(new ArrayBuffer(HEADER));
    view.setInt32(0, 9994);
    view.setInt32(24, bytes / 2);
    view.setInt32(28, 1000, true);
    view.setInt32(32, this.code, true);
    this.box.forEach((value, index) => view.setFloat64(36 + index * 8, Number.isFinite(value) ? value : 0, true));
    return new Uint8Array(view.buffer);
  }

  #index() {
    const view = new DataView(new ArrayBuffer(this.lengths.length * 8));
    let offset = HEADER;
    this.lengths.forEach((length, index) => {
      view.setInt32(index * 8, offset / 2);
      view.setInt32(index * 8 + 4, length / 2);
      offset += length + 8;
    });
    return new Uint8Array(view.buffer);
  }

  #table() {
    const columns = this.#layout();
    const { record, header, total } = this.#tableSize(columns);
    if (columns.length > MAX_COLUMNS || record > MAX_RECORD) throw new Error("This layer has more fields than a Shapefile can hold. Choose GeoJSON.");
    const bytes = new Uint8Array(total).fill(32);
    const view = new DataView(bytes.buffer);
    const now = new Date();
    bytes.fill(0, 0, header);
    bytes.set([3, now.getFullYear() - 1900, now.getMonth() + 1, now.getDate()]);
    view.setUint32(4, this.rows.length, true);
    view.setUint16(8, header, true);
    view.setUint16(10, record, true);
    const names = new Set();
    columns.forEach((column, index) => {
      const at = 32 + index * 32;
      encoder.encodeInto(fieldName(column.name, names), bytes.subarray(at, at + 10));
      bytes[at + 11] = column.kind.charCodeAt(0);
      bytes[at + 16] = column.width;
      bytes[at + 17] = column.decimals;
    });
    bytes[header - 1] = 13;
    let at = header;
    this.rows.forEach((row, number) => {
      at += 1; // A space: the record is not deleted.
      for (const { name, kind, width, decimals, numbered } of columns) {
        const value = numbered ? number + 1 : row?.[name];
        if (kind === "L") bytes[at] = isEmpty(value) ? 63 : value ? 84 : 70;
        else if (!isEmpty(value)) {
          const text = kind === "N" ? value.toFixed(decimals).padStart(width) : asText(value);
          encoder.encodeInto(text, bytes.subarray(at, at + width)); // Never splits a character.
        }
        at += width;
      }
    });
    bytes[at] = 26;
    return bytes;
  }

  files() {
    const files = [
      [`${this.file}.shp`, [this.#header(HEADER + this.shapeBytes), ...this.chunks]],
      [`${this.file}.shx`, [this.#header(HEADER + this.lengths.length * 8), this.#index()]],
      [`${this.file}.dbf`, [this.#table()]],
      [`${this.file}.prj`, [encoder.encode(WGS84)]],
      [`${this.file}.cpg`, [encoder.encode("UTF-8")]],
    ];
    this.chunks = this.rows = null;
    return files;
  }
}

/** A column name in the ten bytes a .dbf has, numbered when two names shorten to the same one. */
function fieldName(name, taken) {
  const shorten = (bytes) => {
    const buffer = new Uint8Array(bytes);
    return new TextDecoder().decode(buffer.subarray(0, encoder.encodeInto(name, buffer).written));
  };
  let short = shorten(10) || "FIELD";
  for (let number = 1; taken.has(short.toLowerCase()); number += 1) short = `${shorten(9 - String(number).length)}_${number}`;
  taken.add(short.toLowerCase());
  return short;
}

let crcTable;
function crc32(crc, bytes) {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    return value;
  });
  for (let index = 0; index < bytes.length; index += 1) crc = crcTable[(crc ^ bytes[index]) & 255] ^ (crc >>> 8);
  return crc;
}

/** An uncompressed ZIP. Each chunk becomes a Blob in turn, so it is not held twice. */
function storedZip(files) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const body = [], directory = [];
  let offset = 0, directoryBytes = 0;
  for (const [name, chunks] of files) {
    const path = encoder.encode(name);
    let crc = -1, size = 0;
    const data = [];
    while (chunks.length) {
      const chunk = chunks.shift();
      crc = crc32(crc, chunk); size += chunk.length;
      data.push(new Blob([chunk]));
    }
    // The fields a local header and a directory entry share, from "version needed" on.
    const shared = new DataView(new ArrayBuffer(26));
    shared.setUint16(0, 20, true);
    shared.setUint16(6, time, true); shared.setUint16(8, date, true);
    shared.setUint32(10, ~crc >>> 0, true);
    shared.setUint32(14, size, true); shared.setUint32(18, size, true);
    shared.setUint16(22, path.length, true);
    body.push(Uint8Array.of(80, 75, 3, 4), shared, path, ...data);
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, offset, true);
    directory.push(Uint8Array.of(80, 75, 1, 2, 20, 0), shared, tail, path);
    directoryBytes += 46 + path.length;
    offset += 30 + path.length + size;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x504b0506);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, directoryBytes, true); end.setUint32(16, offset, true);
  return new Blob([...body, ...directory, end], { type: "application/zip" });
}

export class ShapefileWriter {
  constructor({ maxBytes, maxFeatures, name = "layer" }) {
    this.maxBytes = maxBytes; this.maxFeatures = maxFeatures; this.name = name;
    this.datasets = new Map();
    this.withoutShape = [];
    this.count = 0;
  }

  write(features) {
    if (this.count + features.length > this.maxFeatures) throw this.#tooLarge();
    const batches = new Map();
    for (const { geometry, properties } of features) {
      const shape = geometry && SHAPES[geometry.type];
      if (geometry && !shape) throw new Error(`A Shapefile cannot hold ${geometry.type || "unknown"} shapes. Choose GeoJSON.`);
      const record = { parts: shape ? partsOf(geometry) : [], properties: properties ?? {} };
      if (!record.parts.length) this.withoutShape.push(record);
      else if (batches.has(shape.file)) batches.get(shape.file).records.push(record);
      else batches.set(shape.file, { shape, records: [record] });
    }
    for (const [file, { shape, records }] of batches) {
      if (!this.datasets.has(file)) this.datasets.set(file, new Dataset(shape));
      this.datasets.get(file).add(records);
    }
    this.count += features.length;
    if (this.bytes > this.maxBytes) throw this.#tooLarge();
  }

  /** The size of the files so far, before the ZIP adds its few names. */
  get bytes() { return [...this.datasets.values()].reduce((sum, dataset) => sum + dataset.bytes, 0); }

  #tooLarge() {
    return new Error(`A Shapefile export is limited to ${this.maxFeatures.toLocaleString("en-US")} features and ${Math.round(this.maxBytes / 1024 / 1024)} MB. Narrow the filter, or choose GeoJSON.`);
  }

  finish() {
    const datasets = [...this.datasets.values()];
    if (!datasets.length) throw new Error("There are no shapes to put in a Shapefile. Choose GeoJSON.");
    // Records without a shape are allowed in any Shapefile; they go last, so none is lost.
    if (this.withoutShape.length) datasets[0].add(this.withoutShape);
    this.datasets = this.withoutShape = null;
    return storedZip(datasets.flatMap((dataset) => dataset.files().map(([file, chunks]) => [`${this.name}/${file}`, chunks])));
  }
}
