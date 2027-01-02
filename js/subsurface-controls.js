// The "Below ground" controls (Style › Advanced): depth,
// thickness or diameter from a fixed value or a field in its units, depth
// exaggeration and colour. Changes apply right away, like an animated effect.
import { t } from "./i18n/index.js?v=0.131.0-discover-language";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

const unitScales = () => [["1", t("style:ground.fieldIn.metres", { defaultValue: "Field in metres" })], ["0.3048", t("style:ground.fieldIn.feet", { defaultValue: "Field in feet" })], ["0.0254", t("style:ground.fieldIn.inches", { defaultValue: "Field in inches" })], ["0.01", t("style:ground.fieldIn.centimetres", { defaultValue: "Field in centimetres" })], ["0.001", t("style:ground.fieldIn.millimetres", { defaultValue: "Field in millimetres" })]];
const isNumeric = (field) => /^(?:small-integer|integer|single|double|long|esriFieldTypeDouble|esriFieldTypeInteger|esriFieldTypeSmallInteger|esriFieldTypeSingle)$/i.test(field?.type || "");

/** Whether a layer can be drawn below ground on this map. */
export function canDrawBelowGround(layer, capabilities = []) {
  return capabilities.includes("subsurface") && Boolean(layer?.queryable) && ["point", "multipoint", "polyline", "polygon"].includes(layer?.geometryType);
}

/** The controls' markup for a layer and its saved setting (or null). */
export function subsurfaceControlsMarkup(layer, saved = null) {
  const geometry = layer.geometryType === "multipoint" ? "point" : layer.geometryType;
  const numeric = (layer.fields || []).filter(isNumeric).filter((field) => !/^(?:oid|objectid|fid)$/i.test(field.name));
  const measure = (key, label, spec, meters, hint) => {
    const scale = String(spec?.scale ?? 1);
    return `<div class="field" data-subsurface-measure="${key}"><span>${escapeHtml(label)} <small>${escapeHtml(hint)}</small></span><div class="field-grid"><select data-subsurface-field aria-label="${escapeHtml(t("style:ground.from", { defaultValue: "{{measure}} from", measure: label }))}"><option value="" data-i18n="style:ground.fixed">Fixed value</option>${numeric.map((field) => `<option value="${escapeHtml(field.name)}"${field.name === spec?.field ? " selected" : ""}>${escapeHtml(field.alias || field.name)}</option>`).join("")}</select><select data-subsurface-scale aria-label="${escapeHtml(t("style:ground.units", { defaultValue: "{{measure}} field units", measure: label }))}"${spec?.field ? "" : " hidden"}>${unitScales().map(([value, name]) => `<option value="${value}"${value === scale ? " selected" : ""}>${escapeHtml(name)}</option>`).join("")}</select><label class="field"><span>${escapeHtml(spec?.field ? t("style:ground.empty", { defaultValue: "Where empty" }) : t("style:ground.metres", { defaultValue: "Metres" }))}</span><input data-subsurface-meters type="number" min="0" step="0.1" value="${escapeHtml(spec?.meters ?? meters)}" /></label></div></div>`;
  };
  const kind = geometry === "polyline" ? t("style:ground.lines", { defaultValue: "pipes, cables, tunnels" }) : geometry === "point" ? t("style:ground.points", { defaultValue: "wells, shafts, manholes" }) : t("style:ground.areas", { defaultValue: "rock units, aquifers, basements" });
  const depthHint = geometry === "polyline" ? t("style:ground.toPipe", { defaultValue: "ground to the pipe's centre" }) : geometry === "point" ? t("style:ground.toBottom", { defaultValue: "ground to the bottom" }) : t("style:ground.toTop", { defaultValue: "ground to the unit's top" });
  return `<div data-subsurface><label class="display-checkbox"><input data-subsurface-enabled type="checkbox"${saved ? " checked" : ""} /><span>${escapeHtml(t("style:ground.draw", { defaultValue: "Draw below ground" }))} <small>${escapeHtml(kind)}</small></span></label><div data-subsurface-options${saved ? "" : " hidden"}>${measure("depth", t("style:ground.depth", { defaultValue: "Depth" }), saved?.depth, geometry === "polygon" ? 10 : 3, depthHint)}${geometry === "polygon" ? measure("thickness", t("style:ground.thickness", { defaultValue: "Thickness" }), saved?.thickness, 20, t("style:ground.topToBase", { defaultValue: "the unit's top to its base" })) : measure("diameter", t("style:ground.diameter", { defaultValue: "Diameter" }), saved?.diameter, 1, t("style:ground.wide", { defaultValue: "drawn at least 1 m wide" }))}<div class="field-grid"><label class="field"><span data-i18n="style:ground.exaggeration">Depth exaggeration</span><input data-subsurface-exaggeration type="number" min="0.1" max="100" step="0.5" value="${escapeHtml(saved?.exaggeration ?? 1)}" /></label><label class="field"><span data-i18n="style:ground.colour">Colour</span><select data-subsurface-color-mode><option value="" data-i18n="style:ground.layerStyle">The layer's style</option><option value="own"${saved?.color ? " selected" : ""} data-i18n="style:ground.oneColour">One colour</option></select></label><label class="field" data-subsurface-color-field${saved?.color ? "" : " hidden"}><span data-i18n="style:ground.ownColour">Below-ground colour</span><input data-subsurface-color type="color" value="${escapeHtml(saved?.color || "#3d8bd1")}" /></label></div></div><p class="form-note" data-i18n="style:ground.note">Seen in the underground view (Map menu), which fades the ground. Depth is measured down from the local ground, terrain included. Applies right away and is saved with the layer.</p></div>`;
}

