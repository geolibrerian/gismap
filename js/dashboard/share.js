// A dashboard inside a share link (`#dashboard=…`, js/map-share.js). The link
// carries the map's layers; this packs the rest as small as it can, so most
// dashboards fit in a QR code: settings equal to a widget's defaults, ids and
// the saved history are left out and put back on opening.
import { resolveLayer } from "./commands.js?v=0.131.0-discover-language";
import { mobileLayout } from "./layout.js?v=0.4.0-styles";
import { createDashboard } from "./schema.js?v=0.131.0-discover-language";
import { STORY_TYPES } from "./story.js?v=0.4.0-styles";
import { isPlainStyle, lookStyle } from "./theme.js?v=0.4.0-styles";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObject = (value) => value != null && typeof value === "object" && !Array.isArray(value);
const list = (value, max) => (Array.isArray(value) ? value : []).slice(0, max);

/** A story widget's place without its empty settings. */
const packStop = (stop) => Object.fromEntries(Object.entries(stop).filter(([key, value]) => value != null && value !== "" && value !== false && !(Array.isArray(value) && !value.length) && !(key === "lingerSeconds" && value === 4)));

/** A style as small as it travels: a look's id alone when it is unchanged. */
function packStyle(theme) {
  const { look, ...style } = theme.style;
  const preset = look ? lookStyle(look) : null;
  if (preset && preset.mode === theme.mode && same(preset.style, theme.style)) return { l: look };
  return { ...(look ? { l: look } : {}), ...(Object.keys(style.fonts).length ? { f: style.fonts } : {}), ...(Object.keys(style.colors).length ? { c: style.colors } : {}), ...(Object.keys(style.effects).length ? { e: style.effects } : {}) };
}

function unpackStyle(packed) {
  if (!isObject(packed)) return null;
  const preset = typeof packed.l === "string" ? lookStyle(packed.l) : null;
  if (preset && !packed.f && !packed.c && !packed.e) return preset.style;
  return { ...(preset ? { look: packed.l } : {}), fonts: isObject(packed.f) ? packed.f : {}, colors: isObject(packed.c) ? packed.c : {}, effects: isObject(packed.e) ? packed.e : {} };
}

/**
 * `configs` are the map's layer settings (getAllLayerConfigs). Returns
 * `{ dashboard, layers, missing }`: the packed document, the layers the link
 * has to carry, and the titles of data that can't travel (files on this device).
 */
