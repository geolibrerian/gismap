// The map inside Field Mode: saved notes and tasks as markers, and a pin for the note
// being written. It is optional. Nothing here loads until the person asks for the map,
// and Field Mode works the same without it.
const NOTE_COLOR = "#14755f";
const TASK_COLOR = "#b8641f";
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

/** West, south, east, north of the points, or null when there are none. */
export function pointBounds(collection) {
  const points = collection.features.map((feature) => feature.geometry.coordinates);
  if (!points.length) return null;
  const longitudes = points.map(([longitude]) => longitude);
  const latitudes = points.map(([, latitude]) => latitude);
  return [Math.min(...longitudes), Math.min(...latitudes), Math.max(...longitudes), Math.max(...latitudes)];
}

/** Where the map opens: the note's own place, the map the person came from, the saved points, then a wide view. */
export function openingView({ draft = null, view = null, points = { features: [] } } = {}) {
  if (onEarth(draft)) return { center: draft, zoom: 15 };
  // The app counts zoom levels for 256-pixel tiles, MapLibre for 512-pixel ones.
  if (onEarth(view?.center) && Number.isFinite(view.zoom)) return { center: view.center.slice(0, 2), zoom: Math.max(0, view.zoom - 1) };
  const bounds = pointBounds(points);
  if (bounds) return { bounds, fitBoundsOptions: { padding: 48, maxZoom: 15 } };
  return { center: [-98.5, 39.5], zoom: 2.5 };
}

/**
 * Draws the map in `container`. `onPick([longitude, latitude])` is a tap on open map,
 * `onOpen(kind, id)` a tap on a saved note or task.
 */
export async function createFieldMap({ container, draft = null, view = null, points, onPick, onOpen }) {
  const [{ loadMaplibre }, { openBasemapFor }] = await Promise.all([
    import("../js/engines/maplibre/maplibre-loader.js?v=0.102.2-umd-loader"),
    import("../js/engines/maplibre/basemaps.js?v=0.53.0-gallery1"),
  ]);
  const maplibregl = await loadMaplibre();
  const map = new maplibregl.Map({
    container,
    style: openBasemapFor("open-liberty").style,
    ...openingView({ draft, view, points }),
    // One finger scrolls the page past the map; the larger map takes one-finger panning.
    cooperativeGestures: true,
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const pin = new maplibregl.Marker({ color: "#c0392b" });
  let shown = points;

  function setDraft(coordinates, { move = false } = {}) {
    if (!onEarth(coordinates)) { pin.remove(); return; }
    pin.setLngLat(coordinates).addTo(map);
    pin.getElement().setAttribute("aria-label", "This note’s location");
    if (move) goTo(coordinates);
  }
  function setPoints(next) {
    shown = next;
    map.getSource("field-points")?.setData(next);
  }
  function goTo(coordinates) {
    const camera = { center: coordinates, zoom: Math.max(map.getZoom(), 14) };
    if (reduced) map.jumpTo(camera); else map.easeTo({ ...camera, duration: 500 });
  }

  // A finger covers more than a marker, so a tap looks for one within this many pixels.
  const reach = 14;
  map.on("click", (event) => {
    const { x, y } = event.point;
    const [hit] = map.getLayer("field-points") ? map.queryRenderedFeatures([[x - reach, y - reach], [x + reach, y + reach]], { layers: ["field-points"] }) : [];
    if (hit && onOpen(hit.properties.kind, hit.properties.id)) return;
    const { lng, lat } = event.lngLat.wrap();
    onPick([Number(lng.toFixed(6)), Number(lat.toFixed(6))]);
  });

  map.on("load", () => {
    map.addSource("field-points", { type: "geojson", data: shown });
    map.addLayer({
      id: "field-points", type: "circle", source: "field-points",
      paint: { "circle-radius": 8, "circle-color": ["match", ["get", "kind"], "task", TASK_COLOR, NOTE_COLOR], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5 },
    });
  });
  setDraft(draft);

  return {
    map, setDraft, setPoints, goTo,
    setLarge(large) {
      if (large) map.cooperativeGestures.disable(); else map.cooperativeGestures.enable();
      map.resize();
    },
    resize: () => map.resize(),
  };
}
