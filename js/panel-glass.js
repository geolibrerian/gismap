// See-through panels. With some transparency the map fills the whole window and the
// header, side panels and docks are frosted glass over it; at zero they are solid and
// the map keeps to the space between them. Either way the map is centred on, zooms to
// and exports the part no panel covers: the panels' widths reach the engine as insets.
// The look is in css/fieldwork.css, under body.glass-panels.

/** Past this, text on the panels is hard to read over a dark or busy map. */
export const MAX_PANEL_TRANSPARENCY = 50;
export const DEFAULT_PANEL_TRANSPARENCY = 50;
export const NO_INSETS = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });
const SIDES = ["top", "right", "bottom", "left"];
// What can dock inside the map's own area, taking one side of it.
const DOCKS = "#application-bottom-dock, #insights-overlay";

/** A saved transparency (percent) as a whole number from 0 to the most allowed. Until one is saved it is the default, or solid for someone whose device asks for less transparency. */
export function normalizePanelTransparency(value, { reduced = Boolean(globalThis.matchMedia?.("(prefers-reduced-transparency: reduce)").matches) } = {}) {
  if (!Number.isFinite(value)) return reduced ? 0 : DEFAULT_PANEL_TRANSPARENCY;
  return Math.round(Math.min(MAX_PANEL_TRANSPARENCY, Math.max(0, value)));
}

/**
 * How far (px) panels cover each side of the map. Boxes are {left, right, top, bottom}:
 * `map` is the element the map draws in, `area` the space the layout leaves for it, and
 * `docks` what is docked along a whole side of that space.
 */
export function mapInsets(map, area, docks = []) {
  const free = { left: area.left, right: area.right, top: area.top, bottom: area.bottom };
  const width = area.right - area.left;
  const height = area.bottom - area.top;
  // Hidden with its panels (the dashboard studio), so nothing covers the map.
  if (width <= 0 || height <= 0) return { ...NO_INSETS };
  for (const dock of docks) {
    if (dock.right <= dock.left || dock.bottom <= dock.top) continue;
    if (dock.right - dock.left >= width - 2) {
      if (dock.bottom >= area.bottom - 2) free.bottom = Math.min(free.bottom, dock.top);
      else if (dock.top <= area.top + 2) free.top = Math.max(free.top, dock.bottom);
    } else if (dock.bottom - dock.top >= height - 2) {
      if (dock.right >= area.right - 2) free.right = Math.min(free.right, dock.left);
      else if (dock.left <= area.left + 2) free.left = Math.max(free.left, dock.right);
    }
  }
  const side = (value) => Math.max(0, Math.round(value));
  return { top: side(free.top - map.top), right: side(map.right - free.right), bottom: side(map.bottom - free.bottom), left: side(free.left - map.left) };
}

/**
 * Applies the transparency and keeps the map's insets in step with the panels. Returns
 * { apply(percent), sync() }; the controller also calls sync() before it moves the
 * camera, so a panel that has just opened is counted.
 */
export function createPanelGlass({ mapController, documentRef = document }) {
  const { body } = documentRef;
  const workspace = documentRef.querySelector(".map-workspace");
  const map = documentRef.querySelector("#viewDiv");
  let last = "";
  let wasOn = false;
  const sync = () => {
    // Phones, classic mode and the dashboard studio lay the map out themselves.
    const on = body.classList.contains("glass-panels") && body.classList.contains("fieldwork-desktop") && map.parentElement === workspace;
    const insets = on
      ? mapInsets(map.getBoundingClientRect(), workspace.getBoundingClientRect(), [...workspace.querySelectorAll(DOCKS)].map((dock) => dock.getBoundingClientRect()))
      : { ...NO_INSETS };
    const key = SIDES.map((side) => insets[side]).join();
    // A panel that opens, closes or is dragged wider slides over a map that stays put. When the
    // glass itself goes on or off the map changes size, and its centre is what stays.
    const still = on && wasOn;
    wasOn = on;
    if (key === last) return;
    last = key;
    SIDES.forEach((side) => body.style.setProperty(`--map-inset-${side}`, `${insets[side]}px`));
    mapController.setViewInsets(insets, { still });
  };
  mapController.syncViewInsets = sync;
  const sizes = new ResizeObserver(sync);
  [workspace, map, ...workspace.querySelectorAll(DOCKS)].forEach((element) => sizes.observe(element));
  new MutationObserver(sync).observe(body, { attributes: true, attributeFilter: ["class", "data-insights-position"] });
  new MutationObserver(sync).observe(workspace, { childList: true });
  return {
    sync,
    apply(percent) {
      const transparency = normalizePanelTransparency(percent);
      body.style.setProperty("--panel-opacity", `${100 - transparency}%`);
      body.classList.toggle("glass-panels", transparency > 0);
      sync();
      mapController.resize();
    },
  };
}
