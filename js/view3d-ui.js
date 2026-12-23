// The Style panel's controls for a layer's 3D data view (js/view3d.js).
import { EFFECT_RAMPS, fieldKind } from "./cinematic/effect-data.js?v=0.2.0";
import { VIEW3D_STATISTICS, VIEW3D_TYPES, normalizeView3d, view3dProblem } from "./view3d.js?v=0.1.0";

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
const option = (value, label, current) => `<option value="${escapeHtml(value)}"${value === current ? " selected" : ""}>${escapeHtml(label)}</option>`;
const INTRO = "Turn this layer's features into 3D shapes. The data itself does not change.";

export function view3dMarkup(saved, { fields = [], geometryType = "" } = {}) {
  const settings = normalizeView3d(saved) || {}, lines = /line/i.test(geometryType);
  const numbers = fields.filter((field) => fieldKind(field) === "number");
  const fieldOptions = (current) => numbers.map((field) => option(field.name, field.alias || field.name, current)).join("");
  // Offer the likeliest end fields, so an origin–destination table works on the first try.
  const guess = (axis) => numbers.find((field) => new RegExp(`^(dest|destination|to|end|target)[ _-]?(${axis})`, "i").test(field.name))?.name;
  const types = Object.entries(VIEW3D_TYPES).filter(([type]) => type !== "arcs" || lines || numbers.length > 1);
  return `<fieldset class="feedback-settings layer-view3d"><legend>3D data view</legend><div class="field-grid">`
    + `<label class="field"><span>Show as</span><select data-view3d-type>${option("", "Flat map symbols", settings.type || "")}${types.map(([type, { label }]) => option(type, `3D ${label.toLowerCase()}`, settings.type)).join("")}</select></label>`
    + `<label class="field" data-view3d-row="statistic"><span>Height shows</span><select data-view3d-statistic>${Object.entries(VIEW3D_STATISTICS).filter(([key]) => key === "count" || numbers.length).map(([key, label]) => option(key, key === "count" ? label : `${label} of a field`, settings.statistic || "count")).join("")}</select></label>`
    + `<label class="field" data-view3d-row="field"><span data-view3d-field-label>Height field</span><select data-view3d-field>${option("", "Same for every feature", settings.field || "")}${fieldOptions(settings.field)}</select></label>`
    + (lines ? "" : `<label class="field" data-view3d-row="to"><span>Arc ends at longitude</span><select data-view3d-to-x>${option("", "Choose a field…", "")}${fieldOptions(settings.to?.x || guess("lon|lng|x"))}</select></label><label class="field" data-view3d-row="to"><span>Arc ends at latitude</span><select data-view3d-to-y>${option("", "Choose a field…", "")}${fieldOptions(settings.to?.y || guess("lat|y"))}</select></label>`)
    + `<label class="field" data-view3d-row="size"><span data-view3d-size-label>Width <small>meters</small></span><input type="number" min="1" step="any" data-view3d-size placeholder="Automatic" value="${settings.size || ""}"></label>`
    + `<label class="field"><span>Color</span><select data-view3d-color>${option("layer", "Match layer colors", settings.color)}${Object.entries(EFFECT_RAMPS).map(([key, ramp]) => option(key, ramp.label, settings.color)).join("")}</select></label>`
    + `<label class="opacity-row"><span>Height</span><input type="range" min="0.1" max="5" step="0.1" data-view3d-height aria-label="3D height" value="${settings.height || 1}"><output data-view3d-height-output></output></label>`
    + `<label class="display-checkbox"><input type="checkbox" data-view3d-flat${settings.showFlat ? " checked" : ""}><span>Also show the flat symbols</span></label>`
    + `</div><p class="form-note" data-view3d-note role="status"></p></fieldset>`;
}

/** The settings as the controls have them, or null for flat symbols. */
export function readView3d(root) {
  const value = (key) => root.querySelector(`[data-view3d-${key}]`)?.value || "";
  return normalizeView3d({ type: value("type"), statistic: value("statistic"), field: value("field"), size: value("size"), height: value("height"), color: value("color"), to: { x: value("to-x"), y: value("to-y") }, showFlat: root.querySelector("[data-view3d-flat]").checked });
}

function sync(root) {
  const type = root.querySelector("[data-view3d-type]").value, cells = type === "hexagons" || type === "grid", statistic = root.querySelector("[data-view3d-statistic]").value;
  const show = { statistic: cells, field: !cells || statistic !== "count", to: type === "arcs", size: type !== "arcs" };
  for (const row of root.querySelectorAll(".field-grid > *")) row.hidden = !type && !row.querySelector("[data-view3d-type]");
  if (type) for (const row of root.querySelectorAll("[data-view3d-row]")) row.hidden = !show[row.dataset.view3dRow];
  root.querySelector("[data-view3d-field-label]").textContent = cells ? "Field" : type === "arcs" ? "Width field" : "Height field";
  root.querySelector('[data-view3d-field] option[value=""]').textContent = cells ? "Choose a field…" : "Same for every feature";
  root.querySelector("[data-view3d-size-label]").firstChild.textContent = `${cells ? "Cell width" : "Column width"} `;
  // A summary cell holds many features, so it has no single layer color to match.
  const color = root.querySelector("[data-view3d-color]"), match = color.querySelector('[value="layer"]');
  match.hidden = match.disabled = cells;
  if (cells && color.value === "layer") color.value = "heat";
  root.querySelector("[data-view3d-height-output]").textContent = `${Number(root.querySelector("[data-view3d-height]").value).toFixed(1)}×`;
}

/** `apply(settings)` draws a choice; a choice still missing something says what instead. */
export function bindView3d(root, layer, apply) {
  if (!root) return;
  const note = root.querySelector("[data-view3d-note]");
  const say = (settings, problem) => { note.textContent = problem || (settings ? `${VIEW3D_TYPES[settings.type].note} The map legend explains the sizes. Saved with the layer.` : INTRO); };
  const problemOf = (settings) => {
    const cells = ["hexagons", "grid"].includes(root.querySelector("[data-view3d-type]").value);
    if (settings && cells && root.querySelector("[data-view3d-statistic]").value !== "count" && !root.querySelector("[data-view3d-field]").value) return "Choose the field to summarize.";
    return settings && view3dProblem(settings, layer);
  };
  let last = JSON.stringify(readView3d(root)), latest = 0;
  sync(root);
  say(readView3d(root), problemOf(readView3d(root)));
  root.addEventListener("input", (event) => { if (event.target.matches("[data-view3d-height]")) sync(root); });
  root.addEventListener("change", async (event) => {
    event.stopPropagation();
    sync(root);
    const settings = readView3d(root), problem = problemOf(settings), next = JSON.stringify(settings);
    say(settings, problem);
    if (problem || next === last) return;
    last = next;
    const turn = ++latest;
    if (settings) note.textContent = "Drawing the 3D view…";
    try { await apply(settings); if (turn === latest) say(settings); } catch (error) { if (turn === latest) { last = ""; note.textContent = error.message; } }
  });
}
