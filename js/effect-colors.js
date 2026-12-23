// The color and area controls for an animated effect, shared by layer styles,
// Cinematic tracks and drawings. Points and lines get one color. Areas get a
// Border and an Interior, each switched on or off with a color of its own.
// Default stores nothing, so an effect only carries a color someone chose.
import { NATIVE_EFFECTS, areaSettings, chosenEffectColor, interiorShown } from "./cinematic/cinematic-effects.js?v=0.81.0-colors";

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

export const EFFECT_SWATCHES = Object.freeze([
  ["#e0242b", "Red"], ["#f7c21a", "Gold"], ["#2fc45a", "Green"], ["#2b7cff", "Blue"], ["#9146ff", "Violet"], ["#ff3da0", "Pink"],
]);

const swatchFor = (color) => { const chosen = chosenEffectColor(color)?.toLowerCase(); return !chosen ? "" : EFFECT_SWATCHES.some(([value]) => value === chosen) ? chosen : "custom"; };

function choices(name, part, label, color, disabled) {
  const current = swatchFor(color), off = disabled ? " disabled" : "";
  const radio = (value, text) => `<input type="radio" name="${escapeHtml(name)}-${part}" value="${value}" aria-label="${label} color: ${text}"${value === current ? " checked" : ""}${off}>`;
  return `<div class="effect-colors__choices" role="radiogroup" aria-label="${label} color" data-effect-color="${part}">`
    + `<label class="effect-colors__text">${radio("", "Default")}<span>Default</span></label>`
    + EFFECT_SWATCHES.map(([value, title]) => `<label class="effect-colors__choice" title="${title}">${radio(value, title)}<span style="background:${value}"></span></label>`).join("")
    + `<label class="effect-colors__text">${radio("custom", "Custom")}<span>Custom</span></label>`
    + `<input type="color" aria-label="${label} custom color" value="${escapeHtml(chosenEffectColor(color) || "#2b7cff")}"${off}></div>`;
}

/**
 * `name` must be unique on the page: it groups the choices. `areas`: the layer
 * has polygons; `mixed`: it also has lines or points, which take the border color.
 */
export function effectPartsMarkup(name, effect, { type = effect?.type, areas = false, mixed = false, disabled = false } = {}) {
  const value = effect || {}, area = areaSettings(value), off = disabled ? " disabled" : "";
  const own = area.interior !== undefined;
  const interior = areas && interiorShown({ ...value, type });
  const toggle = (part, label, on) => `<label class="effect-parts__toggle" data-effect-toggle="${part}"><input type="checkbox"${on ? " checked" : ""}${off}><span>${label}</span></label>`;
  return `<div class="effect-parts" data-effect-parts${areas ? " data-areas" : ""}${mixed ? " data-mixed" : ""}${own ? " data-interior-set" : ""}>`
    + `<div class="effect-parts__row">${toggle("border", mixed ? "Lines and borders" : "Border", area.border !== false)}<span class="effect-parts__label">Color</span>${choices(name, "border", areas ? "Border" : "Effect", value.color, disabled)}</div>`
    + `<div class="effect-parts__row">${toggle("interior", "Interior", interior)}${choices(name, "interior", "Interior", own ? area.interiorColor : value.color, disabled)}</div></div>`;
}

const colorsOf = (root, part) => root.querySelector(`[data-effect-color="${part}"]`);
const toggleOf = (root, part) => root.querySelector(`[data-effect-toggle="${part}"] input`);
function readColor(root, part) {
  const holder = colorsOf(root, part), value = holder.querySelector('input[type="radio"]:checked')?.value || "";
  return value === "custom" ? holder.querySelector('input[type="color"]').value : value || null;
}

/** { color, border?, interior?, interiorColor? }: what to store on the effect. */
export function readEffectParts(root) {
  const areas = root.hasAttribute("data-areas");
  return { color: readColor(root, "border"), ...(areas ? { border: toggleOf(root, "border").checked } : {}),
    // Until someone sets the interior, it follows the effect: on for water, off for the rest, in the border's color.
    ...(areas && root.hasAttribute("data-interior-set") ? { interior: toggleOf(root, "interior").checked, interiorColor: readColor(root, "interior") } : {}) };
}

/** Show what fits the effect: native ones (Rise, Reveal…) have one color and no parts. */
export function syncEffectParts(root, type) {
  const areas = root.hasAttribute("data-areas") && !NATIVE_EFFECTS.includes(type);
  if (!root.hasAttribute("data-interior-set")) {
    toggleOf(root, "interior").checked = interiorShown({ type });
    const border = colorsOf(root, "border"), interior = colorsOf(root, "interior");
    interior.querySelector('input[type="color"]').value = border.querySelector('input[type="color"]').value;
    interior.querySelector(`input[type="radio"][value="${border.querySelector('input[type="radio"]:checked')?.value || ""}"]`).checked = true;
  }
  root.querySelector(".effect-parts__label").hidden = areas;
  toggleOf(root, "border").closest("label").hidden = !areas;
  toggleOf(root, "interior").closest(".effect-parts__row").hidden = !areas;
  // The border color still colors a drawing's lines and points when borders are off.
  colorsOf(root, "border").hidden = areas && !toggleOf(root, "border").checked && !root.hasAttribute("data-mixed");
  colorsOf(root, "interior").hidden = !toggleOf(root, "interior").checked;
}

/** `typeOf()` is the effect now chosen ("auto" resolved); `onChange` gets each settled choice. */
export function bindEffectParts(root, typeOf, onChange = () => {}) {
  if (!root) return;
  syncEffectParts(root, typeOf());
  // Using a custom picker selects Custom.
  root.addEventListener("input", (event) => { if (event.target.type === "color") event.target.closest("[data-effect-color]").querySelector('[value="custom"]').checked = true; });
  root.addEventListener("change", (event) => {
    event.stopPropagation();
    if (event.target.closest('[data-effect-toggle="interior"], [data-effect-color="interior"]')) root.setAttribute("data-interior-set", "");
    syncEffectParts(root, typeOf());
    onChange(readEffectParts(root));
  });
}