/** The setting the controls describe, or null when "Draw below ground" is off. Updates which inputs show. */
function readControls(root) {
  const enabled = root.querySelector("[data-subsurface-enabled]").checked;
  root.querySelector("[data-subsurface-options]").hidden = !enabled;
  const measure = (key) => {
    const control = root.querySelector(`[data-subsurface-measure="${key}"]`);
    if (!control) return undefined;
    const field = control.querySelector("[data-subsurface-field]").value;
    control.querySelector("[data-subsurface-scale]").hidden = !field;
    control.querySelector("[data-subsurface-meters]").previousElementSibling.textContent = field ? t("style:ground.empty", { defaultValue: "Where empty" }) : t("style:ground.metres", { defaultValue: "Metres" });
    return { ...(field ? { field, scale: Number(control.querySelector("[data-subsurface-scale]").value) } : {}), meters: Number(control.querySelector("[data-subsurface-meters]").value) };
  };
  const ownColor = root.querySelector("[data-subsurface-color-mode]").value === "own";
  root.querySelector("[data-subsurface-color-field]").hidden = !ownColor;
  if (!enabled) return null;
  return { depth: measure("depth"), thickness: measure("thickness"), diameter: measure("diameter"), exaggeration: Number(root.querySelector("[data-subsurface-exaggeration]").value) || 1, ...(ownColor ? { color: root.querySelector("[data-subsurface-color]").value } : {}) };
}

/**
 * Applies the controls in `container` to layer `uid` as they change. Turning one on
 * also turns on the underground view: a layer below ground is unseen without it.
 */
export function bindSubsurfaceControls(container, { uid, mapController, toast = () => {}, error = () => {} }) {
  const root = container?.querySelector("[data-subsurface]");
  if (!root) return;
  const apply = async ({ announce = false } = {}) => {
    const config = readControls(root);
    try {
      await mapController.setSubsurface(uid, config);
      if (config && announce && !mapController.getUndergroundView().enabled) {
        await mapController.setUndergroundView({ ...mapController.getUndergroundView(), enabled: true });
        toast(t("style:ground.on", { defaultValue: "Underground view on: the ground is faded so the layer shows below it." }));
      }
    } catch (problem) { error(t("style:ground.failed", { defaultValue: "Could not draw the layer below ground: {{reason}}", reason: problem.message })); }
  };
  root.querySelector("[data-subsurface-enabled]").addEventListener("change", () => void apply({ announce: true }));
  root.querySelectorAll("[data-subsurface-options] select, [data-subsurface-options] input").forEach((input) => input.addEventListener("change", () => void apply()));
}
