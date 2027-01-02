// The Style panel's controls for a layer's 3D data view (js/view3d.js).
import { t } from "./i18n/index.js?v=0.131.0-discover-language";
import { listed } from "./listed-text.js?v=0.131.0-discover-language";
import { EFFECT_RAMPS, fieldKind } from "./cinematic/effect-data.js?v=0.2.0";
import { DISTANCE_UNITS, distanceLimits, fromKilometers, toKilometers } from "./distance-units.js?v=0.131.0-discover-language";
import { PLAY_REPEATS, PLAY_SECONDS, playSequences } from "./view3d-play.js?v=0.131.0-discover-language";
import { VIEW3D_SIZE, VIEW3D_STATISTICS, VIEW3D_TYPES, normalizeView3d, view3dProblem } from "./view3d.js?v=0.131.0-discover-language";

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
const option = (value, label, current) => `<option value="${escapeHtml(value)}"${value === current ? " selected" : ""}>${escapeHtml(label)}</option>`;
const summarizes = (type) => type === "hexagons" || type === "grid";
const inUnit = (meters, unit) => fromKilometers(meters / 1000, unit);
const sizeLimits = (unit) => distanceLimits({ min: VIEW3D_SIZE.min / 1000, max: VIEW3D_SIZE.max / 1000 }, unit);

