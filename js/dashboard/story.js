// Bookmarks, tours and briefings in dashboards. Each becomes a list of
// "stops": a saved view with optional words, an image and (for briefing
// slides) content blocks. Story widgets keep a copy of their stops in their
// settings, so an exported dashboard still has them; the studio refreshes the
// copy from the GISMap project while it is open (dashboard.syncStory).
import { stripUrlCredentials } from "../project-privacy.js?v=0.62.7-save-all";
import { safeUrl } from "./widgets.js?v=0.3.9-filters";

export const STORY_TYPES = Object.freeze(["bookmarks", "tour", "briefing"]);
export const MAX_STOPS = 100;
const MAX_BLOCKS = 12;
const BLOCK_TYPES = new Set(["text", "facts", "stat", "list", "links", "images", "place"]);
const STATS = new Set(["count", "sum", "average", "min", "max"]);
const FIELD = /^[A-Za-z_][\w.]{0,127}$/;

const text = (value, max) => typeof value === "string" ? value.slice(0, max) : "";
const finite = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
const isObject = (value) => value != null && typeof value === "object" && !Array.isArray(value);
const cleanUrl = (value) => { const url = safeUrl(value); return url ? stripUrlCredentials(url).url : null; };

/** Numbers, short strings and booleans from a camera object, nested at most three deep. */
function plainCamera(value, depth = 0) {
  if (!isObject(value) || depth > 3) return null;
  const out = {};
  for (const [key, item] of Object.entries(value).slice(0, 20)) {
    if (!/^\w{1,40}$/.test(key)) continue;
    if (finite(item) != null || typeof item === "boolean") out[key] = item;
    else if (typeof item === "string" && item.length <= 80) out[key] = item;
    else if (Array.isArray(item) && item.length <= 4 && item.every((entry) => finite(entry) != null)) out[key] = [...item];
    else if (isObject(item)) { const nested = plainCamera(item, depth + 1); if (nested) out[key] = nested; }
  }
  return Object.keys(out).length ? out : null;
}

/**
 * A saved view, as the map's getViewState and restoreView use it: centre,
 * zoom, heading and tilt, and for 3D scenes the camera. Null when unusable.
 */
export function normalizeView(view) {
  if (!isObject(view)) return null;
  const center = Array.isArray(view.center) ? view.center.slice(0, 2).map(Number) : null;
  const hasCenter = center?.length === 2 && center.every(Number.isFinite) && Math.abs(center[0]) <= 180 && Math.abs(center[1]) <= 90;
  const camera = isObject(view.camera) && isObject(view.camera.position) ? plainCamera(view.camera) : null;
  if (!hasCenter && !camera) return null;
  return {
    ...(hasCenter ? { center, zoom: Math.min(24, Math.max(0, finite(view.zoom) ?? 12)) } : {}),
    heading: finite(view.heading) ?? 0,
    tilt: Math.min(90, Math.max(0, finite(view.tilt) ?? 0)),
    ...(camera ? { camera } : {}),
  };
}

function normalizeBlock(block) {
  if (!isObject(block)) return null;
  if (!BLOCK_TYPES.has(block.type)) return { type: "unsupported", label: text(String(block.type || ""), 40) };
  if (block.type === "text") return { type: "text", markdown: text(block.markdown, 4000) };
  if (block.type === "facts") return { type: "facts", fields: (Array.isArray(block.fields) ? block.fields : []).map(String).filter((name) => FIELD.test(name)).slice(0, 12) };
  if (block.type === "stat") {
    const pinned = isObject(block.pinned) && (block.pinned.value === null || finite(block.pinned.value) != null) ? { value: block.pinned.value, computedAt: text(block.pinned.computedAt, 40) } : null;
    return {
      type: "stat",
      stat: STATS.has(block.stat) ? block.stat : "count",
      field: FIELD.test(block.field || "") ? block.field : null,
      label: text(block.label, 80),
      // A figure over one of the briefing's saved queries is worked out in Briefing mode; the dashboard shows its pinned value.
      ...(block.queryRef || block.query ? { query: true } : {}),
      ...(pinned ? { pinned } : {}),
    };
  }
  if (block.type === "list") return { type: "list", items: (Array.isArray(block.items) ? block.items : []).map((item) => text(item, 300)).filter(Boolean).slice(0, 12) };
  if (block.type === "links") return { type: "links", links: (Array.isArray(block.links) ? block.links : []).map((link) => ({ label: text(link?.label, 120), url: cleanUrl(link?.url) })).filter((link) => link.url).slice(0, 8) };
  if (block.type === "images") return { type: "images", images: (Array.isArray(block.images) ? block.images : []).map((image) => ({ url: cleanUrl(image?.url), alt: text(image?.alt, 200), caption: text(image?.caption, 300) })).filter((image) => image.url).slice(0, 6) };
  return { type: "place", label: text(block.label, 120) };
}

/** A layer key with any credentials taken out of its service address. */
function cleanKey(key) {
  const value = text(key, 2100);
  return value.startsWith("url:") ? `url:${stripUrlCredentials(value.slice(4)).url.replace(/\/$/, "").toLowerCase()}` : value;
}

