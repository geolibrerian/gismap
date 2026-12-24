// Tools › Infographics: the Flow Map editor.
//
// GISMap owns the editor, queries, selection, the accessible table and export;
// the pure engine (flow-map.js) turns rows into a model and flow-map-svg.js
// turns the model into one SVG string used for preview and export alike.

import { COUNTRY_POINTS_ID, COUNTRY_POINTS_REVISION, countryPointLookup } from "./country-points.js";
import { BEVERAGE_FIXTURE_ID } from "./flow-fixtures.js";
import { TABLE_FILE_ACCEPT, addUserTable, demoTables, isTableSource, readTableFile, readTableUrl, tableById, userTables } from "./flow-datasets.js";
import { EXCLUSION_REASONS, FLOW_MAP_MAX_LINKS, LOCAL_ROW_LIMIT, MAX_ANNOTATIONS, buildFlowMapModel, endpointExtent, normalizeFlowRecipe, suggestFlowBindings } from "./flow-map.js";
import { categoryColors, escapeXml as escape, flowDetail, flowLabel, formatValue, renderFlowMapSvg, scopeLabel, themeTokens } from "./flow-map-svg.js";
import { drawingCsv, drawnFlowTable, startFlowDrawing } from "./flow-draw.js?v=0.87.0-draw";
import { GRID_COLUMNS, checkGridRows, parsePastedRows, typedFlowTable } from "./flow-table-grid.js?v=0.86.0-owndata";
import { placeKeyFields, placeLayerUid, placeLayers, placeLookupId, readPlaceLookup } from "./flow-places.js?v=0.86.0-owndata";
import { FLOW_OVERLAY_ID, buildFlowArcsItem, flowArcsModel } from "./flow-map-3d.js?v=0.85.4-flow-pan";
import { BOUNDARY_CREDIT, flowMapGeo, loadGeoModules } from "./infographics-geo.js?v=0.102.2-umd-loader";
import { loadD3 } from "./d3-loader.js?v=0.102.2-umd-loader";
import { VIEW_LABELS } from "./flow-views.js";
import { flowReportFileStem, flowReportPdf } from "./flow-map-pdf.js";
import { dataUrlBytes, loadBrandLogo, printPalette } from "../pdf-document.js?v=0.83.0-infographics";

const PAGE_SIZE = 12;
const fieldLabel = (field) => field.alias && field.alias !== field.name ? `${field.alias} (${field.name})` : field.name;
const slug = (value) => String(value || "flow-map").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "flow-map";

/** Convert a Web Mercator extent to WGS84, so either engine's view can scope flows. */
export function extentToWgs84(extent) {
  if (!extent) return null;
  const wkid = extent.spatialReference?.latestWkid || extent.spatialReference?.wkid;
  if (!wkid || wkid === 4326) return { xmin: extent.xmin, ymin: extent.ymin, xmax: extent.xmax, ymax: extent.ymax };
  if (wkid !== 3857 && wkid !== 102100) return null;
  const R = 6378137;
  const lon = (x) => (x / R) * (180 / Math.PI);
  const lat = (y) => (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI);
  const width = extent.xmax - extent.xmin;
  if (width >= 2 * Math.PI * R) return { xmin: -180, ymin: lat(extent.ymin), xmax: 180, ymax: lat(extent.ymax) };
  const wrap = (value) => ((value + 540) % 360) - 180;
  return { xmin: wrap(lon(extent.xmin)), ymin: lat(extent.ymin), xmax: wrap(lon(extent.xmax)), ymax: lat(extent.ymax) };
}

/**
 * Open the editor in the app dialog.
 * host: { openDialog, dialog, mapController, toast, error, activeLayerId }
 */
