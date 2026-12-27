import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PHONE_MENU, PHONE_MENU_ELSEWHERE } from "../js/phone-menu.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

/** The names foldPhoneMenu() gives the items of each desktop menu, by the menu's translation key. */
async function desktopMenus() {
  const html = await read("index.html");
  const bar = html.slice(html.indexOf('<div class="menu-bar__categories">'), html.indexOf("</nav>", html.indexOf('<div class="menu-bar__categories">')));
  return Object.fromEntries(bar.split(/<div class="menu(?: [\w-]+)?"[^>]*>/).slice(1).map((menu) => {
    const key = menu.match(/class="menu__trigger"[^>]*data-i18n="([^"]+)"/)[1];
    const items = [...menu.slice(menu.indexOf("menu__content")).matchAll(/<(?:button|a class="menu__link)[^>]*>/g)].map(([tag]) =>
      tag.match(/data-(?:action|widget|mobile-workflow|sidebar-panel-toggle)="([^"]+)"/)?.[1]
      || tag.match(/data-(panel-workspace|panel-top-nav)\b/)?.[1] || tag.match(/href="([^"]+)"/)?.[1]);
    return [key, items];
  }));
}

const placed = ({ items, folds }) => [...items, ...folds.flatMap((fold) => fold.items)];

test("every desktop menu item is in the phone menu, or left out on purpose", async () => {
  const menus = await desktopMenus();
  assert.deepEqual(Object.keys(menus), ["nav.project", "nav.data", "nav.map", "nav.modes", "nav.tools"]);
  for (const [key, plan] of Object.entries(PHONE_MENU)) {
    const names = placed(plan);
    assert.equal(new Set(names).size, names.length, `${key} lists nothing twice`);
    for (const name of names) assert.ok(menus[key].includes(name), `${key}: ${name} is a desktop item`);
    for (const name of menus[key]) {
      // Tools repeats three Project items; the phone has them once, in Project.
      const elsewhere = name in PHONE_MENU_ELSEWHERE || placed(PHONE_MENU["nav.project"]).includes(name);
      const guideInTools = name === "guide-cinematic" && key === "nav.modes";
      assert.ok(names.includes(name) || elsewhere || guideInTools, `${key}: ${name}`);
    }
  }
});

test("a phone menu opens to a handful of rows, and Map Notes is not one of them", async () => {
  for (const [key, { items, folds }] of Object.entries(PHONE_MENU)) assert.ok(items.length + folds.length <= 6, key);
  assert.ok("mode-data-map-notes" in PHONE_MENU_ELSEWHERE);
  assert.ok(!Object.values(PHONE_MENU).flatMap(placed).includes("mode-data-map-notes"));
  // Map Insight's button for it is hidden at the phone breakpoint.
  assert.match(await read("css/app.css"), /#insights-content \[data-feature-map-note\] \{ display: none; \}/);
});

test("the phone menu's sections start closed and only one is open at a time", async () => {
  const [menu, ui] = await Promise.all([read("js/phone-menu.js"), read("js/ui.js")]);
  assert.match(menu, /details\.name = "phone-menu";/);
  assert.match(ui, /if \(opening\) \{\s*closePhoneMenuFolds\(drawer\);/);
});

test("the More screen leaves out what the bar below it already has", async () => {
  const router = await read("js/mobile-workflow-router.js");
  const more = router.slice(router.indexOf("  #more() {"), router.indexOf("  async #click("));
  for (const item of ['data-route="tasks"', "data-open-field-notes", "data-open-image"]) assert.ok(more.includes(item), item);
  assert.doesNotMatch(more, /data-route="(?:briefing|tours|map)"/);
  assert.match(router, /<details class="mobile-fold mobile-skin-section"/);
});
