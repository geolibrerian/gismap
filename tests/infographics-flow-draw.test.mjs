import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { addFlow, addPlace, createDrawing, drawingCsv, drawnFlowTable, nearestPlace, removeFlow, renamePlace } from "../js/infographics/flow-draw.js";
import { buildFlowMapModel } from "../js/infographics/flow-map.js";
import { tableFromText } from "../js/infographics/flow-datasets.js";
import { suggestFlowBindings } from "../js/infographics/flow-map.js";

// A flat test "screen": 100 px per degree.
const toScreen = ([lon, lat]) => ({ x: lon * 100, y: -lat * 100 });

function sample() {
  const drawing = createDrawing();
  const depot = addPlace(drawing, 4.48, 51.92);
  const amsterdam = addPlace(drawing, 4.9, 52.37);
  const utrecht = addPlace(drawing, 5.12, 52.09);
  addFlow(drawing, depot.id, amsterdam.id, "1,200", "chilled");
  addFlow(drawing, depot.id, utrecht.id, 800, "dry");
  addFlow(drawing, amsterdam.id, depot.id, 50, "chilled");
  return { drawing, depot, amsterdam, utrecht };
}

test("places are numbered, rounded and reused when a click lands near one", () => {
  const { drawing, depot } = sample();
  assert.deepEqual(drawing.places.map((place) => place.name), ["Place 1", "Place 2", "Place 3"]);
  assert.equal(nearestPlace(drawing, toScreen([4.481, 51.921]), toScreen), depot, "within the snap distance");
  assert.equal(nearestPlace(drawing, toScreen([4.7, 51.92]), toScreen), null, "too far away");
  const precise = addPlace(createDrawing(), 4.123456789, 52.987654321);
  assert.deepEqual([precise.lon, precise.lat], [4.123457, 52.987654]);
});

test("flows need two places and a weight of zero or more", () => {
  const { drawing, depot, amsterdam } = sample();
  assert.equal(drawing.flows[0].weight, 1200, "thousands separators are removed");
  assert.throws(() => addFlow(drawing, depot.id, depot.id, 5), /two different places/);
  assert.throws(() => addFlow(drawing, depot.id, amsterdam.id, "lots"), /weight of zero or more/);
  assert.throws(() => addFlow(drawing, depot.id, amsterdam.id, -1), /weight of zero or more/);
  assert.equal(addFlow(drawing, depot.id, amsterdam.id, 0).weight, 0);
});

test("renaming keeps names unique, and removing a flow drops places it alone used", () => {
  const { drawing, depot, amsterdam, utrecht } = sample();
  renamePlace(drawing, depot.id, "  Rotterdam depot ");
  assert.equal(depot.name, "Rotterdam depot");
  assert.throws(() => renamePlace(drawing, amsterdam.id, "rotterdam DEPOT"), /already called/);
  assert.throws(() => renamePlace(drawing, amsterdam.id, " "), /needs a name/);
  removeFlow(drawing, drawing.flows.find((flow) => flow.to === utrecht.id).id);
  assert.ok(!drawing.places.includes(utrecht), "Utrecht is no longer used");
  assert.ok(drawing.places.includes(depot));
  assert.notEqual(createDrawing(drawing), drawing, "a copy keeps editing separate");
});

test("the CSV has a header, coordinates and quotes where needed, and reads back as flows", () => {
  const { drawing, depot, amsterdam } = sample();
  renamePlace(drawing, depot.id, 'Depot "North", Rotterdam');
  renamePlace(drawing, amsterdam.id, "Amsterdam");
  const csv = drawingCsv(drawing);
  const [header, first] = csv.trim().split("\n");
  assert.equal(header, "from,from_lon,from_lat,to,to_lon,to_lat,weight,category");
  assert.equal(first, '"Depot ""North"", Rotterdam",4.48,51.92,Amsterdam,4.9,52.37,1200,chilled');
  const table = tableFromText(csv, { id: "table:test", name: "back" });
  const suggested = suggestFlowBindings(table.fields);
  assert.equal(suggested.mode, "ids");
  assert.equal(suggested.origin.lonField, "from_lon", "the CSV reopens with its coordinate columns recognised");
});

test("a drawing becomes a coordinates-mode table the Flow Map draws", () => {
  const { drawing } = sample();
  drawing.name = "Deliveries";
  drawing.unit = "crates";
  const table = drawnFlowTable(drawing, { id: "table:drawn:1" });
  assert.equal(table.kind, "drawn");
  assert.equal(table.name, "Deliveries");
  assert.equal(table.recipe.bindings.mode, "coordinates");
  assert.equal(table.recipe.bindings.categoryField, "category");
  assert.equal(table.recipe.design.projection, "regional");
  assert.deepEqual(table.drawing.flows.map((flow) => flow.weight), [1200, 800, 50], "the drawing is kept to draw on again");
  const model = buildFlowMapModel(table.rows, table.recipe);
  assert.equal(model.resolved.blocking, null);
  assert.equal(model.resolved.flows.length, 3);
  assert.equal(model.resolved.flows.find((flow) => flow.origin.name === "Place 2").hasReverse, true, "a reciprocal pair stays two flows");
  assert.equal(model.resolved.summary.validWeight, 2050);
});

test("the shortcuts are wired: a layer's Flow graphic button and the CSV hand-off", () => {
  const ui = fs.readFileSync(new URL("../js/ui.js", import.meta.url), "utf8");
  assert.match(ui, /data-layer-action="flow"[^>]*>Flow graphic<\/button>/);
  assert.match(ui, /case "flow":\s*void this\.#openInfographics\(\{ layerUid: uid \}\)/);
  assert.match(ui, /label: t\("data:tableLink\.openFlows", \{ defaultValue: "Open in Flow Map" \}\)/);
  const dialog = fs.readFileSync(new URL("../js/link-loader-dialog.js", import.meta.url), "utf8");
  assert.match(dialog, /outcome\.action\.run\(\)/);
});