export function view3dMarkup(saved, { fields = [], geometryType = "" } = {}) {
  const settings = normalizeView3d(saved) || {}, lines = /line/i.test(geometryType);
  const unit = settings.unit || "m", limits = sizeLimits(unit);
  const numbers = fields.filter((field) => fieldKind(field) === "number");
  const fieldOptions = (current) => numbers.map((field) => option(field.name, field.alias || field.name, current)).join("");
  // Offer the likeliest end fields, so an origin–destination table works on the first try.
  const guess = (axis) => numbers.find((field) => new RegExp(`^(dest|destination|to|end|target)[ _-]?(${axis})`, "i").test(field.name))?.name;
  const { play } = settings, sequences = playSequences(numbers), same = (list) => JSON.stringify(list) === JSON.stringify(play?.fields);
  const chosen = !play ? "" : String(sequences.findIndex((item) => same(item.fields))).replace("-1", "custom");
  const types = Object.entries(VIEW3D_TYPES).filter(([type]) => type !== "arcs" || lines || numbers.length > 1);
  return `<fieldset class="feedback-settings layer-view3d"><legend data-i18n="style:view3d.title">3D data view</legend><div class="field-grid">`
    + `<label class="field"><span data-i18n="style:view3d.as">Show as</span><select data-view3d-type>${option("", t("style:view3d.flat", { defaultValue: "Flat map symbols" }), settings.type || "")}${types.map(([type, { label }]) => option(type, listed("style", `3D ${label.toLowerCase()}`), settings.type)).join("")}</select></label>`
    + `<label class="field" data-view3d-row="field"><span data-view3d-field-label>${escapeHtml(t("style:view3d.heightShows", { defaultValue: "Height shows" }))}</span><select data-view3d-field${numbers.length ? "" : " disabled"}>${option("", listed("style", VIEW3D_STATISTICS.count), settings.field || "")}${fieldOptions(settings.field)}</select></label>`
    + (lines ? "" : `<label class="field" data-view3d-row="to"><span data-i18n="style:view3d.arcLon">Arc ends at longitude</span><select data-view3d-to-x>${option("", t("labels:chooseField", { defaultValue: "Choose a field…" }), "")}${fieldOptions(settings.to?.x || guess("lon|lng|x"))}</select></label><label class="field" data-view3d-row="to"><span data-i18n="style:view3d.arcLat">Arc ends at latitude</span><select data-view3d-to-y>${option("", t("labels:chooseField", { defaultValue: "Choose a field…" }), "")}${fieldOptions(settings.to?.y || guess("lat|y"))}</select></label>`)
    + `<label class="field" data-view3d-row="statistic"><span data-i18n="style:view3d.summarized">Summarized as</span><select data-view3d-statistic>${Object.entries(VIEW3D_STATISTICS).filter(([key]) => key !== "count").map(([key, label]) => option(key, listed("style", label), settings.statistic)).join("")}</select></label>`
    + `<label class="field"><span data-i18n="style:color">Color</span><select data-view3d-color>${option("layer", t("style:parts.match", { defaultValue: "Match layer colors" }), settings.color)}${Object.entries(EFFECT_RAMPS).map(([key, ramp]) => option(key, listed("style", ramp.label), settings.color)).join("")}</select></label>`
    + `<div class="field" data-view3d-row="size"><span><label for="view3d-size" data-view3d-size-label>${escapeHtml(t("style:view3d.width", { defaultValue: "Width" }))}</label></span><div class="spatial-analysis__distance"><input id="view3d-size" type="number" min="${limits.min}" max="${limits.max}" step="any" data-view3d-size placeholder="Automatic" data-i18n-placeholder="style:view3d.automatic"${settings.size ? ` value="${inUnit(settings.size, unit)}" data-meters="${settings.size}"` : ""}><select data-view3d-unit data-shown="${unit}" aria-label="Width unit" data-i18n-aria-label="style:view3d.widthUnit">${DISTANCE_UNITS.map(({ id, label }) => option(id, listed("spatial", label), unit)).join("")}</select></div></div>`
    + (numbers.length < 2 ? "" : `<label class="field" data-view3d-row="play"><span data-i18n="style:view3d.movement">Movement</span><select data-view3d-play>${option("", t("style:view3d.none", { defaultValue: "None" }), chosen)}${sequences.map((item, i) => `<option value="${i}" data-fields="${escapeHtml(JSON.stringify(item.fields))}" data-repeat="${item.repeat}"${String(i) === chosen ? " selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}${option("custom", t("style:view3d.inOrder", { defaultValue: "Choose fields in order…" }), chosen)}</select></label>`
      + `<fieldset class="view3d-steps" data-view3d-row="steps"><legend data-i18n="style:view3d.tick">Tick in order</legend><div class="view3d-steps__list">${numbers.map((field) => `<label class="display-checkbox"><input type="checkbox" value="${escapeHtml(field.name)}" data-view3d-step${play?.fields.includes(field.name) ? ` checked data-order="${play.fields.indexOf(field.name)}"` : ""}><span>${escapeHtml(field.alias || field.name)}</span><b></b></label>`).join("")}</div></fieldset>`
      + `<label class="field" data-view3d-row="pace"><span data-i18n="style:view3d.atEnd">At the end</span><select data-view3d-repeat>${Object.entries(PLAY_REPEATS).map(([key, label]) => option(key, listed("style", label), play?.repeat || "bounce")).join("")}</select></label>`
      + `<label class="field" data-view3d-row="pace"><span data-i18n="style:view3d.seconds">Seconds per step</span><input type="number" min="${PLAY_SECONDS.min}" max="${PLAY_SECONDS.max}" step="any" data-view3d-seconds value="${play?.seconds || PLAY_SECONDS.usual}"></label>`)
    + `<label class="opacity-row"><span data-i18n="style:view3d.height">Height</span><input type="range" min="0.1" max="5" step="0.1" data-view3d-height aria-label="3D height" data-i18n-aria-label="style:view3d.heightName" value="${settings.height || 1}"><output data-view3d-height-output></output></label>`
    + `<label class="display-checkbox"><input type="checkbox" data-view3d-flat${settings.showFlat ? " checked" : ""}><span data-i18n="style:flat">Also show the flat symbols</span></label>`
    + `</div><p class="form-note" data-view3d-note role="status"></p></fieldset>`;
}

/** The typed width in metres, or null for automatic. A converted number keeps its exact metres in `data-meters`. */
function metersOf(input, unit) {
  if (input.value === "") return null;
  return input.dataset.meters ? Number(input.dataset.meters) : Number((toKilometers(Number(input.value), unit) * 1000).toPrecision(12));
}

/** Shows the width in the unit just chosen. The width itself stays the same. */
function convertSize(root) {
  const input = root.querySelector("[data-view3d-size]"), select = root.querySelector("[data-view3d-unit]");
  const meters = metersOf(input, select.dataset.shown);
  select.dataset.shown = select.value;
  Object.assign(input, sizeLimits(select.value));
  if (meters !== null) { input.value = inUnit(meters, select.value); input.dataset.meters = meters; }
}

const stepsOf = (root) => [...root.querySelectorAll("[data-view3d-step]:checked")].sort((a, b) => a.dataset.order - b.dataset.order);

/** The movement chosen, with whatever fields it has so far, or null for none. */
function readPlay(root) {
  const select = root.querySelector("[data-view3d-play]");
  if (!select?.value) return null;
  const fields = select.value === "custom" ? stepsOf(root).map((box) => box.value) : JSON.parse(select.selectedOptions[0].dataset.fields);
  return { fields, repeat: root.querySelector("[data-view3d-repeat]").value, seconds: root.querySelector("[data-view3d-seconds]").value };
}

/** The settings as the controls have them, or null for flat symbols. */
export function readView3d(root) {
  const value = (key) => root.querySelector(`[data-view3d-${key}]`)?.value || "";
  return normalizeView3d({ type: value("type"), statistic: value("statistic"), field: value("field"), play: readPlay(root), size: metersOf(root.querySelector("[data-view3d-size]"), value("unit")), unit: value("unit"), height: value("height"), color: value("color"), to: { x: value("to-x"), y: value("to-y") }, showFlat: root.querySelector("[data-view3d-flat]").checked });
}

function sync(root) {
  const type = root.querySelector("[data-view3d-type]").value, cells = summarizes(type);
  const movement = root.querySelector("[data-view3d-play]")?.value || "", plays = type !== "arcs" && Boolean(movement);
  const show = { field: !plays, play: type !== "arcs", steps: plays && movement === "custom", pace: plays, statistic: cells && (plays || Boolean(root.querySelector("[data-view3d-field]").value)), to: type === "arcs", size: type !== "arcs" };
  for (const row of root.querySelectorAll(".field-grid > *")) row.hidden = !type && !row.querySelector("[data-view3d-type]");
  if (type) for (const row of root.querySelectorAll("[data-view3d-row]")) row.hidden = !show[row.dataset.view3dRow];
  const order = stepsOf(root);
  for (const box of root.querySelectorAll("[data-view3d-step]")) box.closest("label").querySelector("b").textContent = box.checked ? order.indexOf(box) + 1 : "";
  root.querySelector("[data-view3d-field-label]").textContent = type === "arcs" ? t("style:view3d.widthShows", { defaultValue: "Width shows" }) : t("style:view3d.heightShows", { defaultValue: "Height shows" });
  root.querySelector('[data-view3d-field] option[value=""]').textContent = cells ? listed("style", VIEW3D_STATISTICS.count) : t("style:parts.same", { defaultValue: "Same for every feature" });
  root.querySelector("[data-view3d-size-label]").textContent = cells ? t("style:view3d.cellWidth", { defaultValue: "Cell width" }) : t("style:threeD.columnWidth", { defaultValue: "Column width" });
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
  const problemOf = (settings) => (settings && settings.type !== "arcs" && readPlay(root)?.fields.length < 2 ? t("style:view3d.tickTwo", { defaultValue: "Tick at least two fields to move between, in order." }) : settings && view3dProblem(settings, layer));
  const say = (settings, problem) => {
    const only = settings && !problem && root.querySelector("[data-view3d-field]").disabled ? `${settings.type === "arcs" ? t("style:view3d.onlyArcs", { defaultValue: "This layer has no number fields, so every arc has the same width." }) : summarizes(settings.type) ? t("style:view3d.onlyCells", { defaultValue: "This layer has no number fields, so height can only show the number of features." }) : t("style:view3d.onlyColumns", { defaultValue: "This layer has no number fields, so every column has the same height." })} ` : "";
    note.textContent = problem || (settings ? `${listed("style", VIEW3D_TYPES[settings.type].note)} ${only}${settings.play ? `${t("style:view3d.player", { defaultValue: "The player on the map pauses it or goes to a step." })} ` : ""}${t("style:view3d.saved", { defaultValue: "The map legend explains the sizes. Saved with the layer." })}` : t("style:view3d.intro", { defaultValue: "Turn this layer's features into 3D shapes. The data itself does not change." }));
  };
  let last = JSON.stringify(readView3d(root)), latest = 0;
  sync(root);
  say(readView3d(root), problemOf(readView3d(root)));
  root.addEventListener("input", (event) => {
    if (event.target.matches("[data-view3d-height]")) sync(root);
    if (event.target.matches("[data-view3d-size]")) delete event.target.dataset.meters;
  });
  root.addEventListener("change", async (event) => {
    event.stopPropagation();
    if (event.target.matches("[data-view3d-unit]")) convertSize(root);
    if (event.target.matches("[data-view3d-step]")) event.target.dataset.order = 1 + Math.max(-1, ...stepsOf(root).filter((box) => box !== event.target).map((box) => Number(box.dataset.order)));
    if (event.target.matches("[data-view3d-play]")) {
      const { repeat } = event.target.selectedOptions[0].dataset;
      if (repeat) root.querySelector("[data-view3d-repeat]").value = repeat;
      // Levels are compared by their average; adding them up means nothing.
      if (event.target.value && !root.querySelector("[data-view3d-field]").value) root.querySelector("[data-view3d-statistic]").value = "mean";
    }
    sync(root);
    const settings = readView3d(root), problem = problemOf(settings), next = JSON.stringify(settings);
    say(settings, problem);
    if (problem || next === last) return;
    last = next;
    const turn = ++latest;
    if (settings) note.textContent = t("style:view3d.drawing", { defaultValue: "Drawing the 3D view…" });
    try { await apply(settings); if (turn === latest) say(settings); } catch (error) { if (turn === latest) { last = ""; note.textContent = error.message; } }
  });
}
