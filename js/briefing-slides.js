import { previewGridAtlas, generateGridAtlas, extentToBounds } from "./briefing-grid-atlas.js?v=0.131.0-discover-language";
import { createTimelineSourceCache } from "./briefing-timeline-source.js?v=0.131.0-discover-language";
// The Slides tab of the Briefing panel: build an ordered set of slides from the
// briefing's features and data, and preview them over the live map. The slides
// themselves are plain data (briefing-document.js); this file only draws and edits.
import {
  MAX_IMAGES,
  MAX_SLIDES,
  SLIDE_TEMPLATES,
  SLIDE_TYPES,
  STAT_TYPES,
  addSlide,
  computeStat,
  convertSlide,
  createSlide,
  duplicateSlide,
  formatAsOf,
  formatStat,
  moveSlide,
  pinnedFigure,
  slideTypeOf,
  normalizeBriefing,
  removeSlide,
  safeUrl,
  updateBlock,
  updateSlide,
  validateBriefing,
  isRoutineField,
  DISTANCE_UNITS,
  SPATIAL_RELATIONSHIPS,
} from "./briefing-document.js?v=0.131.0-discover-language";
import { compileWhere } from "./engines/maplibre/where.js?v=0.40.0-timeline";
import { generateTimeline, previewTimeline, isYearField } from "./briefing-timeline.js?v=0.131.0-discover-language";
import { isDateField, previewDateTimeline } from "./briefing-timeline-dates.js?v=0.131.0-discover-language";
import { generateFilterSeries, seriesWhere } from "./briefing-data-series.js?v=0.131.0-discover-language";
import { generateSpatialChartBrief } from "./briefing-spatial-chart.js?v=0.131.0-discover-language";
import { previewFilterSeries, formatSeriesTitle } from "./briefing-series-preview.js?v=0.131.0-discover-language";
import { briefingLayerRef } from "./briefing-api.js?v=0.131.0-discover-language";
import { renderMarkdown } from "./markdown.js?v=0.18.2";
import { BriefingPlayer, slideHasMap } from "./briefing-player.js?v=0.131.0-discover-language";
import { expandTimelinePdfSlides } from "./briefing-timeline-pdf.js?v=0.1.0";
import { briefingFileStem, briefingPdf, markdownToText } from "./briefing-pdf.js?v=0.110.0-skins";
import { featureId } from "./presentation-query.js?v=0.30.0";
import { startWorkspaceWalkthrough } from "./workspace-walkthrough.js?v=0.110.1-world";
import { FILTER_LABELS, STAT_LABELS, briefingLabel, issueText, slideTemplateText, slideTypeText } from "./briefing-text.js?v=0.131.0-discover-language";
import { formatLocale, t } from "./i18n/index.js?v=0.131.0-discover-language";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const templateLabel = (id) => slideTemplateText(SLIDE_TEMPLATES.find((template) => template.id === id))?.label || t("briefing:slideWord", { defaultValue: "Slide" });
const untitled = () => t("briefing:untitledSlide", { defaultValue: "Untitled slide" });
const UNIT_LABELS = { meters: "m", kilometers: "km", feet: "ft", miles: "mi", "nautical-miles": "nmi", "us-nautical-miles": "US nmi" };

/** The button that turns included features into slides; the data panel has one too. */
export const addIncludedText = (count) => t("briefing:addIncludedCount", { defaultValue: "Add {{count}} included features as slides", defaultValue_one: "Add {{count}} included feature as a slide", count });

/**
 * `api` connects the tab to the app:
 *   getBriefing(), saveBriefing(briefing), data() -> { layer, fields, records, total,
 *   selectedIds, useAll, visibleRecords, selected, title, label(record) },
 *   mapController, notify(message), share() (opens the share dialog)
 */
export class BriefingSlides {
  constructor(api) {
    this.api = api;
    this.selectedSlideId = null;
    // The slide whose type chooser is open (a newly added slide opens with it).
    this.typeChooserFor = null;
    this.saveTimer = null;
    this.timelineSourceCache = createTimelineSourceCache();
    this.timelinePreviewEpoch = 0;
    this.player = new BriefingPlayer({
      getSlides: () => this.briefing.slides.filter((slide) => !slide.hidden),
      slideHtml: (slide, options) => this.slideHtml(slide, options),
      showSlide: (slide, options) => this.showSlideMap(slide, options),
      ensureSlideEngine: (slide) => this.api.ensureSlideEngine?.(slide) || false,
      mapController: api.mapController,
      compact: () => api.compact?.() ?? false,
      title: () => api.data().title,
      brand: () => api.brand?.() ?? null,
      fields: () => api.data().fields?.fields || api.data().layer?.fields || [],
      slideTitle: slide => formatSeriesTitle(slide, api.data().fields?.fields || api.data().layer?.fields || []),
      notify: (message) => api.notify?.(message),
      // Older cut briefings predate playerSettings. Treat their cut as the
      // initial animation preference until a viewer explicitly changes it.
      getSettings: () => ({ ...(this.briefing.transition === "cut" ? { animations: false } : {}), ...this.briefing.playerSettings }),
      saveSettings: (playerSettings) => this.#save({ ...this.briefing, playerSettings }, { render: false }),
      onClose: () => void this.restoreLayers(),
      playCinematicClip: (slide, options) => this.api.playCinematicClip?.(slide, options),
      stopCinematicClip: () => this.api.stopCinematicClip?.(),
      pauseCinematicClip: () => this.api.pauseCinematicClip?.(),
    });
    // How the other layers looked before a slide changed them: { visible: Map(uid -> bool), filtered: Set(uid) }.
    this.layerState = null;
    this.layerToken = 0;
    this.mapViewToken = 0;
    this.layerQueue = Promise.resolve();
  }

  /** The briefing's other loaded layers (everything but its main layer), with the reference slides store. */
  otherLayers() {
    const { mapController } = this.api;
    const primary = this.api.data().layer;
    return (mapController.getLayers?.() || [])
      .filter((layer) => layer !== primary && layer.uid !== primary?.uid)
      .map((layer) => ({ layer, ref: briefingLayerRef(mapController, layer) || layer.uid }));
  }

