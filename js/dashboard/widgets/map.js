// The map widget re-hosts the live GISMap Online map (spec §6.1: reuse the
// existing engine, layers and styles). Dashboard filters are applied to the
// map's layers while the dashboard is open and the layers' own filters are
// put back when it closes. Selecting a feature tells linked tables;
// selecting a table row flies the map to that record.
import { whereFor } from "../filters.js?v=0.131.0-discover-language";
import { resolveLayer } from "../commands.js?v=0.131.0-discover-language";

export function mount(initial) {
  const { mapController, mapHost, bus, appEvents, body } = initial;
  let current = initial;
  const touched = new Map(); // layer uid -> the layer's filter before the dashboard
  body.classList.add("dash-map");
  mapHost.attach(body);

  const click = appEvents?.subscribe?.("map:click", async (event) => {
    if (!body.isConnected) return;
    try {
      const results = await mapController.identify(event);
      const hit = (results || []).find((item) => item.kind === "feature" && item.layerUid);
      if (hit) bus.publish("map.feature.selected", { source: current.widget.id, payload: { layerUid: hit.layerUid, attributes: hit.attributes || {} } });
    } catch { /* Identify is best effort; the map keeps working. */ }
  });

  const unsubscribe = bus.subscribe("table.record.selected", async ({ payload }) => {
    const source = current.dashboard.dataSources.find((item) => item.id === payload.sourceId);
    try {
      const feature = await current.data.feature(source, payload.objectIdField, payload.id);
      if (!feature?.geometry) return;
      await mapController.highlightFeature({ kind: "feature", layerUid: feature.layerUid, layerTitle: feature.layerTitle, attributes: feature.attributes || {}, geometry: feature.geometry }, { pulse: true });
      await mapController.goToFeature(feature, { animate: true });
    } catch (error) { current.setStatus("current", `Couldn't show that record on the map: ${error.message}`); }
  });

  async function applyFilters(context) {
    const layers = context.data.layers() || [];
    for (const source of context.dashboard.dataSources) {
      const layer = resolveLayer(source, layers);
      if (!layer) continue;
      const where = context.widget.config.filterMap === false ? null : whereFor(context.dashboard.filters, source.id);
      if (!where && !touched.has(layer.uid)) continue;
      if (!touched.has(layer.uid)) {
        let before = null;
        try { before = (await mapController.getFeatureFilter?.(layer.uid)) ?? null; } catch { before = null; }
        touched.set(layer.uid, before);
      }
      await mapController.setFeatureFilter?.(layer.uid, where ? { where } : touched.get(layer.uid));
    }
  }

  return {
    async update(context) {
      current = context;
      mapController.resize?.();
      const applied = context.dashboard.filters.length && context.widget.config.filterMap !== false;
      context.setStatus("current", applied ? `Map shows only records that match ${context.dashboard.filters.length === 1 ? "the filter" : `the ${context.dashboard.filters.length} filters`}.` : "");
      try { await applyFilters(context); } catch (error) { context.setStatus("error", `The map couldn't apply the filters: ${error.message}`); }
    },
    destroy() {
      click?.remove?.();
      unsubscribe();
      for (const [uid, before] of touched) Promise.resolve(mapController.setFeatureFilter?.(uid, before)).catch(() => {});
      mapController.clearFeatureHighlight?.();
      mapHost.detach();
    },
  };
}