export async function openInfographicsEditor(host, { layerUid = null, restore = null, source = null } = {}) {
  const { mapController } = host;
  const layers = (mapController?.getLayers?.() || []).filter((layer) => layer.queryable);
  // Reopening from the map card returns to the same data and design, when that data is still here.
  const restorable = restore && (isTableSource(restore.source) ? Boolean(tableById(restore.source)) : layers.some((layer) => layer.uid === restore.source)) ? restore : null;
  // A table handed over by another tool (drawn on the map, or a CSV link) opens directly.
  const handed = source && isTableSource(source) && tableById(source) ? source : null;
  const initialSource = restorable?.source || handed || (layerUid && layers.some((layer) => layer.uid === layerUid) ? layerUid : BEVERAGE_FIXTURE_ID);
  const state = {
    source: initialSource,
    fields: [],
    rows: [],
    coverage: { complete: true, label: "Complete" },
    extent: null,
    recipe: normalizeFlowRecipe(restorable?.recipe || tableById(BEVERAGE_FIXTURE_ID).recipe),
    restoreRecipe: restorable?.recipe || null,
    model: null,
    selectedKey: null,
    page: 1,
    request: 0,
    geoModules: null,
    geoError: null,
    playing: false,
    signatures: {},
    loading: false,
  };

  host.openDialog({
    eyebrow: "Infographics",
    title: "Flow Map",
    content: shellMarkup(mapController, state.source),
    actions: [
      { label: mapOverlay ? "Update map" : "Show on map", handler: () => void showOnMap() },
      { label: "Play", handler: () => play() },
      { label: "Copy recipe", handler: () => copyRecipe() },
      { label: "Export SVG", handler: () => exportSvg() },
      { label: "Export PDF report", handler: () => exportPdf() },
      { label: "Export PNG", primary: true, handler: () => exportPng() },
    ],
  });
  const root = host.dialog.querySelector("[data-infographic]");
  const $ = (selector) => root.querySelector(selector);
  const session = host.dialogSession;
  enterFullWindow(host);
  const alive = () => host.dialog.open && root.isConnected && (session === undefined || host.dialogSession === session);

  // ---- geography (lazy)
  $("[data-ig-status]").textContent = "Loading map projection and boundaries…";
  // D3 draws every view; the boundaries are only needed for the map.
  loadD3().then((d3) => { state.d3 = d3; if (alive() && state.model) render(); }).catch((error) => { state.d3Error = error; if (alive() && state.model) render(); });
  loadGeoModules().then((modules) => { state.geoModules = modules; if (alive() && state.model) render(); }).catch((error) => { state.geoError = error; if (alive() && state.model) render(); });
  host.dialog.addEventListener("close", () => stopParticles(), { once: true });

  // ---- data
  async function loadSource() {
    const request = ++state.request;
    state.selectedKey = null;
    state.page = 1;
    if (isTableSource(state.source)) {
      const table = tableById(state.source);
      if (!table) { setStatus("This table is no longer available. Add it again.", true); return; }
      state.fields = table.fields.slice();
      const source = { layerId: table.id, name: table.name, credit: table.credit };
      if (state.restoreRecipe) {
        state.recipe = normalizeFlowRecipe(state.restoreRecipe);
        state.restoreRecipe = null;
      } else if (table.recipe) {
        state.recipe = normalizeFlowRecipe({ ...table.recipe, id: state.recipe.id, source, query: { ...table.recipe.query, scope: { type: "all" } } });
      } else {
        // An added table: suggested bindings for the author to confirm, and no unit until they type one.
        const suggested = suggestFlowBindings(table.fields);
        state.recipe = normalizeFlowRecipe({
          id: state.recipe.id, title: `${table.name} flows`, subtitle: "", source,
          query: { scope: { type: "all" } },
          bindings: { ...suggested, lookup: { id: COUNTRY_POINTS_ID, revision: COUNTRY_POINTS_REVISION } },
          design: { ...state.recipe.design, hiddenCategories: [] },
        });
      }
      renderInspector();
      await queryRows();
      return;
    }
    const layer = mapController.getLayer(state.source);
    state.loading = true;
    setStatus(`Reading ${layer?.title || "layer"}…`);
    try {
      const loaded = await mapController.loadLayer(state.source, { allowTruncated: false });
      if (request !== state.request || !alive()) return;
      const fields = loaded.fields || layer?.fields || [];
      const sameLayer = state.recipe.source.layerId === state.source;
      if (!sameLayer) {
        const suggested = suggestFlowBindings(fields);
        state.recipe = normalizeFlowRecipe({
          id: state.recipe.id,
          title: `${loaded.title || "Layer"} flows`,
          subtitle: "",
          source: { layerId: state.source, name: loaded.title || layer?.title || "Layer" },
          query: { scope: { type: "filtered" } },
          bindings: { ...suggested, lookup: { id: COUNTRY_POINTS_ID, revision: COUNTRY_POINTS_REVISION } },
          design: { ...state.recipe.design, hiddenCategories: [] },
        });
      }
      state.fields = fields;
      renderInspector();
      await queryRows(loaded);
    } catch (error) {
      if (request !== state.request || !alive()) return;
      state.rows = [];
      setStatus(error.message || "The layer could not be read.", true);
    } finally {
      if (request === state.request) state.loading = false;
    }
  }

  /** Query the bound fields for the chosen scope. Stale replies are ignored. */
  async function queryRows(loaded = mapController.getLayer(state.source)) {
    if (isTableSource(state.source)) {
      // A table is already in memory: scope is all rows, or the map-extent rule on endpoints.
      const table = tableById(state.source);
      const scope = state.recipe.query.scope.type;
      state.rows = table?.rows || [];
      state.extent = scope === "extent" ? extentToWgs84(mapController?.getViewExtent?.()) : null;
      state.coverage = table?.truncated ? { complete: false, label: `Partial (first ${LOCAL_ROW_LIMIT.toLocaleString("en")} of ${table.totalRows.toLocaleString("en")} rows)` } : { complete: true, label: "Complete" };
      if (scope === "extent" && !state.extent) state.coverage = { complete: false, label: "Extent unavailable" };
      render();
      return;
    }
    const request = ++state.request;
    const { bindings, query } = state.recipe;
    const outFields = [...new Set([bindings.origin.idField, bindings.destination.idField, bindings.origin.lonField, bindings.origin.latField, bindings.destination.lonField, bindings.destination.latField, bindings.weight.field, bindings.categoryField, bindings.periodField].filter(Boolean))];
    if (!outFields.length) { state.rows = []; render(); return; }
    setStatus("Querying…");
    const scope = query.scope.type;
    const params = { where: scope === "all" ? "1=1" : undefined, outFields, returnGeometry: false };
    try {
      const response = await mapController.queryFeatures(loaded.uid, params, { layerDefaults: scope !== "all" });
      if (request !== state.request || !alive()) return;
      const features = response.features || [];
      state.rows = features.slice(0, LOCAL_ROW_LIMIT + 1).map((feature) => feature.attributes || {});
      state.extent = scope === "extent" ? extentToWgs84(mapController.getViewExtent?.()) : null;
      const partial = response.exceededTransferLimit === true;
      state.coverage = partial ? { complete: false, label: "Partial" } : { complete: true, label: "Complete" };
      if (scope === "extent" && !state.extent) state.coverage = { complete: false, label: "Extent unavailable" };
      render();
    } catch (error) {
      if (request !== state.request || !alive()) return;
      setStatus(error.message || "The query failed.", true);
    }
  }

  // ---- inspector
  function renderInspector() {
    state.placeOptions = placeLayers(mapController).map((layer) => ({ uid: layer.uid, title: layer.title || layer.uid, fields: placeKeyFields(layer.fields || []) }));
    $("[data-ig-data]").innerHTML = dataMarkup(state);
    $("[data-ig-design]").innerHTML = designMarkup(state.recipe);
    state.signatures = {};
    syncModeVisibility();
    syncPlacesNote();
  }

  function syncModeVisibility() {
    const mode = state.recipe.bindings.mode;
    root.querySelectorAll("[data-ig-for-mode]").forEach((element) => { element.hidden = element.dataset.igForMode !== mode; });
  }

  function readInspector() {
    const value = (name) => root.querySelector(`[data-ig="${name}"]`)?.value ?? "";
    const previous = state.recipe;
    const mode = root.querySelector('[name="ig-mode"]:checked')?.value || previous.bindings.mode;
    const periodChoice = value("period-choice");
    const hidden = [...root.querySelectorAll("[data-ig-category]")].filter((box) => !box.checked).map((box) => box.value);
    const annotations = [...root.querySelectorAll("[data-ig-note]")].map((row, index) => ({ id: `note-${index + 1}`, anchor: { type: "flow", key: row.querySelector("[data-ig-note-key]").value }, text: row.querySelector("[data-ig-note-text]").value.trim() }));
    state.recipe = normalizeFlowRecipe({
      ...previous,
      title: value("title"),
      subtitle: value("subtitle"),
      query: { ...previous.query, scope: { type: value("scope") || previous.query.scope.type }, period: periodChoice && periodChoice !== "__all" ? periodChoice : null, aggregatePeriods: periodChoice === "__all" },
      bindings: {
        mode,
        origin: { idField: value("origin-id") || null, lonField: value("origin-lon") || null, latField: value("origin-lat") || null },
        destination: { idField: value("destination-id") || null, lonField: value("destination-lon") || null, latField: value("destination-lat") || null },
        lookup: mode === "ids" ? lookupBinding(value("places"), value("places-key")) : null,
        weight: { field: value("weight") || null, unit: value("unit") },
        categoryField: value("category") || null,
        periodField: value("period") || null,
      },
      design: {
        ...previous.design,
        layout: value("layout"), theme: value("theme"), projection: value("projection"),
        topN: value("top-n") === "" ? previous.design.topN : Number(value("top-n")), hiddenCategories: hidden,
        sankeyLayout: value("sankey-layout") || previous.design.sankeyLayout,
        particles: root.querySelector('[data-ig="particles"]')?.checked ?? previous.design.particles,
        // A table of names has no map: move to a view that can draw it.
        view: mode === "names" && previous.design.view === "map" ? "sankey" : previous.design.view,
      },
      annotations: annotations.filter((note) => note.anchor.key && note.text),
    });
  }

  /** Update the data-dependent inspector parts only when their contents change, so focus survives. */
  function syncDynamicInspector(model) {
    const { resolved } = model;
    const periodSignature = JSON.stringify([resolved.periods, state.recipe.query.period, state.recipe.query.aggregatePeriods]);
    if (state.signatures.period !== periodSignature) {
      state.signatures.period = periodSignature;
      const container = $("[data-ig-period-choice]");
      container.hidden = resolved.periods.length < 2;
      container.innerHTML = resolved.periods.length < 2 ? "" : `<label class="field"><span>Period</span><select data-ig="period-choice"><option value="">Choose a period…</option>${resolved.periods.map((period) => `<option value="${escape(period)}"${String(state.recipe.query.period) === period ? " selected" : ""}>${escape(period)}</option>`).join("")}<option value="__all"${state.recipe.query.aggregatePeriods ? " selected" : ""}>All periods, summed</option></select><small>Summing is only valid when every period uses the same measure and unit.</small></label>`;
    }
    const categorySignature = JSON.stringify([resolved.categories.map((category) => category.name), state.recipe.design.hiddenCategories]);
    if (state.signatures.categories !== categorySignature) {
      state.signatures.categories = categorySignature;
      $("[data-ig-categories]").innerHTML = resolved.categories.length
        ? `<fieldset class="infographic-editor__toggles"><legend>Show categories</legend>${resolved.categories.map((category) => `<label><input type="checkbox" data-ig-category value="${escape(category.name)}"${state.recipe.design.hiddenCategories.includes(category.name) ? "" : " checked"}> ${escape(category.name)} <small>${escape(formatValue(category.weight, resolved.unit))}</small></label>`).join("")}</fieldset>`
        : "";
    }
    const flowOptions = resolved.flows.slice(0, 200);
    const noteSignature = JSON.stringify([flowOptions.map((flow) => flow.key), state.recipe.annotations]);
    if (state.signatures.notes !== noteSignature) {
      state.signatures.notes = noteSignature;
      const notes = state.recipe.annotations;
      $("[data-ig-annotations]").innerHTML = Array.from({ length: MAX_ANNOTATIONS }, (_, index) => {
        const note = notes[index];
        const options = flowOptions.map((flow) => `<option value="${escape(flow.key)}"${note?.anchor.key === flow.key ? " selected" : ""}>${escape(`${flowLabel(flow)}${flow.category ? ` · ${flow.category}` : ""}`)}</option>`).join("");
        const missing = note && !flowOptions.some((flow) => flow.key === note.anchor.key) ? `<option value="${escape(note.anchor.key)}" selected>${escape(note.anchor.key)} (not in this result)</option>` : "";
        return `<div class="infographic-editor__note" data-ig-note><label class="field"><span>Note ${index + 1} attaches to</span><select data-ig-note-key><option value="">No note</option>${missing}${options}</select></label><label class="field"><span>Text</span><input type="text" maxlength="240" data-ig-note-text value="${escape(note?.text || "")}" placeholder="What should readers notice?"></label><small data-ig-note-status></small></div>`;
      }).join("");
    }
    // Statuses change with the scope even when the inputs do not.
    root.querySelectorAll("[data-ig-note]").forEach((row, index) => {
      const note = model.annotations.find((item) => item.id === `note-${index + 1}`);
      const status = row.querySelector("[data-ig-note-status]");
      status.textContent = !note ? "" : note.status === "shown" ? "Shown on the map." : note.status === "hidden-by-design" ? "Its flow is hidden by Top N or a category toggle." : "Its flow is outside the current result, so the note is not drawn.";
    });
  }

  // ---- flows drawn on the map
  function drawOnMap() {
    const current = tableById(state.source);
    const continuing = current?.kind === "drawn" ? current : null;
    host.dialog.close();
    try {
      startFlowDrawing(host, {
        initial: continuing?.drawing || null,
        onDone: (drawing) => {
          const table = drawnFlowTable(drawing, { id: continuing?.id || `table:drawn:${Date.now()}` });
          addUserTable(table);
          void openInfographicsEditor(host, { source: table.id }).catch((error) => host.error(error.message));
        },
        onDownload: (drawing) => {
          download(new Blob([drawingCsv(drawing)], { type: "text/csv" }), `${slug(drawing.name)}.csv`);
          host.toast("Flows saved as CSV.");
        },
      });
      host.toast(continuing ? `Drawing more flows for ${continuing.name}.` : "Click the map where a flow starts.");
    } catch (error) {
      host.error(error.message);
    }
  }

  // ---- a table typed or pasted into the editor
  root.addEventListener("paste", (event) => {
    const cellInput = event.target.closest?.("[data-ig-grid-body] input");
    if (!cellInput) return;
    const text = event.clipboardData?.getData("text/plain") || "";
    // A single value pastes normally; rows or columns from a spreadsheet fill the grid from this cell.
    if (!/[\t\n,;]/.test(text.trim())) return;
    event.preventDefault();
    const rows = parsePastedRows(text);
    const startRow = [...cellInput.closest("tbody").children].indexOf(cellInput.closest("tr"));
    const startColumn = [...cellInput.closest("tr").children].indexOf(cellInput.closest("td"));
    rows.forEach((cells, offset) => {
      while ($("[data-ig-grid-body]").children.length <= startRow + offset) appendGridRow();
      const row = $("[data-ig-grid-body]").children[startRow + offset];
      cells.slice(0, GRID_COLUMNS.length - startColumn).forEach((value, index) => { const input = row.children[startColumn + index]?.querySelector("input"); if (input) input.value = value; });
    });
    gridStatus(`Pasted ${rows.length} row${rows.length === 1 ? "" : "s"}.`);
  });

  const gridRowMarkup = (cells = []) => `<tr>${GRID_COLUMNS.map((column, index) => `<td><input type="text" aria-label="${column.label}" value="${escape(cells[index] ?? "")}"${column.key === "weight" ? ' inputmode="decimal"' : ""} autocomplete="off"></td>`).join("")}<td><button type="button" class="infographic-editor__grid-remove" data-ig-grid-remove aria-label="Remove this row">×</button></td></tr>`;
  function appendGridRow(cells = []) { $("[data-ig-grid-body]").insertAdjacentHTML("beforeend", gridRowMarkup(cells)); }
  function gridStatus(message, isError = false) { const line = $("[data-ig-grid-status]"); line.textContent = message; line.classList.toggle("is-error", isError); }

  /** Open the grid: the current typed table to edit, or an empty one. */
  function toggleGrid() {
    const panel = $("[data-ig-grid-panel]");
    if (!panel.hidden) { panel.hidden = true; return; }
    const editing = tableById(state.source)?.kind === "typed" ? tableById(state.source) : null;
    const grid = editing?.grid || { name: "My flows", unit: "", rows: [] };
    panel.dataset.editing = editing ? editing.id : "";
    panel.innerHTML = `<div class="field-grid">
        <label class="field"><span>Table name</span><input type="text" data-ig-grid-name maxlength="80" value="${escape(grid.name)}"></label>
        <label class="field"><span>Unit of weight</span><input type="text" data-ig-grid-unit maxlength="40" value="${escape(grid.unit)}" placeholder="t, trips, people"></label>
      </div>
      <div class="infographic-editor__table-scroll"><table class="infographic-editor__grid-table"><thead><tr>${GRID_COLUMNS.map((column) => `<th scope="col">${column.label}${column.key === "category" ? " <small>optional</small>" : ""}</th>`).join("")}<th><span class="visually-hidden">Remove</span></th></tr></thead><tbody data-ig-grid-body></tbody></table></div>
      <div class="infographic-editor__grid-actions"><button type="button" data-ig-grid-add-row>Add row</button><span class="form-note">Paste rows from Excel or Google Sheets into any cell. Name places by country (Brazil or BRA), or by a field of a layer you choose under Places from.</span></div>
      <p class="form-note" data-ig-grid-status aria-live="polite"></p>
      <div class="infographic-editor__grid-actions"><button type="button" class="button--primary" data-ig-grid-use>${editing ? "Update table" : "Use this table"}</button><button type="button" data-ig-grid-cancel>Cancel</button></div>`;
    const rows = grid.rows.length ? grid.rows : [];
    rows.forEach((cells) => appendGridRow(cells));
    for (let i = rows.length; i < Math.max(5, rows.length + 1); i += 1) appendGridRow();
    panel.hidden = false;
    $("[data-ig-grid-body] input")?.focus();
  }

  async function useGridTable() {
    const panel = $("[data-ig-grid-panel]");
    const rows = [...$("[data-ig-grid-body]").children].map((row) => [...row.querySelectorAll("input")].map((input) => input.value));
    const { filled, problems } = checkGridRows(rows);
    if (!filled.length) { gridStatus("Add at least one row with a From and a To.", true); return; }
    if (problems.length) { gridStatus(problems.slice(0, 3).join(" "), true); return; }
    const editing = panel.dataset.editing || null;
    const table = typedFlowTable({ id: editing || `table:typed:${Date.now()}`, name: $("[data-ig-grid-name]").value, unit: $("[data-ig-grid-unit]").value, rows: filled });
    addUserTable(table);
    // Editing the table keeps the design; its unit and category follow the grid.
    if (editing && state.source === editing) {
      state.restoreRecipe = { ...state.recipe, bindings: { ...state.recipe.bindings, weight: { field: "weight", unit: table.recipe.bindings.weight.unit }, categoryField: table.recipe.bindings.categoryField } };
    }
    $("[data-ig-source]").innerHTML = sourceOptions(mapController, table.id);
    panel.hidden = true;
    $("[data-ig-add-status]").textContent = `${table.name}: ${table.rows.length} flow row${table.rows.length === 1 ? "" : "s"}.${table.recipe.bindings.weight.unit ? "" : " Enter the unit of weight to draw it."}`;
    state.source = table.id;
    await loadSource();
  }

  // ---- your own places: a layer on the map as the location lookup
  const countries = countryPointLookup();

  /** The recipe's lookup binding for the Places controls. */
  function lookupBinding(places, keyField) {
    if (!places || places === "countries") return { id: COUNTRY_POINTS_ID, revision: COUNTRY_POINTS_REVISION };
    return { id: placeLookupId(places), revision: null, keyField: keyField || null };
  }

  const placeKey = () => {
    const binding = state.recipe.bindings.lookup;
    const uid = placeLayerUid(binding?.id);
    return uid && binding.keyField ? `${uid}|${binding.keyField}` : null;
  };

  /** The lookup to resolve IDs with now: countries, a loaded layer lookup, or null while it loads. */
  function currentLookup() {
    const key = placeKey();
    if (!placeLayerUid(state.recipe.bindings.lookup?.id)) return countries;
    return key && state.places?.key === key ? state.places.lookup : null;
  }

  /** Start reading a places layer when needed. Returns a status line while it is not ready, else "". */
  function ensurePlaceLookup() {
    if (state.recipe.bindings.mode !== "ids") return "";
    const uid = placeLayerUid(state.recipe.bindings.lookup?.id);
    if (!uid) return "";
    const key = placeKey();
    if (!key) return "Choose the field that names each place.";
    if (state.places?.key === key) return state.places.error ? `Places could not be read: ${state.places.error}` : "";
    if (state.placesLoading !== key) {
      state.placesLoading = key;
      const keyField = state.recipe.bindings.lookup.keyField;
      readPlaceLookup(mapController, uid, keyField)
        .then((result) => { state.places = { key, ...result }; })
        .catch((error) => { state.places = { key, error: error.message || "the layer could not be read" }; })
        .finally(() => { if (state.placesLoading === key) state.placesLoading = null; if (alive()) { syncPlacesNote(); render(); } });
    }
    return `Reading places from ${mapController.getLayer(uid)?.title || "the layer"}…`;
  }

  /** The Match on field options follow the chosen places layer. */
  function syncPlaceKeyField() {
    const places = root.querySelector('[data-ig="places"]')?.value || "countries";
    const field = root.querySelector("[data-ig-places-key-field]");
    const select = root.querySelector('[data-ig="places-key"]');
    if (!field || !select) return;
    field.hidden = places === "countries";
    if (places === "countries") return;
    const fields = placeKeyFields(mapController.getLayer(places)?.fields || []);
    select.innerHTML = fields.map((item) => `<option value="${escape(item.name)}">${escape(item.alias && item.alias !== item.name ? `${item.alias} (${item.name})` : item.name)}</option>`).join("");
    syncPlacesNote();
  }

  function syncPlacesNote() {
    const note = root.querySelector("[data-ig-places-note]");
    if (!note) return;
    const uid = placeLayerUid(state.recipe.bindings.lookup?.id);
    if (!uid) { note.innerHTML = COUNTRIES_NOTE; return; }
    const loaded = state.places?.key === placeKey() && !state.places.error ? state.places : null;
    note.textContent = `Each ID is matched to a place in ${mapController.getLayer(uid)?.title || "the layer"} by ${state.recipe.bindings.lookup.keyField || "the chosen field"}; case, accents and punctuation are ignored. Lines and polygons use the centre of their extent.${loaded ? ` ${loaded.count.toLocaleString("en")} places read${loaded.skipped ? `, ${loaded.skipped} without a name or location skipped` : ""}${loaded.partial ? " (the layer returned only part of its features)" : ""}.` : ""}`;
  }

  // ---- render
  function setStatus(message, isError = false) {
    const status = $("[data-ig-status]");
    status.textContent = message;
    status.classList.toggle("is-error", isError);
  }

  function render() {
    if (!alive()) return;
    const placeStatus = ensurePlaceLookup();
    const model = buildFlowMapModel(state.rows, state.recipe, { lookup: currentLookup(), extent: state.extent, coverage: state.coverage });
    state.model = model;
    syncDynamicInspector(model);
    const { resolved, ranking } = model;
    const geo = state.geoModules ? flowMapGeo(state.geoModules, state.recipe.design.projection) : null;
    if (state.selectedKey && !ranking.displayed.some((flow) => flow.key === state.selectedKey)) state.selectedKey = null;
    stopParticles();
    const { svg } = renderFlowMapSvg(model, { geo, d3: state.d3, selectedKey: state.selectedKey, animate: true });
    $("[data-ig-canvas]").innerHTML = svg;
    syncViewSwitch(model);
    const view = state.recipe.design.view;
    const parts = [];
    if (state.d3Error) parts.push(`D3 could not load (${state.d3Error.message}).`);
    else if (view !== "map" && !state.d3) parts.push("Loading D3…");
    if (view === "map" && model.geographic) {
      if (state.geoError) parts.push(`Map boundaries could not load (${state.geoError.message}); flows are listed without the map.`);
      else if (!state.geoModules) parts.push("Loading map projection and boundaries…");
    }
    if (placeStatus) parts.push(placeStatus);
    else if (resolved.blocking) parts.push(resolved.blocking.message);
    else parts.push(`${scopeLabel(state.recipe.query.scope.type)} · ${state.coverage.label} · ${resolved.summary.inputRows.toLocaleString("en")} rows → ${ranking.resolvedCount} flow${ranking.resolvedCount === 1 ? "" : "s"}, ${ranking.displayedCount} shown${ranking.hiddenCategories.length ? ` (${ranking.hiddenCategories.join(", ")} hidden)` : ""}.`);
    if (resolved.summary.excludedRows) parts.push(`${resolved.summary.excludedRows} row${resolved.summary.excludedRows === 1 ? "" : "s"} excluded; see Diagnostics.`);
    setStatus(parts.join(" "), Boolean(resolved.blocking || state.geoError || state.d3Error));
    renderSelection();
    renderTable();
    renderDiagnostics();
    startParticles();
    syncMapButton();
  }

  /** The view buttons above the preview; the map is unavailable for a table of names. */
  function syncViewSwitch(model) {
    root.querySelectorAll("[data-ig-view]").forEach((button) => {
      const unavailable = button.dataset.igView === "map" && model.geographic === false;
      button.disabled = unavailable;
      button.title = unavailable ? "This table has names but no locations" : "";
      button.setAttribute("aria-pressed", String(state.recipe.design.view === button.dataset.igView));
    });
    root.querySelectorAll("[data-ig-for-view]").forEach((element) => { element.hidden = !element.dataset.igForView.split(" ").includes(state.recipe.design.view); });
  }

  // ---- particles: dots travelling along the map's ribbons (preview only)
  function stopParticles() {
    state.particleTimer?.stop();
    state.particleTimer = null;
  }

  function startParticles() {
    const { design } = state.recipe;
    if (!state.d3 || design.view !== "map" || !design.particles || !state.model?.geographic || !state.model.ranking.displayed.length) return;
    if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setStatus(`${$("[data-ig-status]").textContent} Particles are off because reduced motion is on.`); return; }
    const svg = $("[data-ig-canvas] svg");
    const flowsGroup = svg?.querySelector(".flow-map__flows");
    if (!flowsGroup) return;
    const NS = "http://www.w3.org/2000/svg";
    const weights = new Map(state.model.ranking.displayed.map((flow) => [flow.key, flow.weight]));
    const max = Math.max(...weights.values(), 1);
    const layer = document.createElementNS(NS, "g");
    layer.setAttribute("class", "flow-particles");
    layer.setAttribute("pointer-events", "none");
    flowsGroup.after(layer);
    const tracks = [...flowsGroup.querySelectorAll(".flow")].map((group) => {
      const paths = [...group.querySelectorAll("path:not(.flow__head)")];
      const lengths = paths.map((path) => path.getTotalLength());
      const total = lengths.reduce((sum, length) => sum + length, 0);
      const share = (weights.get(group.dataset.flowKey) || 0) / max;
      // Bigger flows carry more, larger dots; every flow moves at the same speed.
      const count = 1 + Math.round(share * 6);
      const holder = document.createElementNS(NS, "g");
      holder.setAttribute("class", "flow");
      holder.dataset.flowKey = group.dataset.flowKey;
      if (group.classList.contains("is-selected")) holder.classList.add("is-selected");
      const dots = Array.from({ length: count }, () => {
        const dot = document.createElementNS(NS, "circle");
        dot.setAttribute("r", String(1.4 + share * 2.6));
        dot.setAttribute("fill", "#fffdf8");
        dot.setAttribute("fill-opacity", "0.92");
        holder.append(dot);
        return dot;
      });
      layer.append(holder);
      return { paths, lengths, total, dots };
    }).filter((track) => track.total > 0);
    const speed = 0.07; // viewBox units per millisecond
    state.particleTimer = state.d3.timer((elapsed) => {
      for (const track of tracks) {
        track.dots.forEach((dot, index) => {
          let distance = ((elapsed * speed) / track.total + index / track.dots.length) % 1 * track.total;
          let segment = 0;
          while (segment < track.lengths.length - 1 && distance > track.lengths[segment]) { distance -= track.lengths[segment]; segment += 1; }
          const point = track.paths[segment].getPointAtLength(distance);
          dot.setAttribute("cx", point.x.toFixed(1));
          dot.setAttribute("cy", point.y.toFixed(1));
        });
      }
    });
  }

  function selectedFlow() {
    return state.model?.ranking.displayed.find((flow) => flow.key === state.selectedKey) || null;
  }

  function renderSelection() {
    const flow = selectedFlow();
    $("[data-ig-detail]").textContent = flow ? flowDetail(flow, state.model.resolved.unit) : "Select a ribbon or a row to see its details.";
    $("[data-ig-clear]").disabled = !flow;
    $("[data-ig-zoom]").disabled = !flow || !mapController?.setView || state.model?.geographic === false;
    const svg = $("[data-ig-canvas] svg");
    if (!svg) return;
    svg.classList.toggle("has-selection", Boolean(flow));
    svg.querySelectorAll("[data-flow-key]").forEach((mark) => mark.classList.toggle("is-selected", mark.dataset.flowKey === state.selectedKey));
  }

  function select(key) {
    if (mapOverlay?.recipeId === state.recipe.id) highlightOnMap(key);
    const changed = state.selectedKey !== key;
    state.selectedKey = key;
    // Re-render so the selected ribbon draws on top and its endpoints are labelled.
    if (changed) render(); else renderSelection();
  }

  function renderTable() {
    const { ranking, resolved } = state.model;
    const rows = ranking.eligible;
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    state.page = Math.min(state.page, pages);
    const start = (state.page - 1) * PAGE_SIZE;
    const displayedKeys = new Set(ranking.displayed.map((flow) => flow.key));
    $("[data-ig-table]").innerHTML = rows.length ? `<div class="infographic-editor__table-scroll"><table><caption class="visually-hidden">All resolved flows, largest first</caption><thead><tr><th scope="col">#</th><th scope="col">Flow</th><th scope="col">Category</th><th scope="col" class="is-number">Weight (${escape(resolved.unit)})</th><th scope="col" class="is-number">Rows</th></tr></thead><tbody>${rows.slice(start, start + PAGE_SIZE).map((flow, index) => `<tr class="${flow.key === state.selectedKey ? "is-selected" : ""}${displayedKeys.has(flow.key) ? "" : " is-muted"}"><td>${start + index + 1}</td><td>${displayedKeys.has(flow.key) ? `<button type="button" class="link-button" data-ig-select="${escape(flow.key)}" aria-pressed="${flow.key === state.selectedKey}">${escape(flowLabel(flow))}</button>` : `${escape(flowLabel(flow))} <small>(not drawn)</small>`}</td><td>${escape(flow.category || "—")}</td><td class="is-number">${escape(formatValue(flow.weight))}</td><td class="is-number">${flow.rowCount}</td></tr>`).join("")}</tbody></table></div><div class="infographic-editor__pager"><button type="button" data-ig-page="-1"${state.page <= 1 ? " disabled" : ""}>Previous</button><span>Page ${state.page} of ${pages}</span><button type="button" data-ig-page="1"${state.page >= pages ? " disabled" : ""}>Next</button></div>` : `<p class="form-note">No resolved flows.</p>`;
  }

  function renderDiagnostics() {
    const { resolved } = state.model;
    const rows = resolved.diagnostics;
    $("[data-ig-diagnostics-count]").textContent = rows.length ? `${rows.length}` : "none";
    const summary = resolved.summary;
    const excluded = summary.excludedRows ? `<p class="form-note">${summary.excludedRows} excluded row${summary.excludedRows === 1 ? "" : "s"}${summary.excludedWeight > 0 ? ` carrying ${summary.excludedWeightComplete ? "" : "at least "}${escape(formatValue(summary.excludedWeight, resolved.unit))}` : ""}; ${summary.zeroRows} zero-weight row${summary.zeroRows === 1 ? "" : "s"} (valid, but nothing to draw).</p>` : "";
    $("[data-ig-diagnostics]").innerHTML = rows.length ? `${excluded}<div class="infographic-editor__table-scroll"><table><thead><tr><th scope="col">Row</th><th scope="col">Reason</th><th scope="col">Origin</th><th scope="col">Destination</th><th scope="col" class="is-number">Weight</th></tr></thead><tbody>${rows.slice(0, 200).map((row) => `<tr><td>${row.index + 1}</td><td>${escape(EXCLUSION_REASONS[row.reason] || row.reason)}</td><td>${escape(row.origin || "—")}</td><td>${escape(row.destination || "—")}</td><td class="is-number">${row.weight === null ? escape(row.rawWeight === null ? "missing" : `“${row.rawWeight}”`) : escape(formatValue(row.weight))}</td></tr>`).join("")}</tbody></table></div>${rows.length > 200 ? `<p class="form-note">First 200 of ${rows.length} rows.</p>` : ""}` : `<p class="form-note">Every row resolved.</p>`;
  }

  // ---- actions
  function standaloneSvg() {
    const geo = state.geoModules ? flowMapGeo(state.geoModules, state.recipe.design.projection) : null;
    const { svg, width, height } = renderFlowMapSvg(state.model, { geo, d3: state.d3, selectedKey: null });
    return { svg: `<?xml version="1.0" encoding="UTF-8"?>\n${svg}`, width, height };
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportSvg() {
    if (!state.model) return;
    download(new Blob([standaloneSvg().svg], { type: "image/svg+xml" }), `${slug(state.recipe.title)}.svg`);
    host.toast("SVG exported.");
  }

  /** The standalone SVG drawn onto a canvas: one raster path for PNG and the PDF's graphic page. */
  async function rasterize(scale = 2) {
    const { svg, width, height } = standaloneSvg();
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try {
      const image = new Image();
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error("The graphic could not be rasterized.")); image.src = url; });
      const canvas = document.createElement("canvas");
      canvas.width = width * scale;
      canvas.height = height * scale;
      const context = canvas.getContext("2d");
      context.scale(scale, scale);
      context.drawImage(image, 0, 0, width, height);
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function exportPng() {
    if (!state.model) return;
    try {
      const canvas = await rasterize(2);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("The PNG could not be created.");
      download(blob, `${slug(state.recipe.title)}.png`);
      host.toast("PNG exported.");
    } catch (error) {
      host.error(error.message);
    }
  }

  /** Flow report: the graphic, every resolved flow, the excluded rows, provenance and method. */
  async function exportPdf() {
    if (!state.model) return;
    setStatus("Building the flow report PDF…");
    try {
      const skin = document.documentElement.dataset.skin || null;
      const canvas = await rasterize(2).catch(() => null);
      const jpeg = canvas ? canvas.toDataURL("image/jpeg", 0.9) : null;
      const graphic = jpeg ? { bytes: dataUrlBytes(jpeg), width: canvas.width, height: canvas.height } : null;
      const logo = await loadBrandLogo(printPalette(skin)).catch(() => null);
      const blob = flowReportPdf(state.model, { graphic, logo, skin, boundaryCredit: state.geoModules ? BOUNDARY_CREDIT : null });
      download(blob, `${flowReportFileStem(state.recipe.title)}.pdf`);
      host.toast(graphic ? "Flow report PDF exported." : "Flow report PDF exported without the graphic, which could not be drawn.");
    } catch (error) {
      host.error(error.message || "The PDF could not be created.");
    } finally {
      render();
    }
  }

  async function copyRecipe() {
    const text = JSON.stringify(state.recipe, null, 2);
    try { await navigator.clipboard.writeText(text); host.toast("Recipe copied as JSON."); }
    catch { host.error("The clipboard is not available here."); }
  }

  function play() {
    const svg = $("[data-ig-canvas] svg");
    if (!svg) return;
    if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { host.toast("Reduced motion is on, so the complete map stays in place."); return; }
    svg.classList.remove("is-playing");
    void svg.getBoundingClientRect();
    svg.classList.add("is-playing");
    const count = state.model?.ranking.displayedCount || 0;
    clearTimeout(state.playTimer);
    state.playTimer = setTimeout(() => svg.classList.remove("is-playing"), count * 90 + 600);
  }

  function zoomToEndpoints() {
    const flow = selectedFlow();
    if (!flow) return;
    const extent = endpointExtent([flow.origin, flow.destination], 3);
    const east = extent.crossesAntimeridian ? extent.xmax + 360 : extent.xmax;
    Promise.resolve(mapController.setView({ bounds: [extent.xmin, extent.ymin, east, extent.ymax] }, { padding: 40 })).catch(() => host.error("The map could not zoom to these endpoints."));
  }

  // ---- events
  let pending = null;
  const schedule = (requery) => {
    clearTimeout(pending);
    pending = setTimeout(() => { readInspector(); if (requery) void queryRows(); else render(); }, requery ? 250 : 120);
  };
  root.addEventListener("input", (event) => {
    const target = event.target;
    if (target.matches("[data-ig-source]")) return;
    if (target.matches('[name="ig-mode"]')) { readInspector(); syncModeVisibility(); if (isTableSource(state.source)) render(); else void queryRows(); return; }
    if (target.dataset.ig === "places") {
      syncPlaceKeyField();
      // Your own places are usually local: frame them regionally (the Projection setting can change it back).
      const projection = root.querySelector('[data-ig="projection"]');
      if (target.value !== "countries" && projection) projection.value = "regional";
      readInspector();
      render();
      return;
    }
    if (target.dataset.ig === "places-key") { readInspector(); render(); return; }
    const queried = ["scope", "origin-id", "destination-id", "origin-lon", "origin-lat", "destination-lon", "destination-lat", "weight", "category", "period"].includes(target.dataset.ig);
    // Tables re-read only when the scope changes; layers re-query for new fields too.
    schedule(queried && (!isTableSource(state.source) || target.dataset.ig === "scope"));
  });
  root.addEventListener("change", (event) => {
    // Every other control reports through "input"; only the source switch is handled here.
    if (event.target.matches("[data-ig-source]")) { state.source = event.target.value; void loadSource(); return; }
    if (event.target.matches("[data-ig-file]")) { const [file] = event.target.files || []; event.target.value = ""; if (file) void addTable(() => readTableFile(file), file.name); }
  });
  root.addEventListener("click", (event) => {
    const selectButton = event.target.closest("[data-ig-select]");
    if (selectButton) { select(selectButton.dataset.igSelect); return; }
    const mark = event.target.closest("[data-ig-canvas] [data-flow-key]");
    if (mark) { select(mark.dataset.flowKey === state.selectedKey ? null : mark.dataset.flowKey); return; }
    const page = event.target.closest("[data-ig-page]");
    if (page) { state.page += Number(page.dataset.igPage); renderTable(); return; }
    const viewButton = event.target.closest("[data-ig-view]");
    if (viewButton && !viewButton.disabled) { state.recipe = normalizeFlowRecipe({ ...state.recipe, design: { ...state.recipe.design, view: viewButton.dataset.igView } }); render(); return; }
    if (event.target.closest("[data-ig-clear]")) { select(null); return; }
    if (event.target.closest("[data-ig-zoom]")) { zoomToEndpoints(); return; }
    if (event.target.closest("[data-ig-refresh]")) { void queryRows(); return; }
    if (event.target.closest("[data-ig-add-file]")) { $("[data-ig-file]").click(); return; }
    if (event.target.closest("[data-ig-add-grid]")) { toggleGrid(); return; }
    if (event.target.closest("[data-ig-add-draw]")) { drawOnMap(); return; }
    if (event.target.closest("[data-ig-grid-add-row]")) { appendGridRow(); $("[data-ig-grid-body] tr:last-child input")?.focus(); return; }
    const removeRow = event.target.closest("[data-ig-grid-remove]");
    if (removeRow) { removeRow.closest("tr").remove(); if (!$("[data-ig-grid-body] tr")) appendGridRow(); return; }
    if (event.target.closest("[data-ig-grid-use]")) { useGridTable(); return; }
    if (event.target.closest("[data-ig-grid-cancel]")) { $("[data-ig-grid-panel]").hidden = true; return; }
    if (event.target.closest("[data-ig-add-link]")) { const panel = $("[data-ig-link-panel]"); panel.hidden = !panel.hidden; if (!panel.hidden) $("[data-ig-link]").focus(); return; }
    if (event.target.closest("[data-ig-link-load]")) { loadLink(); }
  });

  function loadLink() {
    const value = $("[data-ig-link]").value.trim();
    if (!value) { $("[data-ig-link]").focus(); return; }
    void addTable(() => readTableUrl(value), "the link");
  }

  /** Read a table, add it to this session's list and switch to it. */
  async function addTable(read, label) {
    const status = $("[data-ig-add-status]");
    status.textContent = `Reading ${label}…`;
    status.classList.remove("is-error");
    try {
      const table = addUserTable(await read());
      if (!alive()) return;
      $("[data-ig-source]").innerHTML = sourceOptions(mapController, table.id);
      $("[data-ig-link-panel]").hidden = true;
      $("[data-ig-link]").value = "";
      status.textContent = `${table.name}: ${table.rows.length.toLocaleString("en")} rows, ${table.fields.length} columns${table.truncated ? ` (first ${table.rows.length.toLocaleString("en")} of ${table.totalRows.toLocaleString("en")})` : ""}. Check the suggested fields and enter the unit.`;
      state.source = table.id;
      await loadSource();
    } catch (error) {
      if (!alive()) return;
      status.textContent = error.message || "The table could not be read.";
      status.classList.add("is-error");
    }
  }
  root.addEventListener("keydown", (event) => {
    // The app dialog is a method="dialog" form: Enter in a text field would close the editor.
    if (event.key === "Enter" && event.target.matches("[data-ig-grid-body] input")) {
      // Enter in a cell moves down a row, adding one at the end, as in a spreadsheet.
      event.preventDefault();
      const cell = event.target.closest("td"), row = cell.closest("tr");
      const column = [...row.children].indexOf(cell);
      if (!row.nextElementSibling) appendGridRow();
      row.nextElementSibling.children[column]?.querySelector("input")?.focus();
      return;
    }
    if (event.key === "Enter" && event.target.matches("input:not([type=checkbox]):not([type=radio]):not([type=file])")) {
      event.preventDefault();
      if (event.target.matches("[data-ig-link]")) loadLink();
      return;
    }
    if (event.key === "Escape" && state.selectedKey) { event.stopPropagation(); event.preventDefault(); select(null); }
  });

  // ---- hand-off to the live map: the same flows as 3D arcs (MapLibre + three.js)
  function mapButton() {
    return [...host.dialog.querySelectorAll("#dialog-actions button")].find((button) => /^(Show on map|Update map)$/.test(button.textContent));
  }

  function mapUnavailable() {
    if (!mapController?.getCapabilities?.().includes("three-3d")) return "3D flows on the map need the MapLibre engine (Map › Map engine).";
    if (state.model?.geographic === false) return "This table has names but no locations, so it can't go on the map.";
    if (!state.model?.ranking.displayed.length) return "There are no flows to put on the map.";
    return "";
  }

  function syncMapButton() {
    const button = mapButton();
    if (!button) return;
    const reason = mapUnavailable();
    button.disabled = Boolean(reason);
    button.title = reason || "Draw these flows as 3D arcs on the map";
  }

  async function showOnMap() {
    const reason = mapUnavailable();
    if (reason) { host.error(reason); return; }
    const model = state.model;
    const theme = model.recipe.design.theme;
    const colors = categoryColors(model.resolved.categories, theme);
    const fallback = themeTokens(theme).palette[0];
    const colorOf = (flow) => colors.get(flow.category) || fallback;
    const arcs = flowArcsModel(model.ranking.displayed, { colorOf });
    const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    try {
      const item = await mapController.setThreeOverlay(FLOW_OVERLAY_ID, (THREE) => buildFlowArcsItem(THREE, arcs, { reducedMotion }));
      if (!item) throw new Error("The flows could not be drawn on the map.");
      lastSession = { source: state.source, recipe: structuredClone(state.recipe) };
      mapOverlay = {
        item, recipeId: state.recipe.id, title: state.recipe.title || "Flows", unit: model.resolved.unit,
        categories: model.resolved.categories.filter((category) => !state.recipe.design.hiddenCategories.includes(category.name)).map((category) => ({ name: category.name, color: colors.get(category.name) })),
        flows: model.ranking.displayed.slice(0, 6).map((flow) => ({ key: flow.key, label: flowLabel(flow), value: formatValue(flow.weight, model.resolved.unit), color: colorOf(flow) })),
        count: model.ranking.displayedCount, selectedKey: state.selectedKey,
      };
      item.setSelected(state.selectedKey);
      host.dialog.close();
      renderMapCard(host);
      // Fit the arcs, tilted so their height reads; the bounds already take the short way across the Pacific.
      const [west, south, east, north] = arcs.bounds;
      // Leave room for the card on the left when the map is wide enough to have it beside the arcs.
      const card = document.querySelector("[data-flow-map-card]")?.getBoundingClientRect();
      const mapBox = document.querySelector(".map-workspace")?.getBoundingClientRect();
      const beside = card && mapBox && mapBox.width > 720;
      const padding = beside ? { top: 70, right: 70, bottom: 70, left: Math.round(card.right - mapBox.left + 30) } : 70;
      await Promise.resolve(mapController.setView({ bounds: [west, south, east, north], tilt: 50 }, { padding })).catch(() => {});
    } catch (error) {
      host.error(error.message || "The flows could not be drawn on the map.");
    }
  }

  function highlightOnMap(key) {
    mapOverlay.selectedKey = key;
    mapOverlay.item.setSelected(key);
    mapController.requestEffectFrame?.();
  }

  await loadSource();
  return { state, render };
}

