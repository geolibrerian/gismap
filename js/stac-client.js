// STAC (SpatioTemporal Asset Catalog) APIs: what a link points at, what a server
// supports, and one search written as a GET address. A GeoJSON layer can load
// that address itself, so footprints save, share and refresh like any other
// layer. Only footprints and their attributes are read, never the images.
// Pure except for the injected fetch.
import { readJson } from "./data/bounded-read.js?v=0.105.0-select";

/** Servers offered by name: public, free of sign-in, and readable from a web page (checked 27 December 2026). */
export const STAC_SERVERS = Object.freeze([
  { title: "Earth Search: Sentinel, Landsat, NAIP", url: "https://earth-search.aws.element84.com/v1" },
  { title: "Microsoft Planetary Computer", url: "https://planetarycomputer.microsoft.com/api/stac/v1" },
  { title: "Copernicus Data Space", url: "https://stac.dataspace.copernicus.eu/v1" },
  { title: "NASA VEDA", url: "https://openveda.cloud/api/stac" },
].map(Object.freeze));

export const SCENE_LIMITS = Object.freeze([50, 100, 250, 500]);
/** Without the fields extension each scene arrives with all its file links, about 20 KB apiece. */
export const PLAIN_SCENE_LIMIT = 100;
const MAX_COLLECTION_PAGES = 20;
const MAX_BYTES = 40 * 1024 * 1024;
const CLOUD = "eo:cloud_cover";
// The explicit form: given only exclusions, some servers leave out the properties too.
const FIELDS = "id,type,geometry,bbox,collection,properties,stac_version,-assets,-links";

const list = (value) => (Array.isArray(value) ? value : []);
const text = (value) => (typeof value === "string" ? value.trim() : "");
const isLoopback = (url) => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
const isAllowed = (url) => url.protocol === "https:" || (url.protocol === "http:" && isLoopback(url));

/** Four numbers, west, south, east, north, in degrees. Throws a message for the person. */
export function validateBbox(values) {
  const box = list(values).map((value) => (String(value ?? "").trim() === "" ? NaN : Number(value)));
  if (box.length !== 4 || !box.every(Number.isFinite)) throw new Error("Enter west, south, east and north as four numbers in degrees.");
  const [west, south, east, north] = box;
  if (west < -180 || east > 180 || west > 180 || east < -180 || south < -90 || north > 90) throw new Error("Longitudes run from -180 to 180, and latitudes from -90 to 90.");
  if (south >= north) throw new Error("South must be less than north.");
  // The standard allows west > east, but servers disagree: some search the rest of the world instead.
  if (west >= east) throw new Error("West must be less than east. An area across the 180° line has to be searched one side at a time.");
  return box;
}

/** The map's extent as [west, south, east, north]. Accepts degrees and Web Mercator (ArcGIS views). */
export function bboxFromExtent(extent) {
  const corners = [extent?.xmin, extent?.ymin, extent?.xmax, extent?.ymax].map((value) => (value == null ? NaN : Number(value)));
  if (!corners.every(Number.isFinite)) throw new Error("The map's area is not ready yet.");
  let [west, south, east, north] = corners;
  const reference = extent.spatialReference || {};
  const wkid = reference.latestWkid || reference.wkid || 4326;
  if ([3857, 102100, 102113, 900913].includes(wkid)) {
    const radius = 6378137;
    const degrees = 180 / Math.PI;
    [west, east] = [west, east].map((x) => (x / radius) * degrees);
    [south, north] = [south, north].map((y) => (2 * Math.atan(Math.exp(y / radius)) - Math.PI / 2) * degrees);
  } else if (wkid !== 4326) throw new Error("The map's area can't be read in this coordinate system. Type a bounding box instead.");
  south = Math.max(-90, south);
  north = Math.min(90, north);
  if (east - west >= 360) [west, east] = [-180, 180];
  else {
    const turns = Math.floor((west + 180) / 360) * 360;
    west -= turns;
    east -= turns;
    if (east > 180) throw new Error("The map view crosses the 180° line. Move the map to one side of it, or type a bounding box.");
  }
  return validateBbox([west, south, east, north].map((value) => Number(value.toFixed(5))));
}

const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toJSON()?.startsWith(value);

/** Whole UTC days as a STAC datetime. Either end may be blank; both blank is null. */
export function datetimeRange(from, to) {
  const [start, end] = [text(from), text(to)];
  if (!start && !end) return null;
  if ((start && !isDay(start)) || (end && !isDay(end))) throw new Error("Enter dates as year, month and day.");
  if (start && end && start > end) throw new Error("The first date must not be after the last date.");
  return `${start ? `${start}T00:00:00Z` : ".."}/${end ? `${end}T23:59:59Z` : ".."}`;
}

