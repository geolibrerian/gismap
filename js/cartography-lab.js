import { createFilterBuilder } from "./filter-builder.js?v=0.130.0-assistant-reports";
import { conditionsToWhere } from "./filter-sql.js?v=0.129.0-data-services";
import { describeLayerStyle, layerStyleFileName, layerStyleRankField } from "./layer-style.js?v=0.129.0-data-services";
// The parts of Style › Advanced that work on the whole look of a layer: its
// filter, its saved styles (js/layer-style.js), and the interactive map link,
// briefing slides or tour made from them. Colours, symbols and 3D are the
// Style panel's own controls (ui.js).

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const LIVE_DELAY = 700;

/** A round multiplier that makes `max` about `target` metres tall. */
export function niceScale(max, target) {
  if (!(max > 0) || !(target > 0)) return 1;
  const raw = target / max;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].find((value) => raw <= value * power * 1.5) ?? 10;
  return Number((step * power).toPrecision(2));
}

export class CartographyLab {
  /**
   * host: { mapController, layers, camera, layerStyles, toast(message), error(message),
   *   filterMemory: Map(uid → { conditions, logic, expression }), openBriefing(briefing), getBriefing(),
   *   createTour(places, { title }), applyPending() draws edits the Style panel has not applied yet,
   *   changed({ replaced }) says the filter changed or, with replaced, that a saved style took over }
   */
  constructor(host) {
    this.host = host;
    this.pane = null;
    this.uid = null;
    this.builder = null;
    this.liveTimer = null;
    this.request = 0;
  }

  destroy() {
    clearTimeout(this.liveTimer);
    this.request += 1;
    this.builder?.destroy();
    this.builder = null;
    this.pane = null;
  }

