const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const buttons = (host, list) => {
  host.replaceChildren(...list.map(({ label, primary, handler }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    if (primary) button.className = "button--primary";
    button.addEventListener("click", handler);
    return button;
  }));
};

/** Copies a layer's selected or matching records to a new temporary layer, then offers what to do with it. */
export function openWorkingDialog(ui, { uid, scope = "selected", where } = {}) {
  const map = ui.mapController;
  const layer = map.getQueryableLayer(uid);
  if (!layer) return;
  const selected = scope === "selected" ? map.selection.snapshot({ layerId: layer.uid }) : null;
  const count = selected?.objectIds.length;
  const source = selected ? `${count.toLocaleString()} selected record${count === 1 ? "" : "s"}, including any on other pages or hidden by a later filter`
    : layer.where || (where && where !== "1=1") ? "Every record matching the current filter, on and off the map view" : "Every record in the layer, on and off the map view";
  let abort = null;
  const close = () => ui.dialog.close();
  ui.openDialog({ eyebrow: layer.title || "Layer", title: "Create temporary layer", content: `<div class="working-dialog" data-working-dialog>
    <p>${escape(source)}.</p>
    <label class="field"><span>Layer name</span><input data-working-name value="${escape(`${layer.title} — ${selected ? "selection" : "copy"}`)}" maxlength="150" /></label>
    <p class="form-note">The copy keeps its own data when the original is filtered or removed. It lasts for this session: to keep it, save it as GeoJSON or export the project as a .gisx package. Up to 20,000 records and 32 MB.</p>
    <p class="working-status" data-working-status role="status"></p></div>`,
  actions: [{ label: "Cancel", handler: close }, { label: "Create layer", primary: true, handler: () => run() }] });
  const root = ui.dialog.querySelector("[data-working-dialog]");
  const footer = document.querySelector("#dialog-actions");
  const status = root.querySelector("[data-working-status]");
  const name = root.querySelector("[data-working-name]");
  const create = footer.querySelector(".button--primary");
  const progress = ui.events.subscribe("working:progress", ({ completed, total }) => {
    if (abort && root.isConnected) status.textContent = `Reading ${completed.toLocaleString()} of ${total.toLocaleString()} records…`;
  });
  ui.dialog.addEventListener("close", () => { abort?.abort(); progress.remove(); }, { once: true });
  create.disabled = count === 0;
  if (count === 0) status.textContent = "Select one or more records first.";
  async function run() {
    abort = new AbortController();
    create.disabled = name.disabled = true;
    status.textContent = "Reading the records…";
    try {
      const result = await map.working.extract({ input: selected || uid, scope, where, signal: abort.signal, output: { title: name.value.trim() || undefined } });
      if (!root.isConnected) return;
      status.textContent = result.summary;
      if (!result.layer) return;
      const added = result.layer.id;
      buttons(footer, [
        { label: "Save as GeoJSON", handler: () => saveWorkingFile(map, added) },
        { label: "Table", handler: () => { close(); ui.events.publish("table:open", { uid: added }); } },
        { label: "Use in analysis", handler: async () => {
          const { openSpatialAnalysis } = await import("../spatial-analysis-panel.js?v=0.114.0-analysis-units");
          openSpatialAnalysis(ui, globalThis.gisMapOnline.analysis, { input: added });
        } },
        { label: "Done", primary: true, handler: close },
      ]);
    } catch (error) {
      status.textContent = error.name === "AbortError" ? "Cancelled. No layer was added." : error.message;
      create.disabled = name.disabled = false;
    } finally { abort = null; }
  }
}

export function saveWorkingFile(map, uid) {
  const asset = map.getLocalAsset(uid);
  if (!asset) throw new Error("The working dataset is no longer available.");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(asset);
  link.download = `${(map.getLayer(uid)?.title || "Result").replace(/[^\p{L}\p{N}_ -]/gu, "_")}.geojson`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
