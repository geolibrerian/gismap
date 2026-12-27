// The Style panel for a photographic capture (Gaussian splats): where it stands, how it is turned and its size.
// Captures rarely know where they were taken, so they are lined up with matching spots or placed by hand. Every change goes
// through mapController.setScene3d, so it is saved and shared with the layer.
import { SPLAT_UP_AXES } from "./scene3d.js?v=0.108.0-captures";
import { bindMatching, matchMarkup } from "./splat-matching.js?v=0.108.0-captures";

const UP_LABELS = { "-y": "Y down (usual)", y: "Y up", z: "Z up" };
const round = (value, digits) => Number(Number(value).toFixed(digits));

/** The zOffset that puts the lowest part of a capture at ground level. */
export const groundOffset = ({ anchor }, { lowest }) => round(-lowest - (anchor[2] || 0), 2);

export function splatControlsMarkup(layer) {
  const options = layer.scene3d;
  const number = (name, label, unit, value, attributes) => `<label class="field"><span>${label} <small>${unit}</small></span><input data-splat="${name}" type="number" ${attributes} value="${value}" /></label>`;
  return `${matchMarkup()}
    <fieldset class="feedback-settings"><legend>Position</legend><div class="field-grid">
      ${number("lon", "Longitude", "degrees", round(options.anchor[0], 7), 'min="-180" max="180" step="0.00001"')}
      ${number("lat", "Latitude", "degrees", round(options.anchor[1], 7), 'min="-85" max="85" step="0.00001"')}
      <label class="field"><span>Heights from</span><select data-splat="heightReference"><option value="ground"${options.heightReference === "ground" ? " selected" : ""}>Map's ground</option><option value="absolute"${options.heightReference === "absolute" ? " selected" : ""}>Sea level</option></select></label>
      ${number("zOffset", "Raise or lower", "meters", options.zOffset, 'min="-10000" max="10000" step="0.1"')}</div>
      <div><button type="button" class="link-button" data-splat-center>Move to the middle of the map</button> <button type="button" class="link-button" data-splat-ground>Set the lowest part on the ground</button></div></fieldset>
    <fieldset class="feedback-settings"><legend>Turn and size</legend><div class="field-grid">
      ${number("heading", "Turn", "degrees clockwise", options.heading, 'min="-360" max="360" step="1"')}
      ${number("scale", "Scale", "meters per unit", options.scale, 'min="0.000001" step="any"')}
      ${number("pitch", "Tilt back", "degrees", options.pitch, 'min="-180" max="180" step="0.5"')}
      ${number("roll", "Tilt sideways", "degrees", options.roll, 'min="-180" max="180" step="0.5"')}
      <label class="field"><span>Which way is up</span><select data-splat="upAxis">${SPLAT_UP_AXES.map((axis) => `<option value="${axis}"${options.upAxis === axis ? " selected" : ""}>${UP_LABELS[axis]}</option>`).join("")}</select></label></div>
      <p class="form-note">Upside down or on its side? Change which way is up first. A capture's own size is often arbitrary: compare it with something you know the length of.</p></fieldset>
    <p class="form-note" data-splat-about aria-live="polite"></p>
    <p class="form-note">A capture shows how a place looked. Placed by eye, it is no better than a guess; lined up, it is about as good as the error above. Don't use it as a survey.</p>`;
}

/** Binds the controls in `root` to a layer. `center` answers the middle of the map as [longitude, latitude]. */
export function bindSplatControls(root, { uid, mapController, center, error = () => {} }) {
  const field = (name) => root.querySelector(`[data-splat="${name}"]`);
  const layer = () => mapController.getLayer(uid);
  let matching = null;
  function sync() {
    const current = layer();
    if (!current?.scene3dInfo) return;
    const { scene3d: options, scene3dInfo: info } = current;
    for (const [name, value] of Object.entries({ ...options, lon: round(options.anchor[0], 7), lat: round(options.anchor[1], 7) })) if (field(name)) field(name).value = value;
    root.querySelector("[data-splat-about]").textContent = `${info.splats.toLocaleString()} splats${info.detail ? ", counting the coarser copies drawn from afar" : ""}, about ${info.size.map((meters) => meters.toLocaleString(undefined, { maximumFractionDigits: 1 })).join(" × ")} m (east–west, north–south, height).`;
    matching?.refresh();
  }
  const apply = async (patch) => {
    try { await mapController.setScene3d(uid, patch); } catch (problem) { error(problem.message); }
    sync();
  };
  const moveTo = ([lon, lat]) => apply({ anchor: [lon, lat, layer().scene3d.anchor[2]] });
  root.addEventListener("change", (event) => {
    const name = event.target.dataset?.splat;
    if (!name) return;
    if (event.target.tagName === "SELECT") return void apply({ [name]: event.target.value });
    const value = event.target.value === "" ? NaN : Number(event.target.value);
    // An empty or impossible entry goes back to what the capture has.
    if (!Number.isFinite(value) || !event.target.validity.valid && !event.target.validity.stepMismatch) return void sync();
    if (name === "lon") return void moveTo([value, layer().scene3d.anchor[1]]);
    if (name === "lat") return void moveTo([layer().scene3d.anchor[0], value]);
    void apply({ [name]: value });
  });
  root.querySelector("[data-splat-center]").addEventListener("click", () => void moveTo(center()));
  root.querySelector("[data-splat-ground]").addEventListener("click", () => void apply({ heightReference: "ground", zOffset: groundOffset(layer().scene3d, layer().scene3dInfo) }));
  matching = bindMatching(root.querySelector("[data-match]"), { uid, mapController, error, changed: sync });
  sync();
}
