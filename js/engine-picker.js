const escapeHtml = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
const LABELS = { arcgis: "ArcGIS 3D scenes", maplibre: "MapLibre open 3D maps" };

/**
 * World draws a survey's ground in a page of its own (world-prototype/), so it
 * is offered with the engines but is not one of them: it cannot be saved as
 * the engine to use, and picking it leaves this map as it is.
 */
export const WORLD = "world";

/** <option>s for the engines, the active one selected. */
export function engineOptionsMarkup(mapController, { world = false } = {}) {
  const current = mapController.getEngineId();
  const worldOption = world ? `<option value="${WORLD}">World prototype ↗</option>` : "";
  return mapController.availableEngines().map((engine) => `<option value="${escapeHtml(engine.id)}"${engine.id === current ? " selected" : ""}>${escapeHtml(LABELS[engine.id] || engine.label)}</option>`).join("") + worldOption;
}

/**
 * Where World opens for these layers: at this map when it has a point cloud
 * World can fetch, otherwise at World's own example. `share()` makes the link.
 * `opening` is the address part of a map link whose layers are still loading:
 * World then reads that link itself.
 */
export async function worldAddress(layers, { base, share, opening = "" }) {
  const url = new URL(base);
  url.searchParams.set("fallback", "example");
  if (/^#map=/.test(opening)) url.hash = opening;
  else if (layers.some((layer) => layer.type === "pointcloud" && layer.url && !layer.local)) url.hash = new URL((await share()).url).hash;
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
