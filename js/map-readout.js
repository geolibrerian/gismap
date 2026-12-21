// Where the map's coordinate and zoom readout ("-121.63416, 35.97858 · zoom 8.2")
// sits. It defaults to the lower left so it stays off the "Made with" credit in
// the lower right. The map's attribution can still run under it (MapLibre's line
// widens and wraps on narrow maps; ArcGIS draws a full-width strip), so the readout
// measures what lies below it and lifts itself clear, in either corner.
export const READOUT_POSITIONS = ["lower-left", "lower-right", "hidden"];
export const DEFAULT_READOUT_POSITION = "lower-left";

// Each map engine names what it draws along the bottom edge (attribution, the
// credit) on its container as data-map-edge-controls; see js/engines/.
const edgeControls = (root) => {
  const selector = root.querySelector("[data-map-edge-controls]")?.dataset.mapEdgeControls;
  try { return selector ? [...root.querySelectorAll(selector)] : []; } catch { return []; }
};
// The app's own things along the bottom of the map: the phone bars, the flow-map
// card, the briefing dock's camera buttons and the map timelines.
const APP_OVERLAYS = [
  ".mobile-map-tool-strip", ".mobile-panel-nav", ".mobile-action-bar",
  ".flow-map-card", ".briefing-data-dock__camera", ".cinematic-map-timeline", ".briefing-timeline-playback",
].join(",");
// The readout's text changes as the pointer moves; plan for its widest form.
const READOUT_WIDTH = 280;
const GAP = 6;
// offsetParent is null for fixed bars, so ask whether the element draws any box.
const shown = (element) => element.getClientRects().length > 0;

/** A saved value, or the default when it is missing or unknown. */
export const normalizeReadoutPosition = (value) =>
  READOUT_POSITIONS.includes(value) ? value : DEFAULT_READOUT_POSITION;

/**
 * How far (px) the readout must rise so it sits `gap` above every control that
 * shares its columns. `readout` is its box without any lift; boxes are
 * {left, right, top, bottom} in the same coordinates.
 */
export function readoutLift(readout, controls, { gap = GAP } = {}) {
  let lift = 0;
  for (const box of controls) {
    if (!box || box.right <= box.left || box.bottom <= box.top) continue;
    if (box.right <= readout.left || box.left >= readout.right) continue;
    if (box.bottom <= readout.top - gap) continue;
    lift = Math.max(lift, readout.bottom - (box.top - gap));
  }
  return Math.max(0, Math.ceil(lift));
}

let watched = null;

/** Recomputes the lift on the next frame (after a resize, a new engine or a new setting). */
export function scheduleReadoutClearance() {
  if (!watched || watched.frame) return;
  watched.frame = requestAnimationFrame(() => { watched.frame = 0; updateClearance(); });
}

function updateClearance() {
  const { readout, root } = watched;
  const body = readout.ownerDocument.body;
  const setLift = (px) => { if (body.style.getPropertyValue("--readout-lift") !== `${px}px`) body.style.setProperty("--readout-lift", `${px}px`); };
  if (body.dataset.readoutPosition === "hidden" || !shown(readout)) { setLift(0); return; }
  const lifted = parseFloat(getComputedStyle(readout).marginBottom) || 0;
  const rect = readout.getBoundingClientRect();
  const right = body.dataset.readoutPosition === "lower-right";
  const box = {
    left: right ? rect.right - READOUT_WIDTH : rect.left,
    right: right ? rect.right : rect.left + READOUT_WIDTH,
    top: rect.top + lifted,
    bottom: rect.bottom + lifted,
  };
  const edge = root.querySelector("[data-map-edge-controls]");
  const found = [...edgeControls(root), ...readout.ownerDocument.querySelectorAll(APP_OVERLAYS)];
  if (edge && !watched.observed.has(edge)) { watched.observed.add(edge); watched.sizes.observe(edge); }
  for (const element of found) if (!watched.observed.has(element)) { watched.observed.add(element); watched.sizes.observe(element); }
  const controls = found
    .filter((element) => shown(element) && !element.contains(readout))
    .map((element) => element.getBoundingClientRect());
  setLift(readoutLift(box, controls));
}

/** Keeps the readout clear of the attribution, the credit and the app's bottom overlays as they change. */
export function watchReadoutClearance(readout = globalThis.document?.querySelector("#map-status"), root = readout?.parentElement) {
  if (!readout || !root || watched || typeof ResizeObserver !== "function") return;
  watched = { readout, root, frame: 0, sizes: new ResizeObserver(scheduleReadoutClearance), observed: new WeakSet() };
  watched.sizes.observe(root);
  // Engines build their controls after the map starts, and again on an engine switch, and
  // overlays such as the flow-map card come and go;
  // updateClearance starts watching any new ones. Checks run at most once a frame.
  // The readout's own text changes with every pointer move and is not a reason.
  new MutationObserver((records) => { if (records.some(({ target }) => !readout.contains(target))) scheduleReadoutClearance(); })
    .observe(readout.ownerDocument.body, { childList: true, subtree: true });
  // Docks, briefings and the phone layout move the readout through body classes and data attributes.
  new MutationObserver(scheduleReadoutClearance).observe(readout.ownerDocument.body, { attributes: true, attributeFilter: ["class", "data-insights-position", "data-table-position"] });
  globalThis.addEventListener?.("resize", scheduleReadoutClearance);
  scheduleReadoutClearance();
}

/** Puts the readout where the setting says; CSS keys off body[data-readout-position]. */
export function applyReadoutPosition(value, body = globalThis.document?.body) {
  const position = normalizeReadoutPosition(value);
  if (body?.dataset) body.dataset.readoutPosition = position;
  scheduleReadoutClearance();
  return position;
}
