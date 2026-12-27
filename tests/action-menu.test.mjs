import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { actionMenuMarkup, actionMenuPosition, moveItem } from "../js/action-menu.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("the More menu ties its button to its own list and escapes the label", () => {
  const first = actionMenuMarkup('More for "A & B"', "<button>One</button>");
  const second = actionMenuMarkup("More", "");
  const id = first.match(/popovertarget="([^"]+)"/)[1];
  assert.ok(first.includes(`<div id="${id}" class="action-menu" popover`));
  assert.ok(first.includes('aria-label="More for &quot;A &amp; B&quot;"'));
  assert.notEqual(second.match(/popovertarget="([^"]+)"/)[1], id);
});

test("the list opens below its button, and above when there is more room there", () => {
  const viewport = { width: 390, height: 844 };
  const below = actionMenuPosition({ top: 100, bottom: 140, right: 380 }, viewport, 5);
  assert.deepEqual([below.top, below.bottom, below.right], ["144px", "auto", "10px"]);
  const above = actionMenuPosition({ top: 760, bottom: 800, right: 380 }, viewport, 5);
  assert.deepEqual([above.top, above.bottom], ["auto", "88px"]);
  // A list longer than either side scrolls inside the window.
  assert.equal(actionMenuPosition({ top: 100, bottom: 140, right: 380 }, { width: 320, height: 300 }, 12).maxHeight, "148px");
  assert.equal(actionMenuPosition({ top: 0, bottom: 40, right: 400 }, viewport, 1).right, "8px");
  // Near the left edge the list opens to the right instead of off the screen.
  const left = actionMenuPosition({ top: 100, bottom: 140, left: 112, right: 143 }, viewport, 2);
  assert.deepEqual([left.left, left.right], ["112px", "auto"]);
});

test("moving a chapter keeps the others in order and leaves the original list alone", () => {
  const chapters = ["a", "b", "c"];
  assert.deepEqual(moveItem(chapters, 2, 1), ["a", "c", "b"]);
  assert.deepEqual(moveItem(chapters, 0, 2), ["b", "c", "a"]);
  assert.deepEqual(chapters, ["a", "b", "c"]);
});

test("a tour has one title and one primary action, chosen by whether it has chapters", async () => {
  const ui = await read("js/ui.js");
  const workspace = ui.slice(ui.indexOf("#renderAtlasWorkspace(root, presentation) {"), ui.indexOf("#renderExplorerWorkspace(root, presentation, layer, fields) {"));
  assert.equal((workspace.match(/<input/g) || []).length, 1);
  assert.match(workspace, /const actions = presenting \? modeButton : chapters\.length \? `\$\{modeButton\}\$\{addButton\}` : addButton;/);
  assert.match(workspace, /chapters\.length \? "button--secondary" : "button--primary"/);
  assert.match(workspace, /aria-label="Tour name"/);
  // Saving the title must not rebuild the panel under a click on its way to a button.
  assert.match(workspace, /patchPresentation\(\{ title: titleInput\.value/);
});

test("a layer card shows its name, visibility and everyday tools; the rest is behind More", async () => {
  const ui = await read("js/ui.js");
  assert.match(ui, /className: "layer-card__more"/);
  assert.doesNotMatch(ui, /More layer tools|Create from filter/);
  assert.match(ui, /Save filtered layer/);
});
