// The in-page `mapSpec` namespace: applies a map-v1 spec to the live map
// through the `layers` and `camera` APIs, and exports the current map as one.
// Issues (from the schema, and from loading: a misspelled field, a service that
// will not load) are collected so describe() and the issues panel can show them.
import { MAP_SPEC_VERSION, chartSpecFromMapChart, createMapSpecLink, decodeMapSpec, encodeMapSpec, mapChartFromChartSpec, prepareMapVerification, validateMapSpec } from "./map-spec.js?v=0.131.0-discover-language";
import { GisMapError, toGisMapError } from "./gismap-errors.js?v=0.54.0-print";
import { basemapEntry, basemapLabel, basemapOnEngine } from "./basemap-catalog.js?v=0.121.0-skin-name";
import { previewChain, resultLabel, stepLabel } from "./load-progress.js?v=0.131.0-discover-language";

const within = (promise, seconds) => Promise.race([promise, new Promise((resolve) => setTimeout(resolve, seconds * 1000))]);

/**
 * host: { setBasemap(id), applySkin(id), setTitle(text), showLegend(), showIssues(issues), loadBriefing(doc),
 *         addChart(chartSpec), clearCharts(), getCharts(), startProgress(stages) }
 * startProgress returns a tracker (load-progress.js) that shows each layer and analysis step as it loads.
 * issues: the shared list describe() reports (replaced on each load).
 */
