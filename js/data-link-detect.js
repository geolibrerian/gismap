// "Add data from a link": work out what a pasted URL is before loading it.
//
// Stage 1 reads the link itself (host, path, query, tile templates, file
// extension) with no network. Stage 2 asks the server: an ArcGIS address to
// describe itself with ?f=json, a possible STAC API for its landing page. Later
// stages (reading a file's first bytes) can slot in as more probes. The result
// names the best guess, the evidence for it and the alternatives, so the dialog
// can explain itself and the person can override it. Everything here is pure
// except the injected fetch.

import { t } from "./i18n/index.js?v=0.130.0-assistant-reports";

import { describeStacJson, parseStacLink } from "./stac-client.js?v=0.116.0-autosave";

export const LINK_TYPES = Object.freeze({
  "arcgis-service": { get label() { return t("data:type.arcgis", { defaultValue: "ArcGIS service" }); }, get action() { return t("data:action.layer", { defaultValue: "Add layer" }); }, loader: "service", serviceType: "arcgis-auto", refresh: true },
  "arcgis-directory": { get label() { return t("data:type.directory", { defaultValue: "ArcGIS services directory" }); }, get action() { return t("data:action.services", { defaultValue: "Browse services" }); }, loader: "arcgis-directory" },
  wms: { get label() { return t("data:type.wms", { defaultValue: "WMS service" }); }, get action() { return t("data:action.layer", { defaultValue: "Add layer" }); }, loader: "service", serviceType: "wms", refresh: true },
  wfs: { get label() { return t("data:type.wfs", { defaultValue: "WFS service" }); }, get action() { return t("data:action.layer", { defaultValue: "Add layer" }); }, loader: "service", serviceType: "wfs", refresh: true, wfsName: true },
  "ogc-api": { label: "OGC API Features", get action() { return t("data:action.collections", { defaultValue: "Browse collections" }); }, loader: "ogc-api" },
  stac: { label: "STAC API", get action() { return t("data:action.scenes", { defaultValue: "Search scenes" }); }, loader: "stac" },
  "stac-files": { get label() { return t("data:type.stacFiles", { defaultValue: "STAC catalog (files)" }); }, action: null, loader: null, get unsupported() { return t("data:unsupported.stacFiles", { defaultValue: "This STAC catalog is stored as files and has no search, so GISMap can't list its scenes. Paste a STAC API address, or the link of one item." }); } },
  geojson: { label: "GeoJSON", get action() { return t("data:action.layer", { defaultValue: "Add layer" }); }, loader: "service", serviceType: "geojson", refresh: true },
  geoparquet: { label: "GeoParquet", get action() { return t("data:action.layer", { defaultValue: "Add layer" }); }, loader: "geoparquet" },
  "vector-tiles": { get label() { return t("data:type.vectorTiles", { defaultValue: "Vector tiles (XYZ or TileJSON)" }); }, get action() { return t("data:action.layer", { defaultValue: "Add layer" }); }, loader: "service", serviceType: "vector-tiles", sourceLayer: true },
  pointcloud: { get label() { return t("data:type.pointcloud", { defaultValue: "Point cloud (COPC, EPT, LAZ, LAS)" }); }, get action() { return t("data:action.layer", { defaultValue: "Add layer" }); }, loader: "service", serviceType: "pointcloud" },
  model: { get label() { return t("data:type.model", { defaultValue: "3D model (glTF, OBJ, PLY)" }); }, action: null, loader: null, get unsupported() { return t("data:unsupported.model", { defaultValue: "A 3D model needs a place to stand. Download it and drop it on the map, or add it with a map description that gives its anchor." }); } },
  splat: { get label() { return t("data:type.splat", { defaultValue: "Photographic capture (SPZ, SOG, PLY, SPLAT)" }); }, get action() { return t("data:action.middle", { defaultValue: "Add to the middle of the map" }); }, loader: "service", serviceType: "splat" },
  pmtiles: { get label() { return t("data:type.pmtiles", { defaultValue: "PMTiles archive" }); }, get action() { return t("data:action.inspect", { defaultValue: "Inspect archive" }); }, loader: "pmtiles" },
  "google-sheet": { label: "Google Sheet", get action() { return t("data:action.points", { defaultValue: "Add points" }); }, loader: "csv" },
  csv: { get label() { return t("data:type.csv", { defaultValue: "CSV table" }); }, get action() { return t("data:action.points", { defaultValue: "Add points" }); }, loader: "csv" },
  "raster-tiles": { get label() { return t("data:type.rasterTiles", { defaultValue: "Raster tiles (XYZ)" }); }, action: null, loader: null, get unsupported() { return t("data:unsupported.raster", { defaultValue: "GISMap can't add raster XYZ tiles as a layer yet." }); } },
});