// ---------------------------------------------------------------- markup

/** The data choices: your added tables, map layers, then the demos. */
function sourceOptions(mapController, selected) {
  const option = (value, label) => `<option value="${escape(value)}"${value === selected ? " selected" : ""}>${escape(label)}</option>`;
  const group = (label, items) => (items.length ? `<optgroup label="${escape(label)}">${items.join("")}</optgroup>` : "");
  const layers = (mapController?.getLayers?.() || []).filter((layer) => layer.queryable);
  return [
    group("Your tables (this device)", userTables().map((table) => option(table.id, table.name))),
    group("Map layers", layers.map((layer) => option(layer.uid, layer.title || layer.uid))),
    group("Demo data", demoTables().map((table) => option(table.id, table.name))),
  ].join("");
}

function shellMarkup(mapController, source) {
  return `<div class="infographic-editor" data-infographic>
    <aside class="infographic-editor__inspector" aria-label="Infographic settings">
      <label class="field"><span>Data</span><select data-ig-source>${sourceOptions(mapController, source)}</select></label>
      <div class="infographic-editor__add">
        <button type="button" data-ig-add-file>Add a file…</button>
        <button type="button" data-ig-add-link aria-controls="ig-link-panel">From a link…</button>
        <button type="button" data-ig-add-grid aria-controls="ig-grid-panel">Type or paste…</button>
        <button type="button" data-ig-add-draw>Draw on map…</button>
        <input type="file" data-ig-file accept="${TABLE_FILE_ACCEPT}" hidden>
      </div>
      <div class="infographic-editor__link" id="ig-link-panel" data-ig-link-panel hidden>
        <label class="field"><span>CSV or JSON link, or a public Google Sheet</span><input type="url" data-ig-link placeholder="https://…" autocomplete="off"></label>
        <button type="button" data-ig-link-load>Load table</button>
      </div>
      <div class="infographic-editor__grid" id="ig-grid-panel" data-ig-grid-panel hidden></div>
      <p class="form-note" data-ig-add-status aria-live="polite">Add a CSV, Excel, OpenDocument, JSON or GeoJSON table of flows: one row per origin–destination pair, with country codes or coordinates for each end. Files are read on this device and are not uploaded or saved with the project.</p>
      <label class="field"><span>Template</span><select data-ig-template><option value="flow-map" selected>Flow Map</option><option disabled>Ranked Geography (coming next)</option></select></label>
      <details open><summary>Data</summary><div data-ig-data></div><div data-ig-period-choice hidden></div></details>
      <details open><summary>Design</summary><div data-ig-design></div><div data-ig-categories></div></details>
      <details><summary>Annotations</summary><p class="form-note">Up to three notes, each attached to one flow by its key, so a changed rank cannot move a note.</p><div data-ig-annotations></div></details>
    </aside>
    <section class="infographic-editor__preview" aria-label="Preview">
      <div class="infographic-editor__views" role="group" aria-label="View">${Object.entries(VIEW_LABELS).map(([id, label]) => `<button type="button" data-ig-view="${id}" aria-pressed="false">${label}</button>`).join("")}</div>
      <p class="infographic-editor__status" data-ig-status role="status"></p>
      <div class="infographic-editor__canvas" data-ig-canvas></div>
      <div class="infographic-editor__selection"><p data-ig-detail aria-live="polite"></p><div><button type="button" data-ig-clear disabled>Clear selection</button><button type="button" data-ig-zoom disabled>Zoom map to endpoints</button></div></div>
      <details open><summary>Flows table</summary><div data-ig-table></div></details>
      <details><summary>Diagnostics (<span data-ig-diagnostics-count>none</span>)</summary><div data-ig-diagnostics></div></details>
    </section>
  </div>`;
}

