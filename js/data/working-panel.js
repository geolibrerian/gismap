const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
export function openWorkingDialog(ui, { uid, scope = "selected", where } = {}) {
  const map = ui.mapController;
  const layer = map.getQueryableLayer(uid);
  if (!layer) return;
  const selected = scope === "selected" ? map.selection.snapshot({ layerId: layer.uid }) : null;
  ui.openDialog({ title: "Create working layer", content: `<div data-working-dialog><p>${escape(layer.title)} · ${selected ? `${selected.objectIds.length} selected across pages, including hidden selections` : "All matches to the current filter"}</p>
    <label class="field"><span>Output name</span><input data-working-name value="${escape(`${layer.title} — ${scope}`)}" /></label>
    <p class="form-note">Temporary layers last for this session. Save as GeoJSON or in a .gisx project package to keep the data. Small-output mode: up to 20,000 features and 32 MiB of encoded GeoJSON.</p>
    <button type="button" data-working-run>Create temporary layer</button> <button type="button" data-working-cancel>Cancel</button><p data-working-status role="status"></p><div data-working-actions></div></div>` });
  const root = ui.dialog.querySelector("[data-working-dialog]");
  const button = root.querySelector("[data-working-run]");
  const status = root.querySelector("[data-working-status]");
  let abort = new AbortController();
  const stop = () => abort.abort();
  ui.dialog.addEventListener("close", stop, { once: true });
  root.querySelector("[data-working-cancel]").addEventListener("click", stop);
  button.disabled = selected?.objectIds.length === 0;
  button.addEventListener("click", async () => {
    abort = new AbortController();
    button.disabled = true;
    status.textContent = "Retrieving full source features…";
    try {
      const result = await map.working.extract({ input: selected || uid, scope, where, signal: abort.signal, output: { title: root.querySelector("[data-working-name]").value.trim() || `${layer.title} — ${scope}` } });
      status.textContent = result.summary;
      if (result.layer && root.isConnected) {
        const actions = root.querySelector("[data-working-actions]");
        actions.innerHTML = '<button type="button" data-next>Use in analysis</button> <button type="button" data-table>Table</button> <button type="button" data-save>Save as GeoJSON</button>';
        actions.querySelector("[data-next]").onclick = async () => { const { openSpatialAnalysis } = await import("../spatial-analysis-panel.js?v=0.101.0-data"); openSpatialAnalysis(ui, globalThis.gisMapOnline.analysis, { input: result.layer.id }); };
        actions.querySelector("[data-table]").onclick = () => ui.events.publish("table:open", { uid: result.layer.id });
        actions.querySelector("[data-save]").onclick = () => saveWorkingFile(map, result.layer.id);
      }
    } catch (error) { status.textContent = error.name === "AbortError" ? "Cancelled. No result was published." : error.message; }
    finally { button.disabled = false; }
  });
}
export function saveWorkingFile(map, uid) {
  const asset = map.getLocalAsset(uid);
  if (!asset) throw new Error("The working dataset is no longer available.");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(asset);
  link.download = `${(map.getLayer(uid)?.title || "Result").replace(/[^\w -]/g, "_")}.geojson`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