  #findLayer(ref) {
    const wanted = String(ref || "").trim().replace(/\/+$/, "").toLowerCase();
    const { mapController } = this.api;
    return (mapController.getLayers?.() || []).find((layer) => String(briefingLayerRef(mapController, layer) || layer.uid).replace(/\/+$/, "").toLowerCase() === wanted || layer.uid === ref || layer.id === ref || layer.title === ref) || null;
  }

  /** Puts the other layers back as they were before any slide changed them. */
  restoreLayers(options = {}) {
    ++this.mapViewToken;
    const operation = this.layerQueue.then(() => this.#restoreLayersNow(options));
    this.layerQueue = operation.catch(() => {});
    return operation;
  }

  async #restoreLayersNow({ keep = false } = {}) {
    if (!keep) ++this.layerToken;
    const state = this.layerState;
    if (!state) return;
    const { mapController } = this.api;
    for (const layer of mapController.getLayers?.() || []) {
      if (state.visible.has(layer.uid)) mapController.setVisibility(layer.uid, state.visible.get(layer.uid), { silent: true });
      if (state.filtered.has(layer.uid)) await mapController.setFeatureFilter(layer.uid, null);
    }
    state.filtered.clear();
    if (state.primary) {
      await mapController.setFeatureFilter(state.primary.uid, state.primary.filter);
      state.primary = null;
    }
    if (state.spatialChart) await mapController.setSpatialChart(state.spatialChart.uid, state.spatialChart.chart);
    for (const [uid, effect] of state.effects || []) {
      if (!mapController.getLayer(uid) || typeof mapController.setLayerEffect !== "function") continue;
      await mapController.setLayerEffect(uid, effect || { type: "none" });
    }
    state.effects?.clear();
    if (!keep) this.layerState = null;
  }

  /**
   * Shows or hides the other layers as the slide says, and limits each to the
   * features related to the slide's feature: the layer's service answers the
   * relationship (spatialRel, with any distance), and only those features draw.
   */
  applySlideLayers(slide, record = this.#recordFor(slide)) {
    const operation = this.layerQueue.then(() => this.#applySlideLayersNow(slide, record));
    this.layerQueue = operation.catch(() => {});
    return operation;
  }

  async #applySlideLayersNow(slide, record) {
    const token = ++this.layerToken;
    const entries = Array.isArray(slide?.layers) ? slide.layers : null;
    if (!entries && !slide?.dataView && !(slide && Object.hasOwn(slide, "spatialChart")) && !this.layerState) return;
    const { mapController } = this.api;
    this.layerState ??= { visible: new Map((mapController.getLayers?.() || []).map((layer) => [layer.uid, layer.visible !== false])), filtered: new Set(), effects: new Map() };
    await this.#restoreLayersNow({ keep: true });
    if (token !== this.layerToken) return;
    if (slide && Object.hasOwn(slide, "spatialChart")) {
      const layer = this.api.data().layer;
      if (!layer) throw new Error("The spatial chart's source layer is not available.");
      this.layerState.spatialChart ??= { uid: layer.uid, chart: mapController.getLayerConfig(layer)?.spatialChart || null };
      await mapController.setSpatialChart(layer.uid, slide.spatialChart);
      if (token !== this.layerToken) return;
    }
    if (slide?.dataView) {
      try {
        const data = this.api.data();
        const layer = data.layer;
        const ref = briefingLayerRef(mapController, layer);
        if (!layer || String(ref).replace(/\/+$/, '').toLowerCase() !== String(slide.dataView.layer || '').replace(/\/+$/, '').toLowerCase()) throw new Error('The slide’s source layer is not available.');
        const where = seriesWhere(slide.dataView.filter, data.fields?.fields || layer.fields || []);
        const prior = await mapController.getFeatureFilter(layer.uid);
        if (token !== this.layerToken) return;
        // A FeatureFilter may also contain geometry, time, or objectIds. Keep those
        // constraints while intersecting the generated attribute predicate.
        const filter = { ...(prior || {}), where: prior?.where ? `(${prior.where}) AND (${where})` : where };
        this.layerState.primary = { uid: layer.uid, filter: prior };
        if (!await mapController.setFeatureFilter(layer.uid, filter)) throw new Error('The map engine cannot filter this layer.');
        if (token !== this.layerToken) return;
      } catch (error) {
        this.api.notify?.(`Data-driven slide: ${error.message}`);
      }
    }
    for (const entry of entries || []) {
      const layer = this.#findLayer(entry.layer);
      if (!layer) continue;
      if (!this.layerState.visible.has(layer.uid)) this.layerState.visible.set(layer.uid, layer.visible !== false);
      mapController.setVisibility(layer.uid, entry.visible, { silent: true });
      if (!entry.visible || !entry.relation || !record?.geometry || !layer.objectIdQueryable) continue;
      try {
        const { type, distance, units, relationParameter } = entry.relation;
        const ids = await mapController.queryObjectIds(layer.uid, {
          where: layer.where || "1=1",
          geometry: record.geometry,
          spatialRelationship: type,
          ...(distance ? { distance, units: units || "meters" } : {}),
          ...(type === "relation" ? { relationParameter } : {}),
        }, { layerDefaults: false });
        if (token !== this.layerToken) return;
        // No match draws nothing (an ID that cannot exist), rather than everything.
        if (!await mapController.setFeatureFilter(layer.uid, { objectIds: ids?.length ? ids : [-1] }) || token !== this.layerToken) continue;
        this.layerState.filtered.add(layer.uid);
      } catch (error) {
        this.api.notify?.(`${layer.title || "A layer"}: the relationship could not be checked (${error.message || "the service refused the query"}).`);
      }
    }
    // A map-effect slide is intentionally not a Cinematic Clip. It presents
    // the actual map at one saved view with a temporary, clearly decorative
    // MapLibre effect, then restores the previous layer treatment on advance.
    const mapEffect = slide?.mapEffect;
    if (!mapEffect || typeof mapEffect !== "object" || mapController.getCapabilities?.().includes("three-3d") !== true) return;
    const effectLayer = this.#findLayer(mapEffect.layer);
    if (!effectLayer || mapEffect.type !== "pulse" || typeof mapController.setLayerEffect !== "function") return;
    if (!this.layerState.effects.has(effectLayer.uid)) this.layerState.effects.set(effectLayer.uid, mapController.getLayerEffect?.(effectLayer.uid) || null);
    await mapController.setLayerEffect(effectLayer.uid, {
      type: "pulse",
      color: mapEffect.color,
      intensity: mapEffect.intensity,
      opacity: mapEffect.opacity,
      speed: mapEffect.speed,
      density: mapEffect.density,
      style: mapEffect.style,
      field: mapEffect.field,
    });
  }

  get briefing() {
    return normalizeBriefing(this.api.getBriefing());
  }

  #save(briefing, { render = true } = {}) {
    this.api.saveBriefing(normalizeBriefing(briefing));
    if (render) this.render();
  }

  // Typing saves after a pause without redrawing, so the cursor stays put.
  #saveSoon(change) {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => { this.#save(change(this.briefing), { render: false }); this.#refreshIssues(); }, 250);
  }

  #currentIssues(briefing = this.briefing) {
    const data = this.api.data();
    return validateBriefing(briefing, { translate: issueText, featureIds: new Set((data.records || []).map((record) => this.#idOf(record)).filter(Boolean)) });
  }

  #issuesMarkup(issues) {
    return issues.length ? `<details class="briefing-slides__issues"><summary>${t("briefing:thingsToCheck", { defaultValue: "{{count}} things to check", defaultValue_one: "{{count}} thing to check", count: issues.length })}</summary><ul>${issues.map((issue) => `<li class="is-${issue.level}"><button type="button" data-issue-slide="${issue.slideId}">${escapeHtml(issue.message)}</button></li>`).join("")}</ul></details>` : "";
  }

  /** Typing saves without redrawing; the "things to check" list still follows each edit. */
  #refreshIssues() {
    const host = this.container?.querySelector("[data-slides-issues]");
    if (!host) return;
    const open = host.querySelector("details")?.open;
    host.innerHTML = this.#issuesMarkup(this.#currentIssues());
    const details = host.querySelector("details");
    if (details && open) details.open = true;
  }

  #idOf(record) {
    return featureId(record, this.api.data().layer?.objectIdField);
  }

  #recordFor(slide) {
    if (!slide?.featureId) return null;
    return this.api.data().records.find((record) => this.#idOf(record) === slide.featureId) || null;
  }

  /** The first five filled-in fields, leaving out IDs and geometry measurements (they can still be ticked). */
  #defaultFacts(record) {
    const { layer, fields } = this.api.data();
    const typed = new Map((fields?.fields || layer?.fields || []).map((field) => [field.name, field]));
    return Object.entries(record?.attributes || {})
      .filter(([key, value]) => value != null && value !== "" && !isRoutineField(typed.get(key) || key, { idField: layer?.objectIdField }))
      .slice(0, 5)
      .map(([key]) => key);
  }

  /** Adds a slide about one feature, prefilled from its record. Used by "Add as slide" in the context panel. */
  addFeatureSlide(record) {
    const id = this.#idOf(record);
    if (!id) return this.api.notify?.(t("briefing:featureHasNoId", { defaultValue: "That feature has no ID, so it cannot become a slide." }));
    const briefing = this.briefing;
    if (briefing.slides.some((slide) => slide.featureId === id)) return this.api.notify?.(t("briefing:featureHasSlide", { defaultValue: "That feature already has a slide." }));
    const slide = createSlide("feature", { title: this.api.data().label(record), featureId: id, fields: this.#defaultFacts(record) });
    this.selectedSlideId = slide.id;
    this.#save(addSlide(briefing, slide));
    this.api.notify?.(t("briefing:slideAdded", { defaultValue: "Slide added." }));
  }

  /** Included features that do not have a slide yet (the Features tab offers to add them). */
  pendingIncluded() {
    const data = this.api.data();
    const included = data.useAll ? data.visibleRecords : data.records.filter((record) => data.selectedIds.has(this.#idOf(record)));
    const existing = new Set(this.briefing.slides.map((slide) => slide.featureId).filter(Boolean));
    return included.filter((record) => {
      const id = this.#idOf(record);
      return id && !existing.has(id);
    });
  }

  /** Adds a feature slide for each included feature without one; returns how many were added. */
  addIncluded() {
    const data = this.api.data();
    const included = data.useAll ? data.visibleRecords : data.records.filter((record) => data.selectedIds.has(this.#idOf(record)));
    let briefing = this.briefing;
    const existing = new Set(briefing.slides.map((slide) => slide.featureId).filter(Boolean));
    let added = 0;
    for (const record of included) {
      const id = this.#idOf(record);
      if (!id || existing.has(id) || briefing.slides.length >= MAX_SLIDES) continue;
      briefing = addSlide(briefing, createSlide("feature", { title: data.label(record), featureId: id, fields: this.#defaultFacts(record) }));
      existing.add(id);
      added += 1;
    }
    this.#save(briefing);
    this.api.notify?.(added ? t("briefing:addedFeatureSlides", { defaultValue: "Added {{count}} feature slides.", defaultValue_one: "Added {{count}} feature slide.", count: added }) : t("briefing:everyIncludedHasSlideAlready", { defaultValue: "Every included feature already has a slide." }));
    return added;
  }

  /** One filtered map slide per value of `field` among `records` (the Data table's groups); returns how many. */
  addFilterSeries(field, records) {
    const data = this.api.data();
    const { briefing, preview } = generateFilterSeries({ briefing: this.briefing, field, fields: data.fields?.fields || [], records, layerRef: briefingLayerRef(this.api.mapController, data.layer), camera: this.#currentCamera() });
    this.selectedSlideId = briefing.slides[this.briefing.slides.length]?.id || this.selectedSlideId;
    this.#save(briefing);
    return preview.subsets.length;
  }

  /** "Add a new slide": a Map slide at the current view, opened with its type chooser. */
  #addNewSlide() {
    if (this.briefing.slides.length >= MAX_SLIDES) return;
    this.#addTemplate("map-narrative");
    this.typeChooserFor = this.selectedSlideId;
    this.render();
    this.api.openInspector?.();
    const chooser = (this.inspector || this.container)?.querySelector("[data-slide-type-grid]");
    chooser?.scrollIntoView({ block: "nearest" });
  }

  #addTemplate(template) {
    const data = this.api.data();
    const after = this.selectedSlideId;
    const slide = createSlide(template, {
      title: template === "title" ? data.title : "",
      camera: ["title", "map-narrative"].includes(template) ? this.#currentCamera() : null,
    });
    this.selectedSlideId = slide.id;
    // New slides go after the one being edited; a title slide always opens the briefing.
    this.#save(addSlide(this.briefing, slide, template === "title" ? undefined : after));
    if (template === "title") this.#save(moveSlide(this.briefing, slide.id, -this.briefing.slides.length));
  }

  /** How a slide frames itself when shown; null when it uses its saved view. Pinning a view ("fixed") overrides both. */
  #autoFraming(slide) {
    const generated = slide?.generatedBy;
    if (!generated || generated.cameraPolicy === "fixed") return null;
    const bounds = generated.template === "grid-atlas" ? generated.bounds : null;
    if (Array.isArray(bounds) && bounds.length === 4 && bounds.every(Number.isFinite) && bounds[0] >= -180 && bounds[2] <= 180 && bounds[1] >= -90 && bounds[3] <= 90 && bounds[0] < bounds[2] && bounds[1] < bounds[3]) return { kind: "grid", bounds };
    if (slide.dataView && ["timeline", "filter-series"].includes(generated.template)) return { kind: "features" };
    return null;
  }

  /**
   * Makes a slide the chosen type. Templates convert it in place; series kinds open
   * their generator, and a still-blank slide makes way for the slides it creates.
   */
  #chooseSlideType(slideId, typeId) {
    const type = SLIDE_TYPES.find((option) => option.id === typeId);
    const slides = this.briefing.slides;
    const slide = slides.find((item) => item.id === slideId);
    if (!type || !slide || type.kind === "planned") return;
    this.typeChooserFor = null;
    if (type.kind === "template") {
      if (slideTypeOf(slide).id === type.id) { this.render(); return; }
      this.#save(convertSlide(this.briefing, slideId, type.template, { camera: this.#currentCamera() }));
      this.api.notify?.(t("briefing:nowSlideType", { defaultValue: "Slide type changed to {{type}}.", type: slideTypeText(type).label }));
      return;
    }
    const blank = !slide.generatedBy && !slide.title.trim() && !slide.blocks.some((block) => String(block.markdown || "").trim() || block.items?.length || block.links?.length);
    if (blank) {
      const index = slides.findIndex((item) => item.id === slideId);
      this.selectedSlideId = slides[index - 1]?.id || slides[index + 1]?.id || null;
      this.#save(removeSlide(this.briefing, slideId), { render: false });
    }
    // The generator forms appear in this order in the "More ways to add slides" panel.
    this.openTemplate = ["filter-series", "spatial-3d-chart", "timeline", "grid-atlas"].indexOf(type.generator);
    this.render();
    this.api.openInspector?.();
    this.inspector?.querySelector(".briefing-template-form:not([hidden])")?.scrollIntoView({ block: "start" });
    this.api.notify?.(t("briefing:setUpOptions", { defaultValue: "Set up the {{type}} options, then generate the slides.", type: slideTypeText(type).label }));
  }

  /** Saves the map's current camera to the selected slide; the slide map toolbar and the editor share this. */
  saveCameraToSelected() {
    const slide = this.briefing.slides.find((item) => item.id === this.selectedSlideId);
    if (!slide || ["key-numbers", "actions"].includes(slide.template)) { this.api.notify?.(t("briefing:selectMapSlide", { defaultValue: "Select a slide that shows the map first." })); return false; }
    const camera = this.#currentCamera();
    if (!camera) { this.api.notify?.(t("briefing:mapNotReady", { defaultValue: "The map is not ready yet." })); return false; }
    // Saving a view on a grid or data-driven slide pins it, so automatic framing no longer replaces it.
    const framing = this.#autoFraming(slide);
    const generatedBy = framing ? { ...slide.generatedBy, cameraPolicy: "fixed" } : slide.generatedBy;
    this.#save(updateSlide(this.briefing, slide.id, { camera, fit: null, ...(generatedBy ? { generatedBy } : {}) }));
    this.api.notify?.([slide.title ? t("briefing:viewSavedTo", { defaultValue: "Saved this view to “{{slide}}”.", slide: slide.title }) : t("briefing:viewSaved", { defaultValue: "Saved this view to the selected slide." }), !framing ? "" : framing.kind === "grid" ? t("briefing:replacesGridFraming", { defaultValue: "It now replaces the grid cell framing." }) : t("briefing:replacesFeatureFraming", { defaultValue: "It now replaces the feature framing." })].filter(Boolean).join(" "));
    return true;
  }

  /** Moves the map to the selected slide's saved view. */
  showSelectedMap() {
    const slide = this.briefing.slides.find((item) => item.id === this.selectedSlideId);
    if (!slide?.camera && !slide?.fit) { this.api.notify?.(t("briefing:noSavedView", { defaultValue: "This slide has no saved map view yet." })); return false; }
    void this.showSlideMap(slide);
    return true;
  }

  /** The visible map area as [west, south, east, north] in degrees, less any strip the briefing data dock covers. */
  #viewBounds() {
    const bounds = extentToBounds(this.api.mapController.getViewExtent?.());
    const container = this.api.mapController.getContainer?.()?.getBoundingClientRect?.();
    const dock = globalThis.document?.querySelector?.(".briefing-data-dock:not([hidden])")?.getBoundingClientRect?.();
    const flat = (this.api.mapController.getViewState?.()?.tilt || 0) <= 5;
    if (!bounds || !container?.height || !dock?.height || !flat) return bounds;
    const covered = Math.max(0, Math.min(container.bottom, dock.bottom) - Math.max(container.top, dock.top));
    if (covered <= 0 || covered >= container.height || dock.width < container.width / 2) return bounds;
    // On a flat Web Mercator map, screen height is linear in Mercator y.
    const toY = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
    const toLat = (y) => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI;
    const [west, south, east, north] = bounds;
    const y = toY(south) + (toY(north) - toY(south)) * covered / container.height;
    return [west, toLat(y), east, north];
  }

  #currentCamera() {
    const view = this.api.mapController.getViewState?.();
    const center = view?.center;
    if (!center || !Number.isFinite(center[0])) return null;
    return {
      center: [Number(center[0].toFixed(6)), Number(center[1].toFixed(6))],
      zoom: Number((view.zoom ?? 12).toFixed(2)),
      heading: Number((view.heading ?? 0).toFixed(1)),
      tilt: Number((view.tilt ?? 0).toFixed(1)),
    };
  }

  /** Moves the map to a slide's saved view, or frames its feature. */
  async showSlideMap(slide, options = {}) {
    const { mapController } = this.api;
    const record = this.#recordFor(slide);
    const viewToken = ++this.mapViewToken;
    // A "cut" briefing jumps between views; slides far apart would otherwise fly out and back in.
    // Player settings can override that legacy authored choice for a viewing session.
    const legacyAnimation = this.briefing.transition !== "cut";
    const animate = options.animate ?? (this.briefing.playerSettings?.animations ?? legacyAnimation);
    const motion = options.motion === "fly" ? "fly" : "pan";
    const viewOptions = { animate, motion };
    // Other layers change alongside the camera move, not after it: an interrupted or slow
    // move (advancing quickly, a hidden map) must not leave the previous slide's layers.
    const layers = this.applySlideLayers(slide, record).catch((error) => this.api.notify?.(error.message));
    try {
      const framing = this.#autoFraming(slide);
      if (framing?.kind === 'grid') {
        await mapController.setView({ bounds:framing.bounds }, viewOptions);
      } else if (framing?.kind === 'features') {
        const data = this.api.data(), layer = data.layer;
        const ref = briefingLayerRef(mapController, layer);
        const fields = data.fields?.fields || layer?.fields || [];
        if (!layer || !ref || String(ref).replace(/\/+$/, '').toLowerCase() !== String(slide.dataView.layer || '').replace(/\/+$/, '').toLowerCase()) throw new Error('Cannot frame this slide: its source layer is unavailable.');
        const where = seriesWhere(slide.dataView.filter, fields);
        const predicate = compileWhere(where);
        const included = data.useAll ? (data.visibleRecords || data.records || []) : (data.records || []).filter(item => data.selectedIds?.has(this.#idOf(item)));
        let matching = included.filter(item => item.geometry && predicate(item.attributes || {}));
        // A loaded sample may not contain this interval. Query the source only when
        // there is no explicit feature selection, and retain the layer's base filter.
        if (!matching.length && data.useAll && mapController.queryFeatures) {
          try {
            const base = layer.where;
            const result = await mapController.queryFeatures(layer.uid, {where:base ? `(${base}) AND (${where})` : where, outFields:['*'], returnGeometry:true, outSpatialReference:{wkid:4326}, num:500}, {layerDefaults:false});
            matching = (result?.features || []).filter(item => item.geometry);
          } catch (error) { if (viewToken === this.mapViewToken) this.api.notify?.(`Could not find features to frame: ${error.message}`); }
        }
        if (viewToken !== this.mapViewToken) return;
        if (matching.length === 1) await mapController.goToFeature(matching[0], viewOptions);
        else if (matching.length) await mapController.goToFeatures(matching, viewOptions);
        else if (slide.camera) {
          await mapController.setView({center:slide.camera.center, zoom:slide.camera.zoom, heading:slide.camera.heading, tilt:slide.camera.tilt}, viewOptions);
          this.api.notify?.(t("briefing:noFrameGeometry", { defaultValue: "No matching feature geometry is available for this frame; showing its saved map view." }));
        }
      } else if (slide.camera) {
        await mapController.setView({ center: slide.camera.center, zoom: slide.camera.zoom, heading: slide.camera.heading, tilt: slide.camera.tilt }, viewOptions);
      } else if (slide.fit === "feature" && record?.geometry) {
        await mapController.goToFeature(record, viewOptions);
      }
      if (viewToken !== this.mapViewToken) return;
      if (record) await mapController.highlightFeature?.(record, { pulse: false });
      else mapController.clearFeatureHighlight?.();
    } catch (error) {
      if (error?.name !== "AbortError") this.api.notify?.(error.message);
    }
    await layers;
  }

  /**
   * The slides panel. With `inspector` (?briefingLayout=2) the deck (list, add,
   * present) stays in `container` and the template forms and the selected
   * slide's editor render into `inspector`; the bindings search both.
   */
  render(container = this.container, { inspector = this.inspector } = {}) {
    if (!container) return;
    this.container = container;
    this.inspector = inspector || null;
    const briefing = this.briefing;
    const data = this.api.data();
    if (!briefing.slides.some((slide) => slide.id === this.selectedSlideId)) this.selectedSlideId = briefing.slides[0]?.id || null;
    // Only features without a slide yet are offered.
    const withSlides = new Set(briefing.slides.map((slide) => slide.featureId).filter(Boolean));
    const included = data.useAll ? data.visibleRecords.map((record) => this.#idOf(record)) : [...data.selectedIds];
    const includedCount = included.filter((id) => id && !withSlides.has(id)).length;
    const issues = this.#currentIssues(briefing);
    const list = briefing.slides.map((slide, index) => `<li class="briefing-slide-item${slide.id === this.selectedSlideId ? " is-selected" : ""}${slide.hidden ? " is-hidden" : ""}">
      <button type="button" class="briefing-slide-item__main" data-slide-select="${slide.id}" aria-current="${slide.id === this.selectedSlideId}">
        <span class="briefing-slide-item__number">${index + 1}</span>
        <span class="briefing-slide-item__text"><strong>${escapeHtml(slide.title || untitled())}</strong><small>${escapeHtml(templateLabel(slide.template))}${slide.hidden ? ` · ${t("briefing:hidden", { defaultValue: "hidden" })}` : ""}</small></span>
      </button>
      <span class="briefing-slide-item__actions">
        <button type="button" data-slide-move="-1" data-slide-id="${slide.id}" aria-label="Move up" data-i18n-aria-label="briefing:moveUp" title="Move up" data-i18n-title="briefing:moveUp"${index === 0 ? " disabled" : ""}>↑</button>
        <button type="button" data-slide-move="1" data-slide-id="${slide.id}" aria-label="Move down" data-i18n-aria-label="briefing:moveDown" title="Move down" data-i18n-title="briefing:moveDown"${index === briefing.slides.length - 1 ? " disabled" : ""}>↓</button>
        <button type="button" data-slide-duplicate="${slide.id}" aria-label="Duplicate" data-i18n-aria-label="briefing:duplicate" title="Duplicate" data-i18n-title="briefing:duplicate">⧉</button>
        <button type="button" data-slide-hide="${slide.id}" aria-label="${escapeHtml(slide.hidden ? t("briefing:showSlide", { defaultValue: "Show slide" }) : t("briefing:hideSlide", { defaultValue: "Hide slide" }))}" title="${escapeHtml(slide.hidden ? t("briefing:showSlide", { defaultValue: "Show slide" }) : t("briefing:hideSlide", { defaultValue: "Hide slide" }))}">${slide.hidden ? "◌" : "●"}</button>
        <button type="button" class="briefing-slide-item__delete" data-slide-delete="${slide.id}" aria-label="${escapeHtml(t("briefing:deleteNamed", { defaultValue: "Delete {{name}}", name: slide.title || untitled() }))}" title="Delete slide" data-i18n-title="briefing:deleteSlide">×</button>
      </span>
    </li>`).join("");
    container.innerHTML = `<div class="briefing-slides">
      <div class="briefing-slides__authoring">
        ${this.api.generate ? `<div class="briefing-slides__auto"><button type="button" data-slides-generate title="Slides from the layer's style, filter and the features you included" data-i18n-title="briefing:slidesFromTheLayersStyleFilter">${briefing.slides.length ? t("briefing:remakeFromMap", { defaultValue: "✦ Remake from the map" }) : t("briefing:makeFromMap", { defaultValue: "✦ Make from the map" })}</button>${this.api.aiReady?.() && briefing.slides.length ? `<button data-i18n="briefing:describeWithAi" type="button" data-slides-ai title="Let the configured AI describe the opening and each feature" data-i18n-title="briefing:letTheConfiguredAiDescribeThe">✦ Describe with AI</button>` : ""}</div>` : ""}
        <details class="briefing-series-preview">
          <summary data-i18n="briefing:exploreDataDrivenTemplates">Explore data-driven templates</summary>
          <p data-i18n="briefing:previewAFilterSeriesFromLoaded" class="form-note">Preview a Filter Series from loaded, included features. Preview does not create slides or change the map; generation adds one filtered map slide per value. Grid Atlas uses loaded features.</p>
          <label class="briefing-field"><span data-i18n="briefing:groupByField">Group by field</span><select data-series-field><option data-i18n="briefing:chooseAField" value="">Choose a field</option>${(data.fields?.fields || []).filter(field => field?.name).map(field => `<option value="${escapeHtml(field.name)}">${escapeHtml(field.alias || field.name)}</option>`).join("")}</select></label>
          <button data-i18n="briefing:previewSubsets" type="button" data-series-preview>Preview subsets</button> <button data-i18n="briefing:generateSlides" type="button" data-series-create>Generate slides</button>
          <div data-series-results role="status" aria-live="polite"></div>
        </details>
        <details class="briefing-series-preview">
          <summary data-i18n="briefing:3dSpatialChartFiveSceneBrief">3D Spatial Chart · five-scene Brief</summary>
          <p data-i18n="briefing:buildOverviewMagnitudeHistoryAccumulationAnd" class="form-note">Build Overview, Magnitude, History, Accumulation and Conclusion scenes from polygon features. MapLibre preserves source footprints and uses virtual Z slots; this fast display does not calculate exact overlap partitions.</p>
          <label class="briefing-field"><span data-i18n="briefing:chronologicalGroupField">Chronological / group field</span><select data-spatial-brief-group><option data-i18n="briefing:chooseAField" value="">Choose a field</option>${(data.fields?.fields || []).filter(field => field?.name).map(field => `<option value="${escapeHtml(field.name)}">${escapeHtml(field.alias || field.name)}</option>`).join("")}</select></label>
          <label class="briefing-field"><span data-i18n="briefing:magnitudeField">Magnitude field</span><select data-spatial-brief-height><option data-i18n="briefing:chooseANumericField" value="">Choose a numeric field</option>${(data.fields?.numeric || []).map(field => `<option value="${escapeHtml(field.name)}">${escapeHtml(field.alias || field.name)}</option>`).join("")}</select></label>
          <div class="field-grid"><label class="briefing-field"><span data-i18n="briefing:slotSeparation">Slot separation</span><input data-spatial-brief-slot type="number" min="1" step="50" value="400"></label><label class="briefing-field"><span data-i18n="briefing:gap">Gap</span><input data-spatial-brief-gap type="number" min="0" step="25" value="100"></label><label class="briefing-field"><span data-i18n="briefing:magnitudeMultiplier">Magnitude multiplier</span><input data-spatial-brief-scale type="number" min="0" step="0.01" value="1"></label></div>
          <button data-i18n="briefing:previewScenes" type="button" data-spatial-brief-preview>Preview scenes</button> <button data-i18n="briefing:generateBrief" type="button" data-spatial-brief-create>Generate Brief</button>
          <div data-spatial-brief-results role="status" aria-live="polite"></div>
        </details>
        <details class="briefing-series-preview">
          <summary data-i18n="briefing:timelineDataDrivenSlides">Timeline · data-driven slides</summary>
          <p data-i18n="briefing:createASequenceUsingAnInteger" class="form-note">Create a sequence using an integer year or date field. Date windows use the chosen calendar timezone; the selected end date is inclusive. Each frame follows its matching features; use the slide settings to keep a fixed map view instead. Matching uses included loaded features and may be incomplete.</p>
          <label class="briefing-field"><span data-i18n="briefing:temporalField">Temporal field</span><select data-timeline-field><option data-i18n="briefing:chooseAField" value="">Choose a field</option>${(data.fields?.fields || []).filter(field => isYearField(field) || isDateField(field)).map(field => `<option value="${escapeHtml(field.name)}" data-kind="${isDateField(field) ? "date" : "year"}">${escapeHtml(field.alias || field.name)} · ${isDateField(field) ? t("briefing:fieldKindDate", { defaultValue: "date" }) : t("briefing:fieldKindYear", { defaultValue: "year" })}</option>`).join("")}</select></label>
          <div data-timeline-years><label class="briefing-field"><span data-i18n="briefing:startYear">Start year</span><input data-timeline-start type="number" min="0" max="9999" step="1" placeholder="2015"></label>
          <label class="briefing-field"><span data-i18n="briefing:endYearInclusive">End year (inclusive)</span><input data-timeline-end type="number" min="0" max="9999" step="1" placeholder="2024"></label></div>
          <div data-timeline-dates hidden><label class="briefing-field"><span data-i18n="briefing:startDate">Start date</span><input data-timeline-date-start type="date"></label><label class="briefing-field"><span data-i18n="briefing:endDateInclusive">End date (inclusive)</span><input data-timeline-date-end type="date"></label>
          <label class="briefing-field"><span data-i18n="briefing:calendarTimezoneIana">Calendar timezone (IANA)</span><input data-timeline-timezone value="UTC" placeholder="America/Los_Angeles"></label><label class="briefing-field"><span data-i18n="briefing:calendarInterval">Calendar interval</span><select data-timeline-unit><option data-i18n="briefing:day" value="day">Day</option><option data-i18n="briefing:week" value="week">Week</option><option data-i18n="briefing:month" value="month">Month</option><option data-i18n="briefing:quarter" value="quarter">Quarter</option><option data-i18n="briefing:year" value="year" selected>Year</option></select></label></div>
          <label class="briefing-field"><span data-i18n="briefing:intervalLength">Interval length</span><input data-timeline-step type="number" min="1" max="1000" step="1" value="1"></label>
          <label class="briefing-field"><span data-i18n="briefing:showFeatures">Show features</span><select data-timeline-mode><option data-i18n="briefing:duringEachInterval" value="interval">During each interval</option><option data-i18n="briefing:cumulativeFromStart" value="cumulative">Cumulative from start</option><option data-i18n="briefing:rollingWindow" value="rolling">Rolling window</option><option data-i18n="briefing:featureValidityPeriod" value="validity">Feature validity period</option></select></label>
          <label class="briefing-field" data-timeline-rolling-wrap hidden><span data-i18n="briefing:rollingWindowYearsOrSelectedCalendar">Rolling window (years or selected calendar units)</span><input data-timeline-rolling type="number" min="1" max="1000" step="1" value="2"></label>
          <label class="briefing-field" data-timeline-end-field-wrap hidden><span data-i18n="briefing:exclusiveEndFieldEmptyMeansOngoing">Exclusive end field (empty means ongoing)</span><select data-timeline-end-field><option data-i18n="briefing:chooseAnEndField" value="">Choose an end field</option>${(data.fields?.fields || []).filter(field => isYearField(field) || isDateField(field)).map(field => `<option value="${escapeHtml(field.name)}">${escapeHtml(field.alias || field.name)}</option>`).join("")}</select></label>
          <label class="briefing-field"><span data-i18n="briefing:additionalStatistic">Additional statistic</span><select data-timeline-stat><option data-i18n="briefing:countOnly" value="">Count only</option><option data-i18n="briefing:total" value="sum">Total</option><option data-i18n="briefing:mean" value="average">Mean</option><option data-i18n="briefing:minimum" value="min">Minimum</option><option data-i18n="briefing:maximum" value="max">Maximum</option></select></label>
          <label class="briefing-field" data-timeline-stat-field-wrap hidden><span data-i18n="briefing:numericField">Numeric field</span><select data-timeline-stat-field><option data-i18n="briefing:chooseAField" value="">Choose a field</option>${(data.fields?.numeric || []).map(field => `<option value="${escapeHtml(field.name)}">${escapeHtml(field.alias || field.name)}</option>`).join("")}</select></label>
          <label><input type="checkbox" data-timeline-narration> <span data-i18n="briefing:addDraftDescriptions">Add editable draft descriptions from loaded counts</span></label>
          <label class="briefing-field"><span data-i18n="briefing:presentation">Presentation</span><select data-timeline-presentation><option data-i18n="briefing:oneSlidePerInterval" value="slide-series">One slide per interval</option><option data-i18n="briefing:interactiveTimelineOnOneSlide" value="single-slide">Interactive timeline on one slide</option></select></label>
          <label><input type="checkbox" data-timeline-source> <span data-i18n="briefing:queryCompleteSource">Query complete ArcGIS source for preview counts and chart</span></label><p data-i18n="briefing:queriesTheServiceUsingTheLayer" class="form-note">Queries the service using the layer filter; ignores the loaded selection and search. Availability depends on the service. Slide statistics and draft text still use loaded features.</p>
          <button data-i18n="briefing:previewTimeline" type="button" data-timeline-preview>Preview timeline</button> <button data-i18n="briefing:generateSlides" type="button" data-timeline-create>Generate slides</button>
          <div data-timeline-results role="status" aria-live="polite"></div>
        </details>
        <details class="briefing-series-preview">
          <summary data-i18n="briefing:gridAtlasMapSlides">Grid Atlas · map slides</summary>
          <p data-i18n="briefing:divideAnAreaIntoCellsOne" class="form-note">Divide an area into cells, one slide per cell. Intersections include boundary touches; each feature is also assigned once (points by location, others to the first intersecting cell in row-major order). Counts reflect loaded features, not the complete source.</p>
          <label class="briefing-field"><span data-i18n="briefing:gridArea">Grid area</span><select data-grid-area><option data-i18n="briefing:includedFeatures" value="included"${included.length < 2 ? "" : " selected"}>Included features</option><option data-i18n="briefing:allLoadedFeatures" value="all"${included.length < 2 ? " selected" : ""}>All loaded features</option><option data-i18n="briefing:currentMapView" value="view">Current map view</option></select><small data-grid-area-note></small></label>
          <label class="briefing-field"><span data-i18n="briefing:gridSizing">Grid sizing</span><select data-grid-sizing><option data-i18n="briefing:rowsAndColumns" value="rows">Rows and columns</option><option data-i18n="briefing:approximateSlideCount" value="target">Approximate slide count</option></select></label>
          <label class="briefing-field" data-grid-target-wrap hidden><span data-i18n="briefing:targetSlideCount">Target slide count</span><input data-grid-target type="number" min="1" max="60" step="1" value="10"></label>
          <label class="briefing-field"><span data-i18n="briefing:rows">Rows</span><input data-grid-rows type="number" min="1" max="20" step="1" value="3"></label>
          <label class="briefing-field"><span data-i18n="briefing:columns">Columns</span><input data-grid-columns type="number" min="1" max="20" step="1" value="3"></label>
          <label class="briefing-field"><span data-i18n="briefing:traversal">Traversal</span><select data-grid-order><option data-i18n="briefing:rowByRow" value="row-major">Row by row</option><option data-i18n="briefing:columnByColumn" value="column-major">Column by column</option><option data-i18n="briefing:snake" value="snake">Snake</option></select></label>
          <label class="briefing-field"><span data-i18n="briefing:emptyCellRule">Empty-cell rule</span><select data-grid-count><option data-i18n="briefing:assignedFeaturesEachCountedOnce" value="assigned">Assigned features (each counted once)</option><option data-i18n="briefing:intersectingFeaturesMayAppearInMultiple" value="intersecting">Intersecting features (may appear in multiple cells)</option></select></label>
          <label><input type="checkbox" data-grid-skip> <span data-i18n="briefing:skipEmptyCells">Skip empty cells using this rule</span></label>
          <div><button data-i18n="briefing:previewGrid" type="button" data-grid-preview>Preview grid</button> <button data-i18n="briefing:generateSlides" type="button" data-grid-create>Generate slides</button></div>
          <div data-grid-results role="status" aria-live="polite"></div>
        </details>
        <div class="briefing-slides__add">
          <button type="button" class="button--primary briefing-add-slide" data-add-slide${briefing.slides.length >= MAX_SLIDES ? ` disabled title="${escapeHtml(t("briefing:maxSlides", { defaultValue: "A briefing holds at most {{max}} slides.", max: MAX_SLIDES }))}"` : ` title="Add a slide after the selected one, then choose what kind of slide it is" data-i18n-title="briefing:addSlideHint"`}><span aria-hidden="true">+</span> <span data-i18n="briefing:addNewSlide">Add a new slide</span></button>
        </div>
        <button type="button" class="briefing-slides__included" data-slides-add-included${includedCount ? "" : " disabled"}>${includedCount ? addIncludedText(includedCount) : included.length ? t("briefing:everyIncludedHasSlide", { defaultValue: "Every included feature has a slide" }) : t("briefing:includeToAdd", { defaultValue: "Include features to add them as slides" })}</button>
        ${briefing.slides.length ? `<ol class="briefing-slide-list" aria-label="Briefing slides" data-i18n-aria-label="briefing:briefingSlides">${list}</ol>` : `<p data-i18n="briefing:noSlidesYetStartFromThe" class="briefing-slides__empty">No slides yet. Start from the map or choose a template above.</p>`}
        <div data-slides-issues>${this.#issuesMarkup(issues)}</div>
        ${briefing.slides.length ? `<label class="briefing-slides__transition"><span data-i18n="briefing:betweenSlides">Between slides</span><select data-slides-transition><option data-i18n="briefing:panAndZoom" value="pan"${briefing.transition === "cut" ? "" : " selected"}>Pan and zoom</option><option data-i18n="briefing:cutJumpStraightThere" value="cut"${briefing.transition === "cut" ? " selected" : ""}>Cut (jump straight there)</option></select></label>` : ""}
        ${briefing.slides.length ? `<div class="briefing-slides__actions"><button data-i18n="briefing:previewSlides" type="button" class="briefing-slides__present" data-slides-preview data-mobile-bar="primary" data-bar-label="${escapeHtml(t("briefing:previewSlides", { defaultValue: "Preview slides" }))}">Preview slides</button><button data-i18n="briefing:share" type="button" data-slides-share data-mobile-bar data-bar-label="${escapeHtml(t("briefing:share", { defaultValue: "Share" }))}" title="Share a link, QR code or PDF" data-i18n-title="briefing:shareALinkQrCodeOr">Share</button></div>${this.api.createTour ? `<button data-i18n="briefing:makeAGuidedTourFromThese" type="button" class="briefing-link-button" data-slides-tour>Make a guided tour from these slides →</button>` : ""}` : ""}
      </div>
      <section class="briefing-slide-editor" data-slide-editor aria-label="Selected slide settings" data-i18n-aria-label="briefing:selectedSlideSettings"></section>
    </div>`;
    const scope = this.inspector ? this.#splitInspector(container, this.inspector) : container;
    const slide = briefing.slides.find((item) => item.id === this.selectedSlideId);
    if (slide) this.#renderEditor(scope.querySelector("[data-slide-editor]"), slide, briefing);
    this.#bind(scope);
  }

  /**
   * One "New slides" block in the deck (blank slides, slides from the map or
   * included features, and the data templates); the template forms, now plain
   * sections, and the slide editor go to the inspector. Returns a scope that searches both.
   */
  #splitInspector(container, inspector) {
    const forms = [...container.querySelectorAll(".briefing-series-preview")].map((details) => {
      const section = document.createElement("section");
      section.className = "briefing-series-preview briefing-template-form";
      const heading = document.createElement("h3");
      const summary = details.querySelector("summary");
      heading.textContent = summary?.textContent || "Template";
      if (summary?.dataset.i18n) heading.dataset.i18n = summary.dataset.i18n;
      section.append(heading, ...[...details.childNodes].filter((node) => node.nodeName !== "SUMMARY"));
      details.replaceWith(section);
      return section;
    });
    const labels = [t("briefing:form.series", { defaultValue: "One slide per value" }), t("briefing:form.chart3d", { defaultValue: "3D chart" }), t("briefing:form.timeline", { defaultValue: "Timeline" }), t("briefing:form.grid", { defaultValue: "Grid atlas" })];
    const block = document.createElement("details");
    block.className = "briefing-new-slides";
    block.setAttribute("aria-label", t("briefing:newSlides", { defaultValue: "New slides" }));
    block.innerHTML = `<summary data-i18n="briefing:moreWaysToAddSlides">More ways to add slides</summary><p data-i18n="briefing:chooseABlankSlideOrCreate" class="form-note">Choose a blank slide or create slides from the current map and data.</p>
      <div class="briefing-new-slides__row" data-new-quick></div>
      <div class="briefing-new-slides__row"><span data-i18n="briefing:blank">Blank</span>${SLIDE_TEMPLATES.filter((template) => template.id !== "feature").map(slideTemplateText).map((template) => `<button type="button" data-new-blank="${template.id}" title="${escapeHtml(template.description)}">${escapeHtml(template.label)}</button>`).join("")}</div>
      <div class="briefing-new-slides__row briefing-slides__templates"><span data-i18n="briefing:fromData">From data</span>${forms.map((_, index) => `<button type="button" data-template-open="${index}" aria-pressed="${this.openTemplate === index}">${labels[index] || "Template"}</button>`).join("")}</div>`;
    // Feature selection actions belong beside the Data filters on desktop.
    block.querySelector("[data-new-quick]").append(...[container.querySelector(".briefing-slides__auto")].filter(Boolean));
    container.querySelector("[data-slides-add-included]")?.remove();
    container.querySelector(".briefing-slides__authoring")?.prepend(block);
    // One obvious way in, above the other options: a new slide opens with its type chooser.
    const addNew = container.querySelector("[data-add-slide]");
    if (addNew) block.before(addNew);
    const editor = container.querySelector("[data-slide-editor]");
    const tabs = document.createElement("nav");
    tabs.className = "briefing-editor-tabs";
    tabs.setAttribute("aria-label", t("briefing:chooseSlideToEdit", { defaultValue: "Choose a slide to edit" }));
    tabs.innerHTML = this.briefing.slides.map((slide, index) => `<button type="button" data-slide-select="${escapeHtml(slide.id)}" aria-current="${slide.id === this.selectedSlideId}" title="${escapeHtml(slide.title || untitled())}">${index + 1}. ${escapeHtml(slide.title || untitled())}</button>`).join("");
    inspector.replaceChildren(tabs, ...forms, editor);
    forms.forEach((form, index) => { form.hidden = this.openTemplate !== index; });
    if (Number.isInteger(this.openTemplate) && forms[this.openTemplate]) {
      const close = document.createElement("button");
      close.type = "button";
      close.className = "briefing-link-button";
      close.textContent = t("briefing:closeTemplate", { defaultValue: "Close template" });
      close.addEventListener("click", () => { this.openTemplate = null; this.render(); });
      forms[this.openTemplate].querySelector("h3").after(close);
    }
    block.querySelectorAll("[data-new-blank]").forEach((button) => button.addEventListener("click", () => {
      this.#addTemplate(button.dataset.newBlank);
      this.api.openInspector?.();
    }));
    block.querySelectorAll("[data-template-open]").forEach((button) => button.addEventListener("click", () => {
      const index = Number(button.dataset.templateOpen);
      this.openTemplate = this.openTemplate === index ? null : index;
      this.render();
      this.api.openInspector?.();
      inspector.querySelector(".briefing-template-form:not([hidden])")?.scrollIntoView({ block: "start" });
    }));
    // Choosing a slide shows its settings in the inspector.
    if (!container.dataset.inspectorBound) {
      container.dataset.inspectorBound = "true";
      container.addEventListener("click", (event) => { if (event.target.closest("[data-slide-select], [data-slide-duplicate]")) this.api.openInspector?.(); });
    }
    return {
      querySelector: (selector) => container.querySelector(selector) || inspector.querySelector(selector),
      querySelectorAll: (selector) => [...container.querySelectorAll(selector), ...inspector.querySelectorAll(selector)],
      get isConnected() { return container.isConnected; },
    };
  }

  /** Slide details: which other layers show with the main layer, and which of their features. */
  #layersSection(slide, record) {
    const main = this.api.data().layer;
    const others = this.otherLayers();
    const layers = main ? [{ layer: main, ref: briefingLayerRef(this.api.mapController, main) || main.uid }, ...others] : others;
    if (!layers.length) return "";
    const entries = new Map((slide.layers || []).map((entry) => [entry.layer, entry]));
    const canRelate = Boolean(record?.geometry);
    const rows = layers.map(({ layer, ref }) => {
      const entry = entries.get(ref);
      const visible = entry ? entry.visible : (this.layerState?.visible.get(layer.uid) ?? layer.visible !== false);
      const relation = entry?.relation || null;
      const queryable = layer !== main && layer.objectIdQueryable;
      const relationControls = queryable
        ? `<div class="briefing-layer__relation"${visible ? "" : " hidden"}>
            <label><span data-i18n="briefing:features">Features</span><select data-slide-layer-relation><option data-i18n="briefing:allOfThem" value="">All of them</option>${SPATIAL_RELATIONSHIPS.map((type) => `<option value="${type}"${relation?.type === type ? " selected" : ""}>${escapeHtml(t("briefing:onlyThoseThat", { defaultValue: "Only those that: {{relation}}", relation: briefingLabel("relation", type) }))}</option>`).join("")}</select></label>
            <label${relation ? "" : " hidden"}><span data-i18n="briefing:growTheFeatureBy">Grow the feature by</span><span class="briefing-layer__distance"><input type="number" min="0" step="any" data-slide-layer-distance value="${relation?.distance ?? ""}" placeholder="0"><select data-slide-layer-units>${DISTANCE_UNITS.map((unit) => `<option value="${unit}"${(relation?.units || "meters") === unit ? " selected" : ""}>${UNIT_LABELS[unit]}</option>`).join("")}</select></span></label>
            <label${relation?.type === "relation" ? "" : " hidden"}><span data-i18n="briefing:de9imPattern">DE-9IM pattern</span><input data-slide-layer-pattern maxlength="9" value="${escapeHtml(relation?.relationParameter || "")}" placeholder="T********"></label>
          </div>`
        : layer === main ? "" : `<p data-i18n="briefing:drawnByItsServiceItCan" class="form-note">Drawn by its service: it can be shown or hidden, not limited by feature.</p>`;
      return `<div class="briefing-layer" data-slide-layer="${escapeHtml(ref)}"><label class="briefing-layer__show"><input type="checkbox" data-slide-layer-visible${visible ? " checked" : ""}> <span>${escapeHtml(layer.title || t("briefing:layerWord", { defaultValue: "Layer" }))}</span></label>${relationControls}</div>`;
    }).join("");
    // A limit can be chosen before the focus feature; it applies once one is set.
    const pending = !canRelate && (slide.layers || []).some((entry) => entry.relation);
    const note = canRelate
      ? escapeHtml(slide.template === "feature" ? t("briefing:limitsThisFeature", { defaultValue: "Feature limits ask each layer's service which features relate to this slide's feature." }) : t("briefing:limitsFocusFeature", { defaultValue: "Feature limits ask each layer's service which features relate to the focus feature." }))
      : pending
        ? escapeHtml(t("briefing:focusNeeded", { defaultValue: "Choose a focus feature above to apply these limits. Until then every feature shows." }))
        : escapeHtml(t("briefing:limitsHint", { defaultValue: "Choose which related features each layer shows, then a focus feature above, for example the ballparks within one state." }));
    const focus = slide.template === "feature" || !main ? "" : this.#focusControl(slide, record, main);
    return `<fieldset class="briefing-field briefing-layers"><legend><span data-i18n="briefing:slideLayers">Slide layers</span> <small>${slide.layers ? t("briefing:setForSlide", { defaultValue: "set for this slide" }) : t("briefing:asTheMapHas", { defaultValue: "as the map has them" })}</small></legend>${focus}${rows}<p class="form-note">${note}</p>${slide.layers ? '<button data-i18n="briefing:leaveLayersAsTheMapHas" type="button" class="briefing-link-button" data-slide-layers-clear>Leave layers as the map has them</button>' : ""}</fieldset>`;
  }

  /**
   * A map slide's focus feature: it scopes the related-layer limits below (and
   * is highlighted on the slide). Typed with suggestions, or clicked on the map.
   */
  #focusControl(slide, record, main) {
    const data = this.api.data();
    if (record) return `<div class="briefing-focus"><span data-i18n="briefing:focusFeature">Focus feature</span><strong>${escapeHtml(data.label(record))}</strong><button data-i18n="briefing:changeOnMap" type="button" data-slide-focus-pick>Change on map</button><button data-i18n="briefing:clear" type="button" class="briefing-link-button" data-slide-focus-clear>Clear</button></div>`;
    const counts = new Map();
    const records = (data.records || []).slice(0, 2000);
    for (const item of records) counts.set(data.label(item), (counts.get(data.label(item)) || 0) + 1);
    this.focusOptions = new Map(records.map((item) => {
      const label = data.label(item);
      return [counts.get(label) > 1 ? `${label} · #${this.#idOf(item)}` : label, this.#idOf(item)];
    }));
    return `<div class="briefing-focus"><label><span><span data-i18n="briefing:focusFeature">Focus feature</span> <small data-i18n="briefing:limitsTheLayersBelowToWhat">limits the layers below to what relates to it</small></span><input list="briefing-focus-${escapeHtml(slide.id)}" data-slide-focus placeholder="${escapeHtml(main.title ? t("briefing:typeToFindIn", { defaultValue: "Type to find a feature in {{layer}}", layer: main.title }) : t("briefing:typeToFind", { defaultValue: "Type to find a feature" }))}"></label><button type="button" data-slide-focus-pick><span aria-hidden="true">⊕</span> <span data-i18n="briefing:pickOnTheMap">Pick on map</span></button>
      <datalist id="briefing-focus-${escapeHtml(slide.id)}">${[...this.focusOptions.keys()].map((value) => `<option value="${escapeHtml(value)}"></option>`).join("")}</datalist></div>`;
  }

  /** A Cinematic slide's Clip and how it plays. The slide keeps its own copy of the Clip. */
  #cinematicSection(slide) {
    const library = this.api.cinematicClips?.() || [];
    const clip = slide.clip || this.api.getCinematicClip?.(slide.clipRef);
    const saved = library.find((item) => item.id === slide.clipRef);
    const stale = Boolean(saved && slide.clip && saved.updatedAt !== slide.clip.updatedAt);
    const choices = [...library, ...(clip && !saved ? [clip] : [])];
    const poster = slide.presentation === "poster";
    const seconds = clip ? clip.playback.durationMs / 1000 : 0;
    const check = (key, label, extra = "") => `<label class="briefing-check"><input type="checkbox" data-slide-clip-flag="${key}"${slide[key] ? " checked" : ""}${extra}> ${label}</label>`;
    return `<fieldset class="briefing-field briefing-clip"><legend data-i18n="briefing:cinematicClip">Cinematic Clip</legend>
      <label><span data-i18n="briefing:clip">Clip</span><select data-slide-clip><option value="">${choices.length ? t("briefing:chooseClip", { defaultValue: "Choose a Clip" }) : t("briefing:noClips", { defaultValue: "No Clips yet: create one in Cinematic mode" })}</option>${choices.map((item) => `<option value="${escapeHtml(item.id)}"${item.id === slide.clipRef ? " selected" : ""}>${escapeHtml(item.title)} · ${(item.playback.durationMs / 1000).toFixed(0)} s${item === clip && !saved ? ` (${t("briefing:keptInSlide", { defaultValue: "kept in this slide" })})` : ""}</option>`).join("")}</select></label>
      ${stale ? '<p class="form-note"><span data-i18n="briefing:clipChanged">The saved Clip has changed since it was added here.</span> <button data-i18n="briefing:useTheSavedVersion" type="button" class="briefing-link-button" data-slide-clip-refresh>Use the saved version</button></p>' : ""}
      ${clip ? `<label><span data-i18n="briefing:showsAs">Shows as</span><select data-slide-clip-presentation><option data-i18n="briefing:interactivePlayback" value="interactive"${poster ? "" : " selected"}>Interactive playback</option><option data-i18n="briefing:posterStillFrame" value="poster"${poster ? " selected" : ""}>Poster (still frame)</option></select></label>
      <div class="briefing-clip__flags">${check("autoplay", t("briefing:playWhenOpens", { defaultValue: "Play when the slide opens" }), poster ? " disabled" : "")}${check("loop", t("briefing:loop", { defaultValue: "Loop" }), poster ? " disabled" : "")}${check("allowExplore", t("briefing:letViewersExplore", { defaultValue: "Let viewers explore the map" }))}</div>
      <label><span><span data-i18n="briefing:posterFrame">Poster frame</span> <small>${t("briefing:secondsRange", { defaultValue: "seconds, 0–{{max}}", max: seconds.toFixed(0) })}</small></span><input type="number" min="0" max="${seconds}" step="0.5" data-slide-clip-poster value="${(clip.posterMs / 1000).toFixed(1).replace(/\.0$/, "")}"></label>
      <p data-i18n="briefing:thisSlideKeepsItsOwnCopy" class="form-note">This slide keeps its own copy of the Clip, so a shared link plays it as captured.</p>` : ""}
    </fieldset>`;
  }

  #renderEditor(host, slide, briefing) {
    const data = this.api.data();
    const record = this.#recordFor(slide);
    const allFields = data.fields?.fields || [];
    const numericFields = data.fields?.numeric || [];
    const fieldOptions = (list, selected, { empty = "" } = {}) => `${empty ? `<option value="">${escapeHtml(empty)}</option>` : ""}${list.map((field) => `<option value="${escapeHtml(field.name)}"${field.name === selected ? " selected" : ""}>${escapeHtml(field.alias || field.name)}</option>`).join("")}`;
    const heading = slide.camera ? Math.round((((slide.camera.heading || 0) % 360) + 360) % 360) : 0;
    const framing = this.#autoFraming(slide);
    const cameraStatus = framing ? (framing.kind === "grid" ? t("briefing:framesGridCell", { defaultValue: "Frames its grid cell" }) : t("briefing:framesMatching", { defaultValue: "Frames matching features" }))
      : slide.camera
      ? `${t("briefing:savedViewZoom", { defaultValue: "Saved view · zoom {{zoom}}", zoom: Number(slide.camera.zoom.toFixed(1)) })}${Math.round(slide.camera.tilt) ? ` · ${t("briefing:tilt", { defaultValue: "tilt {{degrees}}°", degrees: Math.round(slide.camera.tilt) })}` : ""}${heading ? ` · ${t("briefing:heading", { defaultValue: "heading {{degrees}}°", degrees: heading })}` : ""} · ${Number(slide.camera.center[1]).toFixed(3)}, ${Number(slide.camera.center[0]).toFixed(3)}`
      : slide.fit === "feature" ? t("briefing:framesFeature", { defaultValue: "Frames its feature" }) : t("briefing:noViewSaved", { defaultValue: "No map view saved" });
    const blocks = slide.blocks.map((block) => {
      if (block.type === "text") {
        return `<label class="briefing-field"><span>${slide.template === "key-numbers" ? t("briefing:explanation", { defaultValue: "Explanation" }) : t("briefing:narrative", { defaultValue: "Narrative" })} <small data-i18n="briefing:markdownBoldItalicLinkHttps">Markdown: **bold**, *italic*, [link](https://…)</small></span><textarea rows="5" data-block-text="${block.id}" maxlength="4000">${escapeHtml(block.markdown)}</textarea></label>`;
      }
      if (block.type === "facts") {
        const selected = new Set(block.fields);
        const choices = allFields.filter((field) => field.name !== data.layer?.objectIdField);
        return `<fieldset class="briefing-field briefing-facts"><legend><span data-i18n="briefing:factsToShow">Facts to show</span> <small>${block.fields.length}/12</small></legend><div>${choices.map((field) => `<label><input type="checkbox" data-block-fact="${block.id}" value="${escapeHtml(field.name)}"${selected.has(field.name) ? " checked" : ""}${!selected.has(field.name) && block.fields.length >= 12 ? " disabled" : ""}> ${escapeHtml(field.alias || field.name)}</label>`).join("") || '<p data-i18n="briefing:loadTheDatasetToChooseFields" class="form-note">Load the dataset to choose fields.</p>'}</div></fieldset>`;
      }
      if (block.type === "stat") {
        const query = block.queryRef ? briefing.queries[block.queryRef] : null;
        const result = this.#slideStat(slide, block, data, briefing);
        return `<fieldset class="briefing-field briefing-stat" data-stat="${block.id}"><legend data-i18n="briefing:number">Number</legend>
          <label><span data-i18n="briefing:label">Label</span><input data-stat-label="${block.id}" value="${escapeHtml(block.label)}" maxlength="80" placeholder="Active projects" data-i18n-placeholder="briefing:activeProjects"></label>
          <div class="briefing-stat__row"><label><span data-i18n="briefing:statistic">Statistic</span><select data-stat-type="${block.id}">${STAT_TYPES.map((type) => `<option value="${type}"${type === block.stat ? " selected" : ""}>${briefingLabel("stat", type)}</option>`).join("")}</select></label>
          <label><span data-i18n="briefing:ofField">Of field</span><select data-stat-field="${block.id}"${block.stat === "count" ? " disabled" : ""}>${fieldOptions(numericFields, block.field, { empty: t("briefing:chooseNumberField", { defaultValue: "Choose a number field" }) })}</select></label></div>
          <div class="briefing-stat__row"><label><span data-i18n="briefing:onlyWhere">Only where</span><select data-stat-filter-field="${block.id}">${fieldOptions(allFields, query?.field, { empty: t("briefing:allFeatures", { defaultValue: "All features" }) })}</select></label>
          <label><span data-i18n="briefing:condition">Condition</span><select data-stat-filter-op="${block.id}"${query ? "" : " disabled"}>${Object.keys(FILTER_LABELS).map((op) => `<option value="${op}"${query?.op === op ? " selected" : ""}>${briefingLabel("filter", op)}</option>`).join("")}</select></label>
          <label><span data-i18n="briefing:value">Value</span><input data-stat-filter-value="${block.id}" value="${escapeHtml(query?.value ?? "")}"${query && query.op !== "is_not_null" ? "" : " disabled"}></label></div>
          <p class="briefing-stat__preview"><strong>${formatStat(result.value, formatLocale())}</strong> ${slide.dataView ? `<small>${t("briefing:fromLoadedMatching", { defaultValue: "from {{loaded}} loaded matching features; source may be incomplete", loaded: result.loaded.toLocaleString(formatLocale()) })}</small>` : result.sample ? `<small>${t("briefing:fromSample", { defaultValue: "from {{loaded}} loaded of {{total}} (a sample)", loaded: result.loaded.toLocaleString(formatLocale()), total: Number(result.total).toLocaleString(formatLocale()) })}</small>` : `<small>${t("briefing:fromFeatures", { defaultValue: "from {{loaded}} features", loaded: result.loaded.toLocaleString(formatLocale()) })}</small>`}</p>
          ${slide.blocks.filter((item) => item.type === "stat").length > 1 ? `<button data-i18n="briefing:removeThisNumber" type="button" class="briefing-link-button" data-stat-remove="${block.id}">Remove this number</button>` : ""}
        </fieldset>`;
      }
      if (block.type === "list") {
        return `<label class="briefing-field"><span><span data-i18n="briefing:nextSteps">Next steps</span> <small data-i18n="briefing:onePerLine">one per line</small></span><textarea rows="5" data-block-list="${block.id}">${escapeHtml(block.items.join("\n"))}</textarea></label>${this.api.createTask ? `<button data-i18n="briefing:sendTheseAsAFieldTask" type="button" class="briefing-link-button" data-list-task="${block.id}">Send these as a field task →</button>` : ""}`;
      }
      if (block.type === "images") {
        const row = (image, index) => `<div class="briefing-image-row" data-image-row="${index}">
          <img class="briefing-image-row__thumb" src="${escapeHtml(image.url)}" alt="" loading="lazy" referrerpolicy="no-referrer">
          <div class="briefing-image-row__fields">
            <label><span data-i18n="briefing:imageUrl">Image URL</span><input type="url" data-image-url value="${escapeHtml(image.url)}" placeholder="https://…"></label>
            <label><span><span data-i18n="briefing:description">Description</span> <small data-i18n="briefing:readAloudByScreenReaders">read aloud by screen readers</small></span><input data-image-alt value="${escapeHtml(image.alt)}" maxlength="200" placeholder="What the image shows" data-i18n-placeholder="briefing:whatTheImageShows"></label>
            <label><span><span data-i18n="briefing:caption">Caption</span> <small data-i18n="briefing:optional">optional</small></span><input data-image-caption value="${escapeHtml(image.caption)}" maxlength="300"></label>
          </div>
          <div class="briefing-image-row__actions"><button type="button" data-image-move="-1" aria-label="Move image up" data-i18n-aria-label="briefing:moveImageUp"${index ? "" : " disabled"}>↑</button><button type="button" data-image-move="1" aria-label="Move image down" data-i18n-aria-label="briefing:moveImageDown"${index < block.images.length - 1 ? "" : " disabled"}>↓</button><button type="button" data-image-remove aria-label="Remove image" data-i18n-aria-label="briefing:removeImage">×</button></div>
        </div>`;
        return `<fieldset class="briefing-field briefing-images" data-images="${block.id}"><legend><span data-i18n="briefing:images">Images</span> <small>${t("briefing:imagesNote", { defaultValue: "{{used}}/{{max}} · two or more play as a slideshow", used: block.images.length, max: MAX_IMAGES })}</small></legend>
          ${block.images.map(row).join("")}
          ${block.images.length < MAX_IMAGES ? `<div class="briefing-images__add"><input type="url" data-image-new placeholder="Paste an image URL (https://…)" data-i18n-placeholder="briefing:pasteAnImageUrlHttps" aria-label="New image URL" data-i18n-aria-label="briefing:newImageUrl"><button data-i18n="briefing:addImage" type="button" data-image-add>Add image</button></div>` : ""}
          <p data-i18n="briefing:useImagesYouHaveTheRight" class="form-note">Use images you have the right to share. They load from their own website when the slides are shown.</p>
        </fieldset>`;
      }
      if (block.type === "place") {
        return `<label class="briefing-field"><span><span data-i18n="briefing:placeButton">Place button</span> <small>${slide.camera ? t("briefing:opensLinkedPlace", { defaultValue: "opens the linked place on the map" }) : t("briefing:saveViewToLink", { defaultValue: "save a map view above to link a place" })}</small></span><input data-place-label="${block.id}" value="${escapeHtml(block.label)}" maxlength="120" placeholder="Show this place on the map" data-i18n-placeholder="briefing:showThisPlaceOnTheMap"${slide.camera ? "" : " disabled"}></label>`;
      }
      if (block.type === "links") {
        return `<label class="briefing-field"><span><span data-i18n="briefing:links">Links</span> <small data-i18n="briefing:onePerLineLabelHttps">one per line: Label | https://…</small></span><textarea rows="3" data-block-links="${block.id}">${escapeHtml(block.links.map((link) => `${link.label} | ${link.url}`).join("\n"))}</textarea></label>`;
      }
      return "";
    }).join("");
    const statCount = slide.blocks.filter((block) => block.type === "stat").length;
    const type = slideTypeText(slideTypeOf(slide));
    const chooserOpen = this.typeChooserFor === slide.id;
    const tile = (option) => `<button type="button" class="briefing-type__tile${option.kind === "planned" ? " is-planned" : ""}" data-slide-type="${option.id}" aria-pressed="${option.id === type.id}"${option.kind === "planned" ? " disabled" : ""} title="${escapeHtml(option.description)}"><strong>${escapeHtml(option.label)}</strong><small>${escapeHtml(option.kind === "planned" ? t("briefing:comingSoon", { defaultValue: "Coming soon" }) : option.kind === "generator" ? t("briefing:seriesOfSlides", { defaultValue: "Series of slides" }) : option.description)}</small></button>`;
    const typeSection = `<section class="briefing-type" aria-label="Slide type" data-i18n-aria-label="briefing:slideType"><div class="briefing-type__current"><span data-i18n="briefing:slideType">Slide type</span><strong>${escapeHtml(type.label)}</strong><button type="button" class="briefing-type__change" data-slide-type-toggle aria-expanded="${chooserOpen}" aria-controls="slide-type-grid">${chooserOpen ? t("briefing:done", { defaultValue: "Done" }) : t("briefing:changeType", { defaultValue: "Change type" })}</button></div>
      <div class="briefing-type__grid" id="slide-type-grid" data-slide-type-grid${chooserOpen ? "" : " hidden"}>
        <p class="form-note">${this.typeChooserFor === slide.id && !slide.title && !slide.blocks.some((block) => block.markdown) ? t("briefing:whatKind", { defaultValue: "What kind of slide is this? Pick one; you can change it later." }) : t("briefing:changingKeeps", { defaultValue: "Changing type keeps the title, map view and notes." })}</p>
        <div class="briefing-type__tiles">${SLIDE_TYPES.filter((option) => option.kind !== "planned").map(slideTypeText).map(tile).join("")}</div>
        <p data-i18n="briefing:comingSoon" class="briefing-type__soon">Coming soon</p>
        <div class="briefing-type__tiles">${SLIDE_TYPES.filter((option) => option.kind === "planned").map(slideTypeText).map(tile).join("")}</div>
      </div></section>`;
    host.innerHTML = `<header class="briefing-slide-editor__header"><span class="eyebrow">${escapeHtml(t("briefing:slideOfType", { defaultValue: "{{type}} slide", type: type.label }))}</span><button data-i18n="briefing:guide" type="button" class="briefing-link-button" data-slide-guide>Guide</button><button data-i18n="briefing:preview" type="button" class="briefing-link-button" data-slide-preview-one="${slide.id}">Preview</button></header>
      ${typeSection}
      <label class="briefing-field"><span data-i18n="briefing:title">Title</span><input data-slide-title value="${escapeHtml(slide.title)}" maxlength="160" placeholder="Slide title" data-i18n-placeholder="briefing:slideTitle"></label>
      ${["title", "map-narrative", "key-numbers"].includes(slide.template) ? `<label class="briefing-field"><span data-i18n="briefing:subtitle">Subtitle</span><input data-slide-subtitle value="${escapeHtml(slide.subtitle)}" maxlength="160"></label>` : ""}
      ${slide.template === "feature" ? `<p class="form-note">${record ? `${t("briefing:featureIs", { defaultValue: "Feature:" })} <strong>${escapeHtml(data.label(record))}</strong>` : escapeHtml(t("briefing:thisSlidesFeatureIsNotIn", { defaultValue: "This slide's feature is not in the loaded data." }))}</p>` : ""}
      ${slide.template === "cinematic" ? this.#cinematicSection(slide) : ""}
      ${!["key-numbers", "actions", "cinematic"].includes(slide.template) ? `<div class="briefing-field briefing-camera"><span>${slide.template === "media" ? `${t("briefing:linkedPlace", { defaultValue: "Linked place" })} <small data-i18n="briefing:optional">optional</small>` : t("briefing:mapView", { defaultValue: "Map view" })}</span><p>${escapeHtml(slide.template === "media" && !slide.camera ? t("briefing:noPlaceLinked", { defaultValue: "No place linked" }) : cameraStatus)}</p><div><button type="button" data-slide-camera>${slide.template === "media" ? t("briefing:linkCurrentView", { defaultValue: "Link the current map view" }) : t("briefing:useCurrentView", { defaultValue: "Use current map view" })}</button>${slide.template === "media" && slide.camera ? `<button data-i18n="briefing:unlink" type="button" data-slide-unlink>Unlink</button>` : ""}${slide.featureId ? `<button data-i18n="briefing:frameTheFeature" type="button" data-slide-fit>Frame the feature</button>` : ""}${slide.camera || slide.fit ? `<button data-i18n="briefing:show" type="button" data-slide-show-map>Show</button>` : ""}</div></div>` : ""}
      ${slide.generatedBy?.template === "grid-atlas" && Array.isArray(slide.generatedBy.bounds) ? `<label class="briefing-field"><span data-i18n="briefing:gridMapView">Grid map view</span><select data-slide-camera-policy><option data-i18n="briefing:frameItsGridCell" value="fit-features"${slide.generatedBy.cameraPolicy !== "fixed" ? " selected" : ""}>Frame its grid cell</option><option data-i18n="briefing:keepSavedMapView" value="fixed"${slide.generatedBy.cameraPolicy === "fixed" ? " selected" : ""}>Keep saved map view</option></select><small data-i18n="briefing:savingAViewSwitchesThisSlide">Saving a view switches this slide to its saved view.</small></label>` : ""}
      ${slide.dataView && ["timeline", "filter-series"].includes(slide.generatedBy?.template) ? `<label class="briefing-field"><span data-i18n="briefing:dataDrivenMapView">Data-driven map view</span><select data-slide-camera-policy><option data-i18n="briefing:frameMatchingFeatures" value="fit-features"${slide.generatedBy.cameraPolicy !== "fixed" ? " selected" : ""}>Frame matching features</option><option data-i18n="briefing:keepSavedMapView" value="fixed"${slide.generatedBy.cameraPolicy === "fixed" ? " selected" : ""}>Keep saved map view</option></select><small data-i18n="briefing:framingUsesIncludedLoadedFeaturesSource">Framing uses included loaded features; source results may be incomplete.</small></label>` : ""}
      ${["title", "feature", "map-narrative"].includes(slide.template) ? this.#layersSection(slide, record) : ""}
      ${blocks}
      <div class="briefing-editor-content-actions" role="group" aria-label="Add slide content" data-i18n-aria-label="briefing:addSlideContent"><span data-i18n="briefing:addContent">Add content</span>${slide.blocks.some((block) => block.type === "text") ? "" : '<button data-i18n="briefing:narrative" type="button" data-slide-add-content="text">Narrative</button>'}${slide.template === "feature" && !slide.blocks.some((block) => block.type === "facts") ? '<button data-i18n="briefing:featureAttributes" type="button" data-slide-add-content="facts">Feature attributes</button>' : ""}${slide.blocks.some((block) => block.type === "links") ? "" : '<button data-i18n="briefing:links" type="button" data-slide-add-content="links">Links</button>'}</div>
      ${slide.timeline?.frames?.length ? `<details class="briefing-field"><summary data-i18n="briefing:timelineFrameDetails">Timeline frame details</summary><p data-i18n="briefing:draftDescriptionsUseLoadedFeaturesReview" class="form-note">Draft descriptions use loaded features; review them. A dwell time overrides playback speed for that frame.</p>${slide.timeline.frames.map((frame,index) => `<div><label class="briefing-field"><span>${escapeHtml(t("briefing:frameDescription", { defaultValue: "{{frame}} · description", frame: frame.title }))}</span><textarea rows="2" data-frame-narrative="${index}">${escapeHtml(frame.narrative || "")}</textarea></label><label class="briefing-field"><span data-i18n="briefing:dwellInMillisecondsOptional">Dwell in milliseconds (optional)</span><input type="number" min="250" max="60000" step="250" data-frame-dwell="${index}" value="${Number.isInteger(frame.dwellMs) ? frame.dwellMs : ""}"></label></div>`).join("")}</details>` : ""}
      ${slide.generatedBy?.template === "timeline" && !slide.timeline ? `<label class="briefing-field"><span data-i18n="briefing:timelineDwellInMillisecondsOptional">Timeline dwell in milliseconds (optional)</span><input type="number" min="250" max="60000" step="250" data-slide-dwell value="${Number.isInteger(slide.generatedBy.dwellMs) ? slide.generatedBy.dwellMs : ""}"></label>` : ""}
      ${slide.template === "key-numbers" && statCount < 4 ? `<button data-i18n="briefing:addANumber" type="button" class="briefing-link-button" data-stat-add>+ Add a number</button>` : ""}
      <label class="briefing-field"><span><span data-i18n="briefing:presenterNotes">Presenter notes</span> <small data-i18n="briefing:notShownOnTheSlide">not shown on the slide</small></span><textarea rows="3" data-slide-notes>${escapeHtml(slide.notes)}</textarea></label>`;
  }

  #bind(container) {
    const on = (selector, event, handler) => container.querySelectorAll(selector).forEach((element) => element.addEventListener(event, (domEvent) => handler(element, domEvent)));
    const slideId = this.selectedSlideId;
    on("[data-slide-guide]", "click", () => {
      const slide = this.briefing.slides.find((item) => item.id === slideId);
      if (!slide) return;
      const template = SLIDE_TEMPLATES.find((item) => item.id === slide.template);
      const describe = (title, selector, description) => ({ title, desktop: selector, mobile: selector, description });
      const steps = [describe(`${template?.label || "Slide"} slide`, "[data-slide-editor]", template?.description || "Edit this slide in the workspace.")];
      steps.push(describe("Give it a title", "[data-slide-title]", "Name the slide and add a subtitle when available."));
      const content = slide.template === "key-numbers" ? "[data-stat-label]" : slide.template === "actions" ? "[data-block-list]" : slide.template === "feature" ? ".briefing-facts" : "[data-block-text]";
      if (container.querySelector(content)) steps.push(describe("Shape the content", content, slide.template === "key-numbers" ? "Choose each statistic and its source field, then review the loaded-data result." : slide.template === "actions" ? "Add next steps and links for your audience." : slide.template === "feature" ? "Choose the feature attributes to show on this slide." : "Write the narrative your audience will read."));
      if (container.querySelector(".briefing-camera")) steps.push(describe("Set the map view", ".briefing-camera", "Adjust the map with its navigation and camera tools, then save the current map view for this slide."));
      steps.push(describe("Preview your slide", "[data-slide-preview-one]", "Preview the slide, then return to the workspace to continue editing."));
      startWorkspaceWalkthrough({ steps, label: `${template?.label || "Slide"} slide guide`, mobile: () => this.api.compact?.() ?? false });
    });
    on("[data-slide-add-content]", "click", (button) => {
      const slide = this.briefing.slides.find((item) => item.id === slideId);
      const type = button.dataset.slideAddContent;
      if (!slide || slide.blocks.some((block) => block.type === type)) return;
      const block = type === "text" ? { type, markdown: "" } : type === "facts" && slide.template === "feature" ? { type, fields: [] } : type === "links" ? { type, links: [] } : null;
      if (block) this.#save(updateSlide(this.briefing, slideId, { blocks: [...slide.blocks, block] }));
    });
    // Issue links live in a host that refreshes while typing, so one delegated listener serves them.
    on("[data-slides-issues]", "click", (_host, event) => {
      const button = event.target.closest("[data-issue-slide]");
      if (!button) return;
      this.selectedSlideId = button.dataset.issueSlide;
      this.openTemplate = null;
      this.render();
      this.api.openInspector?.();
    });
    on("[data-slide-select]", "click", (button) => {
      this.selectedSlideId = button.dataset.slideSelect;
      this.openTemplate = null;
      this.render();
      const slide = this.briefing.slides.find((item) => item.id === this.selectedSlideId);
      if (slide && (slide.camera || slide.fit)) void this.showSlideMap(slide);
    });
    on("[data-add-slide]", "click", () => this.#addNewSlide());
    on("[data-slides-add-included]", "click", () => this.addIncluded());
    on("[data-slide-move]", "click", (button) => this.#save(moveSlide(this.briefing, button.dataset.slideId, Number(button.dataset.slideMove))));
    on("[data-slide-duplicate]", "click", (button) => this.#save(duplicateSlide(this.briefing, button.dataset.slideDuplicate)));
    on("[data-slide-hide]", "click", (button) => {
      const slide = this.briefing.slides.find((item) => item.id === button.dataset.slideHide);
      if (slide) this.#save(updateSlide(this.briefing, slide.id, { hidden: !slide.hidden }));
    });
    on("[data-slide-delete]", "click", (button) => {
      const briefing = this.briefing;
      const index = briefing.slides.findIndex((slide) => slide.id === button.dataset.slideDelete);
      const slide = briefing.slides[index];
      if (!slide || !globalThis.confirm?.(`Delete “${slide.title || "Untitled slide"}”? This cannot be undone.`)) return;
      if (this.selectedSlideId === slide.id) this.selectedSlideId = briefing.slides[index + 1]?.id || briefing.slides[index - 1]?.id || null;
      this.#save(removeSlide(briefing, slide.id));
    });
    on("[data-slides-transition]", "change", (select) => this.#save({ ...this.briefing, transition: select.value }, { render: false }));
    on("[data-slides-preview]", "click", () => this.openPlayer(this.briefing.slides.find((slide) => !slide.hidden)?.id));
    on("[data-slides-share]", "click", () => this.api.share?.());
    on("[data-slides-tour]", "click", () => this.#toTour());
    on("[data-series-preview]", "click", () => {
      const output = container.querySelector("[data-series-results]");
      try {
        const data = this.api.data();
        const records = data.useAll ? data.visibleRecords : data.records.filter((record) => data.selectedIds.has(this.#idOf(record)));
        const preview = previewFilterSeries({ field: container.querySelector("[data-series-field]").value, fields: data.fields?.fields || [], records, availableSlides: MAX_SLIDES - this.briefing.slides.length });
        output.innerHTML = `<p>${t("briefing:potentialSlides", { defaultValue: "{{slides}} potential slides from {{features}} loaded, included features.", slides: preview.subsets.length, features: preview.recordCount })}</p><ul>${preview.subsets.map((subset) => `<li>${escapeHtml(subset.title)} — ${t("briefing:loadedFeatures", { defaultValue: "{{count}} loaded features", defaultValue_one: "{{count}} loaded feature", count: subset.count })}</li>`).join("")}</ul>${preview.warnings.map((warning) => `<p class="form-note">${escapeHtml(warning)}</p>`).join("")}`;
      } catch (error) { output.textContent = error.message; }
    });
    on("[data-series-create]", "click", () => {
      try {
        const data = this.api.data();
        const records = data.useAll ? data.visibleRecords : data.records.filter((record) => data.selectedIds.has(this.#idOf(record)));
        const { briefing, preview } = generateFilterSeries({ briefing: this.briefing, field: container.querySelector("[data-series-field]").value, fields: data.fields?.fields || [], records, layerRef: briefingLayerRef(this.api.mapController, data.layer), camera: this.#currentCamera() });
        this.selectedSlideId = briefing.slides[this.briefing.slides.length]?.id || this.selectedSlideId;
        this.#save(briefing);
        this.api.notify?.(t("briefing:addedFilteredSlides", { defaultValue: "Added {{slides}} filtered slides. Categories are based on loaded, included features.", slides: preview.subsets.length }));
      } catch (error) { container.querySelector("[data-series-results]").textContent = error.message; }
    });
    const spatialBriefOptions = () => {
      const data = this.api.data();
      return {
        briefing:this.briefing,
        layerRef:briefingLayerRef(this.api.mapController, data.layer),
        camera:this.#currentCamera(),
        fields:data.fields?.fields || [],
        records:data.useAll ? data.visibleRecords : data.records.filter((record) => data.selectedIds.has(this.#idOf(record))),
        geometryType:data.layer?.geometryType,
        groupBy:container.querySelector("[data-spatial-brief-group]").value,
        heightField:container.querySelector("[data-spatial-brief-height]").value,
        slotMeters:container.querySelector("[data-spatial-brief-slot]").value,
        gapMeters:container.querySelector("[data-spatial-brief-gap]").value,
        scale:container.querySelector("[data-spatial-brief-scale]").value,
      };
    };
    on("[data-spatial-brief-preview]", "click", () => {
      const output = container.querySelector("[data-spatial-brief-results]");
      try {
        if (!this.api.mapController.getCapabilities().includes("spatial-chart-3d")) throw new Error("Switch to the MapLibre or ArcGIS engine to create 3D spatial chart scenes.");
        const { preview } = generateSpatialChartBrief(spatialBriefOptions());
        output.innerHTML = `<p><strong data-i18n="briefing:5Scenes">5 scenes</strong> · ${t("briefing:verticalGroups", { defaultValue: "{{groups}} vertical groups · source-footprint fast display", groups: preview.groups })}</p><ol><li data-i18n="briefing:overviewFlatGeography">Overview — flat geography</li><li data-i18n="briefing:magnitudeAttributeHeight">Magnitude — attribute height</li><li data-i18n="briefing:historyEqualChronologicalSlots">History — equal chronological slots</li><li data-i18n="briefing:accumulationOrderedFootprintSlabs">Accumulation — ordered footprint slabs</li><li data-i18n="briefing:conclusionReturnToGeography">Conclusion — return to geography</li></ol>`;
      } catch (error) { output.textContent = error.message; }
    });
    on("[data-spatial-brief-create]", "click", () => {
      const output = container.querySelector("[data-spatial-brief-results]");
      try {
        if (!this.api.mapController.getCapabilities().includes("spatial-chart-3d")) throw new Error("Switch to the MapLibre or ArcGIS engine to create 3D spatial chart scenes.");
        const original = this.briefing;
        const { briefing, preview } = generateSpatialChartBrief(spatialBriefOptions());
        this.selectedSlideId = briefing.slides[original.slides.length].id;
        this.#save(briefing);
        this.api.notify?.(t("briefing:addedScenes", { defaultValue: "Added {{slides}} 3D Spatial Chart scenes. Review the virtual-Z legend before sharing.", slides: preview.slides }));
      } catch (error) { output.textContent = error.message; }
    });
    // The grid covers the included features, every loaded feature, or the area on screen.
    const gridOptions = () => {
      const data = this.api.data();
      const area = container.querySelector('[data-grid-area]')?.value || 'included';
      const included = data.useAll ? data.visibleRecords : data.records.filter(record => data.selectedIds.has(this.#idOf(record)));
      const bounds = area === 'view' ? this.#viewBounds() : null;
      if (area === 'view' && !bounds) throw new Error('The map view is not ready yet.');
      return { records: area === 'included' ? included : data.records, ...(bounds ? { bounds } : {}), rows:container.querySelector('[data-grid-rows]').value, columns:container.querySelector('[data-grid-columns]').value, targetCells:container.querySelector('[data-grid-sizing]').value === 'target' ? Number(container.querySelector('[data-grid-target]').value) : null, order:container.querySelector('[data-grid-order]').value, skipEmpty:container.querySelector('[data-grid-skip]').checked, countMode:container.querySelector('[data-grid-count]').value };
    };
    const syncGridArea = () => {
      const select = container.querySelector('[data-grid-area]'); const note = container.querySelector('[data-grid-area-note]');
      if (!select || !note) return;
      const data = this.api.data();
      const included = data.useAll ? data.visibleRecords.length : data.selectedIds.size;
      const tilted = (this.api.mapController.getViewState?.()?.tilt || 0) > 5;
      note.textContent = select.value === 'included' ? t("briefing:gridIncluded", { defaultValue: "{{count}} included features; choose rows in the data table to change them.", defaultValue_one: "{{count}} included feature; choose rows in the data table to change it.", count: included })
        : select.value === 'all' ? `${data.records.length} loaded feature${data.records.length === 1 ? '' : 's'}.`
        : `Move the map to the area you want, then preview.${tilted ? ' The map is tilted: the area includes the horizon, so flatten it (2D) for an exact area.' : ''}`;
    };
    on('[data-grid-area]', 'change', syncGridArea); syncGridArea();
    on('[data-grid-sizing]', 'change', select => { container.querySelector('[data-grid-target-wrap]').hidden = select.value !== 'target'; container.querySelector('[data-grid-rows]').disabled = select.value === 'target'; container.querySelector('[data-grid-columns]').disabled = select.value === 'target'; });
    on('[data-grid-preview]', 'click', () => {
      const output=container.querySelector('[data-grid-results]');
      try {
        const preview=previewGridAtlas({...gridOptions(),availableSlides:MAX_SLIDES-this.briefing.slides.length});
        const [w,s,e,n]=preview.bounds;
        output.innerHTML=`<p>${t("briefing:gridSummary", { defaultValue: "{{slides}} slides · {{rows}} × {{columns}} grid · loaded features in the area: {{features}}", slides: preview.cells.length, rows: preview.rows, columns: preview.columns, features: preview.recordCount })} · ${s.toFixed(2)}°, ${w.toFixed(2)}° – ${n.toFixed(2)}°, ${e.toFixed(2)}°</p><ol>${preview.cells.map(cell=>`<li>${escapeHtml(cell.id)} — ${t("briefing:cellCounts", { defaultValue: "{{assigned}} assigned · {{intersecting}} intersecting", assigned: cell.assigned, intersecting: cell.intersecting })}</li>`).join('')}</ol>`;
      } catch (error) { output.textContent=error.message; }
    });
    on('[data-grid-create]', 'click', () => {
      try {
        const original=this.briefing;
        const {briefing,preview}=generateGridAtlas({...gridOptions(),briefing:original,layerRef:briefingLayerRef(this.api.mapController,this.api.data().layer),camera:this.#currentCamera()});
        if (!preview.cells.length) throw new Error('No cells to generate.');
        this.selectedSlideId=briefing.slides[original.slides.length].id;
        this.#save(briefing);
        this.api.notify?.(t("briefing:addedGridSlides", { defaultValue: "Added {{slides}} Grid Atlas slides. Counts use loaded features.", slides: preview.cells.length }));
      } catch (error) { container.querySelector('[data-grid-results]').textContent=error.message; }
    });
    const optionsMessage = (count, presentation) => presentation === 'single-slide' ? t("briefing:addedTimeline", { defaultValue: "Added an interactive timeline with {{frames}} frames.", frames: count }) : t("briefing:addedTimelineSlides", { defaultValue: "Added {{slides}} timeline slides. Counts were previewed from loaded features only.", slides: count });
    const timelineOptions = () => {
      const data = this.api.data();
      const field = container.querySelector("[data-timeline-field]");
      const kind = field.selectedOptions[0]?.dataset.kind || 'year';
      return { kind, timeZone:container.querySelector("[data-timeline-timezone]").value.trim() || "UTC", stat:container.querySelector("[data-timeline-stat]").value, statField:container.querySelector("[data-timeline-stat-field]").value, narration:container.querySelector("[data-timeline-narration]").checked, presentationMode:container.querySelector("[data-timeline-presentation]").value, field: field.value, endField:container.querySelector("[data-timeline-end-field]").value, fields: data.fields?.fields || [], records: data.useAll ? data.visibleRecords : data.records.filter((record) => data.selectedIds.has(this.#idOf(record))), start: container.querySelector(kind === 'date' ? "[data-timeline-date-start]" : "[data-timeline-start]").value, end: container.querySelector(kind === 'date' ? "[data-timeline-date-end]" : "[data-timeline-end]").value, step: container.querySelector("[data-timeline-step]").value, unit:container.querySelector("[data-timeline-unit]").value, rolling:container.querySelector("[data-timeline-rolling]").value, mode: container.querySelector("[data-timeline-mode]").value };
    };
    const syncTimelineOptions = () => {
      const field = container.querySelector("[data-timeline-field]");
      const isDate = field.selectedOptions[0]?.dataset.kind === 'date';
      container.querySelector("[data-timeline-years]").hidden = isDate;
      container.querySelector("[data-timeline-dates]").hidden = !isDate;
      const mode = container.querySelector("[data-timeline-mode]").value;
      container.querySelector("[data-timeline-rolling-wrap]").hidden = mode !== 'rolling';
      container.querySelector("[data-timeline-end-field-wrap]").hidden = mode !== 'validity';
    };
    on("[data-timeline-stat]", "change", select => { container.querySelector("[data-timeline-stat-field-wrap]").hidden = !select.value; });
    on("[data-timeline-field]", "change", syncTimelineOptions);
    on("[data-timeline-mode]", "change", syncTimelineOptions);
    on("[data-timeline-preview]", "click", async () => {
      const output = container.querySelector("[data-timeline-results]");
      const epoch = ++this.timelinePreviewEpoch;
      try {
        const options = timelineOptions();
        const preview = (options.kind === "date" ? previewDateTimeline : previewTimeline)({ ...options, availableSlides: options.presentationMode === "single-slide" && this.briefing.slides.length < MAX_SLIDES ? MAX_SLIDES : MAX_SLIDES - this.briefing.slides.length });
        const source = container.querySelector("[data-timeline-source]").checked;
        let frames = preview.frames;
        if (source) {
          output.textContent = t("briefing:queryingSource", { defaultValue: "Querying source for timeline statistics…" });
          const data = this.api.data();
          const url = briefingLayerRef(this.api.mapController, data.layer);
          if (!url) throw new Error('No source layer is available.');
          const requests = frames.map(frame => ({ url, filter:frame.filter, fields:options.fields, baseWhere:data.layer?.where || '', stat:options.stat, statField:options.statField }));
          const results = await this.timelineSourceCache.prefetch(requests);
          if (epoch !== this.timelinePreviewEpoch || !container.isConnected) return;
          frames = frames.map((frame, index) => ({ ...frame, ...results[index] }));
        }
        const max = Math.max(1, ...frames.map(frame => frame.count));
        output.innerHTML = `<p><strong>${t("briefing:frames", { defaultValue: "{{frames}} frames", frames: frames.length })}</strong> · ${source ? t("briefing:completeSource", { defaultValue: "Complete source, with layer filter" }) : t("briefing:loadedIncluded", { defaultValue: "{{features}} loaded, included features", features: preview.recordCount })}</p><div class="timeline-preview-chart" aria-label="Feature counts by timeline frame" data-i18n-aria-label="briefing:featureCountsByTimelineFrame">${frames.map(frame => `<div class="timeline-preview-chart__row"><span>${escapeHtml(frame.title)}</span><span class="timeline-preview-chart__track" aria-hidden="true"><span style="width:${Math.max(0, Math.min(100, frame.count / max * 100))}%"></span></span><strong>${frame.count.toLocaleString(formatLocale())}</strong>${source && options.stat ? `<small>${escapeHtml(briefingLabel("stat", options.stat))}: ${frame.value == null ? '—' : Number(frame.value).toLocaleString(formatLocale())}</small>` : ''}</div>`).join("")}</div>${source ? '<p data-i18n="briefing:sourceResultsAreCachedForUp" class="form-note">Source results are cached for up to one minute. Slide statistics and draft descriptions still use loaded features.</p>' : preview.warnings.map(warning => `<p class="form-note">${escapeHtml(warning)}</p>`).join("")}`;
      } catch (error) { if (epoch === this.timelinePreviewEpoch) output.textContent = error.message; }
    });
    on("[data-timeline-create]", "click", () => {
      try {
        const original = this.briefing;
        const options = timelineOptions();
        const {briefing, preview} = generateTimeline({...options, briefing:original, layerRef:briefingLayerRef(this.api.mapController, this.api.data().layer), camera:this.#currentCamera()});
        this.selectedSlideId = briefing.slides[original.slides.length].id;
        this.#save(briefing);
        this.api.notify?.(optionsMessage(preview.frames.length, options.presentationMode));
      } catch (error) { container.querySelector("[data-timeline-results]").textContent = error.message; }
    });
    on("[data-slides-generate]", "click", () => this.api.generate());
    on("[data-slides-ai]", "click", async (button) => {
      button.disabled = true;
      delete button.dataset.i18n;
      button.textContent = t("briefing:writing", { defaultValue: "Writing…" });
      await this.api.describeWithAi?.();
    });
    on("[data-list-task]", "click", (button) => {
      const slide = this.briefing.slides.find((item) => item.id === slideId);
      const block = slide?.blocks.find((item) => item.id === button.dataset.listTask);
      // Typing saves after a pause, so read the box itself for the latest items.
      const typed = container.querySelector(`[data-block-list="${button.dataset.listTask}"]`)?.value.split("\n").map((item) => item.trim()).filter(Boolean);
      const items = typed?.length ? typed : block?.items || [];
      if (!items.length) return this.api.notify?.(t("briefing:writeStepsFirst", { defaultValue: "Write the next steps first, one per line." }));
      if (slide) this.#sendAsTask(slide, items);
    });
    on("[data-slide-preview-one]", "click", (button) => this.openPlayer(button.dataset.slidePreviewOne));
    on("[data-slide-title]", "input", (input) => {
      const item = container.querySelector(".briefing-slide-item.is-selected strong");
      if (item) item.textContent = input.value || untitled();
      this.#saveSoon((briefing) => updateSlide(briefing, slideId, { title: input.value }));
    });
    on("[data-slide-subtitle]", "input", (input) => this.#saveSoon((briefing) => updateSlide(briefing, slideId, { subtitle: input.value })));
    on("[data-slide-notes]", "input", (input) => this.#saveSoon((briefing) => updateSlide(briefing, slideId, { notes: input.value })));
    const validatedDwell = input => {
      const value = Number(input.value);
      if (!input.value) return null;
      if (!Number.isInteger(value) || value < 250 || value > 60000) { this.api.notify?.(t("briefing:dwellRange", { defaultValue: "Dwell time must be between 250 and 60,000 milliseconds." })); return undefined; }
      return value;
    };
    on("[data-frame-dwell]", "change", input => {
      const value = validatedDwell(input); if (value === undefined) return;
      const briefing = this.briefing, slide = briefing.slides.find(item => item.id === slideId);
      if (!slide?.timeline?.frames) return;
      const frames = slide.timeline.frames.map((frame,index) => index === Number(input.dataset.frameDwell) ? {...frame, dwellMs:value} : frame);
      this.#save(updateSlide(briefing,slideId,{timeline:{...slide.timeline,frames}}), {render:false});
    });
    on("[data-slide-dwell]", "change", input => {
      const value = validatedDwell(input); if (value === undefined) return;
      const briefing = this.briefing, slide = briefing.slides.find(item => item.id === slideId);
      if (slide?.generatedBy) this.#save(updateSlide(briefing,slideId,{generatedBy:{...slide.generatedBy,dwellMs:value}}), {render:false});
    });
    on("[data-frame-narrative]", "input", input => this.#saveSoon(briefing => {
      const slide = briefing.slides.find(item => item.id === slideId);
      if (!slide?.timeline?.frames) return briefing;
      const frames = slide.timeline.frames.map((frame,index) => index === Number(input.dataset.frameNarrative) ? {...frame, narrative:input.value.slice(0,2000)} : frame);
      return updateSlide(briefing, slideId, {timeline:{...slide.timeline,frames}});
    }));
    on("[data-block-text]", "input", (input) => this.#saveSoon((briefing) => updateBlock(briefing, slideId, input.dataset.blockText, { markdown: input.value })));
    on("[data-block-list]", "input", (input) => this.#saveSoon((briefing) => updateBlock(briefing, slideId, input.dataset.blockList, { items: input.value.split("\n").map((line) => line.trim()).filter(Boolean) })));
    // Images: rows are read back in order, so editing, reordering and removal share one path.
    const readImages = (fieldset) => [...fieldset.querySelectorAll("[data-image-row]")].map((row) => ({ url: row.querySelector("[data-image-url]").value.trim(), alt: row.querySelector("[data-image-alt]").value, caption: row.querySelector("[data-image-caption]").value }));
    const saveImages = (fieldset, images, render = true) => {
      const next = updateBlock(this.briefing, slideId, fieldset.dataset.images, { images });
      if (render) this.#save(next); else { this.#save(next, { render: false }); this.#refreshIssues(); }
    };
    on("[data-images]", "change", (fieldset, event) => {
      if (event.target.matches("[data-image-url]")) {
        if (event.target.value.trim() && !safeUrl(event.target.value)) { this.api.notify?.(t("briefing:imageAddress", { defaultValue: "Use an image address that starts with https://" })); return; }
        saveImages(fieldset, readImages(fieldset).filter((image) => image.url));
      }
    });
    on("[data-images]", "input", (fieldset, event) => {
      if (event.target.matches("[data-image-alt], [data-image-caption]")) {
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => saveImages(fieldset, readImages(fieldset), false), 250);
      }
    });
    on("[data-images]", "click", (fieldset, event) => {
      const button = event.target.closest("button");
      if (!button) return;
      const images = readImages(fieldset);
      const index = Number(button.closest("[data-image-row]")?.dataset.imageRow);
      if (button.matches("[data-image-add]")) {
        const input = fieldset.querySelector("[data-image-new]");
        const url = safeUrl(input.value);
        if (!url) { this.api.notify?.(t("briefing:pasteImageAddress", { defaultValue: "Paste an image address that starts with https://" })); input.focus(); return; }
        saveImages(fieldset, [...images, { url, alt: "", caption: "" }]);
        [...((this.inspector || this.container)?.querySelectorAll("[data-image-alt]") || [])].pop()?.focus();
      } else if (button.matches("[data-image-remove]")) {
        images.splice(index, 1); saveImages(fieldset, images);
      } else if (button.matches("[data-image-move]")) {
        const to = index + Number(button.dataset.imageMove);
        if (to < 0 || to >= images.length) return;
        [images[index], images[to]] = [images[to], images[index]]; saveImages(fieldset, images);
      }
    });
    on("[data-image-new]", "keydown", (input, event) => { if (event.key === "Enter") { event.preventDefault(); input.closest("[data-images]")?.querySelector("[data-image-add]")?.click(); } });
    on("[data-place-label]", "input", (input) => this.#saveSoon((briefing) => updateBlock(briefing, slideId, input.dataset.placeLabel, { label: input.value })));
    on("[data-slide-unlink]", "click", () => this.#save(updateSlide(this.briefing, slideId, { camera: null, fit: null })));
    on("[data-block-links]", "change", (input) => {
      const links = input.value.split("\n").map((line) => {
        const [label, url] = line.includes("|") ? line.split("|") : [line, line];
        return { label: label.trim(), url: safeUrl(url) };
      }).filter((link) => link.url);
      this.#save(updateBlock(this.briefing, slideId, input.dataset.blockLinks, { links }));
    });
    on("[data-block-fact]", "change", (input) => {
      const block = this.briefing.slides.find((item) => item.id === slideId)?.blocks.find((item) => item.id === input.dataset.blockFact);
      if (!block) return;
      const fields = input.checked ? [...block.fields, input.value] : block.fields.filter((field) => field !== input.value);
      this.#save(updateBlock(this.briefing, slideId, block.id, { fields }));
    });
    on("[data-slide-type-toggle]", "click", () => { this.typeChooserFor = this.typeChooserFor === slideId ? null : slideId; this.render(); });
    on("[data-slide-type]", "click", (button) => this.#chooseSlideType(slideId, button.dataset.slideType));
    on("[data-slide-camera]", "click", () => {
      this.selectedSlideId = slideId;
      this.saveCameraToSelected();
    });
    // on() passes the element; the policy decides whether the slide frames itself or keeps its saved view.
    on("[data-slide-camera-policy]", "change", (select) => {
      const slide = this.briefing.slides.find(item => item.id === slideId);
      if (!slide?.generatedBy) return;
      this.#save(updateSlide(this.briefing, slideId, {generatedBy:{...slide.generatedBy, cameraPolicy:select.value}}));
      const updated = this.briefing.slides.find(item => item.id === slideId);
      if (updated) void this.showSlideMap(updated);
    });
    // Other layers: any change records every row, so the slide says exactly what shows.
    const saveLayers = () => {
      const layers = [...container.querySelectorAll("[data-slide-layer]")].map((row) => {
        const type = row.querySelector("[data-slide-layer-relation]")?.value || "";
        const distance = Number(row.querySelector("[data-slide-layer-distance]")?.value);
        const relation = type ? {
          type,
          ...(distance > 0 ? { distance, units: row.querySelector("[data-slide-layer-units]")?.value || "meters" } : {}),
          ...(type === "relation" ? { relationParameter: row.querySelector("[data-slide-layer-pattern]")?.value.trim() || "" } : {}),
        } : null;
        return { layer: row.dataset.slideLayer, visible: row.querySelector("[data-slide-layer-visible]").checked, ...(relation ? { relation } : {}) };
      });
      this.#save(updateSlide(this.briefing, slideId, { layers }));
      const slide = this.briefing.slides.find((item) => item.id === slideId);
      if (slide) void this.applySlideLayers(slide);
    };
    on("[data-slide-layer] input, [data-slide-layer] select", "change", saveLayers);
    // Cinematic slides: a Clip is copied in when chosen, so the slide plays it as captured.
    const cinematicSlide = () => this.briefing.slides.find((item) => item.id === slideId);
    const useClip = (clip) => this.#save(updateSlide(this.briefing, slideId, clip ? { clipRef: clip.id, clip: structuredClone(clip) } : { clipRef: null, clip: undefined }));
    on("[data-slide-clip]", "change", (select) => useClip((this.api.cinematicClips?.() || []).find((item) => item.id === select.value) || (cinematicSlide()?.clip?.id === select.value ? cinematicSlide().clip : null)));
    on("[data-slide-clip-refresh]", "click", () => useClip((this.api.cinematicClips?.() || []).find((item) => item.id === cinematicSlide()?.clipRef)));
    on("[data-slide-clip-presentation]", "change", (select) => this.#save(updateSlide(this.briefing, slideId, { presentation: select.value })));
    on("[data-slide-clip-flag]", "change", (input) => this.#save(updateSlide(this.briefing, slideId, { [input.dataset.slideClipFlag]: input.checked })));
    on("[data-slide-clip-poster]", "change", (input) => {
      const slide = cinematicSlide();
      const clip = slide?.clip || this.api.getCinematicClip?.(slide?.clipRef);
      if (!clip) return;
      const posterMs = Math.min(clip.playback.durationMs, Math.max(0, (Number(input.value) || 0) * 1000));
      this.#save(updateSlide(this.briefing, slideId, { clipRef: clip.id, clip: { ...structuredClone(clip), posterMs } }));
    });
    // A limit needs something to relate to: send people to the focus feature when there is none.
    on("[data-slide-layer-relation]", "change", (select) => {
      const slide = this.briefing.slides.find((item) => item.id === slideId);
      if (!select.value || this.#recordFor(slide)?.geometry) return;
      this.api.notify?.(t("briefing:nowChooseFocus", { defaultValue: "Now choose a focus feature (type a name or pick it on the map) to apply this limit." }));
      requestAnimationFrame(() => {
        const input = container.querySelector("[data-slide-focus]");
        input?.scrollIntoView?.({ block: "center", behavior: "smooth" });
        input?.focus({ preventScroll: true });
      });
    });
    const setFocus = (id) => {
      if (!id) return;
      this.#save(updateSlide(this.briefing, slideId, { featureId: id }));
      const slide = this.briefing.slides.find((item) => item.id === slideId);
      const record = this.#recordFor(slide);
      const limited = slide?.layers?.some((entry) => entry.relation);
      this.api.notify?.(`${t("briefing:focusSet", { defaultValue: "Focus feature: {{name}}.", name: record ? this.api.data().label(record) : id })} ${limited ? t("briefing:limitsApply", { defaultValue: "Layer limits now apply to it." }) : t("briefing:chooseRelated", { defaultValue: "Choose which related features each layer shows." })}`);
      if (record) this.api.mapController.highlightFeature?.(record, { pulse: true });
      if (slide && limited) void this.applySlideLayers(slide, record);
    };
    on("[data-slide-focus]", "change", (input) => {
      const id = this.focusOptions?.get(input.value);
      if (id) setFocus(id); else if (input.value.trim()) this.api.notify?.(t("briefing:chooseSuggested", { defaultValue: "Choose one of the suggested features, or pick it on the map." }));
    });
    on("[data-slide-focus-pick]", "click", () => this.api.pickFeature?.((id) => setFocus(id)));
    on("[data-slide-focus-clear]", "click", () => {
      const slide = this.briefing.slides.find((item) => item.id === slideId);
      // Limits stay as chosen; without a focus feature they simply show every feature.
      this.#save(updateSlide(this.briefing, slideId, { featureId: null }));
      if (slide) void this.applySlideLayers({ ...slide, featureId: null }, null);
      this.api.mapController.clearFeatureHighlight?.();
    });
    on("[data-slide-layers-clear]", "click", () => {
      this.#save(updateSlide(this.briefing, slideId, { layers: undefined }));
      void this.restoreLayers();
    });
    on("[data-slide-fit]", "click", () => this.#save(updateSlide(this.briefing, slideId, { camera: null, fit: "feature" })));
    on("[data-slide-show-map]", "click", () => {
      const slide = this.briefing.slides.find((item) => item.id === slideId);
      if (slide) void this.showSlideMap(slide);
    });
    // Numbers: each statistic keeps its own named query, so the same filter is reused wherever it is shown.
    on("[data-stat-label]", "input", (input) => this.#saveSoon((briefing) => updateBlock(briefing, slideId, input.dataset.statLabel, { label: input.value })));
    on("[data-stat-type]", "change", (select) => this.#save(updateBlock(this.briefing, slideId, select.dataset.statType, { stat: select.value })));
    on("[data-stat-field]", "change", (select) => this.#save(updateBlock(this.briefing, slideId, select.dataset.statField, { field: select.value || null })));
    const setQuery = (blockId, change) => {
      const briefing = this.briefing;
      const block = briefing.slides.find((item) => item.id === slideId)?.blocks.find((item) => item.id === blockId);
      if (!block) return;
      const name = block.queryRef || `q-${blockId}`;
      const next = change(briefing.queries[name] || null);
      const queries = { ...briefing.queries };
      if (next) queries[name] = next;
      else delete queries[name];
      this.#save(updateBlock({ ...briefing, queries }, slideId, blockId, { queryRef: next ? name : null }));
    };
    on("[data-stat-filter-field]", "change", (select) => setQuery(select.dataset.statFilterField, (query) => (select.value ? { op: query?.op || "eq", field: select.value, value: query?.value ?? "" } : null)));
    on("[data-stat-filter-op]", "change", (select) => setQuery(select.dataset.statFilterOp, (query) => (query ? { ...query, op: select.value } : null)));
    on("[data-stat-filter-value]", "change", (input) => setQuery(input.dataset.statFilterValue, (query) => (query ? { ...query, value: input.value } : null)));
    on("[data-stat-add]", "click", () => {
      const slide = this.briefing.slides.find((item) => item.id === slideId);
      if (!slide) return;
      const textIndex = slide.blocks.findIndex((block) => block.type === "text");
      const blocks = [...slide.blocks];
      blocks.splice(textIndex >= 0 ? textIndex : blocks.length, 0, { type: "stat", stat: "count", field: null, queryRef: null, label: "" });
      this.#save(updateSlide(this.briefing, slideId, { blocks }));
    });
    on("[data-stat-remove]", "click", (button) => {
      const slide = this.briefing.slides.find((item) => item.id === slideId);
      if (slide) this.#save(updateSlide(this.briefing, slideId, { blocks: slide.blocks.filter((block) => block.id !== button.dataset.statRemove) }));
    });
  }

  #slideStat(slide, block, data, briefing) {
    let records = data.records;
    if (slide.dataView) {
      records = data.useAll ? (data.visibleRecords || data.records) : data.records.filter(record => data.selectedIds?.has(this.#idOf(record)));
      try {
        const where = seriesWhere(slide.dataView.filter, data.fields?.fields || data.layer?.fields || []);
        const matches = compileWhere(where);
        records = records.filter(record => matches(record.attributes || {}));
      } catch { records = []; }
    }
    const result = computeStat(block, records, { queries:briefing.queries, idField:data.layer?.objectIdField, total:data.total });
    // A local subset count is never a claim about all features in the source.
    return slide.dataView ? {...result, sample:true} : result;
  }

  /**
   * Every `stat` block's figure as the Brief would show it now, computed from the loaded
   * data: [{ slideId, blockId, label, value, sample }]. Publishing pins these.
   */
  figures() {
    const data = this.api.data();
    const briefing = this.briefing;
    return briefing.slides.flatMap((slide) => slide.blocks.filter((block) => block.type === "stat").map((block) => {
      let result = { value: null, sample: false };
      try { result = this.#slideStat(slide, block, data, briefing); } catch { /* No data loaded for it. */ }
      return { slideId: slide.id, blockId: block.id, slide: slide.title, label: block.label || STAT_LABELS[block.stat], value: Number.isFinite(result.value) ? result.value : null, sample: Boolean(result.sample) };
    }));
  }

  /** The slide as it is presented: shared by the preview player now, and later by mobile cards and PDF. */
  slideHtml(slide, { index = 0, count = 1 } = {}) {
    const data = this.api.data();
    const briefing = this.briefing;
    const record = this.#recordFor(slide);
    if (slide.template === "cinematic") {
      // The slide's own copy plays even where the project's Clip library is absent (a shared link).
      const clip = slide.clip || this.api.getCinematicClip?.(slide.clipRef);
      const poster = slide.presentation === "poster";
      const what = !clip ? t("briefing:clipUnavailable", { defaultValue: "This Clip is unavailable in the current project." }) : poster ? t("briefing:stillFrameAt", { defaultValue: "Still frame at {{seconds}} seconds of “{{clip}}”", seconds: (clip.posterMs / 1000).toFixed(1), clip: clip.title }) : `${t("briefing:observedPlayback", { defaultValue: "Interactive observed playback · {{seconds}} seconds", seconds: (clip.playback.durationMs / 1000).toFixed(0) })}${slide.loop ? ` · ${t("briefing:loops", { defaultValue: "loops" })}` : ""}`;
      const play = clip && !poster ? `<button data-i18n="briefing:playClip" type="button" data-cinematic-slide-play="${escapeHtml(slide.id)}">Play clip</button><button data-i18n="briefing:pause" type="button" data-cinematic-slide-pause="${escapeHtml(slide.id)}">Pause</button>` : "";
      const explore = slide.allowExplore ? `<button type="button" data-slide-place="${escapeHtml(slide.id)}"><span data-i18n="briefing:exploreMap">Explore map</span> <span aria-hidden="true">→</span></button>` : "";
      return `<article class="briefing-slide briefing-slide--cinematic"><span class="briefing-slide__eyebrow">${t("briefing:clipEyebrow", { defaultValue: "Cinematic clip" })} · ${index + 1} / ${count}</span><h2>${escapeHtml(slide.title || clip?.title || t("briefing:clipEyebrow", { defaultValue: "Cinematic clip" }))}</h2>${slide.subtitle ? `<p class="briefing-slide__subtitle">${escapeHtml(slide.subtitle)}</p>` : ""}<p class="briefing-slide__text">${escapeHtml(what)}</p><div class="briefing-cinematic-controls">${play}${explore}</div>${!clip ? `<p data-i18n="briefing:chooseAClipForThisSlide" class="briefing-slide__warning">Choose a Clip for this slide in the Slide workspace.</p>` : ""}</article>`;
    }
    const body = slide.blocks.map((block) => {
      if (block.type === "text" && block.markdown.trim()) return `<div class="briefing-slide__text">${renderMarkdown(block.markdown)}</div>`;
      if (block.type === "facts" && record) {
        const field = (name) => data.fields?.fields?.find((item) => item.name === name);
        const rows = (block.fields.length ? block.fields : this.#defaultFacts(record)).filter((name) => record.attributes?.[name] != null && record.attributes[name] !== "")
          .map((name) => `<div><dt>${escapeHtml(field(name)?.alias || name)}</dt><dd>${escapeHtml(this.api.formatValue ? this.api.formatValue(record.attributes[name], field(name), name) : record.attributes[name])}</dd></div>`).join("");
        return rows ? `<dl class="briefing-slide__facts">${rows}</dl>` : "";
      }
      if (block.type === "list" && block.items.length) return `<ul class="briefing-slide__list">${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
      if (block.type === "images" && block.images.length) return this.#galleryHtml(block.images, slide.id);
      if (block.type === "place" && slide.camera) return `<p class="briefing-slide__place"><button type="button" data-slide-place="${escapeHtml(slide.id)}">${escapeHtml(block.label.trim() || t("briefing:showThisPlaceOnTheMap", { defaultValue: "Show this place on the map" }))} <span aria-hidden="true">→</span></button></p>`;
      if (block.type === "links" && block.links.length) return `<p class="briefing-slide__links">${block.links.map((link) => `<a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label || link.url)}</a>`).join("")}</p>`;
      return "";
    }).join("");
    const stats = slide.blocks.filter((block) => block.type === "stat").map((block) => {
      const pinned = pinnedFigure(block);
      const result = pinned || this.#slideStat(slide, block, data, briefing);
      const note = pinned ? formatAsOf(pinned.computedAt, { locale: formatLocale(), words: (date) => t("briefing:asOf", { defaultValue: "as of {{date}}", date }) }) : result.sample ? t("briefing:sampleNote", { defaultValue: "sample of loaded features" }) : "";
      return `<div class="briefing-slide__stat${pinned ? " briefing-slide__stat--pinned" : ""}"><strong>${formatStat(result.value, formatLocale())}</strong><span>${escapeHtml(block.label || briefingLabel("stat", block.stat))}</span>${note ? `<small>${escapeHtml(note)}</small>` : ""}</div>`;
    }).join("");
    const grid = slide.generatedBy;
    const locator = grid?.template === 'grid-atlas' && Number.isInteger(grid.rows) && Number.isInteger(grid.columns) && grid.rows > 0 && grid.rows <= 20 && grid.columns > 0 && grid.columns <= 20 && Number.isInteger(grid.row) && grid.row >= 0 && grid.row < grid.rows && Number.isInteger(grid.column) && grid.column >= 0 && grid.column < grid.columns
      ? `<svg class="briefing-grid-locator" viewBox="0 0 ${grid.columns} ${grid.rows}" role="img" aria-label="${escapeHtml(t("briefing:locator", { defaultValue: "Locator: row {{row}} of {{rows}}, column {{column}} of {{columns}}", row: grid.row + 1, rows: grid.rows, column: grid.column + 1, columns: grid.columns }))}">${Array.from({length:grid.rows}, (_,row) => Array.from({length:grid.columns}, (_,column) => `<rect x="${column}" y="${row}" width="1" height="1" fill="${row === grid.row && column === grid.column ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width=".06"/>`).join('')).join('')}</svg>` : '';
    return `<article class="briefing-slide briefing-slide--${slide.template}">
      <span class="briefing-slide__eyebrow">${escapeHtml(data.title || t("briefing:briefingWord", { defaultValue: "Briefing" }))} · ${index + 1} / ${count}</span>
      <h2>${escapeHtml(formatSeriesTitle(slide, data.fields?.fields || data.layer?.fields || []))}</h2>
      ${slide.subtitle ? `<p class="briefing-slide__subtitle">${escapeHtml(slide.subtitle)}</p>` : ""}
      ${locator}
      ${stats ? `<div class="briefing-slide__stats">${stats}</div>` : ""}
      ${body}
      ${(slide.frameNarrative ?? slide.timeline?.frames?.[0]?.narrative) ? `<div class="briefing-slide__text">${renderMarkdown(slide.frameNarrative ?? slide.timeline.frames[0].narrative)}</div>` : ""}
      ${slide.featureId && !record ? `<p data-i18n="briefing:thisSlidesFeatureIsNotIn" class="briefing-slide__warning">This slide's feature is not in the loaded data.</p>` : ""}
    </article>`;
  }

  /**
   * One image is a figure; two or more are a slideshow that scrolls sideways
   * (a swipe on touch screens) with arrows and dots for mouse and keyboard.
   */
  #galleryHtml(images, slideId) {
    const figure = (image, index) => `<figure class="briefing-gallery__item" data-gallery-item="${index}"><img src="${escapeHtml(image.url)}" alt="${escapeHtml(image.alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">${image.caption ? `<figcaption>${escapeHtml(image.caption)}</figcaption>` : ""}</figure>`;
    if (images.length === 1) return `<div class="briefing-gallery briefing-gallery--single">${figure(images[0], 0)}</div>`;
    const label = escapeHtml(t("briefing:slideshow", { defaultValue: "Slideshow, {{images}} images", images: images.length }));
    return `<div class="briefing-gallery" data-gallery="${escapeHtml(slideId)}" role="region" aria-roledescription="carousel" aria-label="${label}">
      <div class="briefing-gallery__track" data-gallery-track tabindex="0">${images.map(figure).join("")}</div>
      <div class="briefing-gallery__controls"><button type="button" data-gallery-step="-1" aria-label="Previous image" data-i18n-aria-label="briefing:previousImage">‹</button><span class="briefing-gallery__dots">${images.map((_, index) => `<button type="button" data-gallery-dot="${index}" aria-label="${escapeHtml(t("briefing:imageOf", { defaultValue: "Image {{number}} of {{total}}", number: index + 1, total: images.length }))}"${index ? "" : ' aria-current="true"'}></button>`).join("")}</span><button type="button" data-gallery-step="1" aria-label="Next image" data-i18n-aria-label="briefing:nextImage">›</button></div>
    </div>`;
  }

  /**
   * Hands a slide's action items to Field tasks as a draft: steps from the list,
   * placed at the slide's feature or saved view (or the map centre).
   */
  #sendAsTask(slide, items) {
    const data = this.api.data();
    const record = this.#recordFor(slide);
    const point = record?.geometry ? this.api.mapController.geographicCoordinates?.(record.geometry) : null;
    const center = slide.camera?.center || this.api.mapController.getViewState?.()?.center || [];
    this.api.createTask({
      title: slide.title || data.title,
      notes: `From the briefing “${data.title}”.`,
      steps: items,
      latitude: point?.latitude ?? center[1],
      longitude: point?.longitude ?? center[0],
      location: record ? data.label(record) : "",
    });
  }

  /** Each visible slide with a place (saved view or feature) becomes a tour chapter. */
  #toTour() {
    const places = this.briefing.slides.filter((slide) => !slide.hidden).map((slide) => {
      const content = this.slideContent(slide);
      const body = [slide.subtitle, ...content.paragraphs, ...content.facts.map(([label, value]) => `${label}: ${value}`)].filter(Boolean).join("\n").slice(0, 600);
      if (slide.camera) return { title: slide.title, body, longitude: slide.camera.center[0], latitude: slide.camera.center[1], zoom: slide.camera.zoom };
      const record = this.#recordFor(slide);
      const point = record?.geometry ? this.api.mapController.geographicCoordinates?.(record.geometry) : null;
      return point ? { title: slide.title, body, ...point, zoom: 15 } : null;
    }).filter(Boolean);
    if (!places.length) return this.api.notify?.(t("briefing:giveMapView", { defaultValue: "Give a slide a map view or a feature to turn it into a tour chapter." }));
    this.api.createTour(places, { title: this.api.data().title });
  }

  /** A slide's content as plain data, for the PDF handout. */
  slideContent(slide) {
    const data = this.api.data();
    const briefing = this.briefing;
    const record = this.#recordFor(slide);
    const field = (name) => data.fields?.fields?.find((item) => item.name === name);
    const content = { id: slide.id, title: slide.title, subtitle: slide.subtitle, stats: [], facts: [], paragraphs: [], list: [], links: [], notes: slide.notes, missing: Boolean(slide.featureId && !record) };
    for (const block of slide.blocks) {
      if (block.type === "text" && block.markdown.trim()) content.paragraphs.push(markdownToText(block.markdown));
      if (block.type === "facts" && record) {
        for (const name of block.fields.length ? block.fields : this.#defaultFacts(record)) {
          const value = record.attributes?.[name];
          if (value == null || value === "") continue;
          content.facts.push([field(name)?.alias || name, String(this.api.formatValue ? this.api.formatValue(value, field(name), name) : value)]);
        }
      }
      if (block.type === "list") content.list.push(...block.items);
      if (block.type === "links") content.links.push(...block.links);
      // PDFs cannot draw remote images without CORS, so each image is a captioned link.
      if (block.type === "images") content.links.push(...block.images.map((image, index) => ({ label: image.caption || image.alt || `Image ${index + 1}`, url: image.url })));
      if (block.type === "place" && slide.camera) content.paragraphs.push(`${block.label.trim() || "Place"}: ${slide.camera.center[1].toFixed(4)}, ${slide.camera.center[0].toFixed(4)}`);
      if (block.type === "stat") {
        const pinned = pinnedFigure(block);
        const result = pinned || this.#slideStat(slide, block, data, briefing);
        content.stats.push({ value: formatStat(result.value), label: `${block.label || STAT_LABELS[block.stat]}${pinned ? ` (${formatAsOf(pinned.computedAt)})` : ""}`, sample: !pinned && result.sample });
      }
    }
    const frameNarrative = slide.frameNarrative ?? slide.timeline?.frames?.[0]?.narrative;
    if (frameNarrative) content.paragraphs.push(markdownToText(frameNarrative));
    return content;
  }

  /** Where the map goes for a slide (a goTo target), or null when the slide has no map. */
  slideTarget(slide) {
    if (!slideHasMap(slide)) return null;
    if (slide.camera) return { center: slide.camera.center, zoom: slide.camera.zoom, heading: slide.camera.heading, tilt: slide.camera.tilt };
    const geometry = this.#recordFor(slide)?.geometry;
    if (!geometry) return null;
    return { geometry, fit: "feature" };
  }

  /**
   * A landscape PDF handout of the visible slides, with map snapshots taken
   * from the live map. `link` is the briefing's share link for the QR code.
   */
  async createPdf({ link = null, qr = true, skin = null, onProgress = () => {}, timelineFrames = "initial", selectedFrames = [] } = {}) {
    const slides = expandTimelinePdfSlides(this.briefing.slides, {mode:timelineFrames, selected:selectedFrames});
    if (!slides.length) throw new Error("Add a visible slide before making a PDF.");
    const { mapController } = this.api;
    const targets = slides.map((slide) => this.slideTarget(slide));
    const withMaps = targets.filter(Boolean);
    const mapSlides = slides.filter((slide, index) => targets[index]);
    let captured;
    try {
      captured = withMaps.length
      ? await mapController.captureViews(withMaps, {
        aspect: 1.02,
        prepare: (index) => this.showSlideMap(mapSlides[index]),
        onProgress: (index, total) => onProgress(`Capturing map ${index + 1} of ${total}…`),
      })
      : [];
    } finally { await this.restoreLayers(); }
    let next = 0;
    const images = targets.map((target) => (target ? captured[next++] : null));
    onProgress("Writing PDF…");
    const title = this.api.data().title;
    const blob = await briefingPdf({ title, skin, link, qr, slides: slides.map((slide, index) => ({ content: this.slideContent(slide), mapImage: images[index] })) });
    return new File([blob], `${briefingFileStem(title)}.pdf`, { type: "application/pdf" });
  }

  /** Presents the visible slides: a 16:9 stage on desktop, swipeable cards on phones. */
  openPlayer(startId = null) {
    if (!this.player.open(startId)) this.api.notify?.(t("briefing:allHidden", { defaultValue: "Every slide is hidden." }));
  }

  closePlayer() {
    this.player.close();
  }
}
