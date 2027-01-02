// GISMap World: a 3D Earth in the browser, from orbit to a single LiDAR point.
import { OpenGeocoder } from "../js/engines/maplibre/geocoder.js?v=0.47.0";
import { classInfo, classTexels, ELEVATION_RAMP, RETURN_COLORS } from "../js/pointcloud-color.js?v=0.108.0-captures";
import { fromMercator, mercator, mercatorScale } from "../js/geo-frame.js?v=0.108.0-captures";
import { createMapSpecLink, decodeMapSpec } from "../js/map-spec.js?v=0.131.0-discover-language";
import { readShareLocation } from "../js/map-share.js?v=0.131.0-discover-language";
import { Camera, distanceForZoom, flight, zoomForDistance } from "./camera.js";
import { Crew } from "./crew.js";
import { drapeOf, fittingScale, footingsOf, geoJsonAddress, nextColor, readData, standing } from "./data.js";
import { readGrid } from "./field.js";
import { distances, frameAt, fromEcef, RADIUS, solarMoment, sunAt, sunSeen, toEcef } from "./globe.js";
import { openCloud, reachOf } from "./lidar.js";
import { isPrivate, mapCamera, readWorldLink, sceneFromLink, writeWorldLink } from "./link.js";
import { onSkin, openSkins, skinNow, wearSkin } from "./look.js";
import { BASES, CREDITS } from "./maps.js";
import { Names } from "./names.js";
import { Pace } from "./pace.js";
import { showTool } from "./panel.js";
import { createRenderer, packSplats } from "./renderer.js";
import { KIND } from "./shaders.js";
import { loadSite } from "./site.js";
import { covers, filesAt, placeOfFile, readRockyweb, readSurvey, surveysAt, surveysForRockyweb } from "./sources.js";
import { Buildings, Ground } from "./terrain.js";

const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
const PLACES = [
  ["San Francisco", { lon: -122.4036, lat: 37.7936, distance: 1500, heading: 330, tilt: 64 }], ["Grand Canyon", { lon: -112.1115, lat: 36.0925, distance: 9000, heading: 20, tilt: 70 }],
  ["Kīlauea", { lon: -155.2835, lat: 19.408, distance: 5200, heading: 325, tilt: 62 }], ["Mount St. Helens", { lon: -122.1886, lat: 46.2, distance: 8000, heading: 175, tilt: 66 }],
  ["Lower Manhattan", { lon: -74.0125, lat: 40.7075, distance: 1700, heading: 25, tilt: 66 }], ["Boulder Flatirons", { lon: -105.2935, lat: 39.988, distance: 2300, heading: 265, tilt: 70 }],
  ["Matterhorn", { lon: 7.6585, lat: 45.9763, distance: 9000, heading: 200, tilt: 68 }], ["The whole Earth", { lon: -100, lat: 30, distance: 16_000_000, heading: 0, tilt: 0 }],
];
const RIVER = { url: "https://s3.amazonaws.com/hobu-lidar/autzen-classified.copc.laz", title: "Willamette River at Autzen Stadium" };
const POINT_COLORS = [["photo", "Aerial photo or survey colors"], ["height", "Height above sea level"], ["over", "Height above ground"], ["class", "Class"], ["intensity", "Intensity"], ["returns", "Return"]];
/** The usual choices. A link carries only what differs. */
const USUAL = Object.freeze({ base: "satellite", ground: 0, labels: true, buildings: true, yieldBuildings: true, markAssumed: true, lidar: true, auto: true, points: "photo", size: 1, detail: 3, exaggeration: 1, hour: 10, day: "", shadows: true, haze: 1 });
const settings = { ...USUAL }, EYE = 1.7, REACH = 22_000;
const canvas = $("view"), camera = new Camera(), geocoder = new OpenGeocoder(), hiddenClasses = new Set();
let renderer = null, crew = null, ground = null, buildings = null, names = null, surveys = null, surveysLoading = null;
let clouds = [], datasets = [], site = null, ruler = null, rulerItem = null, marker = null, flying = null, turning = false, linkedMap = null, showEstimated = true;
let waiting = 0, changes = 0, resting = 0, lastTime = 0, aimed = null, busyText = "";

/* ---------------- Saying things ---------------- */
const metres = (value) => (Math.abs(value) >= 10000 ? `${(value / 1000).toFixed(1)} km` : Math.abs(value) >= 1000 ? `${(value / 1000).toFixed(2)} km` : Math.abs(value) >= 100 ? `${value.toFixed(0)} m` : `${value.toFixed(2)} m`);
const centimetres = (value) => (value < 1 ? `${Math.round(value * 100)} cm` : `${value.toFixed(1)} m`);
const many = (value) => (value >= 1e9 ? `${(value / 1e9).toFixed(1)} billion` : value >= 1e6 ? `${(value / 1e6).toFixed(1)} million` : Math.round(value).toLocaleString("en-US"));
let saidUntil = 0;
function say(text, { bad = false, share = null, hold = 0 } = {}) {
  busyText = text; saidUntil = hold ? performance.now() + hold : 0;
  $("status").textContent = text; $("status").classList.toggle("bad", bad); $("progress").hidden = share === null; if (share !== null) $("progress").value = share;
}
const complain = (error) => { console.warn(error); say(error.message, { bad: true, hold: 9000 }); };

/* ---------------- Drawing ---------------- */
function size() { const ratio = Math.min(2, devicePixelRatio || 1); canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio)); canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio)); }
function redraw() { if (!waiting && renderer) waiting = requestAnimationFrame(frame); }
const changed = () => { changes++; redraw(); };

/** The drawn ground's height at a place: the survey ground where there is one, else the terrain. */
function groundHeight(lon, lat) {
  if (site) { const [mx, my] = mercator(...site.center), [x, y] = mercator(lon, lat), found = readGrid(site.grid, (x - mx) / site.unit, (my - y) / site.unit); if (found) return found.z; }
  return ground.heightAt(lon, lat);
}
/** Keeps the place looked at on the ground and the eye above it. Returns whether it is still moving. */
function settle(jump) {
  const want = groundHeight(camera.lon, camera.lat); let moving = false;
  if (want !== null) { const target = want * settings.exaggeration, gap = target - camera.height; if (jump || Math.abs(gap) < 0.05) camera.height = target; else { camera.height += gap * 0.3; moving = true; } }
  // Not on the way somewhere, while the ground there is still coming up to its height.
  if (camera.walking || camera.distance > 200_000 || flying || moving) return moving;
  for (let i = 0; i < 60; i++) {
    const [lon, lat, height] = fromEcef(camera.pose().eye), below = groundHeight(lon, lat);
    if (below === null || height > below * settings.exaggeration + Math.min(30, 1.5 + camera.distance * 0.01) || camera.tilt <= 0) break;
    camera.tilt = Math.max(0, camera.tilt - 1);
  }
  return moving;
}
const sunNow = () => sunAt(solarMoment(settings.day, settings.hour, camera.lon));
function look() {
  const across = settings.points === "height" ? reached : null, span = ground.span(), low = Math.min(span[0], across?.low ?? Infinity), high = Math.max(span[1], across?.high ?? -Infinity), busy = clouds.some(({ drawn }) => drawn), greys = clouds.find(({ bright }) => bright)?.bright || [0, 40000];
  return {
    ground: settings.ground, points: Math.max(0, POINT_COLORS.findIndex(([id]) => id === settings.points)), buildings: settings.ground === 1 ? 2 : settings.base === "plain" ? 1 : 0, size: settings.size, low, high: Math.max(high, low + 1), over: reached ? Math.max(5, Math.ceil(reached.over / 5) * 5) : 45,
    exaggeration: settings.exaggeration, relief: 0.8, haze: settings.haze, yield: busy ? 1 : 0, dim: greys[0], bright: greys[1], markAssumed: settings.markAssumed, showEstimated, classes: classTexels({ hideClasses: [...hiddenClasses] }),
  };
}
const photoBase = () => (BASES[settings.base].photo ? settings.base : "satellite");
const lidarShows = () => settings.lidar && !camera.walking ? camera.distance < REACH : settings.lidar;

