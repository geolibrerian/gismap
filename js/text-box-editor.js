// Markup and form reading for the Draw panel's text box editor.
import { t } from "./i18n/index.js?v=0.131.0-discover-language";
import { listed } from "./listed-text.js?v=0.131.0-discover-language";
import { TEXT_BOX_FONTS, defaultRun, normalizeTextBox } from "./text-boxes.js?v=0.131.0-discover-language";

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const checked = (value) => (value ? " checked" : "");

export function textBoxSummary(box) {
  const text = box.runs.map((run) => run.text).join(" ").replace(/\s+/g, " ").trim();
  return text.length > 40 ? `${text.slice(0, 39)}…` : text || t("style:box.emptyBox", { defaultValue: "Empty text box" });
}

export function textBoxRunMarkup(run, index) {
  const fonts = TEXT_BOX_FONTS.map((font) => `<option value="${font.id}"${font.id === run.font ? " selected" : ""}>${escape(listed("style", font.label))}</option>`).join("");
  return `<fieldset class="text-box-run" data-text-run="${index}"><legend>${escape(t("style:box.run", { defaultValue: "Text run {{number}}", number: index + 1 }))}</legend>
<label class="field"><span data-i18n="style:text">Text</span><textarea rows="2" data-run-text>${escape(run.text)}</textarea></label>
<div class="field-grid">
<label class="field"><span data-i18n="labels:font">Font</span><select data-run-font>${fonts}</select></label>
<label class="field"><span data-i18n="labels:size">Size (px)</span><input type="number" min="6" max="144" step="1" data-run-size value="${run.size}"></label>
<label class="field"><span data-i18n="labels:color">Text colour</span><input type="color" data-run-color value="${run.color}"></label>
<label class="field"><span data-i18n="labels:halo">Halo colour</span><input type="color" data-run-halo-color value="${run.haloColor}"></label>
<label class="field"><span data-i18n="labels:haloWidth">Halo width</span><input type="number" min="0" max="12" step="0.5" data-run-halo-width value="${run.haloWidth}"></label>
<label class="field text-box-checks"><span data-i18n="labels:style">Style</span><span><label><input type="checkbox" data-run-bold${checked(run.bold)}> <span data-i18n="labels:bold">Bold</span></label> <label><input type="checkbox" data-run-italic${checked(run.italic)}> <span data-i18n="labels:italic">Italic</span></label></span></label>
</div>
<button type="button" class="button--quiet" data-remove-run="${index}" data-i18n="style:box.removeRun">Remove run</button></fieldset>`;
}

