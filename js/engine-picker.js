import { t } from "./i18n/index.js?v=0.131.0-discover-language";
import { DEFAULT_SKIN } from "./skin-catalog.js?v=0.110.0-skins";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
const engineName = (engine) => ({
  arcgis: t("shell:engine.arcgis", { defaultValue: "ArcGIS 3D scenes" }),
  maplibre: t("shell:engine.maplibre", { defaultValue: "MapLibre open 3D maps" }),
})[engine.id] || engine.label;

/**
 * World draws terrain, buildings and LiDAR in a page of its own (world-prototype/), so it
 * is offered with the engines but is not one of them: it cannot be saved as
 * the engine to use, and picking it leaves this map as it is.
 */
export const WORLD = "world";

/** <option>s for the engines, the active one selected. */
export function engineOptionsMarkup(mapController, { world = false } = {}) {
  const current = mapController.getEngineId();
  const worldOption = world ? `<option value="${WORLD}">${t("shell:engine.world", { defaultValue: "World prototype ↗" })}</option>` : "";
  return mapController.availableEngines().map((engine) => `<option value="${escapeHtml(engine.id)}"${engine.id === current ? " selected" : ""}>${escapeHtml(engineName(engine))}</option>`).join("") + worldOption;
}

/**
 * Where World opens: at this map's place, with the layers it can draw.
 * `share()` makes the link. A map without web layers has none, so its `view`,
 * drawn `height` pixels high, goes along instead. So it does when the link
 * cannot be made, and `onLeftOut` is told why the layers stay behind. `opening` is the address part
 * of a map link whose layers are still loading: World then reads that link itself. World opens in the
 * map's `skin`; a map link carries its own.
 */
export async function worldAddress({ base, layers = [], view, height = 900, share, onLeftOut, opening = "", skin = "" }) {
  const url = new URL(base);
  let link = "";
  if (/^#map=/.test(opening)) link = opening;
  else if (layers.some((layer) => layer?.url && !layer.local)) {
    try { link = new URL((await share()).url).hash; } catch (error) { onLeftOut?.(error); }
  }
  if (link) url.hash = link;
  else if (view?.center && Number.isFinite(view.zoom)) {
    // How far a camera with MapLibre's field of view (36.87°) stands back; zoom counts tiles of 256 pixels.
    const [lon, lat] = view.center, distance = (height * 1.5 * 156543.034 * Math.cos((lat * Math.PI) / 180)) / 2 ** view.zoom;
    url.hash = `at=${[lat.toFixed(6), lon.toFixed(6), Math.round(distance), Math.round(view.heading || 0), Math.round(view.tilt || 0), 0].join(",")}${skin && skin !== DEFAULT_SKIN ? `&skin=${skin}` : ""}`;
  }
  return url.href;
}

/** Every engine menu on the page shows the engine that is drawing. */
export function syncEnginePickers(mapController, root = document) {
  root.querySelectorAll("[data-engine-picker]").forEach((select) => { select.innerHTML = engineOptionsMarkup(mapController, { world: true }); });
}

/**
 * Switches engine when one is picked. A switch can be refused (a local file is
 * on the map) or fail, so the menus go back to the engine in use afterwards.
 */
export function bindEnginePickers(mapController, switchEngine, root = document) {
  root.addEventListener("change", async (event) => {
    const select = event.target.closest?.("[data-engine-picker]");
    if (!select || select.value === mapController.getEngineId()) return;
    try {
      await switchEngine(select.value);
    } finally {
      syncEnginePickers(mapController, root);
    }
  });
}
