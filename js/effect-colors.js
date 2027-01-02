// The controls for how an animated effect draws, shared by layer styles,
// Cinematic tracks and drawings. Points and lines get one color. Areas get a
// Border and an Interior, each switched on or off with a color of its own.
// Default stores nothing, so an effect only carries a color someone chose.
// With `fields`, a color can come from the data ("By field"), and so can the
// effect's size and which features animate at all.
import { NATIVE_EFFECTS, chosenEffectColor, effectSettings, interiorShown, sizeLabel } from "./cinematic/cinematic-effects.js?v=0.131.0-discover-language";
import { t } from "./i18n/index.js?v=0.131.0-discover-language";
import { listed } from "./listed-text.js?v=0.131.0-discover-language";
import { EFFECT_RAMPS, fieldKind } from "./cinematic/effect-data.js?v=0.2.0";

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

export const EFFECT_SWATCHES = Object.freeze([
  ["#e0242b", "Red"], ["#f7c21a", "Gold"], ["#2fc45a", "Green"], ["#2b7cff", "Blue"], ["#9146ff", "Violet"], ["#ff3da0", "Pink"],
]);
const LAYER_COLORS = "@layer";
export const OPERATORS = { number: [["gte", "is at least"], ["lte", "is at most"], ["eq", "equals"]], date: [["gte", "is on or after"], ["lte", "is on or before"], ["eq", "is on"]], category: [["eq", "is"], ["ne", "is not"]] };

const swatchFor = (color) => { const chosen = chosenEffectColor(color)?.toLowerCase(); return !chosen ? "" : EFFECT_SWATCHES.some(([value]) => value === chosen) ? chosen : "custom"; };
const usable = (fields) => (fields || []).filter((field) => fieldKind(field) && !/^(shape__?(area|length)|objectid|fid)$/i.test(field.name));
const fieldOptions = (fields, current) => fields.map((field) => `<option value="${escapeHtml(field.name)}" data-kind="${fieldKind(field)}"${field.name === current ? " selected" : ""}>${escapeHtml(field.alias || field.name)}</option>`).join("");

function choices(name, part, label, color, by, fields, off) {
  const current = by && fields.length ? "field" : swatchFor(color);
  const radio = (value, text) => `<input type="radio" name="${escapeHtml(name)}-${part}" value="${value}" aria-label="${escapeHtml(t("style:parts.named", { defaultValue: "{{part}} color: {{color}}", part: label, color: text }))}"${value === current ? " checked" : ""}${off}>`;
  const byField = !fields.length ? "" : `<div class="effect-parts__by" data-effect-by><select data-effect-by-field aria-label="${escapeHtml(t("style:parts.from", { defaultValue: "{{part}} color from", part: label }))}"${off}><option value="${LAYER_COLORS}"${by?.layer ? " selected" : ""} data-i18n="style:parts.match">Match layer colors</option>${fieldOptions(fields, by?.field)}</select>`
    + `<select data-effect-by-ramp aria-label="${escapeHtml(t("style:parts.range", { defaultValue: "{{part}} color range", part: label }))}"${off}>${Object.entries(EFFECT_RAMPS).map(([key, ramp]) => `<option value="${key}"${key === (by?.ramp || "heat") ? " selected" : ""}>${escapeHtml(listed("style", ramp.label))}</option>`).join("")}</select></div>`;
  return `<div class="effect-colors" role="radiogroup" aria-label="${escapeHtml(t("style:parts.color", { defaultValue: "{{part}} color", part: label }))}" data-effect-color="${part}"><div class="effect-colors__choices">`
    + `<label class="effect-colors__text">${radio("", t("style:default", { defaultValue: "Default" }))}<span>${escapeHtml(t("style:default", { defaultValue: "Default" }))}</span></label>`
    + EFFECT_SWATCHES.map(([value, name]) => [value, listed("style", name)]).map(([value, title]) => `<label class="effect-colors__choice" title="${escapeHtml(title)}">${radio(value, title)}<span style="background:${value}"></span></label>`).join("")
    + `<label class="effect-colors__text">${radio("custom", t("style:parts.customName", { defaultValue: "Custom" }))}<span>${escapeHtml(t("style:parts.customName", { defaultValue: "Custom" }))}</span></label>`
    + `<input type="color" aria-label="${escapeHtml(t("style:parts.custom", { defaultValue: "{{part}} custom color", part: label }))}" value="${escapeHtml(chosenEffectColor(color) || "#2b7cff")}"${off}>`
    + (fields.length ? `<label class="effect-colors__text">${radio("field", t("style:parts.byField", { defaultValue: "By field" }))}<span>${escapeHtml(t("style:parts.byField", { defaultValue: "By field" }))}</span></label>` : "")
    + `</div>${byField}</div>`;
}