  /** Draws the sections into `pane` for one layer; layers without fields have none. */
  render(pane, uid) {
    this.destroy();
    const layer = this.host.mapController.getLayer(uid);
    const fields = (layer?.fields || []).filter((field) => field?.name && !/geometry|blob|raster/i.test(field.type || ""));
    if (!layer?.queryable || !fields.length) { pane.replaceChildren(); return; }
    this.pane = pane;
    this.uid = uid;
    this.fields = fields;
    const where = this.host.layers.get(uid)?.where || null;
    const remembered = this.host.filterMemory?.get(uid);
    const savedFilter = remembered && remembered.expression === where ? remembered : null;
    this.keptWhere = !savedFilter && where ? where : null;
    pane.innerHTML = `<fieldset class="feedback-settings" data-advanced="filter"><legend>Filter</legend>
        ${this.keptWhere ? `<p class="form-note cartography-lab__kept">Layer filter: <code>${escapeHtml(this.keptWhere)}</code> <button type="button" class="link-button" data-lab-clear-where>Remove</button></p>` : ""}
        <div data-lab-filter></div>
        <p class="form-note" data-lab-status aria-live="polite">Only matching features are drawn. Applies as you edit.</p>
      </fieldset>
      <fieldset class="feedback-settings" data-advanced="saved"><legend>Saved styles for this layer</legend>
        <div class="cartography-lab__save"><label class="sr-only" for="lab-style-name">Style name</label><input id="lab-style-name" data-lab-name placeholder="Name this style" maxlength="120"><button type="button" class="button--secondary" data-lab-save>Save style</button></div>
        <ul class="cartography-lab__styles" data-lab-styles></ul>
        <label class="link-button cartography-lab__import">Import a style file…<input type="file" accept=".json,application/json" data-lab-import hidden></label>
      </fieldset>
      <fieldset class="feedback-settings" data-advanced="share"><legend>Create and share</legend>
        <div class="cartography-lab__outputs">
          <button type="button" class="button--secondary" data-lab-make="map">Interactive map link</button>
          <button type="button" class="button--secondary" data-lab-make="briefing">Briefing slides</button>
          <span class="cartography-lab__tour" title="Stops are the largest features by the height or colour field, when the style has one."><button type="button" class="button--secondary" data-lab-make="tour">Tour</button><label class="sr-only" for="lab-tour-count">Number of tour stops</label><input id="lab-tour-count" type="number" min="2" max="25" value="5" data-lab-tour-count><span>stops</span></span>
        </div>
        <div class="cartography-lab__result" data-lab-result aria-live="polite"></div>
      </fieldset>`;
    this.builder = createFilterBuilder({
      host: pane.querySelector("[data-lab-filter]"),
      fields,
      conditions: savedFilter?.conditions || [],
      logic: savedFilter?.logic || "and",
      addLabel: "Add a filter condition",
      valuesFor: async (name) => (await this.host.mapController.distinctValues(layer, name).catch(() => ({ values: [] }))).values || [],
      onChange: () => this.#scheduleFilter(),
    });
    this.#el("[data-lab-clear-where]")?.addEventListener("click", (event) => { this.keptWhere = null; event.target.closest("p").remove(); this.#scheduleFilter(); });
    this.#el("[data-lab-save]").addEventListener("click", () => void this.#save());
    this.#el("[data-lab-import]").addEventListener("change", (event) => void this.#import(event.target));
    pane.querySelectorAll("[data-lab-make]").forEach((button) => button.addEventListener("click", () => void this.#make(button.dataset.labMake)));
    this.#renderStyles();
  }

  #el(selector) { return this.pane?.querySelector(selector); }

  #status(message) { const status = this.#el("[data-lab-status]"); if (status) status.textContent = message; }

  #scheduleFilter() {
    clearTimeout(this.liveTimer);
    this.liveTimer = setTimeout(() => void this.applyFilter().catch((error) => this.#status(error.message)), LIVE_DELAY);
  }

  /** The conditions as they stand, with the layer's own filter when that was kept. */
  #filter() {
    const conditions = this.builder?.conditions || [];
    const built = conditionsToWhere(conditions, this.builder?.logic, this.fields);
    const where = [this.keptWhere, built].filter(Boolean).map((part, _, parts) => (parts.length > 1 ? `(${part})` : part)).join(" AND ") || null;
    return { where, filter: conditions.length ? { conditions, logic: this.builder.logic } : null };
  }

  /** Filters the layer, then draws its style again so classes come from the features left. */
  async applyFilter() {
    clearTimeout(this.liveTimer);
    if (!this.pane) return;
    const { uid } = this;
    const { where, filter } = this.#filter();
    if (((this.host.layers.get(uid)?.where) || null) === where) return;
    const request = ++this.request;
    this.#status("Updating the map…");
    await this.host.layers.update(uid, { where: where || "" });
    if (filter) this.host.filterMemory?.set(uid, { ...filter, expression: where });
    else this.host.filterMemory?.delete(uid);
    await this.host.mapController.loadLayer(uid, { allowTruncated: true }).catch(() => null);
    if (request !== this.request) return;
    // Read after loading: the Style panel may have changed the look meanwhile.
    const { renderer, spatialChart } = this.host.layers.get(uid) || {};
    if (renderer?.field || spatialChart) await this.host.layers.update(uid, { ...(renderer?.field ? { renderer } : {}), ...(spatialChart ? { spatialChart } : {}) });
    if (request !== this.request) return;
    this.#status(where ? "Showing only matching features." : "Showing every feature.");
    this.host.changed?.({});
  }

  /** The layer's look as an unsaved style, after drawing any edits still waiting. */
  async #currentStyle(name) {
    await this.applyFilter();
    await this.host.applyPending?.();
    const info = this.host.layers.get(this.uid);
    return this.host.layerStyles.capture(this.uid, { name: name || `${info.title || "Layer"} · ${info.spatialChart ? "3D" : "2D"}`, filter: this.#filter().filter });
  }

  async #save() {
    const input = this.#el("[data-lab-name]");
    try {
      const style = this.host.layerStyles.save(await this.#currentStyle(input.value.trim()));
      input.value = "";
      this.#renderStyles(style.id);
      this.host.toast(`Saved “${style.name}”. It is kept with the project and in this browser’s style library.`);
    } catch (error) { this.host.error(error.message); }
  }

  #renderStyles(highlight = null) {
    const list = this.#el("[data-lab-styles]");
    if (!list) return;
    const styles = this.host.layerStyles.list(this.uid);
    list.innerHTML = styles.length
      ? styles.map((style) => `<li class="cartography-lab__style${style.id === highlight ? " is-new" : ""}">
          <div><strong>${escapeHtml(style.name)}</strong> <span class="cartography-lab__badge">${style.dimension.toUpperCase()}</span><small>${escapeHtml(describeLayerStyle(style))}</small></div>
          <div class="cartography-lab__style-actions"><button type="button" class="link-button" data-lab-style-apply="${escapeHtml(style.id)}">Apply</button><button type="button" class="link-button" data-lab-style-download="${escapeHtml(style.id)}">Download</button><button type="button" class="link-button" data-lab-style-delete="${escapeHtml(style.id)}" aria-label="Delete ${escapeHtml(style.name)}">Delete</button></div>
        </li>`).join("")
      : '<li class="form-note">No saved styles for this layer yet.</li>';
    list.querySelectorAll("[data-lab-style-apply]").forEach((button) => button.addEventListener("click", () => void this.#applySaved(button.dataset.labStyleApply)));
    list.querySelectorAll("[data-lab-style-download]").forEach((button) => button.addEventListener("click", () => this.#download(button.dataset.labStyleDownload)));
    list.querySelectorAll("[data-lab-style-delete]").forEach((button) => button.addEventListener("click", () => {
      const style = this.host.layerStyles.get(button.dataset.labStyleDelete);
      if (!globalThis.confirm(`Delete the style “${style.name}” from this project and this browser?`)) return;
      this.host.layerStyles.remove(style.id);
      this.#renderStyles();
    }));
  }

  async #applySaved(id, uid = this.uid) {
    try {
      const { style } = await this.host.layerStyles.apply(uid, id);
      if (style.filter) this.host.filterMemory?.set(uid, { ...style.filter, expression: style.where });
      if (style.spatialChart) { try { if (this.host.camera.get().tilt < 40) await this.host.camera.set({ tilt: style.camera?.tilt ?? 60, ...(style.camera?.heading != null ? { heading: style.camera.heading } : {}) }); } catch { /* Not ready. */ } }
      this.host.changed?.({ replaced: true });
      this.host.toast(`Applied “${style.name}”.`);
    } catch (error) { this.host.error(error.message); }
  }

  #download(id) {
    const style = this.host.layerStyles.get(id);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([this.host.layerStyles.export(id)], { type: "application/json" }));
    link.download = layerStyleFileName(style);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }

  async #import(input) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      const style = this.host.layerStyles.import(await file.text());
      const sameLayer = this.host.layerStyles.list(this.uid).some((item) => item.id === style.id);
      this.#renderStyles(style.id);
      this.host.toast(sameLayer ? `Imported “${style.name}”.` : `Imported “${style.name}”. It was made for ${style.source.title || style.source.url}; applying it here works when this layer has the same fields.`);
      if (!sameLayer && globalThis.confirm(`Apply “${style.name}” to ${this.host.mapController.getLayer(this.uid)?.title || "this layer"}?`)) await this.#applySaved(style.id);
    } catch (error) { this.host.error(error.message); }
  }

  async #make(kind) {
    const result = this.#el("[data-lab-result]");
    try {
      const style = await this.#currentStyle(this.#el("[data-lab-name]").value.trim());
      if (kind === "map") {
        const link = await this.host.layerStyles.createLink(style);
        result.innerHTML = `<label class="field"><span>Interactive map link</span><input readonly value="${escapeHtml(link.url)}" data-lab-link></label><p class="cartography-lab__inline"><button type="button" class="button--secondary" data-lab-copy>Copy link</button><a class="button--secondary" href="${escapeHtml(link.url)}" target="_blank" rel="noopener">Open in a new tab</a></p><p class="form-note">The link carries the layer, its style${style.spatialChart ? ", the 3D chart" : ""}${style.where ? " and filter" : ""}, and this view. Anyone can open it; no account is needed.</p>`;
        result.querySelector("[data-lab-copy]").addEventListener("click", async () => { await navigator.clipboard?.writeText(link.url); this.host.toast("Link copied."); });
      } else if (kind === "briefing") {
        const existing = this.host.getBriefing?.();
        const briefing = this.host.layerStyles.toBriefing(style, { briefing: existing?.slides?.length ? existing : { title: style.name } });
        await this.host.openBriefing(briefing);
        result.innerHTML = `<p class="form-note">Added ${style.spatialChart ? 3 : 2} slides${existing?.slides?.length ? " to the current briefing" : ""}: a title, the map${style.spatialChart ? " and the 3D view" : ""}. Keep this style applied when presenting; slides switch the 3D chart on and off but use the layer’s colours.</p>`;
      } else if (kind === "tour") {
        await this.#makeTour(style);
        result.innerHTML = "";
      }
    } catch (error) { this.host.error(error.message); }
  }

