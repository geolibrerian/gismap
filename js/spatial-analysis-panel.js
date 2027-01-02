// Tools > Spatial Analysis: choose layers or drawings, draw on the map, add the result as a layer.
import { saveWorkingFile } from "./data/working-panel.js?v=0.131.0-discover-language";
import { captureSource } from "./data/source-provider.js?v=0.131.0-discover-language";
import { DISTANCE_UNITS, distanceLimits, fromKilometers, startingDistance, toKilometers } from "./distance-units.js?v=0.131.0-discover-language";
import { formatLocale, t } from "./i18n/index.js?v=0.131.0-discover-language";
import { listed } from "./listed-text.js?v=0.131.0-discover-language";
import { SPATIAL_OPERATIONS } from "./spatial-analysis.js?v=0.131.0-discover-language";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const geometryNote = (input) => (input === "polygon" ? t("spatial:geometry.polygon", { defaultValue: "polygons" }) : input === "point" ? t("spatial:geometry.point", { defaultValue: "points" }) : t("spatial:geometry.any", { defaultValue: "any geometry" }));
const drawHint = (type) => (type === "point" ? t("spatial:hint.point", { defaultValue: "Click the map to place the point." }) : type === "rectangle" ? t("spatial:hint.rectangle", { defaultValue: "Drag on the map to draw the rectangle." }) : t("spatial:hint.many", { defaultValue: "Click to add points, then double-click to finish." }));
const named = (english) => listed("spatial", english);
const DRAW_TYPES = [["point", "Point"], ["polyline", "Line"], ["polygon", "Polygon"], ["rectangle", "Rectangle"]];
const ALERT_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 2.5 20h19L12 3.5Z"/><path d="M12 10v4.5M12 17.4v.1"/></svg>';
/** The unit distances are typed in, kept until the page is reloaded. */
let distanceUnit = "km";

/**
 * The warning at the top of the panel; css/app.css also draws the red band beside the form while it has
 * content. `show` returns false for a cancelled run, which is not an error.
 */
export function analysisAlert(host) {
  return {
    clear: () => { if (host.innerHTML) host.innerHTML = ""; },
    show: (label, error) => {
      if (error?.name === "AbortError") return false;
      host.innerHTML = `${ALERT_ICON}<div><strong>${escapeHtml(t("spatial:failed", { defaultValue: "{{analysis}} could not run", analysis: label }))}</strong><p>${escapeHtml(error?.message || t("spatial:failedHelp", { defaultValue: "Something went wrong. Check the inputs and try again." }))}</p></div>`;
      host.scrollIntoView({ block: "nearest" });
      return true;
    },
  };
}

