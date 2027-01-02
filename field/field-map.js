// The map inside Field Mode: saved notes and tasks as markers, and one for the note being
// written. It is the app's own map, drawn by the same engine on the same basemap as the main
// map, through the engine interface (js/engines/engine-interface.js). It is optional: the
// engine loads only when the person asks for the map, and Field Mode works the same without it.
import { savedEngine } from "../js/engine-preference.js?v=0.52.5";
import { BASEMAP_IDS } from "../js/basemap-catalog.js?v=0.121.0-skin-name";

const ENGINES = ["maplibre", "arcgis"];
const DISPLAY_SETTINGS_KEY = "gismap-online:display:v1";
const onEarth = (coordinates) => Array.isArray(coordinates) && Number.isFinite(coordinates[0]) && Number.isFinite(coordinates[1]) && Math.abs(coordinates[0]) <= 180 && Math.abs(coordinates[1]) <= 90;

/** Saved notes and tasks that have a point, as GeoJSON for the map. */
export function fieldMapPoints(records = [], tasks = []) {
  const point = (kind, id, title, coordinates) => ({ type: "Feature", geometry: { type: "Point", coordinates: coordinates.slice(0, 2) }, properties: { kind, id, title } });
  return {
    type: "FeatureCollection",
    features: [
      ...records.filter((record) => record.geometry?.type === "Point" && onEarth(record.geometry.coordinates)).map((record) => point("note", record.id, record.properties?.title || "Untitled note", record.geometry.coordinates)),
      ...tasks.filter((task) => onEarth([task.longitude, task.latitude])).map((task) => point("task", task.id, task.title || "Untitled field task", [task.longitude, task.latitude])),
    ],
  };
}

const browserStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** The basemap the main map opens on, from its display settings. */
function savedBasemap(storage, prefersDark) {
  try {
    const { defaultBasemap, darkBasemapEnabled, appearance } = JSON.parse(storage?.getItem(DISPLAY_SETTINGS_KEY)) ?? {};
    if (darkBasemapEnabled === true && (appearance === "dark" || (appearance === "system" && prefersDark))) return "navigation-dark-3d";
    return BASEMAP_IDS.includes(defaultBasemap) ? defaultBasemap : "topo-3d";
  } catch { return "topo-3d"; }
}

/**
 * What the main map is drawn with: the map this tab came from (`kept`, return-map.js), else
 * the choices saved in this browser. `providers` names who serves the map's tiles.
 */
export function mainMapSetup({ kept = null, storage = browserStorage(), prefersDark = globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches } = {}) {
  const project = kept?.project ?? {};
  const engine = ENGINES.includes(project.engine) ? project.engine : savedEngine(storage, ENGINES);
  const basemap = BASEMAP_IDS.includes(project.basemap) ? project.basemap : savedBasemap(storage, prefersDark);
  const providers = engine === "arcgis" ? "Esri" : basemap === "usgs-imagery" ? "OpenFreeMap, USGS and Mapterhorn" : "OpenFreeMap and Mapterhorn";
  return { engine, basemap, ground: project.ground ?? null, theme: kept?.theme ?? null, view: project.view ?? null, providers };
}

/** Where the map opens: the note's own place, the map the person came from, the saved points, then a wide view. */
export function openingView({ draft = null, view = null, points = { features: [] } } = {}) {
  if (onEarth(draft)) return { center: draft, zoom: 16 };
  if (onEarth(view?.center) && Number.isFinite(view.zoom)) return { center: view.center.slice(0, 2), zoom: view.zoom };
  if (points.features.length) return { places: points.features.map(({ geometry: { coordinates: [longitude, latitude] } }) => ({ longitude, latitude })) };
  return { center: [-98.5, 39.5], zoom: 3.5 };
}

// A finger covers more than a marker, so a tap looks for one within this many pixels.
const REACH = 22;

