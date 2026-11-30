import test from "node:test";
import assert from "node:assert/strict";
import { countryPointLookup, placeNameKey, pointLayerLookup } from "../js/infographics/country-points.js";
import { buildFlowMapModel, normalizeFlowRecipe } from "../js/infographics/flow-map.js";
import { placeKeyFields, placeLayerUid, placeLookupId, placesFromFeatures, readPlaceLookup, representativeLonLat } from "../js/infographics/flow-places.js";
import { checkGridRows, parsePastedRows, typedFlowTable } from "../js/infographics/flow-table-grid.js";

const near = (a, b, epsilon = 1e-6) => Math.abs(a - b) < epsilon;

test("countries match ISO codes and English names, with common aliases", () => {
  const lookup = countryPointLookup();
  const resolve = (value) => lookup.resolve(lookup.normalizeKey(value));
  for (const [value, iso] of [["BRA", "BRA"], ["bra", "BRA"], ["Brazil", "BRA"], ["  brazil ", "BRA"], ["Côte d'Ivoire", "CIV"], ["Ivory Coast", "CIV"], ["UK", "GBR"], ["United States of America", "USA"], ["Türkiye", "TUR"], ["Turkey", "TUR"], ["South Korea", "KOR"]]) {
    assert.equal(resolve(value).point?.id, iso, value);
  }
  assert.equal(resolve("Atlantis").status, "unmatched");
  assert.equal(placeNameKey("São Paulo – Centro"), "sao paulo centro");
});

test("point layer lookups can match names loosely and still report duplicates", () => {
  const lookup = pointLayerLookup([{ key: "São Paulo", lon: -46.6, lat: -23.5 }, { key: "Lyon", lon: 4.8, lat: 45.7 }, { key: "lyon", lon: 4.9, lat: 45.8 }], { looseNames: true });
  const resolve = (value) => lookup.resolve(lookup.normalizeKey(value));
  assert.equal(resolve("SAO PAULO").point.name, "São Paulo");
  assert.equal(resolve("Lyon").status, "ambiguous");
  const strict = pointLayerLookup([{ key: "A1", lon: 0, lat: 0 }]);
  assert.equal(strict.resolve(strict.normalizeKey("a1")).status, "unmatched", "exact matching stays the default");
});

test("any geometry a layer query returns gives one place", () => {
  assert.deepEqual(representativeLonLat({ type: "Point", coordinates: [4.9, 52.37] }), [4.9, 52.37]);
  assert.deepEqual(representativeLonLat({ x: 4.9, y: 52.37, spatialReference: { wkid: 4326 } }), [4.9, 52.37]);
  const R = 6378137, toX = (deg) => (deg * Math.PI / 180) * R, toY = (deg) => Math.log(Math.tan(Math.PI / 4 + (deg * Math.PI / 180) / 2)) * R;
  const [lon, lat] = representativeLonLat({ x: toX(4.9), y: toY(52.37), spatialReference: { wkid: 102100 } });
  assert.ok(near(lon, 4.9, 1e-3) && near(lat, 52.37, 1e-3), "Web Mercator is converted");
  assert.deepEqual(representativeLonLat({ type: "Polygon", coordinates: [[[0, 0], [2, 0], [2, 4], [0, 4], [0, 0]]] }), [1, 2]);
  assert.deepEqual(representativeLonLat({ rings: [[[0, 0], [10, 0], [10, 10], [0, 0]]] }), [5, 5]);
  assert.deepEqual(representativeLonLat({ paths: [[[0, 0], [4, 2]]] }), [2, 1]);
  assert.equal(representativeLonLat(null), null);
});

test("places come from a layer's features, matched on a chosen field", () => {
  const features = [
    { attributes: { store: "North" }, geometry: { type: "Point", coordinates: [10, 50] } },
    { attributes: { store: "South" }, geometry: { x: 10, y: 40 } },
    { attributes: { store: "" }, geometry: { type: "Point", coordinates: [0, 0] } },
    { attributes: { store: "Nowhere" }, geometry: null },
  ];
  const { places, skipped } = placesFromFeatures(features, "store");
  assert.deepEqual(places.map((place) => place.key), ["North", "South"]);
  assert.equal(skipped, 2);
  assert.deepEqual(placeKeyFields([{ name: "OBJECTID", type: "oid" }, { name: "pop", type: "integer" }, { name: "store_name", type: "string" }, { name: "code", type: "string" }]).map((field) => field.name).slice(0, 2), ["store_name", "code"]);
  assert.equal(placeLayerUid(placeLookupId("maplibre-3")), "maplibre-3");
  assert.equal(placeLayerUid("country-points"), null);
});

