// The Style panel for a point cloud: colours, point size, classes, an elevation cut and placement.
// Every change goes through mapController.setScene3d, so it is saved, shared and undone with the layer.
import { classShown } from "./pointcloud-color.js?v=0.108.0-captures";
import { POINT_SHAPES } from "./scene3d.js?v=0.108.0-captures";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const MODE_LABELS = { rgb: "Photo colors (RGB)", classification: "Classification", elevation: "Elevation", intensity: "Intensity", returns: "Return number" };
const NOISE = [7, 18];
const DETAIL = [[300_000, "Light"], [1_500_000, "Standard"], [3_000_000, "High"], [5_000_000, "Highest"]];
const meters = (value) => `${Number(value).toFixed(1)} m`;

/** The options that show or hide one class. An allow-list (`classes`, from a link) is edited as one. */
export function toggleClass({ classes, hideClasses = [] }, code, shown) {
  const hide = new Set(hideClasses);
  if (shown) hide.delete(code); else hide.add(code);
  const list = classes?.length && shown && !classes.includes(code) ? [...classes, code] : classes;
  return { classes: list?.length ? list : null, hideClasses: hide.size ? [...hide].sort((a, b) => a - b) : null };
}

/** Where the elevation sliders run: around the coloured span, so a stray point does not stretch them. */
export function cutLimits({ colorMode, colorRange, heightRange }) {
  if (!heightRange) return [0, 1];
  const [low, high] = heightRange;
  if (colorMode !== "elevation" || !colorRange) return [Math.floor(low), Math.ceil(high)];
  const span = Math.max(1, colorRange[1] - colorRange[0]);
  return [Math.floor(Math.max(low, colorRange[0] - span)), Math.ceil(Math.min(high, colorRange[1] + span * 2))];
}

const classRows = (options, classes) => classes.map(({ code, label, color }) => `<label class="display-checkbox point-class"><input type="checkbox" data-point-class="${code}"${classShown(options, code) ? " checked" : ""} /><span class="point-class__swatch" style="background:${color}" aria-hidden="true"></span><span>${code} · ${escapeHtml(label)}</span></label>`).join("");

export function pointCloudControlsMarkup(layer) {
  const options = layer.scene3d, info = layer.scene3dInfo;
  const modes = Object.entries(MODE_LABELS).filter(([mode]) => mode === "elevation" || info.has?.[mode]);
  const limits = cutLimits(info);
  const [from, to] = options.elevationRange || [null, null];
  const slider = (name, label, value) => `<label class="opacity-row point-cut"><span>${label}</span><input data-point-cut="${name}" type="range" min="${limits[0]}" max="${limits[1]}" step="0.5" value="${value}" /><output>${meters(value)}</output></label>`;
  return `<fieldset class="feedback-settings"><legend>Color</legend><div class="field-grid">
      <label class="field"><span>Color by</span><select data-point-color><option value="auto"${options.colorBy === "auto" ? " selected" : ""}>Automatic (${MODE_LABELS[info.colorMode].toLowerCase()})</option>${modes.map(([mode, label]) => `<option value="${mode}"${options.colorBy === mode ? " selected" : ""}>${label}</option>`).join("")}</select></label>
      <label class="field"><span>Point shape</span><select data-point-shape>${POINT_SHAPES.map((shape) => `<option value="${shape}"${(options.pointShape || "square") === shape ? " selected" : ""}>${shape === "circle" ? "Round" : "Square"}</option>`).join("")}</select></label></div>
      <label class="opacity-row"><span>Size</span><input data-point-size type="range" min="1" max="12" step="0.5" value="${options.pointSize}" /><output>${options.pointSize} px</output></label>
      <div data-point-range-row><button type="button" class="link-button" data-point-fit>Fit colors to this view</button><p class="form-note" data-point-range-note></p></div></fieldset>
    <fieldset class="feedback-settings" data-point-classes-set><legend>Classes</legend><div data-point-classes></div><div><button type="button" class="link-button" data-point-all>Show all</button> <button type="button" class="link-button" data-point-noise>Hide noise</button></div></fieldset>
    <fieldset class="feedback-settings"><legend>Elevation shown</legend>${slider("low", "From", from ?? limits[0])}${slider("high", "To", to ?? limits[1])}<p class="form-note">Hides points outside this span of elevations, such as the ground under wires or trees. On sloping land it cuts level, not along the ground.</p></fieldset>
    <fieldset class="feedback-settings"><legend>Placement</legend><div class="field-grid">
      <label class="field"><span>Heights</span><select data-point-height><option value="ground"${options.heightReference === "ground" ? " selected" : ""}>Set on the map's ground</option><option value="absolute"${options.heightReference === "absolute" ? " selected" : ""}>As surveyed</option></select></label>
      <label class="field"><span>Raise or lower <small>meters</small></span><input data-point-offset type="number" step="0.5" value="${options.zOffset}" /></label>
      <label class="field"><span>Most points drawn</span><select data-point-detail>${[...DETAIL, ...(DETAIL.some(([count]) => count === options.maxPoints) ? [] : [[options.maxPoints, "Custom"]])].map(([count, label]) => `<option value="${count}"${count === options.maxPoints ? " selected" : ""}>${label} (${count.toLocaleString()})</option>`).join("")}</select></label>
      <label class="field"><span>Coordinate system</span><input data-point-crs value="${escapeHtml(options.crs || "")}" placeholder="${escapeHtml(info.crs)} (from the file)" autocomplete="off" spellcheck="false" /></label></div>
      <p class="form-note">In the wrong place? Enter the survey's coordinate system, such as EPSG:26910. Clear it to use the file's own.</p></fieldset>
    <p class="form-note" data-point-count aria-live="polite"></p>`;
}

