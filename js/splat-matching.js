// Lining a photographic capture up with the map: pick the same spots in the capture and on the map, see how far
// apart they would be left in meters, and apply the placement. The pairs are saved and shared with the layer (scene3d.matching).
import { LEAST_PAIRS, alignCapture, meters, placementQuality } from "./capture-align.js?v=0.108.0-captures";
import { MOST_SPOTS } from "./scene3d.js?v=0.108.0-captures";

const kept = new WeakMap();
/** What this panel remembers of each capture on the map now, beyond the pairs saved with it. A new map numbers its layers from the start again, so it begins with none. */
function sessionsOf(mapController) {
  if (!kept.has(mapController)) {
    const sessions = new Map();
    kept.set(mapController, sessions);
    mapController.events?.subscribe?.("layer:removed", ({ uid }) => sessions.delete(uid));
    mapController.events?.subscribe?.("layer:placement", ({ uid }) => sessions.get(uid)?.refresh?.());
    mapController.events?.subscribe?.("map:ready", () => sessions.clear());
  }
  return kept.get(mapController);
}

/** What the pairs say: { fit, lined, summary, advice }. `fit` is alignCapture's answer, or null while there is none; `now` is placementQuality's. */
export function matchReport(pairs, options, keepTilt, now = placementQuality(options)) {
  const missing = LEAST_PAIRS - pairs.length;
  if (missing > 0) return { fit: null, lined: false, summary: pairs.length ? `Pick ${missing} more ${missing === 1 ? "pair" : "pairs"} to line the capture up.` : "", advice: "" };
  let fit;
  try { fit = alignCapture(pairs, options, { keepTilt }); } catch (problem) { return { fit: null, lined: false, summary: problem.message, advice: "" }; }
  const lined = Number.isFinite(now?.error) && now.error <= fit.typical + 0.001;
  const summary = lined ? `Lined up. Error: ${meters(fit.typical)} (typical distance between the two ends of a pair).`
    : `Error after lining up: ${meters(fit.typical)} (typical distance between the two ends of a pair).${Number.isFinite(now?.error) ? ` Where it stands now, it is ${meters(now.error)}.` : ""}`;
  const advice = [];
  if (fit.check === null) advice.push(pairs.length === LEAST_PAIRS ? "Three pairs nearly always fit, so this error can look better than it is. Add a fourth to test it." : "One of these pairs holds the rest in place, so the fit cannot be tested. Add another away from the others.");
  else advice.push(`Tested by leaving each pair out in turn, the spot left out lands ${meters(fit.check)} away. That is a fairer guess at the error between your spots.`);
  if (keepTilt && pairs.length > LEAST_PAIRS) try {
    const tipped = alignCapture(pairs, options, { keepTilt: false });
    if (tipped.check !== null && tipped.check < fit.check * 0.6 && fit.check > 0.1) advice.push(`Correcting the tilt too would bring that to ${meters(tipped.check)}.`);
  } catch { /* The spots cannot settle the tilt. */ }
  if (pairs.some(({ on }) => on === "ground")) advice.push("Heights picked on the ground come from the map's terrain, which can be meters off. Points picked on a point cloud are measured.");
  if (!pairs[0].terrain) advice.push("These spots were picked on a flat map, so their heights are above level ground, not the terrain.");
  return { fit, lined, summary, advice: advice.join(" ") };
}

export const matchMarkup = () => `<fieldset class="feedback-settings" data-match><legend>Line up with matching spots</legend>
    <p class="form-note">Pick at least ${LEAST_PAIRS} spots that you can find both in the capture and on the map, well spread out: curbs, paint marks, the foot of a post or wall. The capture is moved, turned and sized to fit them. 3D buildings fade out while you pick.</p>
    <button type="button" class="button button--secondary" data-match-pick>Pick matching spots</button>
    <ol class="capture-pairs" data-match-list></ol>
    <p class="form-note" data-match-summary aria-live="polite"></p>
    <p class="form-note" data-match-advice></p>
    <label class="display-checkbox"><input type="checkbox" data-match-tilt /><span>Correct the tilt too, not only turn, size and place</span></label>
    <div><button type="button" class="button button--primary" data-match-apply disabled>Line up the capture</button>
    <button type="button" class="link-button" data-match-back hidden>Put it back</button> <button type="button" class="link-button" data-match-clear hidden>Remove all pairs</button></div></fieldset>`;

/** The bar over the map while picking: what to click, and how to stop. On a phone the panel makes room for it. */
function pickBar({ undo, stop }) {
  const bar = document.createElement("div");
  bar.className = "capture-pick-bar";
  bar.innerHTML = '<p role="status"></p><div><button type="button" class="button button--secondary" data-pick-undo>Undo</button><button type="button" class="button button--primary" data-pick-done>Done</button></div>';
  bar.querySelector("[data-pick-undo]").addEventListener("click", undo);
  bar.querySelector("[data-pick-done]").addEventListener("click", stop);
  const onKey = (event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); stop(); } };
  document.addEventListener("keydown", onKey, true);
  document.querySelector("#viewDiv").parentElement.append(bar);
  document.body.classList.add("capture-picking");
  return {
    say(text, canUndo) { bar.querySelector("p").textContent = text; bar.querySelector("[data-pick-undo]").disabled = !canUndo; },
    remove() { bar.remove(); document.removeEventListener("keydown", onKey, true); document.body.classList.remove("capture-picking"); },
  };
}