function fieldOptions(fields, selected, { numeric = false, allowNone = false, noneLabel = "None" } = {}) {
  const list = fields.filter((field) => !["geometry", "esriFieldTypeGeometry"].includes(field.type) && (!numeric || ["integer", "double", "single", "small-integer", "long", "big-integer", "number", "esriFieldTypeInteger", "esriFieldTypeDouble", "esriFieldTypeSingle", "esriFieldTypeSmallInteger"].includes(field.type)));
  return `${allowNone ? `<option value="">${escape(noneLabel)}</option>` : `<option value="">Choose a field…</option>`}${list.map((field) => `<option value="${escape(field.name)}"${field.name === selected ? " selected" : ""}>${escape(fieldLabel(field))}</option>`).join("")}`;
}

function dataMarkup(state) {
  const { recipe, fields, source } = state;
  const { bindings, query } = recipe;
  const isTable = isTableSource(source);
  // Tables have no layer filters or selection; the map-extent rule still applies to their endpoints.
  const scopes = isTable ? [["all", "All rows"], ["extent", "Map extent"]] : [["all", "All records"], ["filtered", "Current filters"], ["extent", "Map extent"], ["selected", "Selected records"]];
  return `<div class="field-grid">
    <label class="field"><span>Scope</span><select data-ig="scope">${scopes.map(([id, label]) => `<option value="${id}"${query.scope.type === id ? " selected" : ""}${id === "selected" ? " disabled" : ""}>${label}${id === "selected" ? " (not yet)" : ""}</option>`).join("")}</select><small>Map extent keeps a flow when either endpoint is in view. <button type="button" class="link-button" data-ig-refresh>Refresh</button></small></label>
    <fieldset class="field infographic-editor__mode"><legend>Endpoints from</legend><label><input type="radio" name="ig-mode" value="ids"${bindings.mode === "ids" ? " checked" : ""}> Place IDs or names</label><label><input type="radio" name="ig-mode" value="coordinates"${bindings.mode === "coordinates" ? " checked" : ""}> Coordinates</label><label><input type="radio" name="ig-mode" value="names"${bindings.mode === "names" ? " checked" : ""}> Names only (no map)</label></fieldset>
  </div>
  <div class="field-grid">
    <label class="field"><span><span data-ig-for-mode="ids">Origin ID</span><span data-ig-for-mode="coordinates">Origin name (optional)</span><span data-ig-for-mode="names">From</span></span><select data-ig="origin-id">${fieldOptions(fields, bindings.origin.idField, { allowNone: bindings.mode === "coordinates" })}</select></label>
    <label class="field"><span><span data-ig-for-mode="ids">Destination ID</span><span data-ig-for-mode="coordinates">Destination name (optional)</span><span data-ig-for-mode="names">To</span></span><select data-ig="destination-id">${fieldOptions(fields, bindings.destination.idField, { allowNone: bindings.mode === "coordinates" })}</select></label>
  </div>
  ${placesMarkup(state)}
  <div class="field-grid" data-ig-for-mode="coordinates">
    <label class="field"><span>Origin longitude</span><select data-ig="origin-lon">${fieldOptions(fields, bindings.origin.lonField, { numeric: true })}</select></label>
    <label class="field"><span>Origin latitude</span><select data-ig="origin-lat">${fieldOptions(fields, bindings.origin.latField, { numeric: true })}</select></label>
    <label class="field"><span>Destination longitude</span><select data-ig="destination-lon">${fieldOptions(fields, bindings.destination.lonField, { numeric: true })}</select></label>
    <label class="field"><span>Destination latitude</span><select data-ig="destination-lat">${fieldOptions(fields, bindings.destination.latField, { numeric: true })}</select></label>
  </div>
  <p class="form-note" data-ig-for-mode="coordinates">Coordinates must be WGS84 longitude and latitude in degrees.</p>
  <div class="field-grid">
    <label class="field"><span>Weight</span><select data-ig="weight">${fieldOptions(fields, bindings.weight.field, { numeric: true })}</select></label>
    <label class="field"><span>Unit (required)</span><input type="text" data-ig="unit" maxlength="40" value="${escape(bindings.weight.unit)}" placeholder="t, trips, USD" required></label>
    <label class="field"><span>Category</span><select data-ig="category">${fieldOptions(fields, bindings.categoryField, { allowNone: true })}</select></label>
    <label class="field"><span>Period</span><select data-ig="period">${fieldOptions(fields, bindings.periodField, { allowNone: true })}</select></label>
  </div>
  <p class="form-note">Duplicate origin–destination rows are summed within a category; reverse pairs stay separate. Suggested fields are a starting point: check each one.</p>`;
}