/** The saved note or task nearest a tap, or null. `toScreen` gives a place's pixels, as the engine draws it. */
export function pointAt({ x, y, mapPoint }, collection, toScreen) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  // On a globe, places on the far side have pixels too: only this side can be tapped.
  const thisSide = ([longitude, latitude]) => Math.sin(radians(latitude)) * Math.sin(radians(mapPoint.latitude))
    + Math.cos(radians(latitude)) * Math.cos(radians(mapPoint.latitude)) * Math.cos(radians(longitude - mapPoint.longitude)) > 0;
  let nearest = null;
  for (const feature of collection.features) {
    const at = thisSide(feature.geometry.coordinates) ? toScreen(feature.geometry.coordinates) : null;
    const distance = at ? Math.hypot(at.x - x, at.y - y) : Infinity;
    if (distance <= (nearest?.distance ?? REACH)) nearest = { feature, distance };
  }
  return nearest?.feature ?? null;
}

/**
 * Draws the map in `container`, set up as mainMapSetup() says. `onPick([longitude, latitude])`
 * is a tap on open map, `onOpen(kind, id)` a tap on a saved note or task.
 */
export async function createFieldMap({ container, setup = mainMapSetup(), draft = null, points, onPick, onOpen }) {
  const [{ createEngine }, { EventBus }, { ResourceManager }] = await Promise.all([
    import("../js/engines/engine-registry.js?v=0.130.0-assistant-reports"),
    import("../js/events.js?v=0.18.2"),
    import("../js/data/resource-manager.js?v=0.104.0-memory"),
  ]);
  const events = new EventBus();
  // The same memory budget as the main map on this device.
  const engine = await createEngine(setup.engine, { events, resources: new ResourceManager({ events }) });
  const { places, ...start } = openingView({ draft, view: setup.view, points });
  // Set before the map starts, so it never fetches tiles for a view or basemap nobody asked for.
  engine.setInitialView({ ...start, heading: 0, tilt: 0 });
  engine.setInitialBasemap(setup.basemap);
  engine.setBasemapTheme(setup.theme);
  engine.configureInteractionFeedback({ highlightEnabled: false, clickMarkerEnabled: false });
  try {
    await engine.initialize(container);
  } catch (error) {
    engine.destroy();
    container.replaceChildren();
    throw error;
  }
  if (setup.ground && setup.ground !== engine.getGroundId()) engine.setGround(setup.ground);
  if (places) await engine.goToTaskPlaces(places, { animate: false });
  // One finger scrolls the page past the map; the larger map takes one-finger panning.
  engine.setPageScroll(true);
  engine.keepFlat();

  const animate = !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let shown = points;
  let pin = draft;

  function drawMarkers() {
    const marker = ([longitude, latitude], rest) => ({ longitude, latitude, ...rest });
    engine.setMapNoteMarkers([
      ...shown.features.map(({ geometry, properties }) => marker(geometry.coordinates, { kind: properties.kind, label: properties.title })),
      ...(onEarth(pin) ? [marker(pin, { draft: true, label: "This note’s location" })] : []),
    ]);
  }
  function showPlace(coordinates) {
    // A move cut short by the person's own is not an error.
    return engine.setView({ center: coordinates, zoom: Math.max(engine.getViewState().zoom || 0, 15), heading: 0, tilt: 0 }, { animate }).catch(() => {});
  }

  events.subscribe("map:click", (click) => {
    if (!click.mapPoint) return;
    const hit = pointAt(click, shown, (coordinates) => engine.mapToScreen(coordinates));
    if (hit && onOpen(hit.properties.kind, hit.properties.id)) return;
    const longitude = ((((click.mapPoint.longitude + 180) % 360) + 360) % 360) - 180;
    onPick([Number(longitude.toFixed(6)), Number(click.mapPoint.latitude.toFixed(6))]);
  });
  drawMarkers();

  return {
    showPlace,
    setDraft(coordinates, { move = false } = {}) {
      pin = coordinates;
      drawMarkers();
      if (move && onEarth(coordinates)) showPlace(coordinates);
    },
    setPoints(next) { shown = next; drawMarkers(); },
    zoom: (direction) => engine.navigate(direction),
    setLarge(large) { engine.setPageScroll(!large); engine.resize(); },
    resize: () => engine.resize(),
  };
}
