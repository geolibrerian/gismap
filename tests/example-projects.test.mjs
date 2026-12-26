import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BASEMAP_IDS } from "../js/basemap-catalog.js";
import { EXAMPLE_PROJECTS } from "../js/example-projects.js";
import { readShareLocation } from "../js/map-share.js";
import { validateMapSpec } from "../js/map-spec.js";
import { decodeEmbeddedTour } from "../js/tour-share.js";
import { WILDFIRE_CHART_SPEC } from "../scripts/ai-examples.mjs";
import { FIRE_STRATA } from "../scripts/fire-refinement.mjs";
import { GEOLOGY_STRATA } from "../scripts/geology-strata.mjs";
import { SHOWCASE_MAPS } from "../scripts/showcase-examples.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const example = (id) => EXAMPLE_PROJECTS.find((item) => item.id === id);
const open = (link) => readShareLocation(new URL(link, "https://gismap.online/"));

test("each example project has what its card shows and a link that opens", async () => {
  assert.equal(new Set(EXAMPLE_PROJECTS.map((item) => item.id)).size, EXAMPLE_PROJECTS.length);
  for (const item of EXAMPLE_PROJECTS) {
    for (const field of ["id", "kind", "title", "description", "link"]) assert.ok(item[field], `${item.id} is missing ${field}`);
    assert.match(item.link, /^[?#]/, `${item.id} opens in the app, relative to its folder`);
    if (item.link.includes("#tour=")) assert.ok(decodeEmbeddedTour(item.link.split("#tour=")[1], new Set(BASEMAP_IDS)).chapters.length > 1);
    else if (item.link.includes("#map=")) assert.ok((await open(item.link)).kind, item.id);
    else assert.equal(item.link, "?briefingExample=historical-quakes");
  }
});

test("packed links still match the examples they come from", async () => {
  const specs = {
    "wildfires-by-state-charts": WILDFIRE_CHART_SPEC,
    "california-fires-by-decade": FIRE_STRATA,
    "arizona-rock-by-age": GEOLOGY_STRATA,
  };
  for (const [id, source] of Object.entries(specs)) assert.deepEqual((await open(example(id).link)).spec, validateMapSpec(source).spec, id);
  const showcased = SHOWCASE_MAPS.flatMap((map) => map.links.map(([href]) => href));
  for (const id of ["oakland-christmas-trees", "california-animated-fires-1960s", "ventura-population-hexagons"]) assert.ok(showcased.includes(`/${example(id).link}`), id);
  assert.equal(new URL(await read("examples/ai/mlb-ballparks-by-state/link.txt")).hash, example("ballparks-by-state").link);
  const tour = (await read("examples/tours/classic-ballparks/link.txt")).trim().split("#tour=")[1];
  assert.equal(example("classic-ballparks-tour").link, `#tour=${tour}`);
});

test("the starter catalog lists the example projects and opens them as new projects", async () => {
  const ui = await read("js/ui.js");
  assert.match(ui, /data-example-project="\$\{escapeHtml\(example\.id\)\}"/);
  const opener = ui.match(/#openExampleProject\(example\) \{[\s\S]*?\n  \}/)[0];
  assert.match(opener, /#mapHasContent\(\) && !confirm\(/);
  assert.match(opener, /new URL\(appUrl\(example\.link\)\)/);
  assert.match(opener, /searchParams\.set\("lang", language\)/, "keeps the language of this visit");
  assert.match(opener, /openGisMapLink\(target\.href\)/);
  assert.doesNotMatch(opener, /mapSpec|projectManager\.load/, "never loads into the open project");
});