/** A stop in its stored form: only known keys, bounded text, safe addresses. */
export function normalizeStop(input, index = 0) {
  if (!isObject(input)) return null;
  const layerVisibility = Array.isArray(input.layerVisibility) ? input.layerVisibility.filter(isObject).map((entry) => ({ key: cleanKey(entry.key), visible: entry.visible !== false })).filter((entry) => entry.key).slice(0, 100) : null;
  return {
    id: /^[\w-]{1,64}$/.test(input.id || "") ? input.id : `stop_${index + 1}`,
    title: text(input.title, 200),
    subtitle: text(input.subtitle, 200),
    body: text(input.body, 4000),
    image: cleanUrl(input.image),
    view: normalizeView(input.view),
    basemapId: /^[\w-]{1,80}$/.test(input.basemapId || "") ? input.basemapId : null,
    layerVisibility: layerVisibility?.length ? layerVisibility : null,
    lingerSeconds: Math.min(120, Math.max(1, finite(input.lingerSeconds) ?? 4)),
    instant: input.instant === true,
    featureId: input.featureId != null && input.featureId !== "" ? text(String(input.featureId), 120) : null,
    // Content Briefing mode plays but a dashboard can't (cinematic clips).
    ...(input.unsupported ? { unsupported: text(String(input.unsupported), 40) } : {}),
    blocks: (Array.isArray(input.blocks) ? input.blocks : []).map(normalizeBlock).filter(Boolean).slice(0, MAX_BLOCKS),
  };
}

export function normalizeStops(list) {
  return (Array.isArray(list) ? list : []).slice(0, MAX_STOPS).map(normalizeStop).filter(Boolean);
}

/** Map bookmarks (project.bookmarks) as stops. */
export function bookmarkStops(bookmarks = []) {
  return normalizeStops((bookmarks || []).map((bookmark) => ({
    id: bookmark.id,
    title: bookmark.name || "Bookmark",
    body: bookmark.description || "",
    subtitle: bookmark.reverseAddress || "",
    view: bookmark.viewpoint || (Number.isFinite(bookmark.longitude) && Number.isFinite(bookmark.latitude) ? { center: [bookmark.longitude, bookmark.latitude], zoom: 12 } : null),
    basemapId: bookmark.basemapId,
    layerVisibility: bookmark.layerVisibility,
    lingerSeconds: bookmark.lingerSeconds,
  })));
}

/** Tour chapters (project.presentation.chapters) as stops. */
export function tourStops(chapters = []) {
  return normalizeStops((chapters || []).map((chapter, index) => ({
    id: chapter.id || `chapter_${index + 1}`,
    title: chapter.title || `Chapter ${index + 1}`,
    body: chapter.body || "",
    image: chapter.mediaUrl,
    view: chapter.viewState || chapter.viewpoint || null,
    basemapId: chapter.basemapId,
    layerVisibility: chapter.layerVisibility,
    lingerSeconds: chapter.lingerSeconds,
    instant: chapter.transitionMode === "instant",
  })));
}

/** Briefing slides (project.presentation.briefing) as stops; hidden slides are left out. */
export function briefingStops(briefing = {}) {
  return normalizeStops((briefing?.slides || []).filter((slide) => slide && !slide.hidden).map((slide, index) => ({
    id: slide.id || `slide_${index + 1}`,
    title: slide.title || `Slide ${index + 1}`,
    subtitle: slide.subtitle || "",
    view: slide.camera,
    featureId: slide.featureId,
    instant: briefing.transition === "cut",
    unsupported: slide.template === "cinematic" ? "cinematic" : null,
    blocks: slide.blocks,
  })));
}

/** Everything a GISMap project offers story widgets. */
export function projectStories(project = {}) {
  const presentation = project?.presentation || {};
  const briefing = presentation.briefing || {};
  return {
    projectId: text(project?.id, 80) || null,
    bookmarks: bookmarkStops(project?.bookmarks),
    tour: tourStops(presentation.chapters),
    briefing: briefingStops(briefing),
    briefingTitle: text(briefing.title, 200),
    briefingLayer: typeof briefing.layerId === "string" ? briefing.layerId.slice(0, 2048) : null,
    autoplay: presentation.playbackMode !== "manual",
  };
}

/** The stops a story widget of `type` takes from the project's stories. */
export function stopsFor(stories, type) {
  if (!stories) return [];
  if (type === "tour") return stories.tour || [];
  if (type === "briefing") return stories.briefing || [];
  return stories.bookmarks || [];
}

/** The key tours use to match a saved layer to a map layer (ui.js #atlasLayerKey), without credentials. */
export function layerKey(mapController, layer) {
  const config = mapController.getLayerConfig?.(layer) || {};
  if (config.projectPath) return `local:${config.projectPath}`;
  if (config.url) return cleanKey(`url:${String(config.url).replace(/\/$/, "").toLowerCase()}`);
  return `title:${String(layer?.title || "untitled").toLowerCase()}`;
}

