// What an address asks World to show: its own links (#at=…) and GISMap Online map links (#map=…).
import { DEFAULT_SKIN } from "../js/skin-catalog.js?v=0.110.0-skins";

const number = (value) => (value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null);
const round = (value, places) => Number(value.toFixed(places));
const streams = (url) => /(\.copc\.laz|\/ept\.json)$/i.test(String(url || "").split(/[?#]/)[0]);
const FEATURES = /\/(FeatureServer|MapServer)\/\d+\/?(\?.*)?$/i;

/** Whether an address carries a password, token or signature, which must not travel in a link. */
export function isPrivate(address) {
  try { const url = new URL(address); return Boolean(url.username || url.password) || [...url.searchParams.keys()].some((key) => /token|key|secret|passw|pwd|auth|credential|sig(nature)?$/i.test(key)); } catch { return false; }
}

/** World's own link: the view and the choices that differ from the usual ones. */
export function writeWorldLink({ view, ground = 0, settings = {}, usual = {}, clouds = [], walking = false, skin = "" }) {
  const { lon, lat, distance, heading, tilt } = view, params = new URLSearchParams();
  params.set("at", [round(lat, 6), round(lon, 6), round(distance, distance < 100 ? 1 : 0), Math.round(heading), Math.round(tilt), Math.round(ground)].join(","));
  if (walking) params.set("walk", "1");
  if (skin && skin !== DEFAULT_SKIN) params.set("skin", skin);
  for (const [key, value] of Object.entries(settings)) if (value !== usual[key]) params.set(key, typeof value === "boolean" ? (value ? "1" : "0") : String(value));
  for (const cloud of clouds) if (cloud.id || !isPrivate(cloud.url)) params.append(cloud.id ? "survey" : "cloud", cloud.id || (cloud.crs ? `${cloud.url} ${cloud.crs}` : cloud.url));
  return `#${params.toString().replaceAll("%2C", ",").replaceAll("%2F", "/").replaceAll("%3A", ":")}`;
}
/** Reads it back: { view, walking, settings, surveys, clouds }, or null when the address is not one. */
export function readWorldLink(hash, usual = {}) {
  const params = new URLSearchParams(String(hash || "").replace(/^#/, "")), at = params.get("at")?.split(",").map(number);
  if (!at || at.length < 2 || at[0] === null || at[1] === null || Math.abs(at[0]) > 90 || Math.abs(at[1]) > 180) return null;
  const settings = {};
  for (const [key, normal] of Object.entries(usual)) {
    const value = params.get(key);
    if (value === null) continue;
    if (typeof normal === "boolean") settings[key] = value === "1"; else if (typeof normal === "number") { if (number(value) !== null) settings[key] = Number(value); } else settings[key] = value;
  }
  const clouds = params.getAll("cloud").map((value) => { const [url, ...crs] = value.split(" "); return { url, ...(crs.length ? { crs: crs.join(" ") } : {}) }; }).filter(({ url }) => /^https?:\/\//i.test(url));
  return { view: { lat: at[0], lon: at[1], distance: at[2] ?? 1500, heading: at[3] ?? 0, tilt: at[4] ?? 60, height: at[5] ?? 0 }, walking: params.get("walk") === "1", settings, surveys: params.getAll("survey"), clouds };
}

/**
 * What World can show of a map link: { title, skin, camera, clouds, data, skipped }. `shared` is
 * readShareLocation's answer. `camera` is null when the map fits its layers. `skipped` counts
 * layers World cannot draw.
 */
export function sceneFromLink(shared) {
  const map = shared?.kind === "map-spec" ? shared.spec : shared, clouds = [], data = []; let skipped = 0;
  for (const layer of map?.layers || []) {
    const type = layer.type || layer.serviceType, title = layer.title || "", url = layer.url;
    if (type === "pointcloud" && url && streams(url)) clouds.push({ url, crs: layer.scene3d?.crs, title });
    else if (url && (type === "geojson" || /\.geojson$/i.test(url.split(/[?#]/)[0]) || FEATURES.test(url))) data.push({ url, title, where: layer.where, color: colorOf(layer) });
    else skipped++;
  }
  const from = Array.isArray(map?.camera?.center) ? map.camera : null, center = from?.center.map(Number);
  const zoom = number(from?.zoom) ?? (number(from?.scale) ? Math.log2(591657550.5 / Number(from.scale)) : null);
  return { title: map?.title || "", skin: map?.skin && map.skin !== DEFAULT_SKIN ? map.skin : "", camera: center?.every(Number.isFinite) ? { lon: center[0], lat: center[1], zoom, heading: number(from.heading) ?? 0, tilt: number(from.tilt) ?? 0 } : null, clouds, data, skipped };
}
/** One colour for a layer: its simple symbol's, when it has one. */
function colorOf(layer) {
  const color = layer.renderer?.symbol?.color ?? layer.renderer?.color;
  if (Array.isArray(color) && color.length >= 3) return `#${color.slice(0, 3).map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0")).join("")}`;
  return /^#[0-9a-f]{6}$/i.test(color || "") ? color : null;
}

/** The camera of a map's view, for a map link. */
export const mapCamera = ({ lon, lat, heading, tilt }, zoom) => ({ center: [round(lon, 6), round(lat, 6)], zoom: round(Math.max(0, Math.min(24, zoom)), 2), heading: Math.round(heading), tilt: Math.min(80, Math.round(tilt)) });