export function createMapSpecApi({ layers, camera, mapController, analysis = null, host = {}, issues = [], allowHttp = false }) {
  const popups = new Map();

  /**
   * Applies a spec. Returns { valid, issues, spec, ready } at once; `ready`
   * resolves with { layers, issues } when everything that can load has loaded.
   * The map opens with whatever is valid; problems are listed in `issues`.
   * `replace` (default true) removes the current data layers first.
   */
  function load(input, { replace = true, showIssues = true } = {}) {
    const { valid, issues: found, spec } = validateMapSpec(input, { allowHttp });
    issues.splice(0, issues.length, ...found);
    const progress = spec ? host.startProgress?.([
      ...spec.layers.map((entry, index) => ({ id: `layer-${index}`, label: entry.title || "Layer" })),
      ...(spec.analysis || []).map((step, index) => ({ id: `step-${index}`, label: stepLabel(step) })),
    ]) : null;
    const ready = (async () => {
      if (!spec) throw new GisMapError("INVALID_SPEC", found[0]?.message || "The map spec cannot be used.", { details: { issues: found } });
      if (replace) {
        layers.list().forEach((layer) => layers.remove(layer.id));
        // Chart panels bound to the removed layers would have nothing left to chart.
        await host.clearCharts?.();
      }
      if (spec.basemap) {
        host.setBasemap?.(spec.basemap);
        // Vector stand-ins are close enough; imagery replaced by a street map is not.
        const engineId = mapController?.getEngineId?.();
        const shown = engineId ? basemapOnEngine(spec.basemap, engineId) : spec.basemap;
        if (basemapEntry(spec.basemap)?.group === "Imagery" && basemapEntry(shown)?.group !== "Imagery") {
          issues.push({ level: "warning", code: "INVALID_SPEC", path: "basemap", message: `${basemapLabel(spec.basemap)} imagery is not available on the ${engineId} engine; ${basemapLabel(shown)} is shown instead.`, hint: engineId === "maplibre" ? "Use usgs-imagery for aerial imagery in the United States, or open the link with ?engine=arcgis." : undefined });
        }
      }
      if (spec.skin) host.applySkin?.(spec.skin);
      if (spec.underground || replace) {
        try { await mapController?.setUndergroundView?.(spec.underground || { enabled: false }); } catch (error) {
          if (spec.underground?.enabled) issues.push({ level: "warning", code: "UNSUPPORTED_LAYER_TYPE", path: "underground", message: `${error.message} The map is shown from above ground.` });
        }
      }
      if (spec.title) host.setTitle?.(spec.title);
      // A link with its own view opens there, so what loads (and any preview) is in sight; it is set again at the end.
      if (spec.camera?.center && progress) await within(camera.set(spec.camera, { animate: false }).catch(() => null), 4);
      const loaded = [];
      const loadedAt = new Map(); // position in spec.layers → loaded layer
      // A hexagon step can be previewed from its layer's pages while they arrive.
      const preview = previewChain(spec.analysis || []);
      if (preview) progress?.preview(`layer-${preview.layer}`, preview.chain);
      for (const [index, entry] of spec.layers.entries()) {
        const path = `layers[${index}]`;
        let info;
        progress?.starting(`layer-${index}`);
        try {
          info = await layers.add(entry.url, {
            type: entry.type,
            title: entry.title,
            where: entry.where,
            opacity: entry.opacity,
            visible: entry.visible,
            ignoreServiceScaleRange: entry.ignoreServiceScaleRange,
            refreshInterval: entry.refreshInterval,
            // A chart goes on after the style (below): restyling a layer ends its chart on some engines.
            spatialChart: entry.renderer ? undefined : entry.spatialChart,
            scene3d: entry.scene3d,
            zoomTo: false,
          });
        } catch (error) {
          const problem = toGisMapError(error, "LAYER_LOAD_FAILED");
          issues.push({ level: "error", code: problem.code, path, message: `${entry.title || entry.url}: ${problem.message}`, hint: problem.hint, link: entry.url });
          progress?.failed(`layer-${index}`);
          continue;
        }
        progress?.layer(`layer-${index}`, info.id);
        // The style is applied once the layer's fields are known; a bad field keeps the service's style.
        if (entry.renderer) {
          try {
            info = await layers.update(info.id, { renderer: entry.renderer });
          } catch (error) {
            const problem = toGisMapError(error, "INVALID_SPEC");
            issues.push({ level: "error", code: problem.code, path: `${path}.renderer`, message: `${problem.message} The service's own style is shown instead.`, hint: problem.hint });
          }
          if (entry.spatialChart) {
            try { info = await layers.update(info.id, { spatialChart: entry.spatialChart }); } catch (error) {
              const problem = toGisMapError(error, "INVALID_SPEC");
              issues.push({ level: "warning", code: problem.code, path: `${path}.spatialChart`, message: `${problem.message} The 3D chart was not drawn.` });
            }
          }
        }
        if (entry.subsurface) {
          try { info = await layers.update(info.id, { subsurface: entry.subsurface }); } catch (error) {
            const problem = toGisMapError(error, "INVALID_SPEC");
            issues.push({ level: "warning", code: problem.code, path: `${path}.subsurface`, message: `${problem.message} The layer is drawn on the surface.` });
          }
        }
        // A decorative animated effect (MapLibre); another engine shows the layer without it.
        if (entry.animatedEffect) {
          try { info = await layers.update(info.id, { animatedEffect: entry.animatedEffect }); } catch (error) {
            const problem = toGisMapError(error, "UNSUPPORTED");
            issues.push({ level: "warning", code: problem.code, path: `${path}.animatedEffect`, message: `${problem.message} The layer is shown without its animated effect.` });
          }
        }
        if (entry.view3d) {
          try { info = await layers.update(info.id, { view3d: entry.view3d }); } catch (error) {
            const problem = toGisMapError(error, "UNSUPPORTED");
            issues.push({ level: "warning", code: problem.code, path: `${path}.view3d`, message: `${problem.message} The layer is shown with flat symbols.` });
          }
        }
        if (entry.popup) popups.set(info.id, entry.popup);
        loadedAt.set(index, info);
        loaded.push(info);
      }
      // Each step's result layer, so a later step can use it with { "step": n }.
      const results = [];
      for (const [index, step] of (spec.analysis || []).entries()) {
        const source = (value) => {
          if (Number.isInteger(value)) return spec.layers[value] && loaded.find((item) => item.url === spec.layers[value].url)?.id;
          if (!Number.isInteger(value?.step)) return value;
          if (!results[value.step]) throw new Error(`analysis[${value.step}] made no layer to use.`);
          return results[value.step];
        };
        try {
          const { visible, ...rest } = step;
          progress?.step(`step-${index}`, "active");
          const result = await analysis?.run(step.operation, { ...rest, input: source(step.input), overlay: source(step.overlay) });
          results[index] = result?.layer?.id ?? null;
          if (index === preview?.hexbin) progress?.stopPreview();
          progress?.step(`step-${index}`, "done", resultLabel(step.operation, result?.featureCount ?? 0));
          if (visible === false && result?.layer) await layers.update(result.layer.id, { visible: false }).catch(() => {});
        } catch (error) {
          issues.push({ level: "warning", code: "INVALID_SPEC", path: `analysis[${index}]`, message: `${step.operation}: ${error.message}` });
          progress?.step(`step-${index}`, "failed");
        }
      }
      // Chart panels open beside the map (the sidebar is left as it is), each
      // bound to its layer, before the camera fits the space that is left.
      for (const [index, chart] of (spec.charts || []).entries()) {
        const position = Number.isInteger(chart.layer) ? chart.layer : spec.layers.findIndex((entry) => entry.url === chart.layer);
        const info = loadedAt.get(position);
        if (!info) {
          issues.push({ level: "warning", code: "LAYER_LOAD_FAILED", path: `charts[${index}]`, message: `${chart.title || chart.type}: its layer did not load, so the chart was not added.` });
          continue;
        }
        try { await host.addChart?.(chartSpecFromMapChart(chart, info.id)); } catch (error) {
          const problem = toGisMapError(error, "INVALID_SPEC");
          issues.push({ level: "warning", code: problem.code, path: `charts[${index}]`, message: `${chart.title || chart.type}: ${problem.message} The chart was not added.`, hint: problem.hint });
        }
      }
      // The legend takes room beside the map, so it opens before the view is fitted too.
      if (spec.legend) await within(Promise.resolve(host.showLegend?.()).catch(() => null), 4);
      if (spec.camera?.center) {
        await within(camera.set(spec.camera, { animate: false }).catch(() => null), 8);
      } else if (spec.camera?.fit !== "none" && loaded.length) {
        await within(layers.zoomTo(null, { animate: false }).catch(() => null), 8);
      }
      if (spec.briefing) {
        try { await host.loadBriefing?.(spec.briefing); } catch (error) {
          const problem = toGisMapError(error, "INVALID_SPEC");
          issues.push({ level: "warning", code: problem.code, path: "briefing", message: problem.message });
        }
      }
      // Last, once layers and camera are set: the place is inspected and its report offered.
      if (spec.report) {
        try { await host.offerLocationReport?.(spec.report); } catch (error) {
          const problem = toGisMapError(error, "INVALID_SPEC");
          issues.push({ level: "warning", code: problem.code, path: "report", message: `The location report could not be prepared: ${problem.message}` });
        }
      }
      if (showIssues && issues.some((item) => item.level === "error")) host.showIssues?.(issues.slice());
      return { layers: layers.list(), issues: issues.slice() };
    })();
    ready.catch(() => {});
    // The strip finishes however loading ends; ready itself is returned unchanged.
    ready.finally(() => progress?.finish()).catch(() => {});
    return { valid, issues: found, spec, ready };
  }

  /** The current map as a map-v1 spec (styles set in GISMap Online included; service styles left to the service). */
  function fromCurrent({ title = host.getTitle?.() || "" } = {}) {
    const spec = { version: MAP_SPEC_VERSION };
    if (title) spec.title = title;
    const basemap = mapController.getBasemapId?.();
    if (basemap) spec.basemap = basemap;
    const skin = host.getSkin?.();
    if (skin) spec.skin = skin;
    const underground = mapController.getUndergroundView?.();
    if (underground?.enabled) spec.underground = underground;
    try {
      const current = camera.get();
      spec.camera = { center: current.center, zoom: current.zoom, heading: current.heading, tilt: current.tilt };
    } catch {
      spec.camera = { fit: "layers" };
    }
    spec.layers = layers.list().filter((layer) => layer.url && !/^blob:/.test(layer.url)).map((layer) => ({
      url: layer.url,
      type: layer.type,
      title: layer.title,
      ...(layer.where ? { where: layer.where } : {}),
      ...(layer.renderer && layer.renderer.type !== "service" ? { renderer: layer.renderer } : {}),
      ...(layer.spatialChart ? { spatialChart: layer.spatialChart } : {}),
      ...(layer.subsurface ? { subsurface: layer.subsurface } : {}),
      ...(layer.animatedEffect ? { animatedEffect: layer.animatedEffect } : {}),
      ...(layer.view3d ? { view3d: layer.view3d } : {}),
      ...(layer.scene3d ? { scene3d: layer.scene3d } : {}),
      ...(layer.opacity < 1 ? { opacity: layer.opacity } : {}),
      ...(layer.visible === false ? { visible: false } : {}),
      ...(layer.ignoreServiceScaleRange ? { ignoreServiceScaleRange: true } : {}),
      ...(popups.has(layer.id) ? { popup: popups.get(layer.id) } : {}),
    }));
    const exported = layers.list().filter((layer) => layer.url && !/^blob:/.test(layer.url)).map((layer) => layer.id);
    const charts = (host.getCharts?.() || [])
      .filter((chart) => chart.presentation?.targets?.some((target) => target === "panel" || target === "dashboard") && exported.includes(chart.source?.layerId))
      .map((chart) => mapChartFromChartSpec(chart, exported.indexOf(chart.source.layerId)));
    if (charts.length) spec.charts = charts;
    const briefing = host.getBriefing?.();
    if (briefing?.slides?.length) spec.briefing = briefing;
    return spec;
  }

  return Object.freeze({
    validate: (spec) => validateMapSpec(spec, { allowHttp }),
    prepareVerification: (spec, options = {}) => prepareMapVerification(spec, { baseUrl: globalThis.location?.href || "https://gismap.online/", ...options, allowHttp }),
    encode: encodeMapSpec,
    decode: decodeMapSpec,
    createLink: (spec, options = {}) => createMapSpecLink(spec, { baseUrl: globalThis.location?.href || "https://gismap.online/", ...options }),
    load,
    fromCurrent,
    /** Issues from the last load (also in describe().state.issues). */
    issues: () => issues.slice(),
  });
}
