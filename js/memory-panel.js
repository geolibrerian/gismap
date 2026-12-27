// Tools > Map tools > Memory & performance, and the notice that brings it up when a device runs
// short. Built for a phone first: one large button, 44-pixel targets, plain words, and nothing
// that needs hovering. The figures and the freeing are js/data/resource-manager.js.
import { megabytes } from "./data/bounded-read.js?v=0.105.0-select";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const REFRESH_MS = 2000;
const NOTICE_EVERY_MS = 120_000;
const size = (bytes) => (bytes > 0 && bytes < 1024 * 1024 ? "under 1 MB" : megabytes(bytes));
const LEVELS = { healthy: "Plenty of room", elevated: "Filling up", high: "Nearly full" };
const MODES = [
  ["auto", "Automatic", "Suits this device. Recommended."],
  ["saver", "Save memory", "Fewer features and a coarser picture. Best for phones that close the page."],
  ["balanced", "Balanced", "For tablets and smaller computers."],
  ["full", "Full detail", "Everything the app can hold. A phone may close the page."],
];
const TIER_NOTES = { minimal: "lightest", low: "light", medium: "balanced", high: "full" };
const DEVICES = { phone: "phone", tablet: "tablet", computer: "computer", unknown: "device" };

/** What the budgets in force mean, in a sentence. */
export function budgetNote(limits) {
  const terrain = limits.terrain ? "" : " 3D terrain is off.";
  return `Layers show up to ${limits.previewFeatures.toLocaleString()} features each, and files up to ${megabytes(limits.importBytes)} can be opened.${terrain}`;
}

/** The sentence after "Free up memory". */
export function freedNote({ freed, before, after }) {
  if (!freed.length) return "Nothing spare to free. Hide or remove a layer below to make room.";
  const gained = before - after;
  return `Cleared ${freed.join(", ")}${gained > 1024 * 1024 ? `: about ${megabytes(gained)}` : ""}. Your layers and styles are unchanged.`;
}

