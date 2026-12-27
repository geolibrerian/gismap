// GISMap World prototype: the ground of one small site, made from its survey and checked against it.
import { fromMercator, mercator, mercatorScale } from "../js/geo-frame.js?v=0.108.0-captures";
import { createMapSpecLink, decodeMapSpec } from "../js/map-spec.js?v=0.110.2-examples";
import { readShareLocation } from "../js/map-share.js?v=0.110.2-examples";
import { createRenderer, packSplats } from "./renderer.js";
import { loadSite, openSurvey } from "./site.js";
import { View, distanceForZoom, groundUnder, nearestGround, readGrid, siteFromLink, zoomForDistance } from "./view.js";

const EXAMPLE = { url: "https://s3.amazonaws.com/hobu-lidar/autzen-classified.copc.laz", title: "Willamette River at Autzen Stadium", center: [-123.0712, 44.0528], zoom: 17.4, heading: 30, tilt: 62 };
const EYE = 1.7;
const $ = (id) => document.getElementById(id);
const canvas = $("view"), view = new View();
const settings = { mode: "photo", survey: true, estimated: true };
let renderer = null, world = null, start = null, waiting = 0, opening = 0;

const say = (text, progress = null) => { $("status").textContent = text; $("progress").hidden = progress === null; if (progress !== null) $("progress").value = progress; };
const centimetres = (value) => (value < 1 ? `${Math.round(value * 100)} cm` : `${value.toFixed(1)} m`);
const place = ([x, y]) => { const [mx, my] = mercator(...world.center); return fromMercator(mx + x * world.unit, my - y * world.unit); };

function size() {
  const ratio = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio)); canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
}
const options = () => ({ ...settings, low: world.low, high: world.high });
function redraw() { if (!waiting && world) waiting = requestAnimationFrame(() => { waiting = 0; if (world) { settle(); renderer.draw(view, options()); } }); }

/** Keeps the eye above the ground, and at eye height on foot. */
function settle() {
  const at = view.walker || view.target, ground = readGrid(world.grid, at[0], at[1]);
  if (ground) at[2] = ground.z + (view.walker ? EYE : 0);
  if (view.walker) return;
  for (let i = 0; i < 30; i++) { const eye = view.eye, below = readGrid(world.grid, eye[0], eye[1]); if (!below || eye[2] > below.z + 0.5) break; view.tilt = Math.max(0, view.tilt - 1); }
}

function reset() {
  walk(false);
  Object.assign(view, { target: [0, 0, 0], heading: start.heading, tilt: Math.min(85, start.tilt), distance: Math.min(world.half * 6, start.zoom === null ? world.half * 2 : distanceForZoom(start.zoom, canvas.clientHeight, world.unit)) });
  redraw();
}

function walk(on) {
  if (on && !view.walker) { const [x, y] = nearestGround(world.grid, view.target[0], view.target[1]) || view.target; view.walker = [x, y, view.target[2]]; view.tilt = 85; }
  if (!on && view.walker) { view.target = [...view.walker]; view.walker = null; view.distance = 60; view.tilt = 65; }
  $("walk").setAttribute("aria-pressed", String(on));
  $("keys").textContent = on ? "Drag to look · W A S D or arrows to walk · Shift to run" : "Drag to turn · Shift-drag or arrows to move · Scroll to zoom";
}

function report({ check, cell, spacing, measured, splats }) {
  const row = (label, found) => (found && found.count >= 100 ? `<tr><td>${label}</td><td>${centimetres(found.median)}</td><td>${centimetres(found.p95)}</td></tr>` : "");
  const share = (1 - splats.areaMeasured) * 100;
  $("accuracy").innerHTML = `<table><thead><tr><th>Ground</th><th>Half within</th><th>95% within</th></tr></thead><tbody>${row("All measured", check.measured)}${row("Steeper than 1 in 5", check.sloped)}${row("As drawn", check.drawn)}</tbody></table>
    <p class="note">Checked against ${check.measured.count.toLocaleString()} ground points that were kept out of the surface. A flat plane would be within ${centimetres(check.plane.p95)}.</p>
    <p class="note">Survey points are about ${centimetres(spacing)} apart and the surface has one splat every ${centimetres(cell)}. Nothing finer is made up.</p>
    <p class="note">${share < 0.1 ? "No ground here is estimated." : `${share.toFixed(share < 10 ? 1 : 0)}% of the ground is estimated, because no ground was measured there: under buildings, trees and water. It is hatched; do not measure on it.`}</p>`;
}

const buildField = (site) => new Promise((resolve, reject) => {
  const worker = new Worker(new URL("./field-worker.js", import.meta.url), { type: "module" });
  const end = (settleWith, value) => { worker.terminate(); settleWith(value); };
  worker.onmessage = ({ data }) => (data.error ? end(reject, new Error(data.error)) : end(resolve, data));
  worker.onerror = (event) => end(reject, new Error(event.message || "The surface could not be built."));
  worker.postMessage({ ground: site.ground, held: site.held, half: site.half });
});