/** The parts of the picture that buttons, and on phones the panel, cover, so no name is written under them. */
let rooms = [];
function measureRooms() { const { left: x, top: y } = canvas.getBoundingClientRect(); rooms = ["panel", "controls", "state"].map((id) => { const { left, top, right, bottom } = $(id).getBoundingClientRect(); return [left - x, top - y, right - x, bottom - y]; }); }
const pace = new Pace();
let reached = null, measured = 0;
function frame(now) {
  waiting = 0;
  if (!renderer) return;
  const seconds = lastTime ? Math.min(0.1, (now - lastTime) / 1000) : 0; let live = false;
  if (flying) {
    flying.t += seconds / flying.way.seconds; const { height, ...view } = flying.way.at(flying.t); camera.set(flying.t < 0.6 ? { ...view, height } : view); live = true;
    if (flying.t >= 1) { const { done } = flying; flying = null; done?.(); }
  }
  if (turning && !flying) { camera.heading = (camera.heading + seconds * turning.speed) % 360; live = true; }
  if (keysMove(seconds)) live = true;
  if (settle(false)) live = true;
  drawNow();
  // When frames come late while moving, the picture is drawn at fewer pixels, and sharp again at rest.
  if ((live || pointers.size) && lastTime) renderer.scale = pace.saw(now - lastTime, now);
  clearTimeout(resting); resting = setTimeout(rest, 260);
  lastTime = live ? now : 0;
  if (live) redraw();
}
function drawNow(options) {
  const pose = camera.pose(), aspect = canvas.width / canvas.height, height = canvas.height * renderer.scale, ratio = Math.min(2, devicePixelRatio || 1);
  const grounds = ground.select(pose, aspect, height, 250 * (0.55 + 0.45 * ratio) * renderer.scale);
  const drawnClouds = settings.lidar ? clouds.filter(({ off_ }) => !off_) : [], budget = (settings.detail * 1e6) / Math.max(1, drawnClouds.filter(({ drawn }) => drawn).length);
  const dots = lidarShows() ? drawnClouds.flatMap((cloud) => cloud.select(pose, aspect, height, { budget, spacingPx: 1.6, base: photoBase(), raise: settings.exaggeration })) : (drawnClouds.forEach((cloud) => { cloud.drawn = 0; }), []);
  const covered = settings.yieldBuildings && dots.length ? drawnClouds.filter(({ drawn }) => drawn > 20000) : [];
  const hidden = ([west, south, east, north]) => covered.some((cloud) => { const holds = (place) => (cloud.survey ? covers(cloud.survey, place) : cloud.covers(place)); return holds([(west + east) / 2, (south + north) / 2]) && [[west, south], [east, south], [west, north], [east, north]].filter(holds).length >= 3; });
  const solids = buildings.select(camera, pose, aspect, hidden);
  for (const data of datasets) if (data.on && data.solid) solids.push(data.solid);
  const busy = dots.length > 0;
  // Looked at only now and then, so colors do not flicker with every piece that arrives.
  if (!busy) reached = null; else if (!reached || performance.now() - measured > 1500) { reached = reachOf(dots.map(({ reach }) => reach)); measured = performance.now(); }
  for (const tile of grounds) tile.item.yields = busy;
  const sun = sunNow(), up = sunSeen(sun, camera.lon, camera.lat).height, reach = camera.walking ? 260 : camera.distance * 1.15, radius = Math.max(150, 1.3 ** Math.ceil(Math.log(reach) / Math.log(1.3)));
  const shadow = settings.shadows && up > 0.5 && radius < 40_000 ? { center: pose.target, radius, key: `${changes}|${grounds.length}|${solids.length}|${dots.reduce((sum, { count }) => sum + count, 0)}|${settings.exaggeration}|${[...hiddenClasses]}` } : null;
  const scene = {
    pose, sun, shadow, grounds: grounds.map(({ item }) => item), solids, dots, look: look(), radius: Math.hypot(...toEcef(camera.lon, camera.lat, 0)),
    lines: datasets.filter(({ on, pins }) => on && pins).map(({ pins }) => pins), marks: [rulerItem, marker].filter(Boolean),
  };
  camera.eye = fromEcef(pose.eye);
  names.draw(camera, pose, (lon, lat) => { const height = ground.heightAt(lon, lat); return height === null ? null : height * settings.exaggeration; }, { raise: settings.exaggeration, rooms });
  return renderer.draw(scene, options);
}
/** Once the view holds still: a sharp picture, and what there is to know about the place. */
function rest() {
  if (!renderer) return;
  if (pointers.size || flying || turning) return;
  if (pace.rest()) { renderer.scale = 1; redraw(); return; }
  void lookAround(); report(); keepAddress();
}
function report() {
  const drawn = clouds.reduce((sum, cloud) => sum + (settings.lidar && !cloud.off_ ? cloud.drawn : 0), 0), loading = ground.loading + buildings.loading + clouds.reduce((sum, { loading: n = 0 }) => sum + n, 0);
  if (performance.now() > saidUntil) say(loading ? `Loading… ${drawn ? `${many(drawn)} points drawn` : ""}` : drawn ? `${many(drawn)} LiDAR points drawn` : settings.lidar && clouds.length && camera.distance > REACH ? "Zoom in to see LiDAR" : "");
  listClouds(); legend(); sunText(); credits();
  $("buildingNote").textContent = buildings.count ? `${buildings.count.toLocaleString("en-US")} buildings. ${buildings.assumed.toLocaleString("en-US")} have no recorded height and are drawn 5 m tall.` : "";
}
function credits() {
  const lines = [BASES[settings.base].credit, CREDITS.ground, settings.buildings || settings.labels ? `${settings.buildings ? "Buildings" : ""}${settings.buildings && settings.labels ? " and names" : settings.labels ? "Names" : ""}: ${CREDITS.places}` : "", ...new Set(clouds.filter(({ drawn }) => drawn).map(({ survey }) => (survey ? `LiDAR: ${survey.agency}` : "")))];
  $("credits").textContent = lines.filter(Boolean).join(" · ");
}

/* ---------------- Going places ---------------- */
function go(view, done) { stopTurning(); if (camera.walking) walk(false); flying = { t: 0, way: flight(camera.view, { ...camera.view, ...view, height: view.height ?? groundHeight(view.lon, view.lat) ?? 0 }), done }; if (matchMedia("(prefers-reduced-motion: reduce)").matches) flying.t = 1; lastTime = 0; redraw(); }
const viewOf = (box, tilt = 55) => { const lat = (box[1] + box[3]) / 2, wide = Math.hypot((box[2] - box[0]) * 111_320 * Math.cos((lat * Math.PI) / 180), (box[3] - box[1]) * 111_132); return { lon: (box[0] + box[2]) / 2, lat, distance: Math.max(300, wide * 1.15), heading: 0, tilt }; };
function name(title) { $("place").textContent = title; }
function walk(on) {
  if (on === Boolean(camera.walking)) return;
  stopTurning();
  if (on) { const [lon, lat] = buildings.outside(camera.lon, camera.lat); camera.set({ lon, lat }); camera.walking = EYE; camera.tilt = 86; } else { camera.walking = 0; camera.set({ distance: 160, tilt: 62 }); }
  $("walk").setAttribute("aria-pressed", String(on)); hint(); redraw();
}
function stopTurning() { if (!turning) return; turning.recorder?.stop(); turning = false; $("orbit").setAttribute("aria-pressed", "false"); $("film").setAttribute("aria-pressed", "false"); $("film").textContent = "Film a turn"; }
function hint() { $("keys").textContent = ruler ? "Click to add points · Esc to finish" : camera.walking ? "Drag to look · W A S D to walk · Shift to run · Esc to stop" : "Drag to move · Right-drag to turn and tilt · Scroll to zoom · Double-click to go there"; }

