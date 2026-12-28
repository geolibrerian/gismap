/**
 * The phone's main menu. It holds the same items as the desktop menu, but a
 * phone shows about ten rows at a time, so each menu keeps its few common items
 * in sight and puts the rest in sections that start closed.
 *
 * Items are named by what they do (data-action, data-widget, …). An item that a
 * phone already offers elsewhere is listed in PHONE_MENU_ELSEWHERE, with the
 * place; tests/phone-menu.test.mjs checks that every desktop item is in one
 * list or the other, so a new one cannot go missing unnoticed.
 */
const fold = (label, items) => ({ label, items });

/** By the translation key of each menu's name. A menu that is not here (Map) is short enough as it is. */
export const PHONE_MENU = {
  "nav.project": {
    items: ["project-select", "project-create", "project-save", "share-export"],
    folds: [
      fold('<span data-i18n="menu:phone.open">Open a file or photo</span>', ["project-import", "open-image"]),
      fold('<span data-i18n="menu:phone.more">More</span>', ["project-export", "project-share", "atlas-export", "project-save-si", "project-publish-si", "project-application-settings", "project-delete", "tools-about"]),
    ],
  },
  "nav.data": {
    items: ["data-file", "data-link", "data-popular"],
    folds: [
      fold('<span data-i18n="menu:data.specificServiceTypes">Specific service types</span>', ["data-google-sheet", "data-geojson", "data-arcgis", "data-wms", "data-wfs", "data-vector-tiles", "data-pmtiles"]),
    ],
  },
  "nav.modes": {
    items: ["map-presentation", "tasks", "mode-map-notes", "mode-cinematic", "tools-display", "classic-mode-toggle"],
    folds: [],
  },
  "nav.tools": {
    items: [],
    folds: [
      fold('<span data-i18n="menu:tools.mapTools">Map tools</span>', ["legend", "measurement", "elevationProfile", "compass", "tools-advanced-style", "tools-memory"]),
      fold('<span data-i18n="menu:tools.aiTools">AI tools</span>', ["tools-assistant", "tools-analysis-assistant", "tools-charts-assistant", "tools-ai"]),
      fold('<span data-i18n="menu:tools.databaseTools">Database tools</span>', ["tools-spatial-analysis", "tools-sql-workspace", "tools-duckdb-query", "data-duckdb", "data-postgis"]),
      fold('<span data-i18n="menu:tools.chartTools">Chart tools</span>', ["tools-chart-line-area", "tools-chart-bar-column", "tools-chart-scatter-bubble", "tools-chart-distribution-composition", "tools-chart-3d", "tools-chart-map", "tools-chart-custom", "tools-infographics"]),
      fold('<span data-i18n="menu:phone.guides">Guides</span>', ["tools-walkthrough", "welcome-toggle", "guide-cinematic"]),
      fold('<span data-i18n="menu:phone.more">More</span>', ["tools-connections", "tools-stac-search", "tools-custom", "game-dragons"]),
    ],
  },
};

/** Desktop items the phone menu leaves out, and where a phone has them instead. */
export const PHONE_MENU_ELSEWHERE = {
  "share-map": "Share & export", "map-pdf": "Share & export", "export-pdf-editor": "Share & export", "data-export": "Share & export",
  briefing: "bottom bar", tours: "bottom bar", map: "bottom bar", "./field/": "bottom bar",
  "places-panel": "map tools bar", "bookmarks-panel": "map tools bar", "draw-panel": "map tools bar", "layers-panel": "map tools bar", "intelligence-panel": "map tools bar",
  "observations-panel": "Field tasks and Field notes",
  // Desktop only: annotating data, docking panels, moving the menu bar, and building dashboards.
  "mode-data-map-notes": "", "panel-workspace": "", "panel-top-nav": "",
  "dashboard-studio": "", "dashboard-create": "", "dashboard-open": "", "dashboard-templates": "", "dashboard-import": "",
};

const nameOf = (item) => {
  const { action, widget, mobileWorkflow } = item.dataset;
  return action || widget || mobileWorkflow || "";
};

/** Rearranges a copy of the desktop menu bar for phones. */
export function foldPhoneMenu(menuBar) {
  menuBar.querySelectorAll(".menu").forEach((menu) => {
    const plan = PHONE_MENU[menu.querySelector(".menu__trigger")?.dataset.i18n];
    const content = menu.querySelector(".menu__content");
    if (!plan || !content) return;
    const items = new Map();
    content.querySelectorAll("button").forEach((item) => { if (!items.has(nameOf(item))) items.set(nameOf(item), item); });
    // An item can be absent: ones that are not ready for everyone are removed before this runs.
    const take = (names) => names.map((name) => items.get(name)).filter(Boolean);
    const folds = plan.folds.map(({ label, items: names }) => {
      const details = document.createElement("details");
      details.className = "menu-fold";
      // One shared name: opening a section closes the one that was open.
      details.name = "phone-menu";
      details.innerHTML = `<summary>${label}</summary>`;
      details.append(...take(names));
      return details;
    }).filter((details) => details.childElementCount > 1);
    content.replaceChildren(...take(plan.items), ...folds);
  });
}

/** Scrolls a list just far enough to show what was opened in it, from its top if it is taller than the list. */
function reveal(element, scroller) {
  const [item, view] = [element.getBoundingClientRect(), scroller.getBoundingClientRect()];
  const below = Math.min(item.bottom - view.bottom, item.top - view.top);
  if (item.top < view.top) scroller.scrollBy({ top: item.top - view.top });
  else if (below > 0) scroller.scrollBy({ top: below });
}

/** Keeps what the reader opens in sight. Call after the menus themselves are bound, so a menu is open by the time this measures it. */
export function bindPhoneMenu(drawer) {
  const scroller = drawer.querySelector(".menu-bar");
  // "toggle" does not bubble, so it is caught on the way down.
  drawer.addEventListener("toggle", ({ target }) => { if (target.open) reveal(target, scroller); }, true);
  drawer.querySelectorAll(".menu__trigger").forEach((trigger) => trigger.addEventListener("click", () => {
    const menu = trigger.closest(".menu");
    if (menu.classList.contains("is-open")) reveal(menu, scroller);
  }));
}

/** The menu opens with every section closed. */
export function closePhoneMenuFolds(drawer) {
  drawer.querySelectorAll(".menu-fold[open]").forEach((details) => { details.open = false; });
  const scroller = drawer.querySelector(".menu-bar");
  if (scroller) scroller.scrollTop = 0;
}