export function textBoxEditorMarkup(box) {
  const [longitude, latitude, z] = box.coordinates;
  const align = (value, label) => `<option value="${value}"${box.align === value ? " selected" : ""}>${escape(label)}</option>`;
  const frame = box.frame;
  return `<div class="workspace-tool text-box-editor">
<p class="form-note" data-i18n="style:box.help">Runs flow on one line; press Enter inside a run to start a new line. Each run has its own font, colour, and halo. Changes show on the map as you type.</p>
<fieldset class="feedback-settings"><legend data-i18n="style:box.position">Position (centre)</legend><div class="field-grid">
<label class="field"><span data-i18n="style:box.longitude">Longitude</span><input type="number" step="0.000001" min="-180" max="180" data-text-lon value="${longitude}"></label>
<label class="field"><span data-i18n="style:box.latitude">Latitude</span><input type="number" step="0.000001" min="-90" max="90" data-text-lat value="${latitude}"></label>
<label class="field"><span data-i18n="style:box.z">Z (metres)</span><input type="number" step="1" data-text-z value="${z}"></label>
<label class="field"><span data-i18n="labels:align">Alignment</span><select data-text-align>${align("left", t("labels:left", { defaultValue: "Left" }))}${align("center", t("labels:center", { defaultValue: "Centre" }))}${align("right", t("labels:right", { defaultValue: "Right" }))}</select></label>
<label class="field"><span data-i18n="labels:minZoom">Min zoom (optional)</span><input type="number" min="0" max="24" step="0.5" placeholder="Any" data-i18n-placeholder="labels:any" data-text-min-zoom value="${box.minZoom ?? ""}"></label>
<label class="field"><span data-i18n="labels:maxZoom">Max zoom (optional)</span><input type="number" min="0" max="24" step="0.5" placeholder="Any" data-i18n-placeholder="labels:any" data-text-max-zoom value="${box.maxZoom ?? ""}"></label>
</div><p class="form-note" data-text-zoom-note></p><button type="button" data-text-pick data-i18n="style:box.pick">Pick position on map</button></fieldset>
<div data-text-runs>${box.runs.map(textBoxRunMarkup).join("")}</div>
<button type="button" data-add-run data-i18n="style:box.addRun">Add text run</button>
<fieldset class="feedback-settings"><legend><label><input type="checkbox" data-frame-enabled${checked(frame.enabled)}> <span data-i18n="style:box.frame">Rectangle around label</span></label></legend><div class="field-grid">
<label class="field"><span data-i18n="labels:fill">Fill colour</span><input type="color" data-frame-fill value="${frame.fill}"></label>
<label class="opacity-row"><span data-i18n="labels:fillOpacity">Fill opacity</span><input type="range" min="0" max="1" step="0.05" data-frame-fill-opacity value="${frame.fillOpacity}"><output data-frame-fill-output>${Math.round(frame.fillOpacity * 100)}%</output></label>
<label class="field"><span data-i18n="labels:outline">Outline colour</span><input type="color" data-frame-outline value="${frame.outline}"></label>
<label class="field"><span data-i18n="labels:outlineWidth">Outline width</span><input type="number" min="0" max="12" step="0.5" data-frame-outline-width value="${frame.outlineWidth}"></label>
<label class="field"><span data-i18n="labels:padding">Padding</span><input type="number" min="0" max="60" step="1" data-frame-padding value="${frame.padding}"></label>
<label class="field"><span data-i18n="labels:radius">Corner radius</span><input type="number" min="0" max="40" step="1" data-frame-radius value="${frame.radius}"></label>
</div></fieldset>
<div class="workspace-tool__actions"><button type="button" class="button--quiet" data-text-delete data-i18n="style:box.delete">Delete text box</button><button type="button" class="button--primary" data-text-done data-i18n="labels:done">Done</button></div>
</div>`;
}

export function readTextBoxEditor(root, id) {
  const value = (selector, scope = root) => scope.querySelector(selector)?.value;
  const on = (selector, scope = root) => scope.querySelector(selector)?.checked === true;
  const runs = [...root.querySelectorAll("[data-text-run]")].map((scope) => ({
    text: value("[data-run-text]", scope),
    font: value("[data-run-font]", scope),
    size: Number(value("[data-run-size]", scope)),
    bold: on("[data-run-bold]", scope),
    italic: on("[data-run-italic]", scope),
    color: value("[data-run-color]", scope),
    haloColor: value("[data-run-halo-color]", scope),
    haloWidth: Number(value("[data-run-halo-width]", scope)),
  }));
  return normalizeTextBox({
    id,
    coordinates: [Number(value("[data-text-lon]")), Number(value("[data-text-lat]")), Number(value("[data-text-z]"))],
    align: value("[data-text-align]"),
    minZoom: value("[data-text-min-zoom]"),
    maxZoom: value("[data-text-max-zoom]"),
    runs: runs.length ? runs : [defaultRun({ text: "" })],
    frame: {
      enabled: on("[data-frame-enabled]"),
      fill: value("[data-frame-fill]"),
      fillOpacity: Number(value("[data-frame-fill-opacity]")),
      outline: value("[data-frame-outline]"),
      outlineWidth: Number(value("[data-frame-outline-width]")),
      padding: Number(value("[data-frame-padding]")),
      radius: Number(value("[data-frame-radius]")),
    },
  });
}