const query = (url) => new URLSearchParams([...url.searchParams].map(([key, value]) => [key.toLowerCase(), value]));
const path = (url) => decodeURIComponent(url.pathname);
const hasTemplate = (text) => /\{z\}/i.test(text) && /\{x\}/i.test(text) && /\{y\}/i.test(text);

/**
 * Tidy a pasted link: trim it, add https:// when the scheme is missing, and
 * rewrite storage links browsers cannot fetch (s3://, GitHub "blob" pages,
 * source.coop file pages) to their direct addresses. Returns { url, notes } or { error }.
 */
export function normalizeLink(raw) {
  let text = String(raw ?? "").trim();
  if (!text) return { error: "" };
  const notes = [];
  const s3 = text.match(/^s3:\/\/([^/]+)\/(.+)$/i);
  if (s3) { text = `https://${s3[1]}.s3.amazonaws.com/${s3[2]}`; notes.push(t("data:note.s3", { defaultValue: "Rewrote the s3:// link to its public HTTPS address." })); }
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(text) && /^[\w-]+(\.[\w-]+)+(:\d+)?(\/|$)/.test(text)) text = `https://${text}`;
  let url;
  try { url = new URL(text); } catch { return { error: t("data:error.notLink", { defaultValue: "That is not a full link. Paste an address that starts with https://." }) }; }
  if (!/^https?:$/.test(url.protocol)) return { error: t("data:error.protocol", { defaultValue: "Only http and https links can be added." }) };
  if (url.hostname === "github.com" && /^\/[^/]+\/[^/]+\/blob\//.test(url.pathname)) {
    url = new URL(`https://raw.githubusercontent.com${url.pathname.replace("/blob/", "/")}`);
    notes.push(t("data:note.github", { defaultValue: "Rewrote the GitHub page link to the raw file." }));
  }
  if (url.hostname === "source.coop" && /\.(geo)?parquet$/i.test(url.pathname)) {
    url.hostname = "data.source.coop";
    notes.push(t("data:note.source", { defaultValue: "Rewrote the Source Cooperative page link to its data address." }));
  }
  // URL serialisation escapes tile template braces; tile loaders need them literal.
  const href = url.href.replace(/%7B(z|x|y)%7D/gi, (_, token) => `{${token.toLowerCase()}}`);
  return { url: href, notes };
}

/**
 * Stage 1: candidate types from the link alone, best first, each with a
 * score from 0 to 1 and the reason in plain words. No network.
 */