/* ---------------- LiDAR ---------------- */
const loadSurveys = () => (surveysLoading ??= fetch(new URL("./surveys.json", import.meta.url)).then((response) => { if (!response.ok) throw new Error(`The list of surveys could not be read (HTTP ${response.status}).`); return response.json(); }).then(({ surveys: rows }) => (surveys = rows.map(readSurvey))).catch((error) => { surveysLoading = null; throw error; }));
const tools = () => ({ crew, renderer, onChange: changed }), opening = new Set(), refused = new Set();
async function addCloud(source, { fly = false, auto = false } = {}) {
  const key = source.url || source.file?.name;
  const same = clouds.find((cloud) => cloud.key === key && !source.file);
  if (same) { same.off_ = false; if (!auto) same.auto = false; if (fly) go(viewOf(same.box)); changed(); return same; }
  if (opening.has(key)) return null;
  opening.add(key); say(`Opening ${source.title || "the survey"}…`, { hold: 20000 });
  try {
    const cloud = await openCloud(source, tools(), { base: photoBase(), tell: (text, share) => say(text, { share: share ?? null, hold: 60000 }) });
    Object.assign(cloud, { auto, off_: false }); cloud.bright = [0, cloud.rgbMax === 255 ? 255 : 30000];
    clouds.push(cloud); settings.lidar = true; $("lidarOn").checked = true; say("");
    if (fly || (!auto && !cloud.covers([camera.lon, camera.lat]))) { go(viewOf(cloud.box)); name(cloud.title); }
    changed(); listClouds(); return cloud;
  } catch (error) { if (auto) refused.add(key); throw error; } finally { opening.delete(key); }
}
const sourceOf = (survey) => ({ url: survey.url, title: survey.title, survey });
function dropCloud(cloud) { clouds = clouds.filter((other) => other !== cloud); cloud.close(); if (cloud.auto && cloud.url) refused.add(cloud.url); changed(); listClouds(); }