function cloudFromParams(params) {
  try {
    const rule = JSON.parse(params.get("query") || "null")?.[CLOUD];
    const value = rule?.lte ?? rule?.lt;
    if (Number.isFinite(value)) return value;
  } catch { /* Another query: leave the field blank. */ }
  const match = (params.get("filter") || "").match(/eo:cloud_cover"?\s*<=?\s*(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : null;
}

/**
 * What a STAC address points at, from its path alone: { root, kind, collection,
 * bbox, from, to, cloud }, where kind is root, collections, collection, items,
 * item or search. Search terms in the link come back as the panel's starting values.
 */
export function parseStacLink(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  const path = url.pathname.replace(/\/+$/, "");
  const match = path.match(/^(.*?)\/collections(?:\/([^/]+)(?:\/(items)(?:\/([^/]+))?)?)?$/i);
  const search = path.match(/^(.*)\/search$/i);
  const params = url.searchParams;
  const decode = (value) => { try { return decodeURIComponent(value); } catch { return value; } };
  let kind = "root";
  if (search) kind = "search";
  else if (match) kind = match[4] ? "item" : match[3] ? "items" : match[2] ? "collection" : "collections";
  const day = (value) => { const start = text(value).slice(0, 10); return isDay(start) ? start : ""; };
  const [from = "", to = from] = (params.get("datetime") || "").split("/");
  let bbox = null;
  try { bbox = validateBbox((params.get("bbox") || "").split(",")); } catch { /* None, or not one the panel can use. */ }
  return {
    root: `${url.origin}${search ? search[1] : match ? match[1] : path}`,
    kind,
    collection: match?.[2] ? decode(match[2]) : text((params.get("collections") || "").split(",")[0]),
    bbox,
    from: day(from),
    to: day(to),
    cloud: cloudFromParams(params),
  };
}

/** What a landing page's JSON says: { type: "api" | "static", title }, or null when it is not STAC. */
export function describeStacJson(json) {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const conforms = list(json.conformsTo).map(String);
  const links = list(json.links);
  const isApi = conforms.some((uri) => /api\.stacspec\.org\/.+\/item-search/.test(uri)) || (Boolean(json.stac_version) && links.some((link) => link?.rel === "search"));
  const title = text(json.title) || text(json.id);
  if (isApi) return { type: "api", title };
  return json.stac_version && ["Catalog", "Collection"].includes(json.type) ? { type: "static", title } : null;
}

/** Reads one JSON address, turning every failure into a sentence. `status` is set for HTTP errors. */
async function getJson(url, { fetchImpl = globalThis.fetch, signal, timeoutMs = 45000 } = {}) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const both = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const host = new URL(url).hostname;
  let response;
  try {
    response = await fetchImpl(url, { credentials: "omit", headers: { Accept: "application/geo+json, application/json" }, signal: both });
    if (response.ok) return await readJson(response, { maxBytes: MAX_BYTES, signal: both, tooLarge: "The server's answer is too large to open here. Ask for fewer scenes." });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timeout.aborted) throw new Error(`${host} took too long to answer. Try a smaller area or fewer scenes.`);
    if (response && error instanceof SyntaxError) throw new Error(`${host} did not answer with JSON.`);
    if (response) throw error;
    throw new Error(`${host} could not be read from here. It may be offline, or not allow other websites to read it (CORS).`);
  }
  const body = await response.json().catch(() => null);
  const detail = [body?.description, body?.detail?.message, body?.detail, body?.message].map(text).find(Boolean);
  const reason = [401, 403].includes(response.status) ? "This server needs a sign-in, which GISMap does not support for STAC." : (detail || "Try again later.").slice(0, 240);
  throw Object.assign(new Error(`${host} answered ${response.status}. ${reason}`), { status: response.status });
}

/** Reads the landing page: where to search, where the collections are, and which search terms the server honors. */
export async function openStacApi(root, options = {}) {
  const base = new URL(root);
  if (!isAllowed(base)) throw new Error("STAC servers must use https.");
  const json = await getJson(base.href, options);
  const about = describeStacJson(json);
  if (!about) throw new Error("This address is not a STAC API.");
  if (about.type === "static") throw new Error("This is a STAC catalog stored as files. It has no search, so GISMap can't list its scenes.");
  const conforms = list(json.conformsTo).map(String);
  const has = (name) => conforms.some((uri) => uri.endsWith(`/item-search#${name}`));
  const target = (accepts, fallback) => {
    const link = list(json.links).find((entry) => typeof entry?.href === "string" && accepts(entry));
    try { const url = new URL(link.href, base); if (isAllowed(url)) return url.href; } catch { /* No usable link. */ }
    return `${base.href.replace(/\/+$/, "")}/${fallback}`;
  };
  return {
    title: about.title || base.hostname,
    searchUrl: target((link) => link.rel === "search" && (!link.method || String(link.method).toUpperCase() === "GET"), "search"),
    collectionsUrl: target((link) => link.rel === "data", "collections"),
    fields: has("fields"),
    sort: has("sort"),
    // `query` first: a server that only half supports `filter` ignores it without saying so.
    cloud: has("query") ? "query" : has("filter") && conforms.some((uri) => uri.endsWith("/cql2-text")) ? "filter" : null,
  };
}

