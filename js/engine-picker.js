const escapeHtml = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
const LABELS = { arcgis: "ArcGIS — 3D scenes", maplibre: "MapLibre — open 3D maps" };

/** <option>s for the engines, the active one selected. */
export function engineOptionsMarkup(mapController) {
  const current = mapController.getEngineId();
  return mapController.availableEngines().map((engine) => `<option value="${escapeHtml(engine.id)}"${engine.id === current ? " selected" : ""}>${escapeHtml(LABELS[engine.id] || engine.label)}</option>`).join("");
}

/** Every engine menu on the page shows the engine that is drawing. */
export function syncEnginePickers(mapController, root = document) {
  root.querySelectorAll("[data-engine-picker]").forEach((select) => { select.innerHTML = engineOptionsMarkup(mapController); });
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