/** `preset` picks the operation and input to start with, as a layer card's Hexagon map does. */
export function openSpatialAnalysis(ui, analysis, preset = {}) {
  const groups = [...new Set(SPATIAL_OPERATIONS.map((item) => item.group))];
  const operationOptions = groups.map((group) => `<optgroup label="${escapeHtml(named(group))}">${SPATIAL_OPERATIONS.filter((item) => item.group === group).map((item) => `<option value="${item.id}">${escapeHtml(named(item.label))}</option>`).join("")}</optgroup>`).join("");
  ui.openDialog({
    eyebrow: t("spatial:tools", { defaultValue: "Tools" }),
    title: t("spatial:title", { defaultValue: "Spatial Analysis" }),
    content: `<div class="workspace-tool spatial-analysis">
      <div class="spatial-analysis__alert" data-analysis-alert role="alert"></div>
      <label class="field"><span data-i18n="spatial:analysis">Analysis</span><select data-analysis-operation>${operationOptions}</select></label>
      <p class="form-note" data-analysis-description></p>
      <label class="field"><span data-i18n="spatial:input">Input</span><select data-analysis-input></select></label>
      <label class="field" data-analysis-overlay-field><span data-analysis-overlay-label>${escapeHtml(t("spatial:overlay", { defaultValue: "Overlay" }))}</span><select data-analysis-overlay></select></label>
      <div data-analysis-options></div>
      <datalist id="spatial-analysis-fields" data-analysis-fields></datalist>
      <fieldset class="spatial-analysis__draw"><legend data-i18n="spatial:draw">Draw on the map</legend>
        <div class="draw-tools">${DRAW_TYPES.map(([type, label]) => `<button type="button" data-analysis-draw="${type}">${escapeHtml(named(label))}</button>`).join("")}<button type="button" class="button--quiet" data-analysis-clear data-i18n="spatial:clear">Clear</button></div>
        <p class="form-note" data-analysis-drawings></p>
      </fieldset>
      <label class="field"><span data-i18n="spatial:outputName">Output name</span><input data-analysis-name placeholder="Use the analysis name" data-i18n-placeholder="spatial:outputPlaceholder" /></label>
      <button type="button" class="button--primary" data-analysis-run data-i18n="spatial:run">Run analysis</button>
      <button type="button" data-analysis-cancel hidden data-i18n="spatial:cancel">Cancel</button>
      <p class="form-note" data-analysis-output role="status"></p>
      <p class="form-note" data-analysis-progress></p>
      <div class="working-actions" data-analysis-result-actions></div>
      <p class="form-note" data-i18n="spatial:privacy">Runs in this browser. Nothing is uploaded. Results last for this session: to keep one, save it as GeoJSON or export the project as a .gisx package.</p>
    </div>`,
  });
  // Docked, the dialog leaves the map free to draw on.
  document.querySelector("#dialog-dock")?.click();
  const root = ui.dialog.querySelector(".spatial-analysis");
  const get = (name) => root.querySelector(`[data-analysis-${name}]`);
  const controller = ui.mapController;
  const alert = analysisAlert(get("alert"));
  const current = () => SPATIAL_OPERATIONS.find((item) => item.id === get("operation").value);
  const sources = (optional = false) => {
    const count = controller.getDrawings().length;
    const layers = globalThis.gisMapOnline.layers.list().filter((layer) => controller.getLayer(layer.id)?.queryable);
    return [optional ? '<option value="" data-i18n="spatial:none">None</option>' : "", `<option value="drawings">${escapeHtml(t("spatial:drawings", { defaultValue: "Drawings on the map ({{total}})", total: count }))}</option>`, ...layers.map((layer) => `<option value="${escapeHtml(layer.id)}">${escapeHtml(layer.title)}</option>`)].join("");
  };
  // Field suggestions come from the input layer; a typed name still works for drawings and GeoJSON.
  const refreshFields = () => {
    const fields = controller.getLayer(get("input").value)?.fields || [];
    get("fields").innerHTML = fields.filter((field) => /integer|double|single|small|long|number/i.test(String(field.type))).map((field) => `<option value="${escapeHtml(field.name)}"></option>`).join("");
  };
  const optionInput = (option) => {
    const data = `data-option="${option.name}"`;
    if (option.type === "choice") return `<select ${data}>${option.choices.map(([id, label]) => `<option value="${escapeHtml(id)}"${id === option.default ? " selected" : ""}>${escapeHtml(named(label))}</option>`).join("")}</select>`;
    if (option.type === "number") return `<input ${data} type="number"${option.default === undefined ? "" : ` value="${option.default}"`} min="${option.min}" max="${option.max}" step="${option.integer ? 1 : "any"}" />`;
    if (option.type === "field") return `<input ${data} type="text" list="spatial-analysis-fields" autocomplete="off" />`;
    return `<input ${data} type="text" />`;
  };
  // Distances are typed in the chosen unit. `data-km` keeps the exact kilometers behind a converted
  // number, so changing the unit back and forth does not wear it down; typing replaces it.
  const isDistance = (option) => option?.unit === "km";
  const distanceMarkup = (option) => {
    const id = `spatial-analysis-${option.name}`;
    const { min, max } = distanceLimits(option, distanceUnit);
    return `<div class="field" data-option-row="${option.name}"><span><label for="${id}">${escapeHtml(named(option.label))}</label></span><div class="spatial-analysis__distance">
      <input id="${id}" data-option="${option.name}" data-distance type="number" value="${startingDistance(option.default, distanceUnit)}" min="${min}" max="${max}" step="any" />
      <select data-distance-unit aria-label="${escapeHtml(t("spatial:unit", { defaultValue: "{{option}} unit", option: named(option.label) }))}">${DISTANCE_UNITS.map((unit) => `<option value="${unit.id}"${unit.id === distanceUnit ? " selected" : ""}>${escapeHtml(named(unit.label))}</option>`).join("")}</select>
    </div></div>`;
  };
  const distanceKm = (field) => (field.dataset.km ? Number(field.dataset.km) : toKilometers(Number(field.value), distanceUnit));
  const setDistance = (field, km) => {
    field.value = fromKilometers(km, distanceUnit);
    field.dataset.km = km;
  };
  const changeUnit = (unit) => {
    const fields = [...get("options").querySelectorAll("[data-distance]")];
    const distances = fields.map((field) => (field.value === "" ? null : distanceKm(field)));
    distanceUnit = unit;
    fields.forEach((field, index) => {
      Object.assign(field, distanceLimits(current().options.find((option) => option.name === field.dataset.option), unit));
      if (distances[index] !== null) setDistance(field, distances[index]);
    });
  };
  const optionMarkup = (option) => isDistance(option) ? distanceMarkup(option) : option.type === "boolean"
    ? `<label class="display-checkbox" data-option-row="${option.name}"><input data-option="${option.name}" type="checkbox"${option.default ? " checked" : ""} /><span>${escapeHtml(named(option.label))}</span></label>`
    : `<label class="field" data-option-row="${option.name}"><span>${escapeHtml(named(option.label))}</span>${optionInput(option)}</label>`;
  // An option with `when` shows only while the options it depends on have one of the listed values.
  const syncOptions = () => {
    for (const option of current().options.filter((item) => item.when)) {
      const row = root.querySelector(`[data-option-row="${option.name}"]`);
      row.hidden = !Object.entries(option.when).every(([name, allowed]) => allowed.includes(root.querySelector(`[data-option="${name}"]`)?.value));
    }
  };
  let hint = "";
  let drawn = controller.getDrawings().length;
  const refreshSources = () => {
    for (const select of [get("input"), get("overlay")]) {
      const chosen = select.value;
      select.innerHTML = sources(select === get("overlay") && current().overlayOptional);
      if ([...select.options].some((option) => option.value === chosen)) select.value = chosen;
    }
    const count = controller.getDrawings().length;
    if (count !== drawn) hint = "";
    drawn = count;
    get("drawings").textContent = hint || (count ? t("spatial:drawn", { defaultValue: "Shapes drawn: {{total}}. Choose Drawings on the map as the input or overlay.", total: count }) : t("spatial:pick", { defaultValue: "Pick a shape, then draw it on the map." }));
  };
  const renderOperation = () => {
    const operation = current();
    get("description").textContent = t("spatial:accepts", { defaultValue: "{{description}} Input: {{geometry}}.", description: named(operation.description), geometry: geometryNote(operation.input) });
    get("overlay-field").hidden = !operation.overlay;
    get("overlay-label").textContent = operation.overlayOptional ? t("spatial:studyArea", { defaultValue: "Study area (optional)" }) : t("spatial:overlay", { defaultValue: "Overlay" });
    get("options").innerHTML = operation.options.map(optionMarkup).join("");
    syncOptions();
  };
  get("operation").addEventListener("change", () => {
    renderOperation();
    refreshSources();
    // An optional overlay starts at None, whatever the last operation's overlay was.
    if (current().overlayOptional) get("overlay").value = "";
  });
  get("options").addEventListener("change", (event) => {
    if (event.target.matches("[data-distance-unit]")) changeUnit(event.target.value);
    syncOptions();
  });
  get("options").addEventListener("input", (event) => { if (event.target.matches("[data-distance]")) delete event.target.dataset.km; });
  // A warning is about the form as it was run, so any change to the form takes it away.
  for (const type of ["input", "change"]) root.addEventListener(type, alert.clear);
  root.addEventListener("click", (event) => { if (event.target.closest("[data-analysis-draw], [data-analysis-clear], [data-next], [data-overlay]")) alert.clear(); });
  get("input").addEventListener("change", refreshFields);
  root.querySelectorAll("[data-analysis-draw]").forEach((button) => button.addEventListener("click", () => {
    controller.draw(button.dataset.analysisDraw);
    hint = drawHint(button.dataset.analysisDraw);
    refreshSources();
    get("input").value = "drawings";
    if (ui.mobileMedia.matches) drawOnMobile(ui);
  }));
  get("clear").addEventListener("click", () => { controller.clearDrawings(); refreshSources(); });
  /**
   * Whether a service can be searched near a whole overlay. The result is then complete or an error that
   * says what to change; other inputs may give a result marked incomplete.
   */
  const searchable = (operation, input, overlay) => {
    if (operation.id !== "select" || input === "drawings" || controller.getLayerConfig?.(overlay)?.workingDataset?.complete === false) return false;
    try { return Boolean(captureSource(controller, { uid: input }).url); } catch { return false; }
  };
  let job = null;
  const stop = () => job?.abort();
  get("cancel").addEventListener("click", stop);
  ui.dialog.addEventListener("close", stop, { once: true });
  get("run").addEventListener("click", async () => {
    const operation = current();
    const output = get("output");
    const options = Object.fromEntries([...root.querySelectorAll("[data-option]")].filter((field) => !field.closest("[hidden]") && (field.type === "checkbox" || field.value !== "")).map((field) => [field.dataset.option, field.type === "checkbox" ? field.checked : field.matches("[data-distance]") ? distanceKm(field) : field.value]));
    const unit = distanceUnit;
    alert.clear();
    get("result-actions").innerHTML = "";
    output.textContent = t("spatial:running", { defaultValue: "Running…" });
    get("run").disabled = true;
    get("cancel").hidden = false;
    job = new AbortController();
    // The phase is announced; the running counts beside it are not, or a screen reader would read every page.
    const counts = (value) => value.toLocaleString(formatLocale());
    const following = ui.events.subscribe("analysis:progress", ({ label: phase, checked, total, matches }) => {
      const label = named(phase);
      if (output.textContent !== `${label}…`) output.textContent = `${label}…`;
      get("progress").textContent = total === null ? "" : t("spatial:checked", { defaultValue: "{{checked}} of {{total}} candidates checked · {{matches}} matches found", checked: counts(checked), total: counts(total), matches: counts(matches) });
      if (total !== null && !checked) get("progress").scrollIntoView({ block: "nearest" });
    });
    try {
      // A shape still in progress counts, so Run works without the double-click.
      controller.engine?.finishDrawing?.();
      await new Promise((resolve) => setTimeout(resolve, 50));
      refreshSources();
      const title = get("name").value.trim() || undefined;
      const input = get("input").value;
      const overlay = operation.overlay && get("overlay").value ? get("overlay").value : undefined;
      const result = await analysis.run(operation.id, { title, input, overlay, options, distanceUnit: unit, signal: job.signal, ...(searchable(operation, input, overlay) ? { output: { kind: "temporary", title } } : {}) });
      output.textContent = result.layer ? `${result.truncated ? t("spatial:incomplete", { defaultValue: "{{title}} · {{total}} features · Temporary · Incomplete.", title: result.layer.title, total: counts(result.featureCount) }) : t("spatial:complete", { defaultValue: "{{title}} · {{total}} features · Temporary · Complete.", title: result.layer.title, total: counts(result.featureCount) })} ${result.summary}` : result.summary;
      const actions = get("result-actions");
      actions.innerHTML = result.layer ? '<button type="button" data-next data-i18n="spatial:useInput">Use as input</button> <button type="button" data-overlay data-i18n="spatial:useOverlay">Use as overlay</button> <button type="button" data-table data-i18n="spatial:table">Table</button> <button type="button" data-save data-i18n="spatial:save">Save as GeoJSON</button>' : "";
      if (result.layer) {
        actions.querySelector("[data-next]").onclick = () => { refreshSources(); get("input").value = result.layer.id; refreshFields(); };
        actions.querySelector("[data-overlay]").onclick = () => { refreshSources(); get("overlay").value = result.layer.id; };
        actions.querySelector("[data-table]").onclick = () => ui.events.publish("table:open", { uid: result.layer.id });
        actions.querySelector("[data-save]").onclick = () => saveWorkingFile(controller, result.layer.id);
      }
      ui.toast(result.summary);
      refreshSources();
    } catch (error) {
      output.textContent = alert.show(named(operation.label), error) ? "" : t("spatial:cancelled", { defaultValue: "Cancelled. No layer was added." });
    } finally {
      following.remove();
      job = null;
      get("progress").textContent = "";
      get("cancel").hidden = true;
      get("run").disabled = false;
    }
  });
  if (SPATIAL_OPERATIONS.some((item) => item.id === preset.operation)) get("operation").value = preset.operation;
  renderOperation();
  refreshSources();
  if (current().overlayOptional) get("overlay").value = "";
  if (preset.input && [...get("input").options].some((option) => option.value === preset.input)) get("input").value = preset.input;
  refreshFields();
  for (const [name, value] of Object.entries(preset.options || {})) {
    const input = root.querySelector(`[data-option="${name}"]`);
    if (input?.matches("[data-distance]")) setDistance(input, Number(value));
    else if (input) input.value = value;
  }
  const refresh = setInterval(() => {
    if (!root.isConnected) clearInterval(refresh);
    else if (!root.contains(document.activeElement) || document.activeElement.tagName !== "SELECT") refreshSources();
  }, 800);
}

/** On a phone the sheet covers the map, so it steps aside until drawing is done. */
function drawOnMobile(ui) {
  ui.dialog.style.display = "none";
  const done = document.createElement("button");
  done.type = "button";
  done.className = "button--primary spatial-analysis__done";
  done.textContent = t("spatial:doneDrawing", { defaultValue: "Done drawing" });
  done.addEventListener("click", () => { ui.dialog.style.display = ""; done.remove(); });
  document.body.append(done);
}