async function open(site) {
  const turn = ++opening;
  $("loaded").hidden = true; $("reading").textContent = ""; $("place").textContent = site.title || "Survey site";
  world = null;
  say("Opening the survey…", 0);
  renderer ??= await createRenderer(canvas, { onLost: (message) => { world = null; renderer = null; say(`The graphics card stopped (${message || "no reason given"}). Reload the page.`); } });
  const survey = await openSurvey(site);
  const [west, south, east, north] = survey.bounds, middle = [(west + east) / 2, (south + north) / 2];
  const inside = site.center && site.center[0] >= west && site.center[0] <= east && site.center[1] >= south && site.center[1] <= north;
  const center = inside ? site.center : middle;
  const half = Math.min(250, Math.max(50, (Number(new URLSearchParams(location.search).get("size")) || 300) / 2));
  const loaded = await loadSite(survey, { center, half, onProgress: (share) => { if (turn === opening) say("Reading the survey…", share * 0.9); } });
  if (turn !== opening) return;
  say("Building the ground…", 0.95);
  const built = await buildField(loaded);
  if (turn !== opening) return;
  const { splats } = built;
  // How much of the ground was measured, by area.
  let known = 0, sure = 0;
  built.grid.heights.forEach((value, i) => { if (!Number.isNaN(value)) { known++; if (!built.grid.sources[i]) sure++; } });
  splats.areaMeasured = sure / known;
  const heights = Float32Array.from(built.grid.heights).filter((value) => !Number.isNaN(value)).sort();
  world = { center, half, unit: loaded.unit, grid: built.grid, url: site.url, crs: site.crs, map: site.map, title: site.title, low: heights[Math.floor(heights.length * 0.02)], high: heights[Math.floor(heights.length * 0.98)] };
  world.numbers = { ...built, splats: splats.count, grid: undefined, areaMeasured: splats.areaMeasured, others: loaded.others.count, held: loaded.held.length / 3 };
  renderer.set(packSplats(splats, loaded.others, { hasColor: loaded.hasColor }));
  if (!loaded.hasColor && settings.mode === "photo") $("mode").value = settings.mode = "shaded";
  report(built);
  say(`${half * 2} m square · ${loaded.total.toLocaleString()} survey points${site.center && !inside ? " · The map's centre is outside this survey, so this is its middle." : ""}`);
  $("loaded").hidden = false;
  start = { zoom: site.zoom ?? null, heading: site.heading || 0, tilt: site.tilt || 0 };
  size(); reset();
}

/** The Map engine menu (js/engine-picker.js) asks for the example when its map has no point cloud. */
const fallsBack = new URLSearchParams(location.search).get("fallback") === "example";
const hasCloud = (shared) => ((shared?.kind === "map-spec" ? shared.spec : shared)?.layers || []).some((entry) => (entry.type || entry.serviceType) === "pointcloud" && entry.url);
const openSafely = (site) => open(site).catch((error) => { world = null; say(error.message); });

async function fromAddress() {
  try {
    const shared = await readShareLocation(location);
    const example = !shared || (fallsBack && !hasCloud(shared));
    $("why").hidden = !(fallsBack && example);
    if (example) return openSafely(EXAMPLE);
    // The whole map is kept, so going back to it loses nothing but the old camera.
    const map = shared.kind === "map-spec" ? shared.spec : await decodeMapSpec(new URLSearchParams(location.hash.slice(1)).get("map"));
    return openSafely({ ...siteFromLink(shared), map });
  } catch (error) { opening++; world = null; $("loaded").hidden = true; $("reading").textContent = ""; $("place").textContent = "This link did not open"; say(error.message); }
}

async function mapLink() {
  const at = view.walker || view.target, [lon, lat] = place(at);
  const camera = { center: [Number(lon.toFixed(6)), Number(lat.toFixed(6))], zoom: Number(Math.min(24, zoomForDistance(view.walker ? 40 : view.distance, canvas.clientHeight, world.unit)).toFixed(2)), heading: Math.round(view.heading), tilt: Math.min(80, Math.round(view.tilt)) };
  const spec = world.map ? { ...world.map, camera } : { version: 1, title: world.title || "Survey site", camera, layers: [{ url: world.url, type: "pointcloud", ...(world.title ? { title: world.title } : {}), ...(world.crs ? { scene3d: { crs: world.crs } } : {}) }] };
  return (await createMapSpecLink(spec, { baseUrl: new URL("../", location.href).href, compress: Boolean(world.map) })).url;
}

/* ---------------- Controls ---------------- */