/** Binds the section in `root` to a capture. `changed` runs after its placement changed. Returns { refresh }. */
export function bindMatching(root, { uid, mapController, error = () => {}, changed = () => {}, bar = pickBar }) {
  const sessions = sessionsOf(mapController);
  const options = () => mapController.getLayer(uid)?.scene3d, pairs = () => options()?.matching?.spots || [];
  if (!sessions.has(uid)) sessions.set(uid, { half: null, keepTilt: options()?.matching?.tilt !== true, before: null, picking: null });
  const state = sessions.get(uid), part = (name) => root.querySelector(`[data-match-${name}]`);
  let report = null;
  // `tilt` says how the placement it has was solved, so it only changes with the placement.
  const save = async (spots) => {
    try { await mapController.setScene3d(uid, { matching: spots.length ? { spots, tilt: options().matching?.tilt === true } : null }); } catch (problem) { error(problem.message); }
  };

  // Marks stay while picking or while this panel is open.
  const marks = () => {
    if (state.root !== root) return;
    const shown = state.picking || root.offsetWidth > 0;
    mapController.setPointMarks(uid, shown ? [...pairs(), ...(state.half ? [{ capture: state.half }] : [])] : []);
  };
  const drop = async (index) => { await save(pairs().filter((_, i) => i !== index)); render(); };
  function render() {
    const current = options();
    if (!current || state.root !== root) return;
    const spots = pairs();
    report = matchReport(spots, current, state.keepTilt, mapController.getLayer(uid).scene3dInfo?.match);
    part("list").innerHTML = spots.map(({ on }, i) => {
      const miss = report.fit?.misses[i];
      return `<li><span>${on === "cloud" ? "Point cloud" : "Ground"}${miss ? `: <strong>${meters(miss.total)}</strong><small>${meters(miss.across)} across, ${meters(Math.abs(miss.up))} ${miss.up < 0 ? "low" : "high"}</small>` : ""}</span><button type="button" class="link-button" data-match-drop="${i}" aria-label="Remove pair ${i + 1}">Remove</button></li>`;
    }).join("");
    part("summary").textContent = report.summary;
    part("advice").textContent = report.advice;
    part("tilt").checked = !state.keepTilt;
    part("pick").textContent = state.picking ? "Stop picking" : spots.length ? "Pick more spots" : "Pick matching spots";
    part("apply").disabled = !report.fit || report.lined;
    part("back").hidden = !state.before;
    part("clear").hidden = !spots.length;
    marks();
  }

  function stop() { if (state.picking) { state.picking = null; mapController.cancelPointPick(); } }
  async function pick() {
    const turn = state.picking = {}, live = () => state.picking === turn;
    // Ending the wait makes the loop below ask again, or leave when picking has stopped.
    const undo = async () => { if (state.half) state.half = null; else await save(pairs().slice(0, -1)); turn.again = true; mapController.cancelPointPick(); };
    const strip = bar({ undo, stop });
    let miss = "";
    try {
      while (live()) {
        state.refresh();
        const from = state.half ? "map" : "capture", number = pairs().length + 1;
        if (number > MOST_SPOTS) { error(`A capture keeps up to ${MOST_SPOTS} matching spots. Remove some to pick more.`); break; }
        strip.say(`${miss ? `${miss} ` : ""}Pair ${number}: ${state.half ? "now click the same spot on the map or a point cloud. The capture is hidden until you do." : "click a clear spot in the capture."}`, Boolean(state.half || number > 1));
        const spot = await mapController.pickPoint({ uid, from });
        miss = spot?.miss || "";
        if (!spot && !turn.again) break;
        turn.again = false;
        if (!spot || miss) continue;
        if (from === "capture") state.half = spot.point;
        else { await save([...pairs(), { capture: state.half, map: spot.point, terrain: spot.terrain, on: spot.on }]); state.half = null; }
      }
    } catch (problem) { error(problem.message); }
    strip.remove();
    if (live()) state.picking = null;
    state.half = null;
    state.refresh();
  }
  const place = async (next, before) => {
    try { await mapController.setScene3d(uid, next); state.before = before; } catch (problem) { error(problem.message); }
    changed();
    render();
  };

  root.addEventListener("click", (event) => {
    const index = event.target.dataset?.matchDrop;
    if (index !== undefined) void drop(Number(index));
  });
  part("pick").addEventListener("click", () => { if (state.picking) stop(); else void pick(); });
  part("tilt").addEventListener("change", (event) => { state.keepTilt = !event.target.checked; render(); });
  part("apply").addEventListener("click", () => { if (report?.fit) void place({ ...report.fit.options, matching: { spots: pairs(), tilt: !state.keepTilt } }, structuredClone(options())); });
  part("back").addEventListener("click", () => void place({ ...state.before, matching: pairs().length ? { spots: pairs(), tilt: state.before.matching?.tilt === true } : null }, null));
  part("clear").addEventListener("click", async () => { await save([]); render(); });
  // The Style panel can be closed and opened again while picking: the newest one shows the pairs.
  Object.assign(state, { root, refresh: render });
  if (globalThis.ResizeObserver) new ResizeObserver(marks).observe(root);
  render();
  return { refresh: render };
}
