// Data › Add data from a link: one field for every remote source. The link
// is detected as it is typed or pasted (data-link-detect.js), a card says what
// it looks like and why, and the add button hands it to the loader GISMap
// already has for that type. "Open as" overrides the guess.

import { t } from "./i18n/index.js?v=0.130.0-assistant-reports";
import { LINK_TYPES, detectLink, linkTypeOptions } from "./data-link-detect.js?v=0.130.0-assistant-reports";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

/** A layer title suggested from the link: the service, layer or file name. */
export function titleFromLink(url) {
  try {
    const parsed = new URL(url);
    const typeName = parsed.searchParams.get("typeNames") || parsed.searchParams.get("typeName") || parsed.searchParams.get("TYPENAMES") || parsed.searchParams.get("TYPENAME");
    if (typeName) return typeName.split(":").pop().replace(/[_-]+/g, " ");
    const parts = decodeURIComponent(parsed.pathname).split("/").filter(Boolean);
    const service = parts.findIndex((part) => /^(FeatureServer|MapServer|ImageServer)$/i.test(part));
    if (service > 0) return parts[service - 1].replace(/[_-]+/g, " ");
    // An Entwine dataset is named by its folder.
    if (/^ept\.json$/i.test(parts.at(-1) || "") && parts.length > 1) return parts.at(-2).replace(/[_-]+/g, " ");
    const last = parts.filter((part) => !/^\{[zxy]\}/i.test(part) && !/^\d+$/.test(part)).pop() || parsed.hostname;
    return last.replace(/\.(geo)?json$|\.(geo)?parquet$|\.pmtiles$|(\.copc)?\.(laz|las)$|\.(spz|sog|splat|ksplat|ply)$|\.csv$|\.tsv$/i, "").replace(/[_-]+/g, " ");
  } catch { return ""; }
}

/** The WFS feature type a GetFeature link already names, if any. */
const wfsTypeName = (url) => { try { const params = new URL(url).searchParams; return params.get("typeNames") || params.get("typeName") || params.get("TYPENAMES") || params.get("TYPENAME") || ""; } catch { return ""; } };

/**
 * Open the dialog. `loaders` are the app's existing paths:
 * { chooseFile(), addService(config), addGeoParquet(url, title), addCsv(url, name),
 *   browseArcGisDirectory(url), openOgcApi(url), openStac(url), openPmtiles(url), afterAdd(layer) }.
 */
