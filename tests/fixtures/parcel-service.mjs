// A FeatureServer-shaped parcel layer, generated when it is used: 75,000 parcels by
// default, some with holes and some in two parts. Node tests call it as `fetch`; run
// `node tests/fixtures/parcel-service.mjs [port]` to serve it, with a pole layer, to a browser.
const WEST = -122.35, SOUTH = 37.7, CELL = 0.0004, COLUMNS = 300;

const square = (x, y, size, inset = 0) => [[x + inset, y + inset], [x + inset, y + size - inset], [x + size - inset, y + size - inset], [x + size - inset, y + inset], [x + inset, y + inset]];

/** Parcel `id` (from 1) as an Esri JSON feature. Every 7th has a hole; every 10th has a second part 20 parcels east. */
export function parcel(id) {
  const x = WEST + ((id - 1) % COLUMNS) * CELL;
  const y = SOUTH + Math.floor((id - 1) / COLUMNS) * CELL;
  const size = CELL * 0.95;
  const rings = [square(x, y, size)];
  if (id % 7 === 0) rings.push(square(x, y, size, size * 0.2).reverse());
  if (id % 10 === 0) rings.push(square(x + CELL * 20, y, size * 0.5));
  return { attributes: { OID: id, APN: `0${String(id).padStart(8, "0")}`, CITY: id % 2 ? "Oakland" : "Berkeley", VALUE: id * 10 }, geometry: { rings } };
}

/** 12 poles spread over the middle of the parcels, as GeoJSON features. */
export const poles = () => Array.from({ length: 12 }, (_, index) => ({ type: "Feature", id: index + 1, properties: { OID: index + 1, NAME: `Pole ${index + 1}` },
  geometry: { type: "Point", coordinates: [WEST + 0.04 + (index % 4) * 0.004, SOUTH + 0.03 + Math.floor(index / 4) * 0.004] } }));

export function boundsOfEsri({ x, y, rings = [], paths = [], points = [] }) {
  const positions = Number.isFinite(x) ? [[x, y]] : [...rings.flat(), ...paths.flat(), ...points];
  return [Math.min(...positions.map((p) => p[0])), Math.min(...positions.map((p) => p[1])), Math.max(...positions.map((p) => p[0])), Math.max(...positions.map((p) => p[1]))];
}

/**
 * `mutate(json, params)` may change any answer. `requests` lists each query's parameters.
 * Candidates are chosen by bounding box, so answers hold parcels that do not really touch.
 */