export function packDashboard(doc, configs, registry) {
  const shareable = (config) => Boolean(config?.url) && !config.local;
  const matched = doc.dataSources.map((source) => resolveLayer(source, configs));
  const layers = configs.filter((config) => shareable(config) && (config.visible !== false || matched.includes(config)));
  const used = new Set(doc.widgets.map((widget) => widget.dataSourceId).filter(Boolean));
  const missing = doc.dataSources.filter((source, index) => used.has(source.id) && !layers.includes(matched[index])).map((source) => source.title);
  const sources = doc.dataSources.map((source, index) => layers.includes(matched[index]) ? layers.indexOf(matched[index]) : source.title);
  const sourceIndex = (id) => doc.dataSources.findIndex((source) => source.id === id);
  const page = doc.pages[0];
  const autoPhone = mobileLayout(page.layouts.desktop, {});
  const phoneIsOwn = !same(autoPhone, page.layouts.mobile);
  const widgets = doc.widgets.map((widget) => {
    const defaults = registry.defaults(widget.type);
    const config = Object.fromEntries(Object.entries(widget.config || {}).filter(([key, value]) => key !== "projectId" && value != null && !same(value, defaults[key])));
    if (STORY_TYPES.includes(widget.type)) {
      config.follow = false; // The places are this project's, not those of whoever opens the link.
      if (config.stops) config.stops = config.stops.map(packStop);
    }
    const { x, y, w, h } = page.layouts.desktop[widget.id];
    const phone = page.layouts.mobile[widget.id];
    const source = sourceIndex(widget.dataSourceId);
    return {
      t: widget.type, g: [x, y, w, h],
      ...(source >= 0 ? { s: source } : {}),
      ...(Object.keys(config).length ? { c: config } : {}),
      ...(widget.filter ? { f: widget.filter } : {}),
      ...(phoneIsOwn && phone ? { m: [phone.order, phone.h, phone.hidden ? 1 : 0] } : {}),
    };
  });
  const widgetIndex = (id) => doc.widgets.findIndex((widget) => widget.id === id);
  const filters = doc.filters.map(({ id, sourceId, owner, ...filter }) => ({ ...filter, s: sourceIndex(sourceId), ...(widgetIndex(owner) >= 0 ? { w: widgetIndex(owner) } : {}) }));
  const off = doc.interactions.filter((item) => item.enabled === false).map((item) => item.id);
  const dashboard = {
    t: doc.title,
    ...(doc.description ? { d: doc.description } : {}),
    ...(doc.attribution ? { a: doc.attribution } : {}),
    ...(doc.theme.mode !== "gismap" ? { h: doc.theme.mode } : {}),
    ...(!isPlainStyle(doc.theme.style) ? { y: packStyle(doc.theme) } : {}),
    ...(sources.length ? { S: sources } : {}),
    W: widgets,
    ...(filters.length ? { F: filters } : {}),
    ...(off.length ? { O: off } : {}),
    ...(phoneIsOwn && Object.values(page.layouts.mobile).some((cell) => cell.custom) ? { M: 1 } : {}),
  };
  return { dashboard, layers, missing };
}

/**
 * The dashboard document for a packed link. `layers[i]` is { title, url,
 * serviceLayerId } of the link's i-th layer as it loaded. The result still goes
 * through validateDashboard (dashboard.open), like any file.
 */
export function unpackDashboard(packed, layers = []) {
  if (!isObject(packed) || !Array.isArray(packed.W)) throw new Error("This dashboard link is damaged or incomplete.");
  const doc = createDashboard({ title: String(packed.t || "Shared dashboard") });
  doc.description = String(packed.d || "");
  doc.attribution = String(packed.a || "");
  if (packed.h) doc.theme.mode = packed.h;
  const style = unpackStyle(packed.y);
  if (style) doc.theme.style = style;
  doc.dataSources = list(packed.S, 50).map((entry, index) => {
    const layer = Number.isInteger(entry) ? layers[entry] : null;
    const title = String(layer?.title || (Number.isInteger(entry) ? "Layer" : entry) || "Layer").slice(0, 160);
    return { id: `s${index}`, kind: "map-layer", title, layer: { title, url: layer?.url || null, fileName: null, serviceLayerId: layer?.serviceLayerId ?? null } };
  });
  const desktop = {}, mobile = {};
  doc.widgets = list(packed.W, 200).filter(isObject).map((widget, index) => {
    const id = `w${index}`;
    const [x, y, w, h] = list(widget.g, 4);
    desktop[id] = { x, y, w, h };
    if (Array.isArray(widget.m)) mobile[id] = { order: widget.m[0], h: widget.m[1], hidden: Boolean(widget.m[2]), ...(packed.M ? { custom: true } : {}) };
    return { id, type: String(widget.t || ""), version: 1, dataSourceId: Number.isInteger(widget.s) ? `s${widget.s}` : null, config: isObject(widget.c) ? widget.c : {}, ...(isObject(widget.f) ? { filter: widget.f } : {}) };
  });
  doc.pages[0].layouts = { desktop, mobile };
  doc.filters = list(packed.F, 100).filter(isObject).map(({ s, w, ...filter }) => ({ ...filter, sourceId: `s${s}`, ...(Number.isInteger(w) ? { owner: `w${w}` } : {}) }));
  const off = new Set(list(packed.O, 20));
  doc.interactions = doc.interactions.map((item) => off.has(item.id) ? { ...item, enabled: false } : item);
  return doc;
}