function designMarkup(recipe) {
  const { design } = recipe;
  const option = (value, label, selected) => `<option value="${value}"${value === selected ? " selected" : ""}>${label}</option>`;
  return `<label class="field"><span>Headline</span><input type="text" data-ig="title" maxlength="160" value="${escape(recipe.title)}"></label>
  <label class="field"><span>Explanation</span><textarea data-ig="subtitle" rows="2" maxlength="400">${escape(recipe.subtitle)}</textarea></label>
  <div class="field-grid">
    <label class="field"><span>Layout</span><select data-ig="layout">${option("wide", "Wide (16:9)", design.layout)}${option("square", "Square", design.layout)}${option("portrait", "Portrait", design.layout)}</select></label>
    <label class="field"><span>Theme</span><select data-ig="theme">${option("editorial-light", "Editorial light", design.theme)}${option("editorial-dark", "Editorial dark", design.theme)}</select></label>
    <label class="field"><span>Projection</span><select data-ig="projection">${option("world", "World (Equal Earth)", design.projection)}${option("regional", "Regional (Mercator, fitted)", design.projection)}</select></label>
    <label class="field" data-ig-for-view="sankey"><span>Sankey arrangement</span><select data-ig="sankey-layout">${option("auto", "Automatic", design.sankeyLayout)}${option("bipartite", "Origins left, destinations right", design.sankeyLayout)}${option("network", "Stages (shared nodes)", design.sankeyLayout)}</select><small>Stages need data without cycles.</small></label>
    <label class="field infographic-editor__check" data-ig-for-view="map"><input type="checkbox" data-ig="particles"${design.particles ? " checked" : ""}> <span>Animate particles along the ribbons<small>Preview only; exports are still frames. Off when reduced motion is on.</small></span></label>
    <label class="field"><span>Top flows</span><input type="number" data-ig="top-n" min="1" max="${FLOW_MAP_MAX_LINKS}" value="${design.topN}"><small>At most ${FLOW_MAP_MAX_LINKS} ribbons.</small></label>
  </div>`;
}