export function openLinkLoader(ui, loaders, { prefill = "", fetchImpl = globalThis.fetch } = {}) {
  ui.openDialog({
    eyebrow: "",
    title: t("data:add", { defaultValue: "Add data" }),
    // Two ways in, each a card with its own button, so neither reads as part of the other.
    content: `<div class="link-loader" data-link-loader>
      <section class="link-loader__choice" aria-labelledby="link-loader-link-title">
      <header><h3 id="link-loader-link-title" data-i18n="data:paste">Paste a link</h3>
        <p class="form-note" id="link-loader-link-hint" data-i18n="data:pasteHelp">ArcGIS, WMS, WFS, OGC API Features, STAC, GeoJSON, GeoParquet, vector tiles, PMTiles, point clouds, photographic captures, CSV or a Google Sheet.</p></header>
      <input id="link-loader-url" class="link-loader__url" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://" aria-labelledby="link-loader-link-title" aria-describedby="link-loader-link-hint">
      <p class="form-note" data-link-notes hidden></p>
      <div class="link-loader__card" data-link-card aria-live="polite"></div>
      <div class="field-grid" data-link-settings hidden>
        <label class="field" for="link-loader-type"><span data-i18n="data:openAs">Open as</span><select id="link-loader-type"><option value="" data-i18n="data:chooseType">Choose a type…</option>${linkTypeOptions().map(({ type, label }) => `<option value="${type}">${escapeHtml(label)}</option>`).join("")}</select></label>
        <label class="field" for="link-loader-title" data-link-setting="title"><span><span data-i18n="data:layerTitle">Layer title</span> <small data-i18n="data:optional">optional</small></span><input id="link-loader-title" autocomplete="off"></label>
        <label class="field" for="link-loader-wfs" data-link-setting="wfsName" hidden><span><span data-i18n="data:featureType">Feature type</span> <small data-i18n="data:featureTypeHint">optional when the link names it</small></span><input id="link-loader-wfs" placeholder="workspace:layer_name" autocomplete="off"></label>
        <label class="field" for="link-loader-source" data-link-setting="sourceLayer" hidden><span><span data-i18n="data:sourceLayer">Source layer</span> <small data-i18n="data:sourceLayerHint">optional; needed for XYZ links without metadata</small></span><input id="link-loader-source" placeholder="All layers" data-i18n-placeholder="data:allLayers" autocomplete="off"></label>
        <label class="field" for="link-loader-refresh" data-link-setting="refresh" hidden><span><span data-i18n="data:refresh">Refresh every</span> <small data-i18n="data:refreshHint">minutes; 0 for never</small></span><input id="link-loader-refresh" type="number" min="0" step="0.5" value="0"></label>
      </div>
      <p class="form-note" data-link-status role="status"></p>
      <button type="button" class="button--primary link-loader__go" data-link-add>${escapeHtml(t("data:addShort", { defaultValue: "Add" }))}</button>
      </section>
      <p class="link-loader__or"><span data-i18n="data:or">or</span></p>
      <section class="link-loader__choice link-loader__choice--file" aria-labelledby="link-loader-file-title">
        <header><h3 id="link-loader-file-title" data-i18n="data:file">Open a file from this device</h3>
          <p class="form-note" data-i18n="data:fileHelp">GeoJSON, KML, GPX, zipped shapefile, GeoPackage, FlatGeobuf, TopoJSON, GML, DXF, CSV, Excel, GeoParquet, a point cloud, a 3D model or a photographic capture.</p></header>
        <button type="button" class="button--secondary link-loader__go" data-link-file data-i18n="data:chooseFile">Choose a file</button>
      </section>
    </div>`,
  });
  const root = ui.dialog.querySelector("[data-link-loader]");
  const $ = (selector) => root.querySelector(selector);
  const input = $("#link-loader-url");
  // The file picker opens from this same click, which browsers require.
  $("[data-link-file]").addEventListener("click", () => { ui.dialog.close(); loaders.chooseFile(); });
  const typeSelect = $("#link-loader-type");
  const titleInput = $("#link-loader-title");
  const button = $("[data-link-add]");
  button.addEventListener("click", () => void add());
  const session = ui.dialogSession;
  const alive = () => ui.dialog.open && root.isConnected && (session === undefined || ui.dialogSession === session);
  let detection = null;
  let controller = null;
  let timer = null;
  let suggestedTitle = "";
  let busy = false;
  let detectedFor = null;

  const status = (message, isError = false) => {
    const line = $("[data-link-status]");
    line.textContent = message;
    line.classList.toggle("is-error", isError);
  };

  function syncSettings() {
    const type = typeSelect.value;
    const info = LINK_TYPES[type] || {};
    $("[data-link-settings]").hidden = !detection?.url;
    root.querySelectorAll("[data-link-setting]").forEach((field) => {
      const setting = field.dataset.linkSetting;
      field.hidden = setting === "title" ? !["service", "geoparquet"].includes(info.loader) : !info[setting];
    });
    if (info.wfsName && !$("#link-loader-wfs").value) $("#link-loader-wfs").value = wfsTypeName(detection?.url || "");
    const blocked = !detection?.url || !info.loader || busy;
    button.disabled = blocked;
    button.textContent = info.action || t("data:addShort", { defaultValue: "Add" });
  }

  function renderCard() {
    const card = $("[data-link-card]");
    const notes = $("[data-link-notes]");
    notes.hidden = !detection?.notes?.length;
    notes.textContent = (detection?.notes || []).join(" ");
    if (!detection) { syncSettings(); return; }
    if (detection.error !== undefined) {
      card.innerHTML = detection.error ? `<p class="form-note is-error">${escapeHtml(detection.error)}</p>` : "";
      syncSettings();
      return;
    }
    const { best, alternatives, verified, details } = detection;
    if (!best) {
      card.innerHTML = `<div class="link-loader__result is-unknown"><span class="link-loader__kind" data-i18n="data:unknown">Not recognised</span><p>${escapeHtml(t("data:unknownHelp", { defaultValue: "The link doesn't say what it is. Choose a type under **Open as**, or check that it points at a service, feed or file rather than a web page." })).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")}</p></div>`;
      syncSettings();
      return;
    }
    const info = LINK_TYPES[best.type];
    const layers = details?.layers?.length > 1 ? `<ul class="link-loader__layers">${details.layers.slice(0, 8).map((layer) => `<li>${escapeHtml(layer.name)}${layer.table ? ` <small>${escapeHtml(t("data:table", { defaultValue: "(table)" }))}</small>` : ""}</li>`).join("")}${details.layers.length > 8 ? `<li><small>${escapeHtml(t("data:more", { defaultValue: "and {{count}} more", count: details.layers.length - 8 }))}</small></li>` : ""}</ul>` : "";
    const confidence = verified ? t("data:confirmed", { defaultValue: "Confirmed by the server" }) : best.score >= 0.8 ? t("data:recognized", { defaultValue: "Recognised from the link" }) : t("data:guess", { defaultValue: "A guess from the link" });
    card.innerHTML = `<div class="link-loader__result${verified ? " is-verified" : ""}">
      <span class="link-loader__kind">${escapeHtml(info.label)}${details?.summary && verified ? ` · ${escapeHtml(details.summary)}` : ""}</span>
      <p><span class="link-loader__confidence">${escapeHtml(confidence)}.</span> ${escapeHtml(best.reason)}</p>
      ${layers}
      ${info.unsupported ? `<p class="is-error">${escapeHtml(info.unsupported)}</p>` : ""}
      ${alternatives.length ? `<p class="link-loader__alternatives">${escapeHtml(t("data:couldBe", { defaultValue: "It could also be:" }))} ${alternatives.map((alternative) => `<button type="button" class="link-button" data-link-as="${alternative.type}">${escapeHtml(LINK_TYPES[alternative.type].label)}</button>`).join(", ")}.</p>` : ""}
    </div>`;
    syncSettings();
  }

  async function runDetection() {
    controller?.abort();
    const value = input.value;
    if (!value.trim()) { detection = null; $("[data-link-card]").innerHTML = ""; status(""); syncSettings(); return; }
    controller = new AbortController();
    const signal = controller.signal;
    status(t("data:checking", { defaultValue: "Checking the link…" }));
    try {
      const result = await detectLink(value, { fetchImpl, signal });
      if (signal.aborted || !alive()) return;
      detection = result;
      detectedFor = value;
      // An unrecognised or unsupported link waits for the person to choose a type.
      const chosen = result.best?.type;
      typeSelect.value = chosen && LINK_TYPES[chosen].loader ? chosen : "";
      const name = result.url ? titleFromLink(result.url) : "";
      if (!titleInput.value.trim() || titleInput.value === suggestedTitle) { titleInput.value = name; suggestedTitle = name; }
      status("");
      renderCard();
    } catch (error) {
      if (signal.aborted) return;
      status(error.message || t("data:checkFailed", { defaultValue: "The link could not be checked." }), true);
    }
  }

  async function add() {
    if (!detection?.url || busy) return;
    const type = typeSelect.value;
    const info = LINK_TYPES[type];
    if (!info?.loader) return;
    const url = detection.url;
    const title = titleInput.value.trim();
    busy = true;
    syncSettings();
    status(`${info.action}…`);
    try {
      if (info.loader === "service") {
        const layer = await loaders.addService({
          url, title, serviceType: info.serviceType,
          refreshInterval: Number($("#link-loader-refresh").value || 0),
          wfsName: info.wfsName ? $("#link-loader-wfs").value.trim() || undefined : undefined,
          sourceLayer: info.sourceLayer ? $("#link-loader-source").value.trim() || undefined : undefined,
        });
        // null means another dialog took over (such as choosing a FeatureServer's layers).
        if (layer) { if (alive()) ui.dialog.close(); ui.toast(t("shell:layer.added", { defaultValue: "{{name}} added.", name: layer.title })); await loaders.afterAdd?.(layer); }
        return;
      }
      if (info.loader === "geoparquet") { await loaders.addGeoParquet(url, title); return; }
      if (info.loader === "csv") {
        const outcome = await loaders.addCsv(url, title || (type === "google-sheet" ? "Google Sheet" : titleFromLink(url)));
        if (outcome?.message && alive()) {
          status(outcome.message, !outcome.action);
          // A follow-up the loader offers, such as opening a flow table in the Flow Map.
          if (outcome.action) {
            const followUp = document.createElement("button");
            followUp.type = "button";
            followUp.className = "link-button";
            followUp.textContent = outcome.action.label;
            followUp.addEventListener("click", () => { void Promise.resolve(outcome.action.run()).catch((error) => status(error.message, true)); });
            const line = $("[data-link-status]");
            line.append(" ", followUp);
          }
          return;
        }
        if (alive()) ui.dialog.close();
        return;
      }
      if (info.loader === "arcgis-directory") { await loaders.browseArcGisDirectory(url); return; }
      if (info.loader === "ogc-api") { await loaders.openOgcApi(url); return; }
      if (info.loader === "stac") { await loaders.openStac(url); return; }
      if (info.loader === "pmtiles") { await loaders.openPmtiles(url); return; }
    } catch (error) {
      if (alive()) status(error.message || t("data:addFailed", { defaultValue: "The data could not be added." }), true);
      else ui.error(error.message || t("data:addFailed", { defaultValue: "The data could not be added." }));
    } finally {
      busy = false;
      if (alive()) syncSettings();
    }
  }

  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(runDetection, 350); });
  input.addEventListener("paste", () => { clearTimeout(timer); timer = setTimeout(runDetection, 0); });
  // The app dialog is a method="dialog" form: Enter would close it, so Enter adds instead.
  root.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !event.target.matches("input")) return;
    event.preventDefault();
    // In the link field, the first Enter shows what the link is; Enter again adds it.
    if (event.target === input && detectedFor !== input.value) { clearTimeout(timer); void runDetection(); }
    else if (!button.disabled) void add();
  });
  typeSelect.addEventListener("change", syncSettings);
  root.addEventListener("click", (event) => {
    const alternative = event.target.closest("[data-link-as]");
    if (alternative && LINK_TYPES[alternative.dataset.linkAs]?.loader) { typeSelect.value = alternative.dataset.linkAs; syncSettings(); typeSelect.focus(); }
  });
  ui.dialog.addEventListener("close", () => { controller?.abort(); clearTimeout(timer); }, { once: true });

  input.value = prefill;
  syncSettings();
  if (prefill) void runDetection();
  input.focus();
}
