// Where LiDAR comes from: the list of streamed surveys, rockyweb addresses, and the files USGS
// offers at a place. No drawing here, and nothing that needs a page.
const USGS_STREAM = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public/";
const NOAA_STREAM = "https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/entwine/";
export const ROCKYWEB = "https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/";
const PRODUCTS = "https://tnmaccess.nationalmap.gov/api/v1/products";
const SCALE = 1000;

/** One spelling for a survey's name: its folder, its streaming copy and the 3DEP index differ in case, dashes and prefixes. */
export const surveyKey = (name) => String(name || "").toLowerCase().replace(/^usgs_lpc_/, "").replace(/_las_\d{4}$/, "").replace(/[^a-z0-9]+/g, "");

/** A survey as the page uses it, from a row of surveys.json. */
export function readSurvey([kind, id, title, year, quality, points, folder, rings]) {
  const outline = rings.map((flat) => {
    const ring = []; let x = 0, y = 0;
    for (let i = 0; i < flat.length; i += 2) { x += flat[i]; y += flat[i + 1]; ring.push([x / SCALE, y / SCALE]); }
    return ring;
  });
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const ring of outline) for (const [x, y] of ring) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
  const usgs = kind === "u";
  return {
    id, agency: usgs ? "USGS 3DEP" : "NOAA Digital Coast", title: title || id.replace(/^USGS_LPC_/, "").replaceAll("_", " "), year, quality, points, outline, box,
    url: usgs ? `${USGS_STREAM}${id}/ept.json` : `${NOAA_STREAM}${id}/ept.json`, folder: folder ? `${ROCKYWEB}Projects/${folder}` : null,
  };
}

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}
export const covers = (survey, place) => place[0] >= survey.box[0] && place[0] <= survey.box[2] && place[1] >= survey.box[1] && place[1] <= survey.box[3] && survey.outline.some((ring) => inRing(place, ring));

/** The surveys at a place, the one to show first at the front: the newest, though one of tested quality (level 0 to 2) may be a few years older than one without. */
export function surveysAt(surveys, place) {
  const quality = (survey) => survey.quality ?? 4, worth = (survey) => (survey.year || 0) + (quality(survey) <= 2 ? 4 : 0);
  return surveys.filter((survey) => covers(survey, place)).sort((a, b) => worth(b) - worth(a) || quality(a) - quality(b) || b.points - a.points);
}

/** What a rockyweb address names: { path, names, file } with the likeliest survey name first, or null when it is not one. */
export function readRockyweb(address) {
  let url;
  try { url = new URL(String(address).trim()); } catch { return null; }
  // The S3 bucket lists the same folders, without the point files.
  const path = url.hostname === "rockyweb.usgs.gov" ? url.pathname.match(/\/Elevation\/LPC\/(.*)$/i)?.[1] : url.hostname === "prd-tnm.s3.amazonaws.com" ? url.pathname.match(/\/Elevation\/LPC\/(.*)$/i)?.[1] : undefined;
  if (path === undefined) return null;
  const parts = decodeURIComponent(path).split("/").filter(Boolean);
  if (/^projects$/i.test(parts[0])) parts.shift();
  if (/^legacy$/i.test(parts[0])) parts.shift();
  const file = /\.(laz|las|zip)$/i.test(parts.at(-1) || "") ? parts.pop() : null;
  const names = parts.filter((part) => !/^(laz|las|browse|metadata|xml|0_file_download_links\.txt|.*\.vpc)$/i.test(part)).reverse();
  return { path: parts.join("/"), names, file };
}

/** The streamed surveys that hold what a rockyweb address names: by its folder, or by name. */
export function surveysForRockyweb(surveys, { names }) {
  for (const name of names) {
    const key = surveyKey(name), same = surveys.filter((survey) => surveyKey(survey.id) === key);
    if (same.length) return same;
    const inside = surveys.filter(({ folder }) => folder && folder.slice(ROCKYWEB.length).split("/").some((part) => surveyKey(part) === key));
    if (inside.length) return inside;
  }
  return [];
}

/** USGS's own LAZ files around a place: [{ title, url, bytes, box, year }], newest first. */
export async function filesAt([lon, lat], { reach = 0.003, fetchImpl = globalThis.fetch, signal } = {}) {
  const box = [lon - reach, lat - reach, lon + reach, lat + reach].map((value) => value.toFixed(5)).join(",");
  const ask = async () => { const response = await fetchImpl(`${PRODUCTS}?datasets=${encodeURIComponent("Lidar Point Cloud (LPC)")}&bbox=${box}&max=50`, { signal }); if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); };
  // It is slow at times and gives up on its own questions, sometimes with a message in place of a list.
  let answer = await ask().catch(() => null);
  if (!Array.isArray(answer?.items)) answer = await ask().catch(() => null);
  if (!Array.isArray(answer?.items)) throw new Error("The National Map did not answer. It is often slow; try again in a minute.");
  const { items } = answer;
  return items.map((item) => ({ title: String(item.title || "").replace(/^USGS Lidar Point Cloud /, ""), url: item.downloadLazURL || item.downloadURL, bytes: item.sizeInBytes, box: item.boundingBox, year: Number(String(item.publicationDate || "").slice(0, 4)) || null }))
    .filter(({ url }) => /^https:\/\//.test(url || "")).sort((a, b) => (b.year || 0) - (a.year || 0));
}

/** The middle of a rockyweb tile, from The National Map's record of that file, or null. */
export async function placeOfFile(file, { fetchImpl = globalThis.fetch, patience = 9000 } = {}) {
  // It searches titles, which read "project tile". A name with underscores throughout is never answered.
  const name = file.replace(/\.(laz|las|zip)$/i, "").replace(/^USGS_LPC_/, ""), cut = name.lastIndexOf("_"), questions = [name.slice(cut + 1), ...(cut > 0 ? [`${name.slice(0, cut)} ${name.slice(cut + 1)}`] : [])];
  const ask = async (question) => {
    const response = await fetchImpl(`${PRODUCTS}?datasets=${encodeURIComponent("Lidar Point Cloud (LPC)")}&q=${encodeURIComponent(question)}&max=50`, { signal: AbortSignal.timeout(patience) });
    const { items = [] } = response.ok ? await response.json() : {}, box = items.find((item) => String(item.downloadLazURL || item.downloadURL || "").endsWith(`/${file}`))?.boundingBox;
    if (!box) throw new Error("Not found");
    return [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2];
  };
  return Promise.any(questions.map(ask)).catch(() => null);
}
