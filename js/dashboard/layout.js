// Grid placement for Dashboard Studio (spec §5.1, §5.3). A desktop layout is
// a 12-column grid of {x, y, w, h} cells; the mobile layout is an ordered
// single column that can hide widgets. Pure functions, no DOM.
import { clampInt } from "./widgets.js?v=0.1.0-dashboard3";

export const GRID_COLUMNS = 12;
export const DEVICES = Object.freeze(["desktop", "mobile"]);

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** A cell kept inside the grid and inside the widget's size limits. */
export function normalizeCell(cell = {}, { minSize = { w: 1, h: 1 }, maxSize = { w: GRID_COLUMNS, h: 40 } } = {}) {
  const w = clampInt(cell.w, minSize.w, Math.min(GRID_COLUMNS, maxSize.w), Math.max(minSize.w, 4));
  const h = clampInt(cell.h, minSize.h, maxSize.h, Math.max(minSize.h, 4));
  return { x: clampInt(cell.x, 0, GRID_COLUMNS - w, 0), y: clampInt(cell.y, 0, 10000, 0), w, h };
}

/** The first free top-left position for a w×h widget, scanning rows from the top. */
export function findFreeCell(layout = {}, { w, h }) {
  const cells = Object.values(layout);
  for (let y = 0; y < 10000; y += 1) {
    for (let x = 0; x + w <= GRID_COLUMNS; x += 1) {
      const candidate = { x, y, w, h };
      if (!cells.some((cell) => overlaps(cell, candidate))) return candidate;
    }
  }
  return { x: 0, y: 0, w, h };
}

/**
 * After `movedId` is placed, widgets it now overlaps are pushed down below it,
 * repeatedly, so a drop never stacks widgets on top of each other. The moved
 * widget always keeps the place the user chose.
 */
export function resolveCollisions(layout = {}, movedId) {
  const result = structuredClone(layout);
  const queue = [movedId];
  let guard = 0;
  while (queue.length && guard < 1000) {
    guard += 1;
    const id = queue.shift();
    const anchor = result[id];
    if (!anchor) continue;
    for (const [otherId, cell] of Object.entries(result)) {
      if (otherId === id || !overlaps(anchor, cell)) continue;
      cell.y = anchor.y + anchor.h;
      queue.push(otherId);
    }
  }
  return compact(result, movedId);
}

/** Moves every widget up as far as it can go, so removing one leaves no gap. */
export function compact(layout = {}, pinnedId = null) {
  const result = structuredClone(layout);
  const order = Object.keys(result).sort((a, b) => result[a].y - result[b].y || result[a].x - result[b].x);
  for (const id of order) {
    if (id === pinnedId) continue;
    const cell = result[id];
    while (cell.y > 0) {
      const up = { ...cell, y: cell.y - 1 };
      if (Object.entries(result).some(([otherId, other]) => otherId !== id && overlaps(up, other))) break;
      cell.y -= 1;
    }
  }
  return result;
}

/**
 * The mobile layout follows the desktop reading order (top to bottom, left to
 * right) until the user sets a phone order themselves (entries marked
 * `custom`); after that the phone order is theirs. Heights and hidden flags
 * are kept either way, and new widgets go at the end.
 */
export function mobileLayout(desktop = {}, mobile = {}) {
  const ids = Object.keys(desktop);
  const auto = [...ids].sort((a, b) => desktop[a].y - desktop[b].y || desktop[a].x - desktop[b].x);
  const custom = ids.some((id) => mobile[id]?.custom);
  const ordered = custom ? [...ids].sort((a, b) => {
    const left = Number.isFinite(mobile[a]?.order) ? mobile[a].order : 1000 + auto.indexOf(a);
    const right = Number.isFinite(mobile[b]?.order) ? mobile[b].order : 1000 + auto.indexOf(b);
    return left - right;
  }) : auto;
  return Object.fromEntries(ordered.map((id, order) => [id, {
    order,
    h: clampInt(mobile[id]?.h, 1, 40, Math.min(8, Math.max(2, desktop[id].h))),
    hidden: Boolean(mobile[id]?.hidden),
    ...(custom ? { custom: true } : {}),
  }]));
}