export function classifyLink(raw) {
  const normalized = normalizeLink(raw);
  if (normalized.error !== undefined) return { ...normalized, candidates: [] };
  const url = new URL(normalized.url);
  const href = normalized.url;
  const p = path(url);
  const q = query(url);
  const service = (q.get("service") || "").toLowerCase();
  const candidates = [];
  const add = (type, score, reason) => candidates.push({ type, score, reason });

  if (url.hostname === "docs.google.com" && /^\/spreadsheets\/d\//.test(url.pathname)) add("google-sheet", 0.97, t("data:why.sheet", { defaultValue: "A Google Sheets link; GISMap reads its CSV export." }));
  if (/\/rest\/services\/.+\/(FeatureServer|MapServer|ImageServer)(\/\d+)?\/?$/i.test(p)) add("arcgis-service", 0.95, t("data:why.service", { defaultValue: "The path ends in {{type}} under /rest/services.", type: p.match(/(FeatureServer|MapServer|ImageServer)/i)[1] }));
  else if (/\/rest\/services(\/[^/]+)?\/?$/i.test(p)) add("arcgis-directory", 0.85, t("data:why.directory", { defaultValue: "An ArcGIS /rest/services address with no service named." }));
  else if (/\/arcgis\//i.test(p) || /(^|\.)arcgis\.com$/i.test(url.hostname)) add("arcgis-service", 0.4, t("data:why.host", { defaultValue: "An ArcGIS host or path." }));
  if (service === "wms" || /\/wms\/?$/i.test(p)) add("wms", service === "wms" ? 0.95 : 0.7, service === "wms" ? t("data:why.wmsQuery", { defaultValue: "The query says SERVICE=WMS." }) : t("data:why.wmsPath", { defaultValue: "The path ends in /wms." }));
  if (service === "wfs" || /\/wfs\/?$/i.test(p) || (q.has("typenames") || q.has("typename"))) add("wfs", service === "wfs" ? 0.95 : 0.7, service === "wfs" ? t("data:why.wfsQuery", { defaultValue: "The query says SERVICE=WFS." }) : t("data:why.wfsPath", { defaultValue: "A /wfs path or a typeNames parameter." }));
  if (/\/collections(\/[^/]+(\/items)?)?\/?$/i.test(p)) add("ogc-api", 0.82, t("data:why.ogc", { defaultValue: "An OGC API /collections path." }));
  const stac = parseStacLink(href);
  const stacLike = /(^|\/)stac(-server|-api)?(\/|$)/i.test(p) || /^(stac|earth-search)[.-]/i.test(url.hostname);
  if (stac.kind === "item") add("geojson", 0.6, t("data:why.item", { defaultValue: "One item of a collection, which is GeoJSON." }));
  else if (stac.kind === "search" && (q.has("collections") || q.has("bbox") || stacLike)) add("stac", 0.88, t("data:why.stacSearch", { defaultValue: "A STAC /search address." }));
  else if (stacLike && !/\.[a-z]{2,8}$/i.test(p)) add("stac", 0.86, t("data:why.stac", { defaultValue: "The address names STAC, a catalog of imagery and other scenes." }));
  if (["items", "search"].includes(stac.kind) && candidates.some((candidate) => candidate.type === "stac")) add("geojson", 0.5, t("data:why.results", { defaultValue: "The link's own results, loaded as they are." }));
  if (/\.pmtiles$/i.test(p)) add("pmtiles", 0.95, t("data:why.pmtiles", { defaultValue: "The file ends in .pmtiles." }));
  if (/\/ept\.json$/i.test(p)) add("pointcloud", 0.95, t("data:why.ept", { defaultValue: "An Entwine point cloud (ept.json), streamed for the view." }));
  else if (/\.copc\.laz$/i.test(p)) add("pointcloud", 0.95, t("data:why.copc", { defaultValue: "A cloud-optimized point cloud (.copc.laz), streamed for the view." }));
  else if (/\.(laz|las|xyz|pts)$/i.test(p)) add("pointcloud", 0.92, t("data:why.lidar", { defaultValue: "A LiDAR point cloud file. It is read whole unless it turns out to be COPC." }));
  else if (/\.(spz|sog|splat|ksplat)$/i.test(p)) add("splat", 0.92, t("data:why.splat", { defaultValue: "A photographic capture (Gaussian splats). It starts in the middle of the map; place it under Style." }));
  else if (/\.(glb|gltf|obj|ply)$/i.test(p)) add("model", 0.9, t("data:why.model", { defaultValue: "A 3D model file." }));
  if (/\.ply$/i.test(p)) add("splat", 0.4, t("data:why.ply", { defaultValue: "A .ply file can also hold a photographic capture." }));
  if (hasTemplate(href) && /\.(pbf|mvt|mlt)(\?|$)/i.test(href)) add("vector-tiles", 0.93, t("data:why.mvt", { defaultValue: "A {z}/{x}/{y} template for .pbf or .mvt tiles." }));
  if (hasTemplate(href) && /\.(png|jpe?g|webp|avif)(\?|$)/i.test(href)) add("raster-tiles", 0.9, t("data:why.raster", { defaultValue: "A {z}/{x}/{y} template for image tiles." }));
  if (/tile\.?json$|\/tiles\.json$/i.test(p)) add("vector-tiles", 0.75, t("data:why.tilejson", { defaultValue: "A TileJSON address." }));
  if (/\.(geo)?parquet$/i.test(p)) add("geoparquet", 0.92, t("data:why.parquet", { defaultValue: "The file ends in .parquet." }));
  if (/\.geojson$/i.test(p) || (q.get("f") || "").toLowerCase() === "geojson" || (q.get("outputformat") || "").toLowerCase().includes("json") && service !== "wfs") add("geojson", 0.9, t("data:why.geojson", { defaultValue: "A .geojson file or a GeoJSON output format." }));
  if (/\.(csv|tsv)$/i.test(p) || (q.get("format") || q.get("tqx") || "").toLowerCase().includes("csv")) add("csv", 0.85, t("data:why.csv", { defaultValue: "A .csv or .tsv file." }));
  if (/\.json$/i.test(p) && !candidates.some((c) => c.type === "geojson" || c.type === "pointcloud")) {
    // .json alone is ambiguous: the server or the content has to settle it.
    add("geojson", 0.45, t("data:why.json", { defaultValue: "A .json file, often GeoJSON." }));
    add("vector-tiles", 0.25, t("data:why.jsonTiles", { defaultValue: "A .json file can be a TileJSON tile description." }));
  }
  // One candidate per type, keeping the strongest reason.
  const best = new Map();
  for (const candidate of candidates) if (!best.has(candidate.type) || best.get(candidate.type).score < candidate.score) best.set(candidate.type, candidate);
  return { url: normalized.url, notes: normalized.notes, candidates: [...best.values()].sort((a, b) => b.score - a.score) };
}

/**
 * Stage 2 for ArcGIS: what an ?f=json response says the address is.
 * Returns { type, summary, evidence, layers } or null when it is not ArcGIS.
 */
export function describeArcGisJson(json) {
  if (!json || typeof json !== "object" || json.error) return null;
  const version = json.currentVersion;
  const described = (kind) => (version ? t("data:server.describedVersion", { defaultValue: "The server described a {{kind}} (version {{version}}).", kind, version }) : t("data:server.described", { defaultValue: "The server described a {{kind}}.", kind }));
  if (Array.isArray(json.services) || Array.isArray(json.folders)) {
    const services = json.services?.length || 0, folders = json.folders?.length || 0;
    return { type: "arcgis-directory", summary: `${t("data:server.services", { defaultValue_one: "{{count}} service", defaultValue: "{{count}} services", count: services })}${folders ? `, ${t("data:server.folders", { defaultValue_one: "{{count}} folder", defaultValue: "{{count}} folders", count: folders })}` : ""}`, evidence: version ? t("data:server.listedVersion", { defaultValue: "The server listed its folders and services (version {{version}}).", version }) : t("data:server.listed", { defaultValue: "The server listed its folders and services." }) };
  }
  const layers = [...(json.layers || []), ...(json.tables || [])].map((layer) => ({ id: layer.id, name: layer.name, geometryType: layer.geometryType || null, table: !layer.geometryType }));
  if (json.type && /Layer|Table/.test(json.type)) {
    const geometry = { esriGeometryPoint: t("data:server.points", { defaultValue: "points" }), esriGeometryMultipoint: t("data:server.points", { defaultValue: "points" }), esriGeometryPolyline: t("data:server.lines", { defaultValue: "lines" }), esriGeometryPolygon: t("data:server.polygons", { defaultValue: "polygons" }) }[json.geometryType] || null;
    return { type: "arcgis-service", summary: `${json.type}${json.name ? `: ${json.name}` : ""}${geometry ? ` · ${geometry}` : ""}`, evidence: described(json.type.toLowerCase()), layers: [] };
  }
  if (json.serviceDataType || json.pixelType || json.bandCount) return { type: "arcgis-service", summary: t("data:server.imageService", { defaultValue: "Image service" }), evidence: described(t("data:server.imageService", { defaultValue: "Image service" }).toLowerCase()), layers: [] };
  if (layers.length || json.serviceDescription !== undefined || json.mapName || json.capabilities) {
    const kind = json.mapName || json.singleFusedMapCache !== undefined ? t("data:server.mapService", { defaultValue: "Map service" }) : t("data:server.featureService", { defaultValue: "Feature service" });
    return { type: "arcgis-service", summary: `${kind} · ${t("data:server.layers", { defaultValue_one: "{{count}} layer", defaultValue: "{{count}} layers", count: layers.length })}`, evidence: described(kind.toLowerCase()), layers };
  }
  return null;
}

/**
 * Stage 2 for STAC: read the landing page above the link. Resolves
 * { type, summary, evidence }, { blocked, evidence } or null when it is not STAC.
 */
export async function probeStac(url, { fetchImpl = globalThis.fetch, signal, timeoutMs = 6000 } = {}) {
  const root = parseStacLink(url)?.root;
  if (!root) return null;
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetchImpl(root, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, credentials: "omit" });
    if (response.status === 401 || response.status === 403) return { blocked: "auth", evidence: t("data:server.stacAuth", { defaultValue: "The server answered {{status}}: it needs a sign-in, which GISMap does not support for STAC.", status: response.status }) };
    if (!response.ok) return null;
    const about = describeStacJson(await response.json().catch(() => null));
    if (!about) return null;
    return about.type === "api"
      ? { type: "stac", summary: about.title, evidence: t("data:server.stac", { defaultValue: "The server described a STAC API you can search by area, date and cloud cover." }) }
      : { type: "stac-files", summary: about.title, evidence: t("data:server.stacFile", { defaultValue: "The file describes a STAC catalog." }) };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { blocked: "network", evidence: t("data:server.cors", { defaultValue: "The server could not be asked directly. It may not allow other sites to read it (CORS)." }) };
  }
}