$("mode").addEventListener("change", (event) => { settings.mode = event.target.value; redraw(); });
$("survey").addEventListener("change", (event) => { settings.survey = event.target.checked; redraw(); });
$("estimated").addEventListener("change", (event) => { settings.estimated = event.target.checked; redraw(); });
$("walk").addEventListener("click", () => { walk(!view.walker); canvas.focus(); redraw(); });
$("reset").addEventListener("click", reset);
$("map").addEventListener("click", async (event) => { event.preventDefault(); if (world) location.href = await mapLink(); });
$("map").href = "../";
$("link").addEventListener("submit", (event) => {
  event.preventDefault();
  let hash = "";
  try { hash = new URL(new FormData(event.target).get("link")).hash; } catch { /* Said below. */ }
  if (!/^#.*map=/.test(hash)) { say("Paste a GISMap Online map link. It contains #map=."); return; }
  if (hash === location.hash) void fromAddress(); else location.hash = hash;
});
addEventListener("hashchange", () => void fromAddress());
new ResizeObserver(() => { size(); redraw(); }).observe(canvas);

const pointers = new Map();
let spread = 0;
const spreadOf = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
canvas.addEventListener("pointerdown", (event) => { canvas.setPointerCapture(event.pointerId); pointers.set(event.pointerId, [event.clientX, event.clientY]); if (pointers.size === 2) spread = spreadOf(); });
for (const name of ["pointerup", "pointercancel"]) canvas.addEventListener(name, (event) => pointers.delete(event.pointerId));
canvas.addEventListener("pointermove", (event) => {
  if (!world) return;
  const before = pointers.get(event.pointerId);
  if (!before) { if (event.pointerType === "mouse") read(event); return; }
  const dx = event.clientX - before[0], dy = event.clientY - before[1];
  pointers.set(event.pointerId, [event.clientX, event.clientY]);
  if (pointers.size === 2) { const now = spreadOf(); if (now > 0) view.zoom(spread / now); spread = now; }
  else if ((event.shiftKey || event.buttons === 2) && !view.walker) { const metres = (2 * view.distance * Math.tan(0.32175)) / canvas.clientHeight; view.slide(-dx * metres, dy * metres / Math.max(0.3, Math.cos((view.tilt * Math.PI) / 180)), world.half); }
  else if (view.walker) view.turn(-dx * 0.12, dy * 0.12);
  else view.turn(dx * 0.3, -dy * 0.3);
  redraw();
});
canvas.addEventListener("contextmenu", (event) => event.preventDefault());
canvas.addEventListener("wheel", (event) => { event.preventDefault(); if (world) { view.zoom(Math.exp(Math.sign(event.deltaY) * Math.min(0.25, Math.abs(event.deltaY) / 500))); redraw(); } }, { passive: false });

function read(event) {
  const box = canvas.getBoundingClientRect(), x = ((event.clientX - box.left) / box.width) * 2 - 1, y = 1 - ((event.clientY - box.top) / box.height) * 2;
  const found = groundUnder(world.grid, view.eye, view.ray(x, y, box.width / box.height));
  if (!found) { $("reading").textContent = ""; return; }
  const [lon, lat] = place([found.x, found.y]);
  $("reading").textContent = `Ground ${found.z.toFixed(2)} m, ${found.source ? "estimated" : "measured"} · ${lat.toFixed(6)}, ${lon.toFixed(6)}`;
}

const held = new Set(), MOVES = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
let last = 0;
function move(seconds) {
  const speed = (view.walker ? 2.5 : view.distance * 0.5) * (held.has("Shift") ? 4 : 1) * seconds;
  for (const key of held) if (MOVES[key]) view.slide(MOVES[key][0] * speed, MOVES[key][1] * speed, world.half, world.grid);
  redraw();
}
function step(now) {
  if (!world || ![...held].some((key) => MOVES[key])) { last = 0; return; }
  if (last) move(Math.min(0.1, (now - last) / 1000));
  last = now; requestAnimationFrame(step);
}
canvas.addEventListener("keydown", (event) => { if (event.key === "Shift") { held.add("Shift"); return; } if (!MOVES[event.code] || event.metaKey || event.ctrlKey) return; event.preventDefault(); const idle = ![...held].some((key) => MOVES[key]); if (!world) return; held.add(event.code); if (idle) { move(0.08); requestAnimationFrame(step); } });
canvas.addEventListener("keyup", (event) => held.delete(event.key === "Shift" ? "Shift" : event.code));
canvas.addEventListener("blur", () => held.clear());

/** For trying things in the console: the numbers behind the panel, and a timed turn round the site. */
globalThis.world = {
  view, redraw, mapLink, drawNow: () => { settle(); renderer.draw(view, options()); }, get numbers() { return world?.numbers; }, get grid() { return world?.grid; }, get graphicsBytes() { return renderer?.bytes; },
  async bench(frames = 120, { onScreen = !document.hidden } = {}) {
    const card = [], gaps = [], heading = view.heading;
    let before = 0;
    for (let i = 0; i < frames; i++) {
      // A hidden page gets no frames to time, but the card can still be.
      if (onScreen) { const now = await new Promise(requestAnimationFrame); if (before) gaps.push(now - before); before = now; }
      view.heading = (heading + (i * 360) / frames) % 360; settle();
      card.push(await renderer.draw(view, { ...options(), time: true }));
    }
    view.heading = heading; redraw();
    const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1], worst = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length * 0.95)];
    return { pixels: [canvas.width, canvas.height], frames, cardMs: card[0] === null ? null : { median: middle(card), p95: worst(card) }, betweenFramesMs: gaps.length ? { median: middle(gaps), p95: worst(gaps) } : null };
  },
};
void fromAddress();