// ---------------------------------------------------------------- the map card

// The flows on the live map (one overlay at a time) and the editor state to reopen with.
let mapOverlay = null;
let lastSession = null;

/** A small card over the map: legend, the largest flows (click to highlight), edit and remove. */
function renderMapCard(host) {
  const container = document.querySelector(".map-workspace");
  if (!container || !mapOverlay) return;
  document.querySelector("[data-flow-map-card]")?.remove();
  const card = document.createElement("section");
  card.className = "flow-map-card";
  card.dataset.flowMapCard = "";
  card.setAttribute("aria-label", "Flows on the map");
  const overlay = mapOverlay;
  card.innerHTML = `<header><span class="flow-map-card__eyebrow">Flows on the map · 3D</span><strong>${escape(overlay.title)}</strong><button type="button" class="flow-map-card__toggle" data-flow-card-toggle aria-expanded="true" aria-label="Hide the flow list">–</button></header>
    ${overlay.categories.length ? `<ul class="flow-map-card__legend">${overlay.categories.map((category) => `<li><i style="background:${escape(category.color)}"></i>${escape(category.name)}</li>`).join("")}</ul>` : ""}
    <p class="flow-map-card__note">${overlay.count} flow${overlay.count === 1 ? "" : "s"}. Tube width is proportional to weight in ${escape(overlay.unit)}; pulses run from origin to destination.</p>
    <ol class="flow-map-card__flows">${overlay.flows.map((flow) => `<li><button type="button" data-flow-card-key="${escape(flow.key)}" aria-pressed="${flow.key === overlay.selectedKey}"><i style="background:${escape(flow.color)}"></i><span>${escape(flow.label)}</span><b>${escape(flow.value)}</b></button></li>`).join("")}</ol>
    <div class="flow-map-card__actions"><button type="button" data-flow-card-edit>Edit graphic</button><button type="button" data-flow-card-remove>Remove from map</button></div>`;
  card.addEventListener("click", (event) => {
    const toggle = event.target.closest("[data-flow-card-toggle]");
    if (toggle) {
      const collapsed = card.classList.toggle("is-collapsed");
      toggle.setAttribute("aria-expanded", String(!collapsed));
      toggle.setAttribute("aria-label", collapsed ? "Show the flow list" : "Hide the flow list");
      toggle.textContent = collapsed ? "+" : "–";
      return;
    }
    const flowButton = event.target.closest("[data-flow-card-key]");
    if (flowButton) {
      const key = flowButton.dataset.flowCardKey === overlay.selectedKey ? null : flowButton.dataset.flowCardKey;
      overlay.selectedKey = key;
      overlay.item.setSelected(key);
      host.mapController.requestEffectFrame?.();
      card.querySelectorAll("[data-flow-card-key]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.flowCardKey === key)));
      return;
    }
    if (event.target.closest("[data-flow-card-edit]")) {
      void openInfographicsEditor(host, { restore: lastSession ? { ...lastSession, recipe: lastSession.recipe } : null }).catch((error) => host.error(error.message));
      return;
    }
    if (event.target.closest("[data-flow-card-remove]")) {
      host.mapController.clearThreeOverlay?.(FLOW_OVERLAY_ID);
      mapOverlay = null;
      card.remove();
      host.toast("Flows removed from the map.");
    }
  });
  container.append(card);
}

/**
 * Cover the map and side panels, leaving the top bar and icon rail, as the
 * print templates do. Phones keep the bottom sheet; a docked dialog stays docked.
 */
function enterFullWindow(host) {
  const dialog = host.dialog;
  if (host.mobileMedia?.matches || dialog.classList.contains("app-dialog--docked")) return;
  const shown = (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
  const place = () => {
    const header = [...document.querySelectorAll(".studio-header, .menu-bar")].find(shown);
    const rail = [...document.querySelectorAll(".workspace-rail")].find(shown);
    dialog.style.setProperty("--fullwindow-top", `${Math.round(header?.getBoundingClientRect().bottom || 0)}px`);
    dialog.style.setProperty("--fullwindow-left", `${Math.round(rail?.getBoundingClientRect().right || 0)}px`);
  };
  place();
  dialog.classList.add("app-dialog--fullwindow");
  globalThis.addEventListener("resize", place);
  dialog.addEventListener("close", () => {
    dialog.classList.remove("app-dialog--fullwindow");
    globalThis.removeEventListener("resize", place);
  }, { once: true });
}

const COUNTRIES_NOTE = "IDs resolve against <strong>Country points v1</strong>: ISO 3166-1 alpha-3 codes or English country names for about 165 countries, one approximate representative point each. Small territories are mostly missing; unmatched IDs are listed in Diagnostics. For your own places (stores, ports, stations, zones), choose a layer under <b>Places from</b>.";

/** Places from: the built-in countries, or a layer on the map matched on one of its fields. */
function placesMarkup(state) {
  const binding = state.recipe.bindings.lookup;
  const uid = binding?.id?.startsWith("layer:") ? binding.id.slice(6) : null;
  const options = state.placeOptions || [];
  const chosen = options.find((option) => option.uid === uid);
  return `<div class="field-grid" data-ig-for-mode="ids">
    <label class="field"><span>Places from</span><select data-ig="places"><option value="countries"${uid ? "" : " selected"}>Countries (built in)</option>${options.length ? `<optgroup label="Layers on the map">${options.map((option) => `<option value="${escape(option.uid)}"${option.uid === uid ? " selected" : ""}>${escape(option.title)}</option>`).join("")}</optgroup>` : ""}</select></label>
    <label class="field" data-ig-places-key-field${uid ? "" : " hidden"}><span>Match on field</span><select data-ig="places-key">${(chosen?.fields || []).map((field) => `<option value="${escape(field.name)}"${field.name === binding?.keyField ? " selected" : ""}>${escape(field.alias && field.alias !== field.name ? `${field.alias} (${field.name})` : field.name)}</option>`).join("")}</select></label>
  </div>
  <p class="form-note" data-ig-for-mode="ids" data-ig-places-note>${uid ? "" : COUNTRIES_NOTE}</p>`;
}
