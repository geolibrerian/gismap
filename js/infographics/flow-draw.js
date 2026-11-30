// Draw flows on the map: click an origin, click a destination, type a
// weight. The drawing is kept as places and flows, previewed over the map
// while you work, and becomes a flow table the Flow Map editor loads like any
// other (coordinates mode, so no lookup is needed). It can also be downloaded
// as CSV.

import { tableFromCells } from "./flow-datasets.js";

const SNAP_PX = 14;
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

// ---------------------------------------------------------------- the drawing (pure)

/** An empty drawing, or a copy of one to keep editing. */
export function createDrawing(from = null) {
  return from ? structuredClone(from) : { name: "Drawn flows", unit: "", places: [], flows: [], nextPlace: 1 };
}

/** Add a place at a position and return it; names run Place 1, Place 2… until renamed. */
export function addPlace(drawing, lon, lat) {
  const place = { id: `p${drawing.nextPlace}`, name: `Place ${drawing.nextPlace}`, lon: Math.round(lon * 1e6) / 1e6, lat: Math.round(lat * 1e6) / 1e6 };
  drawing.nextPlace += 1;
  drawing.places.push(place);
  return place;
}

/** The place within `snapPx` screen pixels of a click, if any (so flows can share an endpoint). */
export function nearestPlace(drawing, point, toScreen, snapPx = SNAP_PX) {
  let best = null;
  for (const place of drawing.places) {
    const screen = toScreen([place.lon, place.lat]);
    if (!screen) continue;
    const distance = Math.hypot(screen.x - point.x, screen.y - point.y);
    if (distance <= snapPx && (!best || distance < best.distance)) best = { place, distance };
  }
  return best?.place || null;
}

/** Add a flow between two places. The weight must be a number of zero or more. */
export function addFlow(drawing, fromId, toId, weight, category = "") {
  const value = Number(String(weight).replace(/[,\s]/g, ""));
  if (fromId === toId) throw new Error("A flow needs two different places.");
  if (!Number.isFinite(value) || value < 0) throw new Error("Enter a weight of zero or more.");
  const flow = { id: `f${drawing.flows.length + 1}-${Date.now().toString(36)}`, from: fromId, to: toId, weight: value, category: String(category || "").trim() };
  drawing.flows.push(flow);
  return flow;
}

/** Remove a flow, and any place no longer used by a flow. */
export function removeFlow(drawing, flowId) {
  drawing.flows = drawing.flows.filter((flow) => flow.id !== flowId);
  const used = new Set(drawing.flows.flatMap((flow) => [flow.from, flow.to]));
  drawing.places = drawing.places.filter((place) => used.has(place.id));
}

/** Rename a place. Names must stay unique, since flows are keyed by name. */
export function renamePlace(drawing, placeId, name) {
  const clean = String(name ?? "").trim();
  if (!clean) throw new Error("A place needs a name.");
  if (drawing.places.some((place) => place.id !== placeId && place.name.toLowerCase() === clean.toLowerCase())) throw new Error(`Another place is already called “${clean}”.`);
  const place = drawing.places.find((item) => item.id === placeId);
  if (place) place.name = clean;
}

const ROW_HEADERS = ["from", "from_lon", "from_lat", "to", "to_lon", "to_lat", "weight", "category"];

/** The drawing as rows of cells, one per flow. */
export function drawingRows(drawing) {
  const byId = new Map(drawing.places.map((place) => [place.id, place]));
  return drawing.flows.map((flow) => {
    const from = byId.get(flow.from), to = byId.get(flow.to);
    return [from.name, from.lon, from.lat, to.name, to.lon, to.lat, flow.weight, flow.category].map((cell) => String(cell ?? ""));
  });
}