function dataRows(settings, fields, off) {
  if (!fields.length) return "";
  const measured = fields.filter((field) => fieldKind(field) !== "category"), filter = settings.filter;
  const value = escapeHtml(filter?.value ?? "");
  return (measured.length ? `<label class="field" data-effect-size-row><span data-effect-size-label>${escapeHtml(listed("style", "Effect size"))}</span><select data-effect-size${off}><option value="" data-i18n="style:parts.same">Same for every feature</option>${fieldOptions(measured, settings.sizeBy?.field)}</select></label>` : "")
    + `<div class="effect-parts__filter" data-effect-filter-row><label class="field"><span data-i18n="style:parts.where">Animate only where</span><select data-effect-filter-field${off}><option value="" data-i18n="style:parts.everything">Everything animates</option>${fieldOptions(fields, filter?.field)}</select></label>`
    + `<div class="effect-parts__by" data-effect-filter-rule><select data-effect-filter-op aria-label="Comparison" data-i18n-aria-label="style:parts.comparison" data-saved="${escapeHtml(filter?.op || "")}"${off}></select>`
    + `<select data-effect-filter-choice aria-label="Value" data-i18n-aria-label="style:parts.value"${off}>${filter ? `<option value="${value}" selected>${value}</option>` : ""}</select><input data-effect-filter-value aria-label="Value" data-i18n-aria-label="style:parts.value" value="${value}"${off}></div></div>`;
}

/**
 * `name` must be unique on the page: it groups the choices. `areas`: the layer
 * has polygons; `mixed`: it also has lines or points, which take the border
 * color. `fields`: the layer's fields, when the effect can read them.
 */
export function effectPartsMarkup(name, effect, { type = effect?.type, areas = false, mixed = false, disabled = false, fields: all = [] } = {}) {
  const value = effect || {}, settings = effectSettings(value), off = disabled ? " disabled" : "", fields = usable(all);
  const own = settings.interior !== undefined;
  const interior = areas && interiorShown({ ...value, type });
  const toggle = (part, label, on) => `<label class="effect-parts__toggle" data-effect-toggle="${part}"><input type="checkbox"${on ? " checked" : ""}${off}><span>${escapeHtml(label)}</span></label>`;
  return `<div class="effect-parts" data-effect-parts${areas ? " data-areas" : ""}${mixed ? " data-mixed" : ""}${own ? " data-interior-set" : ""}>`
    + `<div class="effect-parts__row">${toggle("border", mixed ? t("style:parts.linesBorders", { defaultValue: "Lines and borders" }) : t("style:parts.border", { defaultValue: "Border" }), settings.border !== false)}<span class="effect-parts__label" data-i18n="style:color">Color</span>${choices(name, "border", areas ? t("style:parts.border", { defaultValue: "Border" }) : t("style:effect.effect", { defaultValue: "Effect" }), value.color, settings.colorBy, fields, off)}</div>`
    + `<div class="effect-parts__row">${toggle("interior", t("style:parts.interior", { defaultValue: "Interior" }), interior)}${choices(name, "interior", t("style:parts.interior", { defaultValue: "Interior" }), own ? settings.interiorColor : value.color, own ? settings.interiorColorBy : settings.colorBy, fields, off)}</div>`
    + `${dataRows(settings, fields, off)}</div>`;
}

const colorsOf = (root, part) => root.querySelector(`[data-effect-color="${part}"]`);
const toggleOf = (root, part) => root.querySelector(`[data-effect-toggle="${part}"] input`);
const pickedKind = (select) => select?.selectedOptions[0]?.dataset.kind || null;
function readColor(root, part) {
  const holder = colorsOf(root, part), value = holder.querySelector('input[type="radio"]:checked')?.value || "";
  if (value === "field") {
    const field = holder.querySelector("[data-effect-by-field]").value;
    return { color: null, by: field === LAYER_COLORS ? { layer: true } : { field, ramp: holder.querySelector("[data-effect-by-ramp]").value } };
  }
  return { color: value === "custom" ? holder.querySelector('input[type="color"]').value : value || null, by: null };
}
function readFilter(root) {
  const field = root.querySelector("[data-effect-filter-field]"), kind = pickedKind(field);
  if (!field?.value || !kind) return null;
  const value = root.querySelector(kind === "category" ? "[data-effect-filter-choice]" : "[data-effect-filter-value]").value;
  // A rule without a value yet filters nothing.
  return value === "" ? null : { field: field.value, op: root.querySelector("[data-effect-filter-op]").value, value: kind === "number" ? Number(value) : value };
}

/** What to store on the effect: color, border and interior, and whatever comes from the data. */
export function readEffectParts(root) {
  const areas = root.hasAttribute("data-areas"), border = readColor(root, "border"), interior = readColor(root, "interior");
  const size = root.querySelector("[data-effect-size]")?.value, filter = readFilter(root);
  return { color: border.color, ...(border.by ? { colorBy: border.by } : {}), ...(areas ? { border: toggleOf(root, "border").checked } : {}),
    // Until someone sets the interior, it follows the effect: on for water, off for the rest, in the border's color.
    ...(areas && root.hasAttribute("data-interior-set") ? { interior: toggleOf(root, "interior").checked, interiorColor: interior.color, ...(interior.by ? { interiorColorBy: interior.by } : {}) } : {}),
    ...(size ? { sizeBy: { field: size } } : {}), ...(filter ? { filter } : {}) };
}

