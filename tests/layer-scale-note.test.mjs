// The layer card's "Hidden at this zoom" note follows what the map draws:
// none when the publisher's scale range is ignored, on either engine.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { layerScaleNote } from "../js/layer-scale-note.js";
import { ArcGISEngine } from "../js/engines/arcgis/arcgis-engine.js";
import { MaplibreEngine } from "../js/engines/maplibre/maplibre-engine.js";

const MIN_SCALE = 500000;
const MAX_SCALE = 1000;
const FAR = 18000000;
const NEAR = 500;
const WITHIN = 50000;

async function maplibreLayer(config = {}) {
  const engine = new MaplibreEngine({ publish() {} });
  const layers = new Map();
  engine.map = {
    addSource() {}, getSource: () => ({ setData() {} }), isStyleLoaded: () => true,
    addLayer: (spec) => layers.set(spec.id, structuredClone(spec)), getLayer: (id) => layers.get(id),
    setFilter() {}, setLayoutProperty() {}, setPaintProperty() {}, setLayerZoomRange() {},
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    const body = url.includes("returnCountOnly") ? { count: 1 }
      : url.includes("f=geojson") ? { type: "FeatureCollection", features: [{ type: "Feature", id: 1, geometry: { type: "Point", coordinates: [-120, 37.5] }, properties: { OBJECTID: 1 } }] }
        : { type: "Feature Layer", name: "Fires", id: 0, geometryType: "esriGeometryPoint", objectIdField: "OBJECTID", fields: [{ name: "OBJECTID", type: "esriFieldTypeOID" }], drawingInfo: { renderer: { type: "simple", symbol: { type: "esriSMS", color: [200, 0, 0, 255], size: 9 } } }, maxRecordCount: 1000, advancedQueryCapabilities: { supportsPagination: true }, minScale: MIN_SCALE, maxScale: MAX_SCALE };
    return { ok: true, status: 200, json: async () => body };
  };
  try {
    const layer = await engine.addService({ url: "https://x.org/arcgis/rest/services/Fires/FeatureServer/0", serviceType: "arcgis-auto", ...config });
    let scale = FAR;
    engine.getScale = () => scale;
    return { engine, uid: layer.uid, setScale: (value) => { scale = value; } };
  } finally {
    globalThis.fetch = realFetch;
  }
}

function arcgisLayer() {
  const engine = new ArcGISEngine({ publish() {} });
  const sdk = { uid: "17", title: "Fires", type: "feature", visible: true, opacity: 1, minScale: MIN_SCALE, maxScale: MAX_SCALE };
  engine.map = { layers: { toArray: () => [sdk] }, allLayers: [sdk] };
  engine.view = { scale: FAR };
  return { engine, uid: "17", setScale: (value) => { engine.view.scale = value; } };
}

for (const [name, create] of [["MapLibre", maplibreLayer], ["ArcGIS", arcgisLayer]]) {
  test(`${name}: the note shows only while the publisher's limit hides the layer`, async () => {
    const { engine, uid, setScale } = await create();
    const noteAt = (scale) => { setScale(scale); return layerScaleNote(engine.scaleState(engine.getLayer(uid)), scale); };
    assert.match(noteAt(FAR), /^Hidden at this zoom \(publisher limit 1:500.?000\)\. Zoom in or show anyway\.$/);
    assert.match(noteAt(NEAR), /^Hidden at this zoom \(publisher limit 1:1.?000\)\. Zoom out or show anyway\.$/);
    assert.equal(noteAt(WITHIN), "");

    engine.ignoreScaleRange(uid, true); // "Show anyway"
    assert.deepEqual([noteAt(FAR), noteAt(NEAR)], ["", ""]);
    assert.equal(engine.scaleState(uid).serviceMinScale, MIN_SCALE, "the publisher's limit is still known");

    engine.ignoreScaleRange(uid, false);
    assert.match(noteAt(FAR), /^Hidden at this zoom/);
  });
}

test("a MapLibre layer added with ignoreServiceScaleRange has no note", async () => {
  const { engine, uid } = await maplibreLayer({ ignoreServiceScaleRange: true });
  assert.equal(engine.getLayer(uid).minScale, MIN_SCALE, "the handle keeps the publisher's limit");
  assert.equal(layerScaleNote(engine.scaleState(uid), FAR), "");
});

test("the layer card takes its note from the engine's scale state", async () => {
  const ui = await readFile(new URL("../js/ui.js", import.meta.url), "utf8");
  const body = ui.slice(ui.indexOf("  #layerScaleMessage(layer) {"), ui.indexOf("  #updateLayerScaleIndicators() {"));
  assert.match(body, /layerScaleNote\(this\.mapController\.scaleState\(layer\)/);
  assert.doesNotMatch(body, /layer\.(?:min|max)Scale/);
});
