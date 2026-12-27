// Restores a shared layer only after its data and configuration are ready.
// `allowPartial`: a layer with more features than the map holds still opens, with those it
// has and a notice. Without it (briefings, which count on every feature) that is a failure,
// unless only this device's memory cut the layer short.
export async function loadSharedLayer(mapController, { allowPartial = false, ...config }) {
  const allowTruncated = allowPartial ? true : "device";
  const rootUrl = config.url.replace(/\/+$/, "");
  if (/\/FeatureServer$/i.test(new URL(rootUrl).pathname)) {
    const layers = await mapController.discoverFeatureServiceLayers(rootUrl);
    if (!layers.length) throw new Error("The shared FeatureServer does not advertise any feature layers.");
    const added = await Promise.all(layers.map((layer) => mapController.addService({
      ...config,
      url: layer.url,
      title: layers.length === 1 ? config.title : layer.name,
      serviceType: "feature",
    })));
    await Promise.all(added.map((layer) => mapController.loadLayer(layer, { allowTruncated })));
    if (config.renderer && added.length !== 1) throw new Error("A shared renderer cannot be applied to multiple service layers.");
    if (config.renderer) mapController.restoreRenderer(added[0], config.renderer);
    if (config.spatialChart && added.length !== 1) throw new Error("A shared 3D spatial chart cannot be applied to multiple service layers.");
    if (config.spatialChart) await mapController.setSpatialChart(added[0], config.spatialChart);
    if (config.subsurface && added.length === 1) await mapController.setSubsurface(added[0], config.subsurface);
    await applyAnimatedEffect(mapController, added.length === 1 ? added[0] : null, config.animatedEffect);
    await applyView3d(mapController, added.length === 1 ? added[0] : null, config.view3d);
    return added;
  }
  const added = await mapController.addService(config);
  // A phone may hold part of a layer that a computer shared whole: the map still opens, and says so.
  await mapController.loadLayer(added, { allowTruncated });
  if (config.renderer) {
    mapController.restoreRenderer(added, config.renderer);
    if (!mapController.getLayerConfig(added)?.renderer) throw new Error("The requested layer style could not be restored.");
  }
  if (config.spatialChart) await mapController.setSpatialChart(added, config.spatialChart);
  if (config.subsurface) await mapController.setSubsurface(added, config.subsurface);
  if (config.definitionExpression && mapController.getLayerConfig(added)?.definitionExpression !== config.definitionExpression) throw new Error("The requested layer filter could not be restored.");
  await applyAnimatedEffect(mapController, added, config.animatedEffect);
  await applyView3d(mapController, added, config.view3d);
  return [added];
}

/** A decorative effect is optional: an engine without it shows the layer plainly. */
async function applyAnimatedEffect(mapController, layer, effect) {
  if (!layer || !effect || !mapController.getCapabilities?.().includes("three-3d")) return;
  try { await mapController.setLayerEffect(layer, effect); } catch { /* Shown without the effect. */ }
}


/** A 3D data view is optional too: without deck.gl the layer keeps its flat symbols. */
async function applyView3d(mapController, layer, view) {
  if (!layer || !view || !mapController.getCapabilities?.().includes("deck-3d")) return;
  try { await mapController.setLayerView3d(layer, view); } catch (error) { console.warn(`The 3D view was not drawn: ${error.message}`); }
}