/** Links worth asking about STAC: ones that look like it, OGC API paths it shares, catalog files, and links nothing else explains. */
function mayBeStac(url, candidates) {
  const [best] = candidates;
  const p = path(new URL(url));
  if (!best) return !/\.[a-z\d]{2,8}$/i.test(p);
  return best.type === "stac" || best.type === "ogc-api" || /\/(catalog|collection)\.json$/i.test(p);
}

const ARCGIS_TYPES = new Set(["arcgis-service", "arcgis-directory"]);

/** Ask an ArcGIS address to describe itself. Resolves null when it does not answer as ArcGIS. */
export async function probeArcGis(url, { fetchImpl = globalThis.fetch, signal, timeoutMs = 4000 } = {}) {
  const target = new URL(url);
  target.searchParams.set("f", "json");
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal?.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, timeoutMs);
  try {
    const response = await fetchImpl(target.href, { signal: controller.signal, credentials: "omit" });
    if (response.status === 401 || response.status === 403) return { blocked: "auth", evidence: t("data:server.auth", { defaultValue: "The server answered {{status}}: this service needs a sign-in or token.", status: response.status }) };
    if (!response.ok) return null;
    return describeArcGisJson(await response.json().catch(() => null));
  } catch (error) {
    if (signal?.aborted) throw error;
    return { blocked: "network", evidence: t("data:server.cors", { defaultValue: "The server could not be asked directly. It may not allow other sites to read it (CORS)." }) };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

/**
 * Detect a link: stage 1 always, then the ArcGIS probe when the link looks
 * like ArcGIS, or the STAC probe when it may be STAC. Returns { url, notes, best, alternatives, verified, details }.
 * `best` is null when nothing matched; the dialog then asks for a type.
 */
export async function detectLink(raw, { fetchImpl = globalThis.fetch, signal } = {}) {
  const classified = classifyLink(raw);
  if (classified.error !== undefined) return { ...classified, best: null, alternatives: [], verified: false };
  let candidates = classified.candidates;
  let verified = false;
  let details = null;
  if (candidates.some((candidate) => ARCGIS_TYPES.has(candidate.type))) {
    const probe = await probeArcGis(classified.url, { fetchImpl, signal });
    if (probe?.type) {
      verified = true;
      details = probe;
      candidates = [{ type: probe.type, score: 1, reason: probe.evidence }, ...candidates.filter((candidate) => !ARCGIS_TYPES.has(candidate.type))];
    } else if (probe?.blocked) {
      details = probe;
      candidates = candidates.map((candidate) => (ARCGIS_TYPES.has(candidate.type) ? { ...candidate, reason: `${candidate.reason} ${probe.evidence}` } : candidate));
    }
  }
  if (!verified && mayBeStac(classified.url, candidates)) {
    const probe = await probeStac(classified.url, { fetchImpl, signal });
    if (probe?.type) {
      verified = true;
      details = probe;
      candidates = [{ type: probe.type, score: 1, reason: probe.evidence }, ...candidates.filter((candidate) => candidate.type !== "stac")];
      // A finished search is also plain GeoJSON, for loading exactly what the link asks.
      if (["items", "search"].includes(parseStacLink(classified.url).kind) && !candidates.some((candidate) => candidate.type === "geojson")) candidates.push({ type: "geojson", score: 0.5, reason: t("data:why.results", { defaultValue: "The link's own results, loaded as they are." }) });
    } else if (probe?.blocked && candidates[0]?.type === "stac") {
      details = probe;
      candidates = candidates.map((candidate) => (candidate.type === "stac" ? { ...candidate, reason: `${candidate.reason} ${probe.evidence}` } : candidate));
    }
  }
  const [best = null, ...alternatives] = candidates;
  return { url: classified.url, notes: classified.notes, best, alternatives, verified, details };
}

/** Every type the dialog can be told to use, for its "Open as" list. */
export const linkTypeOptions = () => Object.entries(LINK_TYPES).filter(([, info]) => info.loader).map(([type, info]) => ({ type, label: info.label }));