export function openMemoryPanel(ui, manager) {
  const controller = ui.mapController;
  ui.openDialog({
    eyebrow: "Map tools",
    title: "Memory & performance",
    content: `<div class="memory-panel">
      <section class="memory-panel__summary" data-memory-level="healthy">
        <p class="memory-panel__level"><strong data-memory-word></strong><span data-memory-total></span></p>
        <div class="memory-panel__meter" role="meter" aria-label="Memory used of this device's budget" aria-valuemin="0" aria-valuemax="100"><i></i></div>
        <button type="button" class="button--primary memory-panel__free" data-memory-free>Free up memory</button>
        <p class="form-note" role="status" data-memory-status>Clears copies the map can fetch or draw again. It never removes a layer.</p>
      </section>
      <section><h3>What is using it</h3><ul class="memory-panel__rows" data-memory-rows></ul></section>
      <fieldset class="memory-panel__modes"><legend>How much to load</legend>
        ${MODES.map(([id, label, note]) => `<label class="display-choice"><input type="radio" name="memory-mode" value="${id}" /><span><strong>${label}</strong><small>${note}</small></span></label>`).join("")}
        <p class="form-note" data-memory-budget></p>
      </fieldset>
      <details class="memory-panel__details"><summary>Details</summary><dl data-memory-details></dl><button type="button" data-memory-duckdb hidden>Stop the query engine</button></details>
      <p class="form-note">Sizes are estimates. Browsers do not say how much memory a page really uses. This choice stays on this device and is never part of a shared map.</p>
    </div>`,
  });
  const root = ui.dialog.querySelector(".memory-panel");
  const get = (name) => root.querySelector(`[data-memory-${name}]`);
  const rows = new Map();
  let frames = null;

  const status = (text) => { get("status").textContent = text; };
  function rowElement(row) {
    const item = document.createElement("li");
    item.className = "memory-panel__row";
    item.innerHTML = `<div class="memory-panel__what"><strong></strong><small></small></div><span class="memory-panel__size"></span><div class="memory-panel__bar" aria-hidden="true"><i></i></div>${row.layer ? '<div class="memory-panel__actions"><button type="button" data-row-hide></button><button type="button" data-row-remove>Remove</button></div>' : ""}`;
    if (!row.layer) return item;
    const { uid } = row.layer;
    const remove = item.querySelector("[data-row-remove]");
    let armed = null;
    item.querySelector("[data-row-hide]").addEventListener("click", () => {
      const layer = controller.getLayer(uid);
      if (layer) controller.setVisibility(uid, !layer.visible);
      update();
    });
    remove.addEventListener("click", () => {
      const title = controller.getLayer(uid)?.title || "The layer";
      if (!armed) {
        // A second press, not a browser dialog: those block the page, and phones may suppress them.
        remove.textContent = row.layer.local ? "Not saved: remove?" : "Remove it?";
        remove.classList.add("button--danger");
        armed = setTimeout(() => { armed = null; remove.textContent = "Remove"; remove.classList.remove("button--danger"); }, 5000);
        return;
      }
      clearTimeout(armed);
      controller.removeLayer(uid);
      status(`${title} was removed from the map.`);
      get("status").focus?.();
      update();
    });
    return item;
  }

  function update() {
    if (!root.isConnected) return;
    const state = manager.snapshot();
    const percent = Math.min(100, Math.round(state.used * 100));
    root.querySelector(".memory-panel__summary").dataset.memoryLevel = state.level;
    get("word").textContent = LEVELS[state.level];
    get("total").textContent = `About ${size(state.usedBytes)} of ${megabytes(state.budgetBytes)}`;
    const meter = root.querySelector(".memory-panel__meter");
    meter.setAttribute("aria-valuenow", String(percent));
    meter.setAttribute("aria-valuetext", `${percent}%, ${LEVELS[state.level].toLowerCase()}`);
    meter.firstElementChild.style.width = `${Math.max(percent, state.usedBytes ? 1 : 0)}%`;
    // Rows are kept and moved, not rebuilt, so a button keeps its focus while sizes change.
    const list = get("rows");
    const largest = Math.max(1, ...state.rows.map((row) => row.bytes));
    const live = new Set();
    for (const [index, row] of state.rows.entries()) {
      const key = `${row.owner}:${row.id}`;
      live.add(key);
      if (!rows.has(key)) rows.set(key, rowElement(row));
      const item = rows.get(key);
      item.querySelector("strong").textContent = row.label || "Layer";
      item.querySelector("small").textContent = row.detail;
      item.querySelector(".memory-panel__size").textContent = row.bytes ? size(row.bytes) : "–";
      item.querySelector(".memory-panel__bar i").style.width = `${Math.round(row.bytes / largest * 100)}%`;
      const hide = item.querySelector("[data-row-hide]");
      if (hide) {
        hide.textContent = row.layer.visible ? "Hide" : "Show";
        hide.setAttribute("aria-label", `${hide.textContent} ${row.label}`);
        item.querySelector("[data-row-remove]").setAttribute("aria-description", row.label || "");
      }
      if (list.children[index] !== item && !item.contains(document.activeElement)) list.insertBefore(item, list.children[index] || null);
    }
    for (const [key, item] of rows) if (!live.has(key)) { item.remove(); rows.delete(key); }
    const { limits } = manager;
    root.querySelector(`input[value="${manager.mode}"]`).checked = true;
    get("budget").textContent = `${state.steppedDown ? "Running lighter for now, after the browser ran short. Choose a setting to change that. " : ""}${budgetNote(limits)} Applies to what you add from now on.`;
    const details = [
      ["This device", `${DEVICES[state.device]}, using the ${TIER_NOTES[state.tier]} settings`],
      ...(state.heap ? [["Script memory", `${megabytes(state.heap.usedBytes)} of ${megabytes(state.heap.limitBytes)}, as the browser reports it`]] : []),
      ["Downloads", `${state.requests.active} running, ${state.requests.waiting} waiting, ${state.requests.limit} at a time`],
      ...(frames?.rate ? [["Screen updates", `${frames.rate} a second`]] : []),
    ];
    get("details").innerHTML = details.map(([term, value]) => `<div><dt>${escapeHtml(term)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("");
    get("duckdb").hidden = !ui.applicationRuntime?.duckdb?.connection;
  }

  // Counting frames costs a little, so it runs only while Details is open.
  root.querySelector("details").addEventListener("toggle", (event) => {
    if (!event.target.open) { frames = null; return; }
    const mine = frames = { rate: 0, count: 0, since: performance.now() };
    const tick = (now) => {
      if (frames !== mine || !root.isConnected || !ui.dialog.open) return;
      mine.count += 1;
      if (now - mine.since >= 1000) { mine.rate = Math.round(mine.count * 1000 / (now - mine.since)); mine.count = 0; mine.since = now; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  get("free").addEventListener("click", () => { status(freedNote(manager.trim("high"))); update(); });
  get("duckdb").addEventListener("click", async (event) => {
    // Imported tables live only in the engine, so stopping it is always the person's own choice.
    if (event.target.dataset.armed !== "true") { event.target.dataset.armed = "true"; event.target.textContent = "Imported tables will be lost: stop?"; return; }
    await ui.applicationRuntime.duckdb.close().catch((error) => ui.error(error.message));
    delete event.target.dataset.armed;
    event.target.textContent = "Stop the query engine";
    status("The query engine was stopped. It starts again when you next use it.");
    update();
  });
  root.querySelector(".memory-panel__modes").addEventListener("change", (event) => { manager.setMode(event.target.value); update(); });
  update();
  const timer = setInterval(() => {
    if (!root.isConnected || !ui.dialog.open) { clearInterval(timer); subscription.remove(); return; }
    update();
  }, REFRESH_MS);
  const subscription = manager.events.subscribe("memory:changed", update);
}

/** Speaks up when memory runs out, instead of waiting for someone to open the panel. */
export function watchMemory(ui, manager, { embed = false, documentRef = globalThis.document, now = () => Date.now() } = {}) {
  let element = null;
  let kind = null;
  let lastPressure = -Infinity;
  const hide = () => { element?.remove(); element = null; kind = null; };
  function show(next, message, actions = []) {
    hide();
    const host = documentRef.querySelector(".map-workspace") || documentRef.body;
    kind = next;
    element = documentRef.createElement("div");
    element.className = "memory-notice";
    element.setAttribute("role", next === "stopped" ? "alert" : "status");
    const text = documentRef.createElement("p");
    text.textContent = message;
    const buttons = documentRef.createElement("div");
    buttons.className = "memory-notice__actions";
    for (const [label, handler, primary] of actions) {
      const button = documentRef.createElement("button");
      button.type = "button";
      button.textContent = label;
      if (primary) button.className = "button--primary";
      button.addEventListener("click", handler);
      buttons.append(button);
    }
    element.append(text, buttons);
    host.append(element);
  }
  const open = ["See memory use", () => { hide(); openMemoryPanel(ui, manager); }, true];
  const dismiss = ["Dismiss", hide];
  const save = ["Download project", () => {
    // Files opened here exist only in this page; the package carries them.
    const local = ui.mapController.getAllLayerConfigs().some((config) => config.local);
    Promise.resolve(local ? ui.projectManager.exportPackage() : ui.projectManager.exportJson()).catch((error) => ui.error(error.message));
  }];

  manager.events.subscribe("memory:pressure", (state) => {
    if (embed || kind || now() - lastPressure < NOTICE_EVERY_MS) return;
    lastPressure = now();
    const [largest] = state.rows.filter((row) => row.layer);
    show("pressure", `This map is using most of the memory this ${DEVICES[state.device]} can spare${largest ? `. The largest layer is ${largest.label}` : ""}.`, [open, dismiss]);
  });
  manager.events.subscribe("memory:changed", (state) => { if (kind === "pressure" && state.level === "healthy") hide(); });
  manager.events.subscribe("map:context-lost", ({ waiting }) => {
    // Phones reclaim graphics memory from any page in the background; only a loss in view means too much was asked.
    if (waiting && documentRef.visibilityState !== "hidden") manager.stepDown();
    if (waiting) show("waiting", "The browser took back the map's graphics memory. Redrawing the map…");
    else show("stopped", "The map could not be redrawn. Your layers are still here: download the project, then reload the page.", [...(embed ? [] : [save]), ["Reload", () => globalThis.location.reload(), true]]);
  });
  manager.events.subscribe("map:context-restored", () => {
    if (kind === "waiting" || kind === "stopped") hide();
    if (!embed) ui.toast("The map was redrawn after the browser ran short of graphics memory.");
  });
  if (manager.recoveredFrom === "crash" && !embed) show("recovered", "This page closed unexpectedly, perhaps because it ran out of memory. The map is loading with lighter settings this time.", [open, dismiss]);
  return { hide, get shown() { return kind; } };
}