/**
 * The server's collections, page by page. `onPage(collections)` gets the list
 * so far. A later page that fails is asked for once more; if it still fails,
 * the list ends there. Resolves { collections, complete }.
 */
export async function listStacCollections(api, { onPage = () => {}, retryMs = 1000, ...options } = {}) {
  const collections = [];
  const seen = new Set();
  let url = new URL(api.collectionsUrl);
  url.searchParams.set("limit", "100");
  for (let page = 0; url && page < MAX_COLLECTION_PAGES; page += 1) {
    if (seen.has(url.href)) break;
    seen.add(url.href);
    let json;
    try { json = await getJson(url.href, options); } catch (error) {
      if (options.signal?.aborted) throw error;
      if (page) {
        await new Promise((resolve) => { setTimeout(resolve, retryMs); });
        json = await getJson(url.href, options).catch((again) => { if (options.signal?.aborted) throw again; return null; });
        if (!json) return { collections, complete: false };
      } else if (error.status === 400) json = await getJson(api.collectionsUrl, options); // It may refuse the page size.
      else throw error;
    }
    if (!Array.isArray(json?.collections) && page) return { collections, complete: false };
    if (!Array.isArray(json?.collections)) throw new Error("The server did not list its collections.");
    for (const item of json.collections) {
      if (!text(item?.id) || collections.some((known) => known.id === item.id)) continue;
      const interval = list(list(item.extent?.temporal?.interval)[0]).map((value) => text(value).slice(0, 10));
      collections.push({ id: item.id, title: text(item.title) || item.id, start: interval[0] || "", end: interval[1] || "" });
    }
    onPage(collections);
    const next = list(json.links).find((link) => link?.rel === "next" && typeof link.href === "string");
    if (!next) return { collections, complete: true };
    const following = new URL(next.href, url);
    url = following.origin === url.origin && isAllowed(following) ? following : null;
  }
  return { collections, complete: false };
}

/** The search as one GET address. */
export function stacSearchUrl(api, { collection, bbox = null, from = "", to = "", cloud = null, limit = PLAIN_SCENE_LIMIT } = {}) {
  if (!text(collection)) throw new Error("Choose a collection.");
  const url = new URL(api.searchUrl);
  url.searchParams.set("collections", text(collection));
  if (bbox) url.searchParams.set("bbox", validateBbox(bbox).join(","));
  const datetime = datetimeRange(from, to);
  if (datetime) url.searchParams.set("datetime", datetime);
  if (cloud != null) {
    if (!(cloud >= 0 && cloud <= 100)) throw new Error("Cloud cover is a percentage from 0 to 100.");
    if (!api.cloud) throw new Error("This server can't search by cloud cover.");
    if (api.cloud === "query") url.searchParams.set("query", JSON.stringify({ [CLOUD]: { lte: cloud } }));
    else { url.searchParams.set("filter", `"${CLOUD}" <= ${cloud}`); url.searchParams.set("filter-lang", "cql2-text"); }
  }
  url.searchParams.set("limit", String(Math.min(limit, api.fields ? SCENE_LIMITS.at(-1) : PLAIN_SCENE_LIMIT)));
  if (api.sort) url.searchParams.set("sortby", "-properties.datetime");
  if (api.fields) url.searchParams.set("fields", FIELDS);
  return url.href;
}

/** Statuses servers use when they were asked for more than they can send at once. */
const TOO_MUCH = new Set([400, 413, 500, 502, 504]);

/**
 * Runs the search. Resolves { url, scenes, total, more, overCloud, reduced }:
 * `url` is the address that answered, for the layer; `more` says scenes were
 * left out; `overCloud` counts scenes a server returned against the cloud limit.
 */
export async function searchStac(api, criteria, options = {}) {
  let url = stacSearchUrl(api, criteria);
  let json;
  let reduced = false;
  try { json = await getJson(url, options); } catch (error) {
    if (!TOO_MUCH.has(error.status) || !(criteria.limit > PLAIN_SCENE_LIMIT)) throw error;
    url = stacSearchUrl(api, { ...criteria, limit: PLAIN_SCENE_LIMIT });
    json = await getJson(url, options);
    reduced = true;
  }
  if (json?.type !== "FeatureCollection" || !Array.isArray(json.features)) throw new Error("The server did not answer with scenes.");
  const scenes = json.features.filter((item) => item?.geometry).map((item) => {
    const properties = item.properties || {};
    const cloud = properties[CLOUD];
    return { id: String(item.id ?? ""), date: text(properties.datetime || properties.start_datetime), cloud: Number.isFinite(cloud) ? cloud : null };
  });
  const total = [json.numberMatched, json.context?.matched].find(Number.isFinite) ?? null;
  return {
    url,
    scenes,
    total,
    more: list(json.links).some((link) => link?.rel === "next") && (total == null || total > json.features.length),
    overCloud: criteria.cloud == null ? 0 : scenes.filter((scene) => scene.cloud == null || scene.cloud > criteria.cloud).length,
    reduced,
  };
}