/** Binds the controls in `root` to a layer. `events` keeps counts and classes current while a cloud streams. */
export function bindPointCloudControls(root, { uid, mapController, events, error = () => {} }) {
  const $ = (selector) => root.querySelector(selector);
  const layer = () => mapController.getLayer(uid);
  const apply = async (patch) => {
    try { await mapController.setScene3d(uid, patch); sync(); return true; } catch (problem) { error(problem.message); return false; }
  };
  let drawnClasses = "";
  function sync() {
    const current = layer();
    if (!current?.scene3dInfo) return;
    const { scene3d: options, scene3dInfo: info } = current;
    $("[data-point-color]").value = options.colorBy;
    const ranged = info.colorMode === "elevation" || info.colorMode === "intensity";
    $("[data-point-range-row]").hidden = !ranged;
    if (ranged && info.colorRange) $("[data-point-range-note]").textContent = info.colorMode === "elevation" ? `Colors run from ${meters(info.colorRange[0])} to ${meters(info.colorRange[1])}.` : "";
    const rows = classRows(options, info.classes || []);
    $("[data-point-classes-set]").hidden = !rows;
    // Redrawn only when it changed, so a checkbox keeps the keyboard focus while points stream in.
    if (rows !== drawnClasses) {
      const focused = root.contains(document.activeElement) ? document.activeElement.dataset.pointClass : undefined;
      $("[data-point-classes]").innerHTML = drawnClasses = rows;
      if (focused !== undefined) $(`[data-point-class="${focused}"]`)?.focus();
    }
    $("[data-point-count]").textContent = info.streaming
      ? `Streaming ${info.streaming}: ${info.points.toLocaleString()} of ${info.total.toLocaleString()} points for this view. Zoom in for more detail.`
      : `${info.points.toLocaleString()} of ${info.total.toLocaleString()} points${info.step > 1 ? `, every ${info.step}th` : ""}.`;
  }
  $("[data-point-color]").addEventListener("change", (event) => void apply({ colorBy: event.target.value, colorRange: null }));
  $("[data-point-shape]").addEventListener("change", (event) => void apply({ pointShape: event.target.value }));
  $("[data-point-size]").addEventListener("input", (event) => { event.target.nextElementSibling.value = `${event.target.value} px`; void apply({ pointSize: Number(event.target.value) }); });
  $("[data-point-fit]").addEventListener("click", () => mapController.fitPointColors(uid).then(sync, (problem) => error(problem.message)));
  $("[data-point-classes]").addEventListener("change", (event) => void apply(toggleClass(layer().scene3d, Number(event.target.dataset.pointClass), event.target.checked)));
  $("[data-point-all]").addEventListener("click", () => void apply({ classes: null, hideClasses: null }));
  $("[data-point-noise]").addEventListener("click", () => void apply({ hideClasses: [...new Set([...(layer().scene3d.hideClasses || []), ...NOISE])] }));
  const cuts = { low: $('[data-point-cut="low"]'), high: $('[data-point-cut="high"]') };
  for (const [end, input] of Object.entries(cuts)) input.addEventListener("input", () => {
    // The sliders push each other along rather than cross.
    if (Number(cuts.low.value) >= Number(cuts.high.value)) {
      if (end === "low") cuts.high.value = Number(input.value) + 0.5; else cuts.low.value = Number(input.value) - 0.5;
      if (Number(cuts.low.value) >= Number(cuts.high.value)) input.value = Number(input.value) + (end === "low" ? -0.5 : 0.5);
    }
    for (const cut of Object.values(cuts)) cut.nextElementSibling.value = meters(cut.value);
    const low = Number(cuts.low.value) > Number(cuts.low.min) ? Number(cuts.low.value) : null, high = Number(cuts.high.value) < Number(cuts.high.max) ? Number(cuts.high.value) : null;
    void apply({ elevationRange: low === null && high === null ? null : [low, high] });
  });
  $("[data-point-height]").addEventListener("change", (event) => void apply({ heightReference: event.target.value }));
  $("[data-point-offset]").addEventListener("change", (event) => void apply({ zOffset: Number(event.target.value) || 0 }));
  $("[data-point-detail]").addEventListener("change", (event) => void apply({ maxPoints: Number(event.target.value) }));
  $("[data-point-crs]").addEventListener("change", async (event) => {
    const code = event.target.value.trim();
    event.target.disabled = true;
    // A bare number is read as an EPSG code.
    const moved = await apply({ crs: code ? (/^\d{4,6}$/.test(code) ? `EPSG:${code}` : code) : null });
    if (event.target.isConnected) event.target.disabled = false;
    if (moved) await mapController.goToLayer(uid).catch(() => {});
  });
  sync();
  const watching = events?.subscribe?.("memory:usage", () => { if (root.isConnected) sync(); else watching.remove(); });
}