/** Show what fits the effect: native ones (Rise, Reveal…) have one color and no parts. */
export function syncEffectParts(root, type) {
  const native = NATIVE_EFFECTS.includes(type), areas = root.hasAttribute("data-areas") && !native;
  const border = colorsOf(root, "border"), interior = colorsOf(root, "interior");
  if (!root.hasAttribute("data-interior-set")) {
    toggleOf(root, "interior").checked = interiorShown({ type });
    for (const control of ['input[type="color"]', "[data-effect-by-field]", "[data-effect-by-ramp]"]) if (border.querySelector(control)) interior.querySelector(control).value = border.querySelector(control).value;
    interior.querySelector(`input[type="radio"][value="${border.querySelector('input[type="radio"]:checked')?.value || ""}"]`).checked = true;
  }
  root.querySelector(".effect-parts__label").hidden = areas;
  toggleOf(root, "border").closest("label").hidden = !areas;
  toggleOf(root, "interior").closest(".effect-parts__row").hidden = !areas;
  // The border color still colors a drawing's lines and points when borders are off.
  border.hidden = areas && !toggleOf(root, "border").checked && !root.hasAttribute("data-mixed");
  interior.hidden = !toggleOf(root, "interior").checked;
  for (const holder of [border, interior]) {
    const by = holder.querySelector("[data-effect-by]"), option = holder.querySelector('input[value="field"]');
    if (!by) continue;
    // Native effects paint with the map's own layers, in one color.
    option.closest("label").hidden = native;
    by.hidden = native || !option.checked;
    holder.querySelector("[data-effect-by-ramp]").hidden = !["number", "date"].includes(pickedKind(holder.querySelector("[data-effect-by-field]")));
  }
  const size = root.querySelector("[data-effect-size-row]");
  if (size) { size.hidden = native; root.querySelector("[data-effect-size-label]").textContent = listed("style", sizeLabel(type)); }
  const filter = root.querySelector("[data-effect-filter-row]");
  if (!filter) return;
  filter.hidden = type === "strata";
  const kind = pickedKind(root.querySelector("[data-effect-filter-field]"));
  const op = root.querySelector("[data-effect-filter-op]"), input = root.querySelector("[data-effect-filter-value]");
  root.querySelector("[data-effect-filter-rule]").hidden = !kind;
  if (!kind) return;
  if (op.dataset.kind !== kind) {
    const saved = op.dataset.saved;
    op.dataset.kind = kind;
    op.innerHTML = OPERATORS[kind].map(([value, label]) => `<option value="${value}"${value === saved ? " selected" : ""}>${escapeHtml(listed("style", label))}</option>`).join("");
    // Read before the type changes: a date input drops what is not a date.
    const value = input.value;
    input.type = kind === "date" ? "date" : "number"; input.step = "any"; input.value = value;
  }
  root.querySelector("[data-effect-filter-choice]").hidden = kind !== "category";
  input.hidden = kind === "category";
}

/** Whether these settings make color or size mean something. */
export const readsData = (effect) => { const settings = effectSettings(effect); return Boolean(settings.colorBy || settings.interiorColorBy || settings.sizeBy); };

/**
 * `typeOf()` is the effect now chosen ("auto" resolved); `onChange` gets each
 * settled choice. `valuesOf(field)` lists a category field's { value, label }s.
 */
export function bindEffectParts(root, typeOf, onChange = () => {}, { valuesOf = null } = {}) {
  if (!root) return;
  syncEffectParts(root, typeOf());
  const field = root.querySelector("[data-effect-filter-field]"), choice = root.querySelector("[data-effect-filter-choice]");
  const fillChoices = async () => {
    if (!field || pickedKind(field) !== "category" || !valuesOf) return;
    const asked = field.value, current = choice.value;
    const values = await Promise.resolve(valuesOf(asked)).catch(() => []);
    if (field.value !== asked) return;
    const saved = current && !values.some((item) => String(item.value) === current) ? [{ value: current, label: current }] : [];
    choice.innerHTML = '<option value="" data-i18n="style:parts.chooseValue">Choose a value…</option>' + [...saved, ...values].map((item) => `<option value="${escapeHtml(item.value)}"${String(item.value) === current ? " selected" : ""}>${escapeHtml(item.label)}</option>`).join("");
  };
  void fillChoices();
  // Using a custom picker selects Custom.
  root.addEventListener("input", (event) => { if (event.target.type === "color") event.target.closest("[data-effect-color]").querySelector('[value="custom"]').checked = true; });
  let last = JSON.stringify(readEffectParts(root));
  root.addEventListener("change", (event) => {
    event.stopPropagation();
    if (event.target.closest('[data-effect-toggle="interior"], [data-effect-color="interior"]')) root.setAttribute("data-interior-set", "");
    if (event.target === field) { choice.innerHTML = '<option value="" data-i18n="style:parts.chooseValue">Choose a value…</option>'; root.querySelector("[data-effect-filter-value]").value = ""; }
    syncEffectParts(root, typeOf());
    if (event.target === field) void fillChoices();
    // A half-made rule changes nothing yet.
    const parts = readEffectParts(root), next = JSON.stringify(parts);
    if (next === last) return;
    last = next;
    onChange(parts);
  });
}