  async #makeTour(style) {
    const count = Math.min(25, Math.max(2, Number(this.#el("[data-lab-tour-count]").value) || 5));
    const rank = layerStyleRankField(style);
    const layer = this.host.mapController.getLayer(this.uid);
    const label = layer.displayField || this.fields.find((field) => /name|title|label/i.test(field.name))?.name;
    const outFields = [...new Set([layer.objectIdField, label, rank].filter(Boolean))];
    const { features = [] } = await this.host.mapController.queryFeatures(this.uid, { where: layer.where || "1=1", outFields, returnGeometry: true, num: count, ...(rank ? { orderByFields: [`${rank} DESC`] } : {}) });
    const alias = this.fields.find((field) => field.name === rank)?.alias || rank;
    const places = features.map((feature, index) => {
      const point = this.host.mapController.geographicCoordinates(feature.geometry);
      const value = rank ? feature.attributes?.[rank] : null;
      return point && {
        title: String(feature.attributes?.[label] ?? `${layer.title || "Feature"} ${index + 1}`),
        body: value != null ? `${alias}: ${Number.isFinite(Number(value)) ? Number(value).toLocaleString() : value}` : "",
        latitude: point.latitude,
        longitude: point.longitude,
        zoom: 11,
        ...(style.spatialChart ? { tilt: style.camera?.tilt ?? 60 } : {}),
      };
    }).filter(Boolean);
    if (!places.length) throw new Error("No features with locations were found for the tour.");
    this.host.createTour(places, { title: rank ? `Top ${places.length} by ${alias}` : style.name });
  }
}
