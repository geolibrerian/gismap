// Builds world-prototype/surveys.json: which streamed LiDAR surveys cover a place.
// Run it by hand when USGS or NOAA add surveys: node scripts/build-world-surveys.mjs
//
// USGS: the outlines of the streaming copies on AWS, joined to the 3DEP index for the year, the
// quality level and the folder on rockyweb.usgs.gov that holds the same survey as files.
// NOAA: the catalog of Digital Coast surveys that stream.
import { writeFile } from "node:fs/promises";
import { surveyKey } from "../world-prototype/sources.js";

const USGS = "https://usgs.entwine.io/boundaries/resources.geojson";
const INDEX = "https://index.nationalmap.gov/arcgis/rest/services/3DEPElevationIndex/MapServer/8/query";
const NOAA = "https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/entwine/stac/catalog.json";
const OUT = new URL("../world-prototype/surveys.json", import.meta.url);
const ROCKY = "https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/";
const TOLERANCE = 0.012, SCALE = 1000;

const json = async (url, tries = 2) => {
  for (let i = 1; ; i++) {
    try { const response = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!response.ok) throw new Error(`HTTP ${response.status}`); return await response.json(); }
    catch (error) { if (i === tries) throw new Error(`${url}: ${error.message}`); }
  }
};
const failed = [];
async function each(list, workers, use) { const out = new Array(list.length); let next = 0; await Promise.all(Array.from({ length: workers }, async () => { while (next < list.length) { const i = next++; out[i] = await use(list[i], i).catch((error) => { failed.push(error.message); return null; }); } })); return out; }

/** Douglas–Peucker: drops corners closer than the tolerance to the line without them. */
function simplify(ring) {
  const keep = new Uint8Array(ring.length), open = [[0, ring.length - 1]];
  // A closed ring starts and ends in one place, so it is split at its far corner.
  let far = 0, best = -1;
  ring.forEach(([x, y], i) => { const d = Math.hypot(x - ring[0][0], y - ring[0][1]); if (d > best) { best = d; far = i; } });
  keep[0] = keep[far] = keep[ring.length - 1] = 1;
  open.splice(0, 1, [0, far], [far, ring.length - 1]);
  while (open.length) {
    const [a, b] = open.pop(), [ax, ay] = ring[a], [bx, by] = ring[b], length = Math.hypot(bx - ax, by - ay) || 1;
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ay - ring[i][1]) - (ax - ring[i][0]) * (by - ay)) / length; if (d > worst) { worst = d; at = i; } }
    if (worst > TOLERANCE) { keep[at] = 1; open.push([a, at], [at, b]); }
  }
  return ring.filter((_, i) => keep[i]);
}
/** Outer rings as whole thousandths of a degree, each corner counted from the one before. */
function outline(geometry) {
  const polygons = geometry?.type === "MultiPolygon" ? geometry.coordinates : geometry?.type === "Polygon" ? [geometry.coordinates] : [];
  return polygons.map(([ring]) => {
    const small = simplify(ring), out = []; let x = 0, y = 0;
    for (const [lon, lat] of small) { const [nx, ny] = [Math.round(lon * SCALE), Math.round(lat * SCALE)]; if (out.length && nx === x && ny === y) continue; out.push(nx - x, ny - y); x = nx; y = ny; }
    return out;
  }).filter((ring) => ring.length >= 8);
}
const year = (value) => { const found = new Date(value || NaN).getUTCFullYear(); return found > 1990 ? found : null; };

async function index() {
  const fields = "workunit,project,collect_end,ql,lpc_link,lpc_category", size = 1000;
  const { count } = await json(`${INDEX}?where=1%3D1&returnCountOnly=true&f=json`);
  const pages = await each(Array.from({ length: Math.ceil(count / size) }, (_, i) => i * size), 4, (offset) => json(`${INDEX}?where=1%3D1&outFields=${fields}&returnGeometry=false&orderByFields=OBJECTID&resultOffset=${offset}&resultRecordCount=${size}&f=json`));
  const found = new Map();
  for (const { attributes } of pages.flatMap((page) => page?.features || [])) for (const name of [attributes.workunit, attributes.project]) if (name && !found.has(surveyKey(name))) found.set(surveyKey(name), attributes);
  return { found, count };
}

const [{ features }, usgs, catalog] = await Promise.all([json(USGS), index(), json(NOAA)]);
const surveys = features.map(({ properties, geometry }) => {
  const entry = usgs.found.get(surveyKey(properties.name));
  const folder = entry?.lpc_link?.startsWith(ROCKY) ? entry.lpc_link.slice(ROCKY.length).replace(/\/$/, "") : null;
  const named = properties.name.match(/(?:^|_)((?:19|20)\d\d)(?=_|$)/)?.[1];
  const quality = /^QL ?\d/.test(entry?.ql || "") ? Number(entry.ql.match(/\d/)[0]) : null;
  return ["u", properties.name, null, year(entry?.collect_end) || (named ? Number(named) : null), quality, properties.count, folder, outline(geometry)];
});
const joined = surveys.filter((survey) => survey[6]).length;
const items = catalog.links.filter(({ rel }) => rel === "item");
const coast = (await each(items, 40, async ({ href, title }) => {
  // The catalog's own links are broken: the items lie beside it, under their mission number.
  const item = await json(new URL(`./DigitalCoast_mission_${href.match(/id_(\d+)\.json$/)?.[1]}.json`, NOAA)), url = item.assets?.ept?.href?.match(/\/entwine\/(.+)\/ept\.json$/)?.[1];
  return url ? ["n", url, title.replace(/\s+/g, " "), Number(title.match(/^(\d{4})/)?.[1]) || year(item.properties.end_datetime), null, item.properties["pc:count"], null, outline(item.geometry)] : null;
})).filter(Boolean);

const all = [...surveys, ...coast].filter((survey) => survey[7].length);
await writeFile(OUT, `{"built":"${new Date().toISOString().slice(0, 10)}","surveys":[\n${all.map((survey) => JSON.stringify(survey)).join(",\n")}\n]}\n`);
console.log(`${all.length} surveys: ${surveys.length} USGS (${joined} matched to a rockyweb folder, of ${usgs.count} in the index), ${coast.length} NOAA. ${failed.length} not read${failed.length ? `, such as ${failed[0]}` : ""}.`);