let lastPlace = "";
/** Lists the surveys at the place in view, and opens the newest one when asked to follow. */
async function lookAround(force = false) {
  const place = [camera.lon, camera.lat], near = camera.walking || camera.distance < 60_000, key = `${place.map((value) => value.toFixed(3))}|${near}|${clouds.length}|${settings.auto}|${settings.lidar}`;
  if (!force && key === lastPlace) return;
  lastPlace = key;
  if (!near) { $("here").innerHTML = '<li class="note">Zoom in to a place to see which surveys cover it.</li>'; return; }
  try { await loadSurveys(); } catch (error) { $("here").innerHTML = `<li class="note">${escapeHtml(error.message)}</li>`; return; }
  const found = surveysAt(surveys, place);
  $("here").innerHTML = found.slice(0, 8).map((survey) => {
    const open = clouds.some(({ url }) => url === survey.url), facts = [survey.agency, survey.year, survey.quality === null ? "" : `quality level ${survey.quality}`, survey.points ? `${many(survey.points)} points` : ""].filter(Boolean).join(" · ");
    return `<li><div><strong>${escapeHtml(survey.title)}</strong>${open ? '<span class="note">Open</span>' : `<button type="button" class="small" data-survey="${escapeHtml(survey.id)}">Show</button>`}</div><p class="note">${escapeHtml(facts)}${survey.folder ? ` · <a href="${escapeHtml(survey.folder)}/" target="_blank" rel="noopener">LAZ files at USGS</a>` : ""}</p></li>`;
  }).join("") || '<li class="note">No streamed survey covers this place, so you see the terrain model. USGS may still have files to download, below.</li>';
  if (!settings.auto || !settings.lidar || (!camera.walking && camera.distance > 9000)) return;
  if (clouds.some((cloud) => !cloud.off_ && (cloud.survey ? covers(cloud.survey, place) : cloud.covers(place)))) return;
  const next = found.find(({ url }) => !refused.has(url));
  if (!next || opening.size) return;
  // Surveys that followed along and are now out of view give their memory back.
  for (const cloud of clouds.filter(({ auto, drawn }) => auto && !drawn)) { clouds = clouds.filter((other) => other !== cloud); cloud.close(); }
  addCloud(sourceOf(next), { auto: true }).then(() => { lastPlace = ""; }, (error) => { console.warn(error); say(""); lastPlace = ""; void lookAround(); });
}
function listClouds() {
  $("clouds").innerHTML = clouds.map((cloud, i) => {
    const notes = [...cloud.notes]; if (cloud.failed) notes.push(`${cloud.failed} parts could not be read.`);
    if (cloud.off !== null && Math.abs(cloud.off) <= 25) notes.push(`Its ground lies ${centimetres(Math.abs(cloud.off))} ${cloud.off >= 0 ? "above" : "below"} the terrain model here.`);
    return `<li><div><label class="check"><input type="checkbox" data-cloud="${i}" ${cloud.off_ ? "" : "checked"} /><strong>${escapeHtml(cloud.title)}</strong></label><button type="button" class="small" data-go="${i}">Go</button><button type="button" class="small" data-drop="${i}" aria-label="Remove ${escapeHtml(cloud.title)}">×</button></div><p class="note">${escapeHtml([cloud.kind, cloud.label, `${many(cloud.total)} points`].filter(Boolean).join(" · "))}${notes.length ? `<br />${escapeHtml(notes.join(" "))}` : ""}</p></li>`;
  }).join("");
}
$("lidar").addEventListener("click", (event) => {
  const button = event.target.closest("button"); if (!button) return;
  const { survey, go: at, drop } = button.dataset;
  if (survey) { button.disabled = true; addCloud(sourceOf(surveys.find(({ id }) => id === survey))).catch(complain).finally(() => { button.disabled = false; return lookAround(true); }); }
  if (at) go(viewOf(clouds[at].box)); if (drop) { dropCloud(clouds[drop]); void lookAround(true); }
});
$("clouds").addEventListener("change", (event) => { const cloud = clouds[event.target.dataset.cloud]; if (cloud) { cloud.off_ = !event.target.checked; changed(); } });
$("files").addEventListener("click", async (event) => {
  const button = event.currentTarget; button.disabled = true; $("fileList").innerHTML = '<p class="note">Asking The National Map…</p>';
  try {
    const files = await filesAt([camera.lon, camera.lat]);
    $("fileList").innerHTML = files.length ? `<p class="note">USGS does not let web pages read these files. Download one, then drop it here.</p><ul class="rows">${files.slice(0, 12).map(({ title, url, bytes, year }) => `<li><a href="${escapeHtml(url)}" rel="noopener">${escapeHtml(title)}</a><p class="note">${[year ? `Published ${year}` : "", bytes ? `${Math.round(bytes / 1e6)} MB` : ""].filter(Boolean).join(" · ")}</p></li>`).join("")}</ul>` : '<p class="note">USGS lists no LiDAR files here.</p>';
  } catch (error) { $("fileList").innerHTML = `<p class="note">${escapeHtml(error.message)}</p>`; } finally { button.disabled = false; }
});
/** A rockyweb address opens the streaming copy of the same survey, at the tile it names. */
async function openAddress(text) {
  const address = text.trim(), rocky = readRockyweb(address);
  if (!rocky) { if (!/^https?:\/\//i.test(address)) throw new Error("Paste a full address, starting with https://."); return addCloud({ url: address }, { fly: true }).catch((error) => { throw error.message === "Failed to fetch" || error.name === "TypeError" ? new Error("That address could not be read. It may be wrong, or its server may not let web pages read it. If it is a file, download it and drop it here.") : error; }); }
  if (!rocky.names.length) throw new Error("That is the list of all projects. Open one project's folder and paste its address.");
  await loadSurveys();
  const found = surveysForRockyweb(surveys, rocky);
  if (!found.length) throw new Error(`USGS has no streaming copy of ${rocky.names[0]}, and web pages cannot read files on rockyweb. Download a LAZ file from there and drop it here.`);
  say("Finding the tile…", { hold: 15000 });
  const place = rocky.file ? await placeOfFile(rocky.file).catch(() => null) : null, survey = (place && found.find((one) => covers(one, place))) || found[0];
  await addCloud(sourceOf(survey), { fly: !place });
  if (place) { go({ lon: place[0], lat: place[1], distance: 1400, tilt: 58 }); name(rocky.file); }
  const more = found.length > 1 ? ` The folder holds ${found.length} surveys. The others are listed below the address.` : "";
  $("openList").innerHTML = found.length > 1 ? `<ul class="rows">${found.map((one) => `<li><div><strong>${escapeHtml(one.title)}</strong><button type="button" class="small" data-survey="${escapeHtml(one.id)}">Show</button></div></li>`).join("")}</ul>` : "";
  say(`Opened the streaming copy of ${survey.title}.${rocky.file && !place ? " The tile itself could not be placed, so you see the whole survey." : ""}${more}`, { hold: 9000 });
}
$("open").addEventListener("submit", (event) => { event.preventDefault(); if ($("address").value.trim()) openAddress($("address").value).catch(complain); });

const rampStyle = `background:linear-gradient(90deg,${ELEVATION_RAMP.join(",")})`, rampHtml = (from, to) => `<div class="ramp" style="${rampStyle}"></div><div class="ends"><span>${from}</span><span>${to}</span></div>`;
let legendKey = "";
function legend() {
  const shown = clouds.filter(({ off_ }) => !off_), counts = new Float64Array(256), { low, high, over } = look();
  shown.forEach((cloud) => cloud.classCounts.forEach((n, code) => { counts[code] += n; }));
  const total = counts.reduce((a, b) => a + b, 0), codes = [...counts.keys()].filter((code) => counts[code]);
  let html = "";
  if (settings.points === "height") html = rampHtml(metres(low), metres(high)); else if (settings.points === "over") html = rampHtml("Ground", `${over} m and more`) + '<p class="note">Counted from the terrain model.</p>';
  else if (settings.points === "intensity") html = '<div class="ramp" style="background:linear-gradient(90deg,#141414,#fff)"></div><div class="ends"><span>Weak return</span><span>Strong</span></div>';
  else if (settings.points === "returns") html = `<ul class="legend">${RETURN_COLORS.map(([label, color]) => `<li><label><i style="background:${color}"></i>${label}</label></li>`).join("")}</ul>`;
  else if (settings.points === "photo" && shown.length && !shown.some(({ has }) => has.rgb)) html = '<p class="note">This survey has no colors of its own. These come from the aerial picture, taken on another day.</p>';
  // Classes can be hidden in every colouring.
  if (codes.length > 1 || settings.points === "class") html += `<h2>Classes</h2><ul class="legend">${codes.map((code) => { const { label, color } = classInfo(code), share = (counts[code] / total) * 100; return `<li><label><input type="checkbox" data-class="${code}" ${hiddenClasses.has(code) ? "" : "checked"} />${settings.points === "class" ? `<i style="background:${color}"></i>` : ""}${escapeHtml(label === "User defined" ? `${label} (${code})` : label)}<span>${share < 1 ? "<1" : Math.round(share)}%</span></label></li>`; }).join("")}</ul>`;
  if (html !== legendKey) { legendKey = html; $("legend").innerHTML = html; }
  $("groundLegend").innerHTML = settings.ground === 1 ? rampHtml(metres(low), metres(high)) : settings.ground === 2 ? rampHtml("Level", "60° and steeper") : "";
}
$("legend").addEventListener("change", (event) => { const code = Number(event.target.dataset.class); if (event.target.checked) hiddenClasses.delete(code); else hiddenClasses.add(code); changed(); });

/* ---------------- My data ---------------- */
async function addData(json, title, color, options = {}) {
  const data = readData(json, title), entry = { ...data, color: color || nextColor(datasets.length), field: "", scale: 1, on: true, ...options };
  datasets.push(entry); showTool("mine"); await shapeData(entry); listData(); return entry;
}
let shaping = Promise.resolve();
const shapeData = (entry) => (shaping = shaping.catch(() => {}).then(async () => {
  const places = footingsOf(entry, entry), heights = places.length ? await crew.run("heights", { places }, { rank: () => -900 }) : [];
  const made = standing(entry, entry, heights);
  renderer.free(entry.solid); renderer.free(entry.pins);
  entry.solid = made.solid ? renderer.solid(made.solid) : null; entry.pins = made.pins.length ? renderer.lines(made.pins, toEcef(entry.middle?.[0] ?? (entry.box[0] + entry.box[2]) / 2, (entry.box[1] + entry.box[3]) / 2, 0)) : null;
  await crew.all("drape", { shapes: datasets.filter(({ on }) => on).flatMap((data) => drapeOf(data, data)) });
  ground.refresh(); changed();
}));
function listData() {
  $("data").innerHTML = datasets.map((data, i) => `<li><div><label class="check"><input type="checkbox" data-on="${i}" ${data.on ? "checked" : ""} /><strong>${escapeHtml(data.title)}</strong></label><input type="color" data-color="${i}" value="${data.color}" aria-label="Color" /><button type="button" class="small" data-go="${i}">Go</button><button type="button" class="small" data-drop="${i}" aria-label="Remove ${escapeHtml(data.title)}">×</button></div>
    <p class="note">${data.features.length.toLocaleString("en-US")} shapes${data.left ? `, and ${data.left.toLocaleString("en-US")} more left out` : ""}</p>
    ${data.fields.length ? `<label class="field">Raise by <select data-field="${i}"><option value="">Nothing</option>${data.fields.map(({ name: field }) => `<option ${field === data.field ? "selected" : ""}>${escapeHtml(field)}</option>`).join("")}</select></label>` : ""}
    ${data.field ? `<label class="field">Metres for each unit <input type="text" inputmode="decimal" data-scale="${i}" value="${data.scale}" /></label>${(({ low, high }) => rampHtml(low.toLocaleString("en-US"), high.toLocaleString("en-US")))(data.fields.find(({ name: field }) => field === data.field))}` : ""}</li>`).join("");
}
$("data").addEventListener("change", (event) => {
  const { on, color, field, scale } = event.target.dataset, data = datasets[on ?? color ?? field ?? scale]; if (!data) return;
  if (on) data.on = event.target.checked; if (color) data.color = event.target.value;
  if (field) { data.field = event.target.value; const chosen = data.fields.find((one) => one.name === data.field); data.scale = chosen ? fittingScale(chosen, data.box) : 1; }
  if (scale && Number(event.target.value) > 0) data.scale = Number(event.target.value);
  listData(); shapeData(data).catch(complain);
});
$("data").addEventListener("click", (event) => { const { go: at, drop } = event.target.dataset; if (at) go(viewOf(datasets[at].box)); if (drop) { const [data] = datasets.splice(drop, 1); renderer.free(data.solid); renderer.free(data.pins); listData(); shaping = shaping.catch(() => {}).then(() => crew.all("drape", { shapes: datasets.filter(({ on }) => on).flatMap((one) => drapeOf(one, one)) })).then(() => ground.refresh()); changed(); } });
async function addDataAddress(url, title, { where, color } = {}) {
  let response;
  try { response = await fetch(geoJsonAddress(url, where)); } catch { throw new Error(`${new URL(url).hostname} does not let web pages read this data, or is offline.`); }
  if (!response.ok) throw new Error(`The data could not be read (HTTP ${response.status}).`);
  const json = await response.json(); if (json.error) throw new Error(`The service answered: ${json.error.message}`);
  return addData(json, title || decodeURIComponent(url.split("?")[0].split("/").filter(Boolean).slice(-1)[0] || "Data"), color, { url });
}
$("add").addEventListener("submit", (event) => { event.preventDefault(); const url = $("dataAddress").value.trim(); if (url) addDataAddress(url).then((data) => go(viewOf(data.box)), complain); });

async function openFiles(files) {
  for (const file of files) {
    try {
      if (/\.(geo)?json$/i.test(file.name)) { const data = await addData(JSON.parse(await file.text()), file.name); go(viewOf(data.box)); name(file.name); }
      else if (/\.(laz|las)$/i.test(file.name)) {
        try { await addCloud({ file, title: file.name }, { fly: true }); }
        catch (error) {
          if (!/coordinate system/i.test(error.message)) throw error;
          const crs = prompt(`${file.name} does not say which coordinate system it uses. Enter its EPSG code, such as EPSG:26910.`);
          if (crs) await addCloud({ file, title: file.name, crs: /^\d+$/.test(crs.trim()) ? `EPSG:${crs.trim()}` : crs.trim() }, { fly: true }); else say("");
        }
        name(file.name);
      } else throw new Error(`World cannot open ${file.name}. It reads LAZ, LAS and GeoJSON.`);
    } catch (error) { complain(error); }
  }
}
for (const id of ["browse", "browseData"]) $(id).addEventListener("click", () => $("chooser").click());
$("chooser").addEventListener("change", (event) => { void openFiles([...event.target.files]); event.target.value = ""; });
addEventListener("dragover", (event) => { event.preventDefault(); $("drop").hidden = false; });
addEventListener("dragleave", (event) => { if (!event.relatedTarget) $("drop").hidden = true; });
addEventListener("drop", (event) => { event.preventDefault(); $("drop").hidden = true; void openFiles([...event.dataTransfer.files]); });

/* ---------------- Survey ground ---------------- */
const buildField = (loaded) => new Promise((resolve, reject) => {
  const worker = new Worker(new URL("./field-worker.js", import.meta.url), { type: "module" }), end = (settleWith, value) => { worker.terminate(); settleWith(value); };
  worker.onmessage = ({ data }) => (data.error ? end(reject, new Error(data.error)) : end(resolve, data));
  worker.onerror = (event) => end(reject, new Error(event.message || "The surface could not be built."));
  worker.postMessage({ ground: loaded.ground, held: loaded.held, half: loaded.half });
});
function clearSite() { site = null; renderer.setSite(null); $("accuracy").innerHTML = ""; $("clear").hidden = $("estimatedRow").hidden = true; changed(); }
async function buildSite(half = Number($("siteSize").value) / 2) {
  const center = [camera.lon, camera.lat], cloud = clouds.find((one) => one.source && !one.off_ && (one.survey ? covers(one.survey, center) : one.covers(center)));
  if (!cloud) throw new Error("Survey ground needs a streamed survey here. Show one under LiDAR first.");
  $("build").disabled = true;
  try {
    say("Reading the survey…", { share: 0, hold: 120000 });
    const loaded = await loadSite(cloud, { center, half, onProgress: (share) => say("Reading the survey…", { share: share * 0.8, hold: 120000 }) });
    say("Building the ground…", { share: 0.85, hold: 120000 });
    const built = await buildField(loaded), { splats, grid } = built, [mx, my] = mercator(...center), unit = mercatorScale(center[1]);
    if (!loaded.hasColor) {
      const lons = new Float64Array(splats.count), lats = new Float64Array(splats.count);
      for (let i = 0; i < splats.count; i++) [lons[i], lats[i]] = fromMercator(mx + splats.positions[i * 3] * unit, my - splats.positions[i * 3 + 1] * unit);
      const tints = await crew.run("tint", { lons, lats, spacing: built.cell, base: photoBase() }, { rank: () => -900 });
      for (let i = 0; i < tints.length; i++) splats.colors[i] = tints[i] / 255;
    }
    // The ground nearest the middle is height zero, so the numbers the card gets stay small.
    const middle = readGrid(grid, 0, 0)?.z ?? splats.positions[2], { east, north } = frameAt(...center);
    for (let i = 0; i < splats.count; i++) splats.positions[i * 3 + 2] -= middle;
    // Mercator metres are the sphere's; the ellipsoid's differ by up to 0.7%.
    const s = Math.sin((center[1] * Math.PI) / 180), e2 = 0.00669438, n = 1 / Math.sqrt(1 - e2 * s * s), sx = n * (1 + middle / RADIUS), sy = n ** 3 * (1 - e2) * (1 + middle / RADIUS);
    renderer.setSite({ packed: packSplats(splats), center: toEcef(...center, middle), east: east.map((value) => value * sx), north: north.map((value) => value * sy), height: middle, half, mask: { wide: grid.wide, data: Uint8Array.from(grid.heights, (value) => (Number.isNaN(value) ? 0 : 255)) } });
    site = { center, unit, half, grid, built, cloud: cloud.title };
    describeSite(built, loaded); $("clear").hidden = false; $("estimatedRow").hidden = false; say("The survey ground is in place.", { hold: 5000 }); changed();
  } finally { $("build").disabled = false; if (busyText.endsWith("…")) say(""); }
}
function describeSite({ check, cell, spacing, grid }, { whole, total }) {
  let known = 0, sure = 0;
  grid.heights.forEach((value, i) => { if (!Number.isNaN(value)) { known++; if (!grid.sources[i]) sure++; } });
  const row = (label, found) => (found && found.count >= 100 ? `<tr><td>${label}</td><td>${centimetres(found.median)}</td><td>${centimetres(found.p95)}</td></tr>` : ""), share = (1 - sure / known) * 100;
  $("accuracy").innerHTML = `<table><thead><tr><th>Ground</th><th>Half within</th><th>95% within</th></tr></thead><tbody>${row("All measured", check.measured)}${row("Steeper than 1 in 5", check.sloped)}${row("As drawn", check.drawn)}</tbody></table>
    <p class="note">Checked against ${check.measured.count.toLocaleString("en-US")} ground points that were kept out of the surface. A flat plane would be within ${centimetres(check.plane.p95)}.</p>
    <p class="note">Made from ${many(total)} points${whole ? "" : ". The survey is denser than that here; its finest points were left out"}. Ground points are about ${centimetres(spacing)} apart, with one splat every ${centimetres(cell)}. Nothing finer is made up.</p>
    <p class="note">${share < 0.1 ? "No ground here is estimated." : `${share.toFixed(share < 10 ? 1 : 0)}% of the ground is estimated, because none was measured there: under buildings, trees and water. It is hatched; do not measure on it.`}</p>`;
}
$("build").addEventListener("click", () => buildSite().catch(complain));
$("clear").addEventListener("click", clearSite);
$("showEstimated").addEventListener("change", (event) => { showEstimated = event.target.checked; redraw(); });

/* ---------------- Measuring ---------------- */
function measuring(on) { ruler = on ? [] : null; $("ruler").setAttribute("aria-pressed", String(on)); $("ruler").textContent = on ? "Finish" : "Measure a line"; canvas.classList.toggle("aim", on); if (on) { showLengths(); } hint(); redraw(); }
function showLengths(points = ruler) {
  renderer.free(rulerItem); rulerItem = null;
  if (points?.length) {
    const at = ([lon, lat, height]) => toEcef(lon, lat, height), list = points.map((place) => ({ a: at(place), b: at(place), width: 11, color: [217, 149, 30], height: place[2] }));
    points.slice(1).forEach((place, i) => list.unshift({ a: at(points[i]), b: at(place), width: 3.5, color: [255, 214, 102], height: points[i][2], heightB: place[2] }));
    rulerItem = renderer.lines(list, at(points[0]));
  }
  const legs = (points || []).slice(1).map((place, i) => distances(points[i], place)), sum = (key) => legs.reduce((total, leg) => total + leg[key], 0);
  $("lengths").innerHTML = !points?.length ? '<p class="note">Click points on the ground, buildings or LiDAR.</p>' : legs.length ? `<table><thead><tr><th>Leg</th><th>Straight</th><th>Level</th><th>Rise</th></tr></thead><tbody>${legs.map((leg, i) => `<tr><td>${i + 1}</td><td>${metres(leg.straight)}</td><td>${metres(leg.level)}</td><td>${metres(leg.rise)}</td></tr>`).join("")}${legs.length > 1 ? `<tr><td>All</td><td>${metres(sum("straight"))}</td><td>${metres(sum("level"))}</td><td>${metres(sum("rise"))}</td></tr>` : ""}</tbody></table><p class="note">Straight goes through the air. Level leaves out the height. Not for survey or legal use.</p>` : '<p class="note">Click the next point.</p>';
  redraw();
}
$("ruler").addEventListener("click", () => { measuring(!ruler); });

/* ---------------- Reading the picture ---------------- */
const LABEL = { [KIND.ground]: "Terrain", [KIND.survey]: "Survey ground, measured", [KIND.estimated]: "Survey ground, estimated", [KIND.building]: "Building", [KIND.assumed]: "Building, height guessed", [KIND.data]: "My data", [KIND.line]: "Mark" };
async function pick(event) {
  const box = canvas.getBoundingClientRect(), found = await renderer.pick((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  if (!found) return null;
  const [lon, lat, raised] = fromEcef(found.place);
  return { lon, lat, height: raised / settings.exaggeration, kind: found.kind };
}
let reading = false, readNext = null, away = false;
async function read(event) {
  readNext = event; away = false; if (reading) return; reading = true;
  try {
    while (readNext) {
      const now = readNext; readNext = null; const found = await pick(now); aimed = found;
      if (away) break;
      if (!found) { $("reading").textContent = ""; continue; }
      const below = groundHeight(found.lon, found.lat), over = below === null ? 0 : found.height - below, kind = found.kind >= KIND.point ? `LiDAR, ${classInfo(found.kind - KIND.point).label.toLowerCase()}` : LABEL[found.kind] || "";
      const far = camera.distance > 400_000;
      $("reading").textContent = `${kind} · ${far ? `${Math.round(found.height)} m` : `${found.height.toFixed(1)} m`}${over > 1.5 && found.kind !== KIND.ground ? ` (${over.toFixed(1)} m above ground)` : ""} · ${found.lat.toFixed(far ? 2 : 5)}, ${found.lon.toFixed(far ? 2 : 5)}`;
    }
  } finally { reading = false; }
}

/* ---------------- Hands ---------------- */
const pointers = new Map(); let grab = null, pinch = null, travelled = 0;
const fraction = (event) => { const box = canvas.getBoundingClientRect(); return [((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2]; }, aspectNow = () => canvas.clientWidth / canvas.clientHeight;
const spread = () => { const [a, b] = [...pointers.values()]; return { long: Math.hypot(a[0] - b[0], a[1] - b[1]), angle: Math.atan2(b[1] - a[1], b[0] - a[0]), y: (a[1] + b[1]) / 2 }; };
canvas.addEventListener("pointerdown", (event) => {
  canvas.setPointerCapture(event.pointerId); pointers.set(event.pointerId, [event.clientX, event.clientY]); flying = null; stopTurning(); travelled = 0;
  grab = camera.groundAt(...fraction(event), aspectNow()); pinch = pointers.size === 2 ? spread() : null;
});
for (const kind of ["pointerup", "pointercancel"]) canvas.addEventListener(kind, (event) => {
  if (!pointers.delete(event.pointerId)) return;
  if (pointers.size === 1) { const [x, y] = [...pointers.values()][0]; grab = camera.groundAt(...fraction({ clientX: x, clientY: y }), aspectNow()); }
  redraw();
  if (kind === "pointerup" && travelled < 5 && event.button === 0 && ruler) pick(event).then((found) => { if (found && ruler) { ruler.push([found.lon, found.lat, found.height]); showLengths(); } });
});
canvas.addEventListener("pointermove", (event) => {
  const before = pointers.get(event.pointerId);
  if (!before) { if (event.pointerType === "mouse") void read(event); return; }
  const dx = event.clientX - before[0], dy = event.clientY - before[1]; travelled += Math.abs(dx) + Math.abs(dy);
  pointers.set(event.pointerId, [event.clientX, event.clientY]);
  if (pointers.size === 2 && pinch) { const next = spread(); if (next.long > 0) camera.zoom(pinch.long / next.long); camera.turn(((next.angle - pinch.angle) * 180) / Math.PI, (pinch.y - next.y) * 0.25); pinch = next; }
  else if (camera.walking) camera.turn(-dx * 0.12, dy * 0.12);
  else if (event.buttons === 2 || event.buttons === 4 || event.shiftKey || event.ctrlKey) camera.turn(dx * 0.3, -dy * 0.3);
  else {
    const now = camera.groundAt(...fraction(event), aspectNow());
    if (now && grab) { const east = ((grab[0] - now[0] + 540) % 360) - 180; const cap = Math.max(0.0001, camera.distance / 40_000); camera.set({ lon: camera.lon + Math.max(-cap, Math.min(cap, east)), lat: camera.lat + Math.max(-cap, Math.min(cap, grab[1] - now[1])) }); }
    else if (camera.distance > 1_000_000) camera.set({ lon: camera.lon - dx * 0.2, lat: camera.lat + dy * 0.2 });
  }
  redraw();
});
canvas.addEventListener("pointerleave", () => { away = true; readNext = null; $("reading").textContent = ""; });
canvas.addEventListener("contextmenu", (event) => event.preventDefault());
canvas.addEventListener("wheel", (event) => {
  event.preventDefault(); flying = null;
  const steps = event.deltaMode ? event.deltaY * 30 : event.deltaY, factor = Math.exp(Math.sign(steps) * Math.min(0.3, Math.abs(steps) / 420));
  camera.zoom(factor, aimed && aimed.kind !== KIND.sky && factor < 1 ? [aimed.lon, aimed.lat] : camera.groundAt(...fraction(event), aspectNow())); redraw();
}, { passive: false });
canvas.addEventListener("dblclick", async (event) => { if (ruler) return; const found = await pick(event); if (found) go({ lon: found.lon, lat: found.lat, distance: Math.max(60, camera.distance * 0.35), tilt: Math.max(camera.tilt, 50) }); });

const held = new Set(), MOVES = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] }, TURNS = { KeyQ: [-45, 0], KeyE: [45, 0], KeyR: [0, 30], KeyF: [0, -30] }, ZOOMS = { Equal: 0.35, NumpadAdd: 0.35, Minus: 2.8, NumpadSubtract: 2.8 };
function keysMove(seconds) {
  let moved = false; const fast = held.has("Shift") ? 4 : 1, t = seconds || 0.016;
  for (const key of held) {
    if (MOVES[key]) { const speed = (camera.walking ? 3 : camera.distance * 0.6) * fast * t; const { lon, lat } = camera; camera.slide(MOVES[key][0] * speed, MOVES[key][1] * speed); if (camera.walking && settings.buildings && buildings.inside(camera.lon, camera.lat) && !buildings.inside(lon, lat)) camera.set({ lon, lat }); moved = true; }
    if (TURNS[key]) { camera.turn(TURNS[key][0] * t, TURNS[key][1] * t); moved = true; } if (ZOOMS[key]) { camera.zoom(ZOOMS[key] ** t); moved = true; }
  }
  return moved;
}
canvas.addEventListener("keydown", (event) => { if (event.key === "Shift") { held.add("Shift"); return; } if (event.metaKey || event.ctrlKey || !(MOVES[event.code] || TURNS[event.code] || ZOOMS[event.code])) return; event.preventDefault(); flying = null; stopTurning(); held.add(event.code); redraw(); });
canvas.addEventListener("keyup", (event) => held.delete(event.key === "Shift" ? "Shift" : event.code));
canvas.addEventListener("blur", () => held.clear());
addEventListener("keydown", (event) => { if (event.key !== "Escape") return; if (ruler) measuring(false); else if (camera.walking) walk(false); });

/* ---------------- Buttons and choices ---------------- */
$("closer").addEventListener("click", () => go({ distance: camera.distance / 2.2 })); $("farther").addEventListener("click", () => go({ distance: camera.distance * 2.2 }));
$("north").addEventListener("click", () => { if (camera.walking) { camera.heading = 0; redraw(); } else go({ heading: 0 }); });
$("level").addEventListener("click", () => go({ tilt: camera.tilt > 20 ? 0 : 62 }));
$("walk").addEventListener("click", () => { if (!camera.walking && camera.distance > 5000) { say("Zoom in to a place first, then walk.", { hold: 5000 }); return; } walk(!camera.walking); canvas.focus(); });
$("orbit").addEventListener("click", () => { if (turning) { stopTurning(); return; } flying = null; turning = { speed: 9 }; lastTime = 0; $("orbit").setAttribute("aria-pressed", "true"); redraw(); });
onSkin(() => { if (written) keepAddress(); });
/** What the map is about and where it is, for the skins suggested first. */
for (const button of document.querySelectorAll("[data-skins]")) button.addEventListener("click", () => openSkins({ camera: { center: [camera.lon, camera.lat], zoom: zoomForDistance(camera.distance, canvas.clientHeight, camera.lat) }, layers: datasets.filter(({ on }) => on).map(({ title }) => ({ title, visible: true })) }));

const clockText = (hour) => `${String(Math.floor(hour) % 24).padStart(2, "0")}:${String(Math.round((hour % 1) * 60)).padStart(2, "0")}`;
function sunText() { const { height, bearing } = sunSeen(sunNow(), camera.lon, camera.lat), from = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"][Math.round(bearing / 45) % 8]; $("sunNote").textContent = height > 0 ? `The sun stands ${Math.round(height)}° high in the ${from}. Times are by the sun here, not by the clock.` : "The sun is down here. Times are by the sun here, not by the clock."; }
/** Puts the choices into the controls. */
function show() {
  for (const id of ["labels", "buildings", "yieldBuildings", "markAssumed", "auto", "shadows"]) $(id).checked = settings[id];
  for (const id of ["base", "ground", "points", "size", "detail", "exaggeration", "hour", "day", "haze"]) $(id).value = settings[id];
  $("lidarOn").checked = settings.lidar; $("detailOut").textContent = `${settings.detail} M`; $("exaggerationOut").textContent = `${settings.exaggeration}×`; $("hourOut").textContent = clockText(settings.hour);
}
function choose(key, value) {
  const base = photoBase(); settings[key] = value; show();
  if (key === "base" || key === "labels") ground.refresh();
  if (key === "base" && photoBase() !== base) { clouds.forEach((cloud) => { if (!cloud.has.rgb) cloud.reload?.(); }); buildings.refresh(); }
  if (key === "auto" || key === "lidar") lastPlace = "";
  changed();
}
$("base").innerHTML = Object.entries(BASES).map(([id, { label }]) => `<option value="${id}">${label}</option>`).join(""); $("points").innerHTML = POINT_COLORS.map(([id, label]) => `<option value="${id}">${label}</option>`).join("");
for (const [id, key = id] of [["labels"], ["buildings"], ["yieldBuildings"], ["markAssumed"], ["auto"], ["shadows"], ["lidarOn", "lidar"]]) $(id).addEventListener("change", (event) => choose(key, event.target.checked));
for (const id of ["base", "points"]) $(id).addEventListener("change", (event) => choose(id, event.target.value));
$("ground").addEventListener("change", (event) => choose("ground", Number(event.target.value)));
for (const id of ["size", "detail", "exaggeration", "hour", "haze"]) $(id).addEventListener("input", (event) => choose(id, Number(event.target.value)));
$("day").addEventListener("change", (event) => { if (event.target.value) choose("day", event.target.value); });

$("places").innerHTML = PLACES.map(([label], i) => `<button type="button" data-place="${i}">${label}</button>`).join("") + '<button type="button" data-river>Oregon river, small file</button>';
$("places").addEventListener("click", (event) => { const { place, river } = event.target.dataset; if (place) { go(PLACES[place][1]); name(PLACES[place][0]); } if (river !== undefined) { addCloud(RIVER, { fly: true }).catch(complain); name(RIVER.title); } });
$("search").addEventListener("submit", async (event) => {
  event.preventDefault(); const text = $("query").value.trim(), pair = text.match(/^(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)$/)?.slice(1).map(Number); $("found").hidden = true;
  if (!text) return;
  if (pair && Math.abs(pair[0]) <= 90 && Math.abs(pair[1]) <= 180) { go({ lon: pair[1], lat: pair[0], distance: Math.min(camera.distance, 2500), tilt: 55 }); name(text); return; }
  if (/^https?:\/\//i.test(text)) { openAddress(text).catch(complain); return; }
  say("Searching…", { hold: 10000 });
  try {
    const places = await geocoder.search(text); say("");
    if (!places.length) { say(`Nothing found for “${text}”.`, { hold: 6000 }); return; }
    const visit = ({ label, location: [lon, lat], extent }) => {
      const box = extent && (Array.isArray(extent) ? extent : [extent.xmin, extent.ymin, extent.xmax, extent.ymax]).map(Number), view = box?.every(Number.isFinite) ? viewOf(box) : { distance: 1500 };
      go({ ...view, lon, lat, distance: Math.max(1500, view.distance), tilt: 58 }); name(label.split(",")[0]);
    };
    visit(places[0]);
    if (places.length > 1) { $("found").hidden = false; $("found").innerHTML = places.slice(0, 5).map(({ label }, i) => `<button type="button" class="small" data-i="${i}">${escapeHtml(label)}</button>`).join(""); $("found").onclick = ({ target }) => { if (target.dataset.i) { visit(places[target.dataset.i]); $("found").hidden = true; } }; }
  } catch (error) { complain(error); }
});

/* ---------------- Links and pictures ---------------- */
const worldLink = () => new URL(writeWorldLink({ view: camera.view, ground: camera.height, settings, usual: usualNow, clouds: clouds.filter(({ url, auto, off_ }) => url && !auto && !off_).map(({ url, crs, survey }) => ({ url, crs, id: survey?.id })), walking: Boolean(camera.walking), skin: skinNow() }), location.href.split("#")[0].split("?")[0]).href;
let usualNow = USUAL, written = "";
/** Keeps the address showing the view, so reloading or copying it comes back here. */
function keepAddress() { if (location.hash.startsWith("#map=") && !camera.moved) return; const url = worldLink(); if (url !== written) { written = url; history.replaceState(null, "", url); } }
async function mapLink() {
  const spec = { ...(linkedMap || { version: 1, title: $("place").textContent, layers: [] }) }, zoom = zoomForDistance(camera.walking ? 60 : camera.distance, canvas.clientHeight, camera.lat);
  spec.camera = mapCamera(camera.view, zoom); spec.layers = [...(spec.layers || [])];
  for (const { url, crs, title, auto, off_ } of clouds) if (url && !off_ && !isPrivate(url) && !spec.layers.some((layer) => layer.url === url) && (!auto || !linkedMap)) spec.layers.push({ url, type: "pointcloud", title, ...(crs ? { scene3d: { crs } } : {}) });
  // A link to a map needs a layer; without one, only the place goes back, with a pin.
  if (!spec.layers.length) return new URL(`../#at=${spec.camera.center[1]},${spec.camera.center[0]}`, location.href).href;
  return (await createMapSpecLink(spec, { baseUrl: new URL("../", location.href).href, compress: true })).url;
}
for (const link of document.querySelectorAll(".to-map")) link.addEventListener("click", async (event) => { event.preventDefault(); try { location.href = await mapLink(); } catch (error) { complain(error); } });
$("copy").addEventListener("click", async () => { const url = worldLink(); try { await navigator.clipboard.writeText(url); say(clouds.some(({ url, off_ }) => url && !off_ && isPrivate(url)) ? "Link copied, without the LiDAR whose address holds a key or token." : "Link copied.", { hold: 5000 }); } catch { prompt("Copy this link:", url); } });
const save = (blob, file) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); };
const fileName = (end) => `${$("place").textContent.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "world"}.${end}`;
$("picture").addEventListener("click", () => {
  drawNow();
  // Sources ask to be named wherever their data is shown.
  const copy = document.createElement("canvas"), context = copy.getContext("2d"), text = $("credits").textContent, tall = Math.round(canvas.width / 90) + 6; copy.width = canvas.width; copy.height = canvas.height; context.drawImage(canvas, 0, 0); context.drawImage($("names"), 0, 0, copy.width, copy.height);
  context.font = `${tall - 6}px system-ui, sans-serif`; context.fillStyle = "rgb(0 0 0 / 45%)"; context.fillRect(0, copy.height - tall - 4, copy.width, tall + 4); context.fillStyle = "#fff"; context.fillText(text, 8, copy.height - 8, copy.width - 16);
  copy.toBlob((blob) => save(blob, fileName("png")), "image/png");
});
$("film").addEventListener("click", () => {
  if (turning) { stopTurning(); return; }
  const type = ["video/mp4", "video/webm;codecs=vp9", "video/webm"].find((one) => globalThis.MediaRecorder?.isTypeSupported(one));
  if (!type) { say("This browser cannot record video.", { bad: true, hold: 6000 }); return; }
  const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 16_000_000 }), parts = [];
  recorder.ondataavailable = ({ data }) => { if (data.size) parts.push(data); }; recorder.onstop = () => save(new Blob(parts, { type }), fileName(type.includes("mp4") ? "mp4" : "webm"));
  flying = null; turning = { speed: 24, recorder }; lastTime = 0; recorder.start(); $("film").setAttribute("aria-pressed", "true"); $("film").textContent = "Stop filming"; const mine = turning; setTimeout(() => { if (turning === mine) stopTurning(); }, 15000); redraw();
});

/* ---------------- Starting ---------------- */
async function fromAddress(first) {
  const own = readWorldLink(location.hash, USUAL);
  if (own) {
    Object.assign(settings, { ...usualNow, ...own.settings }); if (!BASES[settings.base]) settings.base = "satellite"; show();
    camera.walking = 0; camera.set(own.view); if (own.walking) { camera.walking = EYE; camera.set({ tilt: own.view.tilt }); $("walk").setAttribute("aria-pressed", "true"); }
    if (!first) ground.refresh();
    if (own.surveys.length) await loadSurveys();
    for (const id of own.surveys) { const survey = surveys.find((one) => one.id === id); if (survey) await addCloud(sourceOf(survey)).catch(complain); }
    for (const cloud of own.clouds) await addCloud(cloud).catch(complain);
    changed(); return;
  }
  const shared = await readShareLocation(location);
  if (!shared) { camera.set({ lon: -100, lat: 34, distance: 14_000_000, heading: 0, tilt: 0 }); if (first) go(PLACES[0][1]); name(PLACES[0][0]); return; }
  // The whole map is kept, so going back to it loses nothing but the old camera.
  linkedMap = shared.kind === "map-spec" ? shared.spec : await decodeMapSpec(new URLSearchParams(location.hash.slice(1)).get("map")).catch(() => null);
  const scene = sceneFromLink(shared); name(scene.title || "Your map"); if (scene.skin) wearSkin(scene.skin);
  if (scene.camera) { const { lon, lat, zoom, heading, tilt } = scene.camera; camera.set({ lon, lat, heading, tilt, distance: distanceForZoom(zoom ?? 12, canvas.clientHeight, lat) }); }
  redraw();
  let placed = Boolean(scene.camera); const troubles = [];
  for (const cloud of scene.clouds) { const opened = await addCloud(cloud, { auto: false }).catch((error) => { troubles.push(error.message); return null; }); if (opened && !placed) { camera.set(viewOf(opened.box)); placed = true; } }
  for (const layer of scene.data) { const data = await addDataAddress(layer.url, layer.title, layer).catch((error) => { troubles.push(error.message); return null; }); if (data && !placed) { go(viewOf(data.box)); placed = true; } }
  if (!placed) go(PLACES[0][1]);
  if (scene.skipped) troubles.push(`${scene.skipped} ${scene.skipped === 1 ? "layer" : "layers"} of your map cannot be drawn in World.`);
  if (troubles.length) say(troubles.join(" "), { hold: 15000 });
}
async function start() {
  settings.day = `${new Date().getFullYear()}-06-21`; usualNow = Object.freeze({ ...USUAL, day: settings.day }); show(); hint(); size();
  say("Starting…", { hold: 20000 });
  renderer = await createRenderer(canvas, { onLost: (message) => { renderer = null; say(`The graphics card stopped (${message || "no reason given"}). Reload the page.`, { bad: true, hold: 1e9 }); } });
  crew = new Crew(); ground = new Ground({ crew, renderer, settings, onChange: changed }); buildings = new Buildings({ crew, renderer, settings, onChange: changed }); names = new Names({ canvas: $("names"), crew, settings, onChange: redraw });
  new ResizeObserver(() => { size(); redraw(); }).observe(canvas); const covering = new ResizeObserver(() => { measureRooms(); redraw(); }); for (const id of ["panel", "controls", "state"]) covering.observe($(id)); say("");
  addEventListener("hashchange", () => fromAddress(false).catch(complain));
  canvas.addEventListener("pointerdown", () => { camera.moved = true; }, { once: true }); canvas.addEventListener("wheel", () => { camera.moved = true; }, { once: true });
  await fromAddress(true);
}

/** For trying things in the console: the parts, and a timed turn round the place. */
globalThis.world = {
  camera, settings, go, choose, openAddress, buildSite, addData, openFiles, pick, get clouds() { return clouds; }, get ground() { return ground; }, get buildings() { return buildings; }, get site() { return site; }, get names() { return names; }, get renderer() { return renderer; }, get link() { return worldLink(); }, mapLink,
  rest, redraw,
  settleNow() { settle(true); return drawNow(); },
  get numbers() { return { tiles: ground.drawn.length, loading: ground.loading + buildings.loading + names.loading + clouds.reduce((sum, { loading = 0 }) => sum + loading, 0), points: clouds.map(({ title, drawn, off, failed, error }) => ({ title, drawn, off, failed, error })), buildings: buildings.count, megabytes: Math.round(renderer.bytes / 1e6), problems: renderer.problems }; },
  async bench(frames = 120, { onScreen = !document.hidden } = {}) {
    const card = [], late = [], heading = camera.heading; let before = 0;
    for (let i = 0; i < frames; i++) {
      // A hidden page gets no frames to time, but the card can still be.
      if (onScreen) { const now = await new Promise(requestAnimationFrame); if (before) late.push(now - before); before = now; }
      camera.heading = (heading + (i * 360) / frames) % 360; settle(true); card.push(await drawNow({ time: true }));
    }
    camera.heading = heading; redraw();
    const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1], worst = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length * 0.95)];
    return { pixels: [canvas.width, canvas.height], frames, cardMs: card[0] === null ? null : { median: middle(card), p95: worst(card) }, betweenFramesMs: late.length ? { median: middle(late), p95: worst(late) } : null };
  },
};
start().catch((error) => { say(error.message, { bad: true, hold: 1e9 }); $("body").inert = true; });