/** The briefing's layer on the map: by uid, service address or title, else the first queryable layer. */
export function findStoryLayer(mapController, ref) {
  const layers = (mapController.getLayers?.() || []).filter((layer) => layer.queryable);
  if (!ref) return layers[0] || null;
  const trim = (value) => String(value || "").replace(/\/+$/, "").toLowerCase();
  return layers.find((layer) => layer.uid === ref || layer.id === ref)
    || layers.find((layer) => trim(mapController.getLayerConfig?.(layer)?.url) === trim(ref))
    || layers.find((layer) => layer.title === ref)
    || null;
}

/** What the map shows now, so leaving the dashboard can put it back. */
export function mapSnapshot(mapController) {
  return {
    basemapId: mapController.getBasemapId?.() || null,
    visibility: (mapController.getLayers?.() || []).map((layer) => [layer.uid, layer.visible !== false]),
  };
}

export function restoreMapSnapshot(mapController, snapshot) {
  if (!snapshot) return;
  if (snapshot.basemapId && snapshot.basemapId !== mapController.getBasemapId?.()) {
    try { mapController.setBasemap?.(snapshot.basemapId); } catch { /* The basemap stays as it is. */ }
  }
  const visible = new Map(snapshot.visibility);
  for (const layer of mapController.getLayers?.() || []) {
    const wanted = visible.get(layer.uid);
    if (wanted != null && wanted !== (layer.visible !== false)) mapController.setVisibility?.(layer.uid, wanted, { silent: true });
  }
}

/**
 * Moves the map to a stop: basemap (only one in `basemapIds`), layer
 * visibility, then the saved view or the slide's feature. `layer` is the map
 * layer a briefing slide's feature belongs to. Returns { feature } when the
 * feature was found, so linked widgets can select it.
 */
export async function goToStop({ mapController, stop, layer = null, basemapIds = null, reducedMotion = false }) {
  if (!stop) return { feature: null };
  if (stop.basemapId && stop.basemapId !== mapController.getBasemapId?.() && (!basemapIds || basemapIds.has(stop.basemapId))) {
    try { mapController.setBasemap?.(stop.basemapId); } catch { /* Keep the current basemap. */ }
  }
  if (stop.layerVisibility?.length) {
    const wanted = new Map(stop.layerVisibility.map((entry) => [entry.key, entry.visible]));
    for (const item of mapController.getLayers?.() || []) {
      const visible = wanted.get(layerKey(mapController, item));
      if (visible != null && visible !== (item.visible !== false)) mapController.setVisibility?.(item.uid, visible, { silent: true });
    }
  }
  const animate = !stop.instant && !reducedMotion;
  let feature = null;
  if (stop.featureId && layer?.objectIdField) {
    const id = /^-?\d+$/.test(stop.featureId) ? Number(stop.featureId) : `'${stop.featureId.replaceAll("'", "''")}'`;
    const response = await Promise.resolve(mapController.queryFeatures(layer.uid, { where: `${layer.objectIdField} = ${id}`, outFields: ["*"], returnGeometry: true }, { layerDefaults: false })).catch(() => null);
    const found = response?.features?.[0];
    if (found) {
      feature = { layerUid: layer.uid, attributes: found.attributes || {}, geometry: found.geometry || null };
      if (found.geometry) await Promise.resolve(mapController.highlightFeature?.({ kind: "feature", layerUid: layer.uid, layerTitle: layer.title, attributes: feature.attributes, geometry: found.geometry }, { pulse: false })).catch(() => {});
      if (!stop.view && found.geometry) await Promise.resolve(mapController.goToFeature?.(found, { animate })).catch(() => {});
    }
  }
  const view = stop.view;
  const flat = !(mapController.getCapabilities?.() || []).includes("view-3d");
  if (view?.camera && !(flat && Array.isArray(view.center))) {
    await Promise.resolve(mapController.setView?.({ camera: view.camera }, { animate })).catch(() => {});
  } else if (view?.center) {
    await Promise.resolve(mapController.setView?.({ center: view.center, zoom: view.zoom, heading: view.heading, tilt: view.tilt }, { animate })).catch(() => {});
  }
  return { feature };
}

/** A bookmark of the current view, shaped as the Bookmarks panel saves one. */
export function bookmarkFromView(mapController, name) {
  const view = mapController.getViewState?.() || {};
  const [longitude, latitude] = Array.isArray(view.center) ? view.center : [null, null];
  return {
    name: text(name, 200).trim() || (Number.isFinite(latitude) ? `View at ${latitude.toFixed(3)}, ${longitude.toFixed(3)}` : "Saved view"),
    description: "",
    longitude, latitude,
    reverseAddress: "",
    viewpoint: view,
    basemapId: mapController.getBasemapId?.() || null,
    lingerSeconds: 4,
    layerVisibility: (mapController.getLayers?.() || []).map((layer) => ({ key: layerKey(mapController, layer), visible: layer.visible !== false })),
  };
}