export function createParcelService({ count = 75000, features = null, pageCap = 200, metadata = {}, mutate = (json) => json, delay = null, ignoreGeometry = false } = {}) {
  let rows = null;
  const requests = [];
  const all = () => rows ||= (features || Array.from({ length: count }, (_, index) => parcel(index + 1))).map((feature) => ({ feature, box: feature.geometry ? boundsOfEsri(feature.geometry) : null }));
  const layer = { currentVersion: 11.3, id: 0, name: "Parcels", type: "Feature Layer", geometryType: "esriGeometryPolygon", objectIdField: "OID", displayField: "APN", capabilities: "Query", maxRecordCount: 2000,
    extent: { xmin: WEST, ymin: SOUTH, xmax: WEST + COLUMNS * CELL, ymax: SOUTH + 250 * CELL, spatialReference: { wkid: 4326 } },
    supportedQueryFormats: "JSON", advancedQueryCapabilities: { supportsPagination: true, supportsOrderBy: true, supportsStatistics: true }, editingInfo: { lastEditDate: 1000 }, drawingInfo: { renderer: { type: "simple", symbol: { type: "esriSFS", style: "esriSFSSolid", color: [120, 160, 200, 90], outline: { type: "esriSLS", style: "esriSLSSolid", color: [60, 80, 100, 255], width: 0.5 } } } },
    fields: [{ name: "OID", type: "esriFieldTypeOID", alias: "OID" }, { name: "APN", type: "esriFieldTypeString", alias: "APN", length: 20 }, { name: "CITY", type: "esriFieldTypeString", alias: "City", length: 40 }, { name: "VALUE", type: "esriFieldTypeInteger", alias: "Value" }], ...metadata };
  const matching = (params) => {
    const city = params.where?.match(/CITY = '(\w+)'/)?.[1];
    const shape = params.geometry && !ignoreGeometry ? JSON.parse(params.geometry) : null;
    return all().filter(({ feature, box }) => (!city || feature.attributes.CITY === city)
      && (!shape || (box && box[0] <= shape.xmax && box[2] >= shape.xmin && box[1] <= shape.ymax && box[3] >= shape.ymin)));
  };
  const answer = (pathname, params) => {
    if (!pathname.endsWith("/query")) return structuredClone(layer);
    if (params.outStatistics) return { features: [] };
    let found = matching(params);
    if (params.returnCountOnly === "true") return { count: found.length };
    if (params.returnIdsOnly === "true") return { objectIdFieldName: "OID", objectIds: found.map(({ feature }) => feature.attributes.OID) };
    if (params.objectIds) { const ids = new Set(params.objectIds.split(",")); found = found.filter(({ feature }) => ids.has(String(feature.attributes.OID))); }
    const start = Number(params.resultOffset || 0);
    const page = found.slice(start, start + Math.min(pageCap, Number(params.resultRecordCount) || pageCap));
    const fields = !params.outFields || params.outFields === "*" ? null : params.outFields.split(",");
    return { objectIdFieldName: "OID", geometryType: layer.geometryType, spatialReference: { wkid: 4326, latestWkid: 4326 }, fields: layer.fields, exceededTransferLimit: start + page.length < found.length,
      features: page.map(({ feature }) => ({ attributes: fields ? Object.fromEntries(fields.map((name) => [name, feature.attributes[name]])) : { ...feature.attributes }, ...(params.returnGeometry === "false" ? {} : { geometry: structuredClone(feature.geometry) }) })) };
  };
  const service = {
    requests, layer, get features() { return all().map(({ feature }) => feature); },
    respond(pathname, params) { requests.push({ pathname, ...params }); return mutate(answer(pathname, params), params); },
    /** Stands in for `fetch`. Requests for GeoJSON are the map's own preview, which `preview: "pending"` never answers. */
    fetch: (preview = "pending") => async (url, { body, signal } = {}) => {
      const target = new URL(url);
      const params = Object.fromEntries(body ? new URLSearchParams(body) : target.searchParams);
      signal?.throwIfAborted();
      if (params.f === "geojson" && preview === "pending") return new Promise((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason), { once: true }));
      if (delay) await delay(params, signal);
      signal?.throwIfAborted();
      return new Response(JSON.stringify(service.respond(target.pathname, params)));
    },
    /** The analysis's own page requests, without the map preview's. */
    get candidatePages() { return requests.filter((item) => item.pathname.endsWith("/query") && item.f === "json" && item.resultRecordCount && item.outFields === "*"); },
  };
  return service;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const { createServer } = await import("node:http");
  const { gzipSync } = await import("node:zlib");
  const port = Number(process.argv[2] || 8766);
  const latency = Number(process.argv[3] || 0);
  const service = createParcelService({});
  service.features;
  createServer(async (request, response) => {
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Private-Network": "true", "Content-Type": "application/json" };
    if (request.method === "OPTIONS") { response.writeHead(204, headers).end(); return; }
    const target = new URL(request.url, `http://localhost:${port}`);
    let body = "";
    for await (const chunk of request) body += chunk;
    if (target.pathname === "/requests") { response.writeHead(200, headers).end(JSON.stringify(service.requests)); return; }
    if (target.pathname === "/reset") { service.requests.length = 0; response.writeHead(200, headers).end("{}"); return; }
    if (target.pathname === "/poles.geojson") { response.writeHead(200, headers).end(JSON.stringify({ type: "FeatureCollection", features: poles() })); return; }
    if (!/\/FeatureServer\/0(\/query)?$/.test(target.pathname)) { response.writeHead(404, headers).end("{}"); return; }
    const params = { ...Object.fromEntries(target.searchParams), ...Object.fromEntries(new URLSearchParams(body)) };
    if (latency) await new Promise((resolve) => setTimeout(resolve, latency));
    // The SDK may ask for protocol buffers; this layer answers in JSON, which it says it supports.
    const json = params.f === "geojson" ? { error: { code: 400, message: "Output format not supported." } } : service.respond(target.pathname, params);
    response.writeHead(200, { ...headers, "Content-Encoding": "gzip" }).end(gzipSync(JSON.stringify(json)));
  }).listen(port, () => console.log(`Parcels at http://localhost:${port}/arcgis/rest/services/Parcels/FeatureServer/0`));
}