test("a whole flow map resolves against your own places layer", async () => {
  const features = [["Depot", 4.48, 51.92], ["Store Amsterdam", 4.9, 52.37], ["Store Utrecht", 5.12, 52.09]].map(([name, lon, lat]) => ({ attributes: { name }, geometry: { type: "Point", coordinates: [lon, lat] } }));
  const mapController = {
    getLayer: (uid) => (uid === "stores" ? { uid, title: "Stores" } : null),
    loadLayer: async () => ({ uid: "stores", title: "Stores" }),
    queryFeatures: async (uid, params) => { assert.equal(params.returnGeometry, true); assert.deepEqual(params.outFields, ["name"]); return { features, exceededTransferLimit: false }; },
  };
  const { lookup, count, title } = await readPlaceLookup(mapController, "stores", "name");
  assert.equal(count, 3);
  assert.equal(title, "Stores");
  assert.match(lookup.credit, /Places: Stores, matched on name/);
  const recipe = normalizeFlowRecipe({ bindings: { mode: "ids", origin: { idField: "from" }, destination: { idField: "to" }, lookup: { id: placeLookupId("stores"), keyField: "name" }, weight: { field: "trips", unit: "trips" } } });
  assert.equal(recipe.bindings.lookup.keyField, "name", "the recipe keeps the matching field");
  const model = buildFlowMapModel([{ from: "depot", to: "STORE AMSTERDAM", trips: 40 }, { from: "Depot", to: "Store Utrecht", trips: 25 }, { from: "Depot", to: "Store Paris", trips: 3 }], recipe, { lookup });
  assert.equal(model.resolved.flows.length, 2);
  assert.equal(model.resolved.flows[0].destination.name, "Store Amsterdam");
  assert.equal(model.resolved.summary.byReason["unmatched-destination"], 1);
  assert.equal(model.lookupCredit, "Places: Stores, matched on name");
  await assert.rejects(readPlaceLookup(mapController, "gone", "name"), /no longer on the map/);
});

test("pasted rows: tabs or commas, header dropped, thousands separators removed", () => {
  assert.deepEqual(parsePastedRows("From\tTo\tWeight\tCategory\nBrazil\tUSA\t1,520\tcoffee\nKenya\tUK\t75\t"), [["Brazil", "USA", "1520", "coffee"], ["Kenya", "UK", "75", ""]]);
  assert.deepEqual(parsePastedRows("BRA,USA,520\nVNM,DEU,260"), [["BRA", "USA", "520", ""], ["VNM", "DEU", "260", ""]]);
  assert.deepEqual(parsePastedRows("exporter;importer;tonnes\nCIV;NLD;560"), [["CIV", "NLD", "560", ""]]);
  assert.deepEqual(parsePastedRows(""), []);
});

test("grid rows are checked, and a typed table loads with its unit and category", () => {
  const { filled, problems } = checkGridRows([["Brazil", "USA", "520", "coffee"], ["", "", "", ""], ["Kenya", "", "75", ""], ["Ghana", "Netherlands", "lots", ""]]);
  assert.equal(filled.length, 3);
  assert.deepEqual(problems, ["Row 2 needs both a From and a To.", "Row 3: “lots” is not a number."]);
  const table = typedFlowTable({ id: "table:typed:1", name: "  Coffee  ", unit: "kt", rows: [["Brazil", "USA", "1,520", "coffee"], ["Vietnam", "Germany", "260", "coffee"], ["Kenya", "UK", "75", "tea"]] });
  assert.equal(table.name, "Coffee");
  assert.equal(table.kind, "typed");
  assert.equal(table.rows[0].weight, 1520);
  assert.equal(table.recipe.bindings.categoryField, "category");
  assert.equal(table.recipe.bindings.weight.unit, "kt");
  const model = buildFlowMapModel(table.rows, table.recipe, { lookup: countryPointLookup() });
  assert.equal(model.resolved.blocking, null);
  assert.deepEqual(model.resolved.flows.map((flow) => flow.key), ["BRA>USA|coffee", "VNM>DEU|coffee", "KEN>GBR|tea"]);
  const plain = typedFlowTable({ id: "table:typed:2", rows: [["A", "B", "", ""]] });
  assert.equal(plain.recipe.bindings.categoryField, null, "no category column bound when it is empty");
  assert.equal(plain.fields.find((field) => field.name === "weight").type, "double");
  assert.deepEqual(plain.grid.rows, [["A", "B", "", ""]], "the grid can be reopened to edit");
});
