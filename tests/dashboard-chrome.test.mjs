import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { icon, hasIcon } from "../js/dashboard/icons.js";
import { createWidgetRegistry } from "../js/dashboard/widgets.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("every built-in widget has a line icon", () => {
  for (const { type } of createWidgetRegistry().list()) assert.ok(hasIcon(type), type);
  assert.equal(icon("constructor"), "");
});

test("the studio asks only for icons that exist", async () => {
  const sources = await Promise.all(["studio.js", "renderer.js", "widgets/table.js", "widgets/story.js"].map((file) => read(`js/dashboard/${file}`)));
  const names = sources.flatMap((source) => [...source.matchAll(/\bicon\("([\w-]+)"\)/g)].map((match) => match[1]));
  assert.ok(names.length > 15);
  for (const name of names) assert.ok(hasIcon(name), name);
});

test("the toolbar doesn't share a class with the bar chart, and hidden wins over display", async () => {
  const [studio, chart, css] = await Promise.all([read("js/dashboard/studio.js"), read("js/dashboard/widgets/chart.js"), read("css/dashboard.css")]);
  assert.match(chart, /class="dash-bar\$/);
  assert.doesNotMatch(studio, /class="dash-bar[ "]/);
  assert.match(css, /\.dash-studio \[hidden\] \{ display: none !important; \}/);
});