/** CSV of the drawing, with a header row, quoting where needed. */
export function drawingCsv(drawing) {
  const quote = (cell) => (/[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
  return [ROW_HEADERS, ...drawingRows(drawing)].map((row) => row.map((cell) => quote(String(cell))).join(",")).join("\n") + "\n";
}

/**
 * The drawing as a flow table for the editor: coordinates mode, named
 * endpoints, regional framing. `drawing` is kept on the table so it can be
 * drawn on again.
 */
export function drawnFlowTable(drawing, { id }) {
  const table = tableFromCells({ headers: ROW_HEADERS, rows: drawingRows(drawing) }, { id, name: drawing.name.trim() || "Drawn flows", credit: "Drawn on the map in GISMap Online", kind: "drawn" });
  const types = { from_lon: "double", from_lat: "double", to_lon: "double", to_lat: "double", weight: "double" };
  table.fields = table.fields.map((field) => (types[field.name] ? { ...field, type: types[field.name] } : field));
  table.drawing = createDrawing(drawing);
  const hasCategory = drawing.flows.some((flow) => flow.category);
  table.recipe = {
    title: table.name,
    subtitle: "",
    bindings: {
      mode: "coordinates",
      origin: { idField: "from", lonField: "from_lon", latField: "from_lat" },
      destination: { idField: "to", lonField: "to_lon", latField: "to_lat" },
      weight: { field: "weight", unit: drawing.unit.trim() },
      categoryField: hasCategory ? "category" : null,
    },
    design: { layout: "wide", theme: "editorial-light", projection: "regional", topN: 30 },
  };
  return table;
}

// ---------------------------------------------------------------- drawing on the map (DOM)

/**
 * Start drawing on the map. `onDone(drawing)` runs when the person opens the
 * result in the Flow Map; `onDownload(drawing)` saves the CSV. Returns { stop }.
 */
export function startFlowDrawing(host, { initial = null, onDone, onDownload } = {}) {
  const { mapController } = host;
  const container = document.querySelector(".map-workspace");
  if (!container) throw new Error("The map is not ready for drawing.");
  document.querySelector("[data-flow-draw-card]")?.remove();
  document.querySelector("[data-flow-draw-layer]")?.remove();
  const drawing = createDrawing(initial);
  let pending = { from: null, to: null };
  let picking = false;
  let stopped = false;
  let frame = 0;

  // The preview: one SVG over the map, redrawn each frame while drawing so it follows pans and zooms.
  const NS = "http://www.w3.org/2000/svg";
  const layer = document.createElementNS(NS, "svg");
  layer.setAttribute("class", "flow-draw-layer");
  layer.dataset.flowDrawLayer = "";
  layer.setAttribute("aria-hidden", "true");
  container.append(layer);

  const card = document.createElement("section");
  card.className = "flow-map-card flow-draw-card";
  card.dataset.flowDrawCard = "";
  card.setAttribute("aria-label", "Draw flows");
  container.append(card);

  const toScreen = (lonLat) => mapController.mapToScreen?.(lonLat) || null;
  const placeOf = (id) => drawing.places.find((place) => place.id === id);

  function drawPreview() {
    if (stopped) return;
    const { width, height } = container.getBoundingClientRect();
    layer.setAttribute("viewBox", `0 0 ${Math.round(width)} ${Math.round(height)}`);
    const max = Math.max(...drawing.flows.map((flow) => flow.weight), 1);
    const parts = [];
    for (const flow of drawing.flows) {
      const a = toScreen([placeOf(flow.from).lon, placeOf(flow.from).lat]), b = toScreen([placeOf(flow.to).lon, placeOf(flow.to).lat]);
      if (!a || !b) continue;
      // A gentle curve to the right of travel, so A→B and B→A sit apart.
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
      const cx = mx - (dy / length) * length * 0.18, cy = my + (dx / length) * length * 0.18;
      const width = 1.5 + (flow.weight / max) * 9;
      const tx = b.x - cx, ty = b.y - cy, tl = Math.hypot(tx, ty) || 1, ux = tx / tl, uy = ty / tl;
      const head = 6 + width, base = [b.x - ux * head, b.y - uy * head];
      parts.push(`<path d="M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${base[0].toFixed(1)},${base[1].toFixed(1)}" fill="none" stroke="#1d4ed8" stroke-opacity="0.75" stroke-width="${width.toFixed(1)}" stroke-linecap="round"/><path d="M${b.x.toFixed(1)},${b.y.toFixed(1)} L${(base[0] - uy * head * 0.55).toFixed(1)},${(base[1] + ux * head * 0.55).toFixed(1)} L${(base[0] + uy * head * 0.55).toFixed(1)},${(base[1] - ux * head * 0.55).toFixed(1)}Z" fill="#1d4ed8" fill-opacity="0.85"/>`);
    }
    if (pending.from && !pending.to) {
      const a = toScreen([placeOf(pending.from).lon, placeOf(pending.from).lat]);
      if (a) parts.push(`<circle cx="${a.x.toFixed(1)}" cy="${a.y.toFixed(1)}" r="11" fill="none" stroke="#1d4ed8" stroke-width="2" stroke-dasharray="4 3"/>`);
    }
    for (const place of drawing.places) {
      const point = toScreen([place.lon, place.lat]);
      if (!point) continue;
      const active = place.id === pending.from || place.id === pending.to;
      parts.push(`<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${active ? 6 : 4.5}" fill="#ffffff" stroke="#23211d" stroke-width="2"/><text x="${(point.x + 9).toFixed(1)}" y="${(point.y - 8).toFixed(1)}" font-size="12" font-weight="600" fill="#23211d" stroke="#ffffff" stroke-width="3" paint-order="stroke">${escapeHtml(place.name)}</text>`);
    }
    layer.innerHTML = parts.join("");
    frame = requestAnimationFrame(drawPreview);
  }

  function status(message, isError = false) {
    const line = card.querySelector("[data-flow-draw-status]");
    if (line) { line.textContent = message; line.classList.toggle("is-error", isError); }
  }

  function render() {
    const prompt = !pending.from ? "Click the map where a flow starts." : !pending.to ? `Now click where the flow from ${placeOf(pending.from).name} ends.` : `${placeOf(pending.from).name} → ${placeOf(pending.to).name}: how much?`;
    const categories = [...new Set(drawing.flows.map((flow) => flow.category).filter(Boolean))];
    card.innerHTML = `<header><span class="flow-map-card__eyebrow">Draw flows</span><strong>${escapeHtml(drawing.name)}</strong></header>
      <p class="flow-draw-card__prompt" aria-live="polite">${escapeHtml(prompt)}</p>
      ${pending.from && pending.to ? `<div class="flow-draw-card__form">
        <label><span>Weight</span><input type="text" inputmode="decimal" data-flow-draw-weight autocomplete="off" placeholder="0"></label>
        <label><span>Category <small>optional</small></span><input type="text" data-flow-draw-category list="flow-draw-categories" autocomplete="off"></label>
        <datalist id="flow-draw-categories">${categories.map((name) => `<option value="${escapeHtml(name)}">`).join("")}</datalist>
        <div class="flow-map-card__actions"><button type="button" data-flow-draw-add>Add flow</button><button type="button" data-flow-draw-skip>Cancel this flow</button></div>
      </div>` : `<p class="flow-map-card__note">Click near a place you already added to reuse it. Escape cancels the current click.</p>`}
      <p class="form-note" data-flow-draw-status role="status"></p>
      <details class="flow-draw-card__details"${drawing.flows.length ? " open" : ""}><summary>${drawing.flows.length} flow${drawing.flows.length === 1 ? "" : "s"} · ${drawing.places.length} place${drawing.places.length === 1 ? "" : "s"}</summary>
        <div class="flow-draw-card__names">
          <label><span>Table name</span><input type="text" data-flow-draw-name maxlength="80" value="${escapeHtml(drawing.name)}"></label>
          <label><span>Unit of weight</span><input type="text" data-flow-draw-unit maxlength="40" value="${escapeHtml(drawing.unit)}" placeholder="trips, t, people"></label>
        </div>
        ${drawing.places.length ? `<p class="flow-map-card__note">Places (rename to label them):</p><ul class="flow-draw-card__places">${drawing.places.map((place) => `<li><input type="text" data-flow-draw-place="${place.id}" value="${escapeHtml(place.name)}" aria-label="Name of ${escapeHtml(place.name)}" maxlength="60"></li>`).join("")}</ul>` : ""}
        ${drawing.flows.length ? `<ol class="flow-map-card__flows">${drawing.flows.map((flow) => `<li class="flow-draw-card__flow"><span>${escapeHtml(placeOf(flow.from).name)} → ${escapeHtml(placeOf(flow.to).name)}${flow.category ? ` <small>${escapeHtml(flow.category)}</small>` : ""}</span><b>${escapeHtml(String(flow.weight))}</b><button type="button" data-flow-draw-remove="${flow.id}" aria-label="Remove this flow">×</button></li>`).join("")}</ol>` : ""}
      </details>
      <div class="flow-map-card__actions"><button type="button" data-flow-draw-done${drawing.flows.length ? "" : " disabled"}>Open in Flow Map</button><button type="button" data-flow-draw-csv${drawing.flows.length ? "" : " disabled"}>Download CSV</button><button type="button" data-flow-draw-stop>Close</button></div>`;
    card.querySelector("[data-flow-draw-weight]")?.focus();
  }

  async function pickNext() {
    if (stopped || picking || (pending.from && pending.to)) return;
    picking = true;
    const coordinate = await mapController.pickMapCoordinate().catch(() => null);
    picking = false;
    if (stopped) return;
    // Escape cancels only the click in progress; drawing carries on until Close.
    if (!coordinate) {
      if (pending.from && !pending.to) { dropUnusedPending(); render(); status("Cancelled. Click where a flow starts."); }
      void pickNext();
      return;
    }
    const [lon, lat] = Array.isArray(coordinate) ? coordinate : [coordinate.longitude ?? coordinate.x, coordinate.latitude ?? coordinate.y];
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) { status("That point could not be placed. Try again.", true); void pickNext(); return; }
    const screen = toScreen([lon, lat]);
    const place = (screen && nearestPlace(drawing, screen, toScreen)) || addPlace(drawing, lon, lat);
    if (!pending.from) pending.from = place.id;
    else if (place.id === pending.from) { status("Click a different place for the end of the flow.", true); void pickNext(); return; }
    else pending.to = place.id;
    render();
    void pickNext();
  }

  function addPending() {
    try {
      addFlow(drawing, pending.from, pending.to, card.querySelector("[data-flow-draw-weight]").value, card.querySelector("[data-flow-draw-category]").value);
      pending = { from: null, to: null };
      render();
      status("Flow added. Click the next origin.");
      void pickNext();
    } catch (error) { status(error.message, true); }
  }

  function dropUnusedPending() {
    // A place added only for a flow that was cancelled goes away again.
    const used = new Set(drawing.flows.flatMap((flow) => [flow.from, flow.to]));
    drawing.places = drawing.places.filter((place) => used.has(place.id));
    pending = { from: null, to: null };
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    // End the click being waited for: directly where the controller allows, else as Escape would.
    if (typeof mapController.textBoxes?.cancelPick === "function") mapController.textBoxes.cancelPick();
    else globalThis.document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    layer.remove();
    card.remove();
  }

  card.addEventListener("click", (event) => {
    if (event.target.closest("[data-flow-draw-add]")) { addPending(); return; }
    if (event.target.closest("[data-flow-draw-skip]")) { dropUnusedPending(); render(); void pickNext(); return; }
    const remove = event.target.closest("[data-flow-draw-remove]");
    if (remove) { removeFlow(drawing, remove.dataset.flowDrawRemove); render(); return; }
    if (event.target.closest("[data-flow-draw-csv]")) { onDownload?.(createDrawing(drawing)); return; }
    if (event.target.closest("[data-flow-draw-done]")) { dropUnusedPending(); const result = createDrawing(drawing); stop(); onDone?.(result); return; }
    if (event.target.closest("[data-flow-draw-stop]")) { stop(); host.toast?.("Drawing closed. Draw on map… in the Flow Map editor starts again."); }
  });
  card.addEventListener("change", (event) => {
    const target = event.target;
    try {
      if (target.matches("[data-flow-draw-place]")) { renamePlace(drawing, target.dataset.flowDrawPlace, target.value); render(); }
      else if (target.matches("[data-flow-draw-name]")) { drawing.name = target.value.trim() || "Drawn flows"; card.querySelector("header strong").textContent = drawing.name; }
      else if (target.matches("[data-flow-draw-unit]")) drawing.unit = target.value.trim();
    } catch (error) { status(error.message, true); target.value = drawing.places.find((place) => place.id === target.dataset.flowDrawPlace)?.name || target.value; }
  });
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target.matches("[data-flow-draw-weight], [data-flow-draw-category]")) { event.preventDefault(); addPending(); }
  });

  render();
  frame = requestAnimationFrame(drawPreview);
  void pickNext();
  return { stop, drawing };
}
