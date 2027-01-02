import { formatLocale, t } from "../i18n/index.js?v=0.131.0-discover-language";
import { RESPONSE_TOO_LARGE, describeArcGIS, parseQueryUrl, queryGeometry, requestArcGIS } from "../engines/maplibre/arcgis-service.js?v=0.105.0-select";
import { retainedIdBytes } from "./memory-budget.js?v=0.105.0-select";
import { serviceSpatialReference, wholeInstead } from "./select-plan.js?v=0.131.0-discover-language";
import { graphicToGeoJSONFeature } from "../export/export-core.js?v=0.18.2";
import { intersectsBox } from "./box-intersects.js?v=0.101.0-data";

const MiB = 1024 * 1024;
/**
 * Pages grow or shrink with the data: `pageRows` is the most asked for at once,
 * `outlineRows` the first page of lines or polygons, whose size is not known yet, and
 * `pageTarget` the size aimed for, far enough under `pageBytes` that few pages are refused.
 * `readAhead` pages of a service are requested at once, fewer on a device short of memory.
 * `fileBytes` bounds a GeoJSON file and `shapefileBytes` a Shapefile, both written in pieces;
 * `outputBytes` a result that is read back whole to be drawn; `conversionBytes` the data of a
 * KML or KMZ, converted in one piece by the export worker.
 * Select by location in a service checks at most `candidateRows` features against `overlayRows`.
 * It reserves `analysisBytes` of `sessionBytes`: `jobDecodedBytes` of estimated decoded data and
 * `outputBytes` of output. These are allowances, not measured heap.
 */
export const DATA_LIMITS = Object.freeze({
  pageRows: 2000, outlineRows: 250, pageTarget: 8 * MiB, pageBytes: 32 * MiB, readAhead: 4,
  outputRows: 500000, fileBytes: 512 * MiB,
  conversionRows: 100000, conversionBytes: 256 * MiB, shapefileBytes: 512 * MiB,
  workingRows: 20000, outputBytes: 32 * MiB, selectionRows: 20000,
  candidateRows: 100000, overlayRows: 20000, overlayDecodedBytes: 16 * MiB, jobDecodedBytes: 64 * MiB, analysisBytes: 96 * MiB, sessionBytes: 128 * MiB,
});
/** Features read at a time from a layer already in this browser. */
const LOCAL_ROWS = 5000;
/** Decimal degrees kept from a service: about 1 cm. Detailed outlines are a third smaller for it. */
const COORDINATE_DIGITS = 7;

export function featureKey(value) {
  if ((typeof value !== "string" && typeof value !== "number") || (typeof value === "string" && (!value || value.length > 512)) || (typeof value === "number" && !Number.isSafeInteger(value))) {
    throw new Error("The source has a missing or unsafe feature ID. A complete selection cannot be verified.");
  }
  return String(value);
}
const and = (...parts) => parts.filter((part) => part && part !== "1=1").map((part) => `(${part})`).join(" AND ") || "1=1";

/** Captures scope synchronously; no display load is needed for ArcGIS services. */
export function captureSource(mapController, { uid, scope = "filtered", objectIds, where, geometry } = {}) {
  if (!["filtered", "extent", "source", "selected", "feature"].includes(scope)) throw new Error("Unsupported feature scope.");
  const layer = mapController.getQueryableLayer(uid);
  if (!layer) throw new Error("This layer does not expose queryable features.");
  const config = mapController.getLayerConfig?.(uid) || {};
  const original = parseQueryUrl(config.url || "");
  let url = layer.url || original?.layerUrl || config.url || "";
  let remote = false;
  try {
    const target = new URL(url);
    if (/\/(FeatureServer|MapServer)\/?$/i.test(target.pathname) && Number.isInteger(layer.layerId)) target.pathname = `${target.pathname.replace(/\/$/, "")}/${layer.layerId}`;
    remote = /\/(FeatureServer|MapServer)\/\d+\/?$/i.test(target.pathname);
    url = target.href;
  } catch { /* Local file adapters have no service URL. */ }
  const explicit = scope === "selected" || scope === "feature";
  if (explicit && objectIds?.length > DATA_LIMITS.selectionRows) throw new Error(t("spatial:read.selection", { defaultValue: "The selection exceeds the in-memory limit. Narrow the selection." }));
  const ids = explicit ? [...new Set((objectIds || []).map((id) => { featureKey(id); return id; }))] : null;
  if (explicit && !ids.length) throw new Error(t("spatial:read.noRecords", { defaultValue: "No features are selected. Select records before continuing." }));
  if (ids?.length > DATA_LIMITS.selectionRows) throw new Error(t("spatial:read.selection", { defaultValue: "The selection exceeds the in-memory limit. Narrow the selection." }));
  const extent = scope === "extent" ? geometry || mapController.getViewExtent() : geometry;
  if (scope === "extent" && !extent) throw new Error(t("spatial:read.extent", { defaultValue: "The map extent is not available yet." }));
  return Object.freeze({ uid: layer.uid, title: layer.title, url: remote ? url : null, scope,
    where: and(original?.where, !explicit && scope !== "source" ? layer.where : null, where),
    objectIds: ids ? Object.freeze(ids) : null, geometry: extent ? structuredClone(extent) : null,
    // The display filter on its own, to recognise a browser copy fetched under another one.
    layerWhere: !explicit && scope !== "source" ? layer.where || null : null,
    capturedAt: new Date().toISOString(), layer });
}

/** Says plainly when a service cannot narrow a query to an area. */
function checkSpatialQuery(json) {
  const relations = json?.supportedSpatialRelationships;
  if (typeof json?.capabilities === "string" && !/\bquery\b/i.test(json.capabilities)) throw new Error(t("spatial:read.noQuery", { defaultValue: "This service does not allow queries, so its features cannot be selected by location." }));
  if (!json?.geometryType || (Array.isArray(relations) && relations.length && !relations.includes("esriSpatialRelIntersects"))) throw wholeInstead(new Error(t("spatial:read.noLocation", { defaultValue: "This service cannot search by location. Extract a filtered working layer first, then select from that." })));
}

/**
 * Reads a captured scope. With `held`, features this browser already has are used where
 * they are as good as the service's: points come straight from memory, and lines and
 * polygons, whose copy is simplified, ask the service only for their full outlines.
 * `spatialFilter(spatialReference)` returns an envelope that narrows a service to candidates: the count,
 * every page and the ID list carry it, with the snapshot's own filter. `pageBytes` caps one answer.
 */
export async function openSource(mapController, snapshot, { signal, request = requestArcGIS, describe = describeArcGIS, held = false, spatialFilter = null, pageBytes = DATA_LIMITS.pageBytes } = {}) {
  const transport = { signal, auth: mapController.authController, background: true };
  signal?.throwIfAborted();
  let copy = snapshot.url && held ? await mapController.heldFeatures?.(snapshot.uid) : null;
  // A copy the service filtered can only answer for that same filter.
  if (copy?.where && copy.where !== snapshot.layerWhere) copy = null;
  const remote = Boolean(snapshot.url) && !(copy && !copy.generalized);
  const service = remote ? await describe(snapshot.url, { ...transport, maxResponseBytes: DATA_LIMITS.pageBytes }) : null;
  let layer = snapshot.layer;
  if (!remote) layer = await mapController.loadLayer(snapshot.uid); // Never accept a capped local/display copy.
  signal?.throwIfAborted();
  const field = service?.objectIdField || layer.objectIdField;
  if (remote && service.kind && service.kind !== "feature") throw new Error("This service has no queryable feature layer.");
  if (!field) throw new Error("This source has no stable feature ID.");
  const size = remote ? Math.max(1, Math.min(DATA_LIMITS.pageRows, service.maxRecordCount || DATA_LIMITS.pageRows)) : Math.min(LOCAL_ROWS, layer.maxRecordCount || LOCAL_ROWS);
  const paginated = remote ? service.paginated : layer.paginated !== false;
  const localOptions = { signal, layerDefaults: false };
  const base = { where: and(service?.json?.definitionExpression, snapshot.where) };
  if (spatialFilter && (!remote || snapshot.geometry || snapshot.objectIds)) throw new Error("This source already has a scope that a candidate area would replace.");
  if (spatialFilter) checkSpatialQuery(service.json);
  const geometry = spatialFilter ? spatialFilter(serviceSpatialReference(service.json)) : snapshot.geometry;
  let fixedIds = snapshot.objectIds;
  if (remote && geometry) {
    const shape = queryGeometry(geometry);
    if (!shape) throw new Error("Unsupported query geometry.");
    Object.assign(base, { geometry: JSON.stringify(shape.geometry), geometryType: shape.geometryType, inSR: String(shape.geometry.spatialReference?.wkid || 4326), spatialRel: "esriSpatialRelIntersects" });
  } else if (geometry && mapController.getEngineId?.() === "maplibre") {
    if (!Number.isFinite(geometry.xmin)) throw new Error("Only the map view can select from local files in MapLibre. Use Select by location in Spatial Analysis, or switch to the ArcGIS engine.");
    // The engine compares bounding boxes; the shapes that really touch the view are fixed here, once.
    const near = await mapController.queryFeatures(snapshot.uid, { ...base, geometry, spatialRelationship: "intersects", outFields: [field], returnGeometry: true }, localOptions);
    const box = [geometry.xmin, geometry.ymin, geometry.xmax, geometry.ymax];
    fixedIds = near.features.filter((row) => intersectsBox(row.geometry, box)).map((row) => row.attributes[field]);
  } else if (geometry) Object.assign(base, { geometry, spatialRelationship: "intersects" });
  const queryUrl = remote ? new URL(snapshot.url) : null;
  if (queryUrl) queryUrl.pathname = `${queryUrl.pathname.replace(/\/$/, "")}/query`;
  const ask = (params, options) => request(queryUrl.href, { ...base, ...params }, { ...transport, maxResponseBytes: pageBytes, ...options });
  let attributes = remote && copy ? new Map(copy.features.map((feature) => [featureKey(feature.id), feature.properties])) : null;
  const count = async () => {
    signal?.throwIfAborted();
    if (fixedIds) return fixedIds.length;
    const value = remote ? (await ask({ returnCountOnly: true })).count : await mapController.queryFeatureCount(snapshot.uid, base, localOptions);
    if (!Number.isSafeInteger(value) || value < 0) throw new Error("The source did not return a valid feature count.");
    return value;
  };
  // A source that cannot page is read by ID: the list once, then its features in batches.
  let idList = null;
  const listIds = () => {
    idList ??= (async () => {
      const total = await count();
      if (total > DATA_LIMITS.selectionRows) throw new Error(t("spatial:read.paging", { defaultValue: "This source cannot page safely at this size. Narrow the filter." }));
      const ids = remote ? (await ask({ returnIdsOnly: true })).objectIds || (total ? null : []) : await mapController.queryObjectIds(snapshot.uid, base, localOptions);
      if (!Array.isArray(ids) || ids.length !== total || new Set(ids.map(featureKey)).size !== total) throw new Error("The source returned an incomplete or repeated ID list.");
      return ids;
    })();
    idList.catch(() => { idList = null; });
    return idList;
  };
  const page = async ({ start = 0, num = size, ids = null, returnGeometry = true, idsOnly = false, signal: pageSignal = signal } = {}) => {
    pageSignal?.throwIfAborted();
    num = Math.max(1, Math.min(size, num));
    if (!ids && (fixedIds || !paginated)) ids = (fixedIds || await listIds()).slice(start, start + num);
    if (ids && !ids.length) return { features: [], ids, bytes: 0, exceededTransferLimit: false };
    let result;
    let bytes = 0;
    let known = attributes; // Pages are read side by side, and another one may drop the shared copy.
    if (remote) {
      const query = (outFields) => ask({ outFields, returnGeometry, outSR: 4326, ...(returnGeometry ? { geometryPrecision: COORDINATE_DIGITS } : {}),
        ...(ids ? { objectIds: ids.join(",") } : { resultOffset: start, resultRecordCount: num, orderByFields: `${field} ASC` }) },
      { signal: pageSignal, onBytes: (value) => { bytes = value; } });
      result = await query(idsOnly || known ? field : "*");
      if (known && !idsOnly && !(result.features || []).every((row) => known.has(String(row.attributes?.[field])))) {
        known = attributes = null; // The service has features this browser never loaded.
        result = await query("*");
      }
    } else {
      result = await mapController.queryFeatures(snapshot.uid, { ...base, outFields: idsOnly ? [field] : ["*"], returnGeometry, outSpatialReference: { wkid: 4326 },
        ...(ids ? { objectIds: ids } : { start, num, orderByFields: [field] }) }, { ...localOptions, signal: pageSignal });
    }
    pageSignal?.throwIfAborted();
    if (result.spatialReference?.wkid && ![4326, 3857, 102100, 102113].includes(result.spatialReference.latestWkid || result.spatialReference.wkid)) throw new Error("The source did not return a supported output coordinate system.");
    if (result.hasM || result.features?.some((row) => row.geometry?.curveRings || row.geometry?.curvePaths)) throw new Error("This source contains measures or true curves that this GeoJSON path cannot preserve.");
    const rows = result.features || [];
    if (rows.length > (ids?.length || num)) throw new Error("The source ignored the requested page limit.");
    const features = rows.map((row) => {
      const id = row.attributes?.[field] ?? row.properties?.[field] ?? row.id;
      const key = featureKey(id);
      const properties = (known && !idsOnly ? known.get(key) : null) || row.attributes || row.properties;
      const shape = remote && row.geometry ? { ...row.geometry, spatialReference: row.geometry.spatialReference || result.spatialReference || { wkid: 4326 } } : row.geometry;
      const feature = graphicToGeoJSONFeature({ ...row, attributes: properties, geometry: shape });
      feature.id = id;
      return feature;
    });
    return { features, ids, bytes, exceededTransferLimit: Boolean(result.exceededTransferLimit) };
  };
  /**
   * Every match, page by page and in order. More than `maxFeatures` is refused, or with
   * `partial` read up to that many; `total` then says how many there are. A page whose
   * answer is too large is asked for again in quarters, and later pages follow the size
   * of the features seen so far. A service's next pages are requested while one is used.
   * `rows`, `firstRows`, `target` and `ahead` ask for smaller pages than usual. `onCount(total)` runs
   * before any feature is read and may refuse the job; `onRetain(bytes)` gets the estimated size of
   * the IDs kept to prove completeness, before the page they came with is passed on.
   */
  async function* readPages({ maxFeatures = DATA_LIMITS.outputRows, returnGeometry = true, idsOnly = false, partial = false, rows = size, firstRows = DATA_LIMITS.outlineRows, target = DATA_LIMITS.pageTarget, ahead: most = DATA_LIMITS.readAhead, onCount = () => {}, onRetain = null } = {}) {
    const total = await count();
    onCount(total);
    if (total > maxFeatures && !partial) throw new Error(t("spatial:read.limit", { defaultValue: "This operation is limited to {{limit}} features in memory. Narrow the filter or selection.", limit: maxFeatures.toLocaleString(formatLocale()) }));
    const goal = Math.min(total, maxFeatures);
    const seen = new Set(); // Bounded by maxFeatures; never retain geometry between pages.
    const outlines = remote && returnGeometry && !/point/.test(service.geometryType || "point");
    const largest = Math.min(size, rows);
    let num = outlines ? Math.min(largest, firstRows) : largest;
    let retained = 0;
    if (onRetain && (fixedIds || !paginated)) for (const id of fixedIds || await listIds()) retained += retainedIdBytes(String(id));
    onRetain?.(retained);
    const abort = new AbortController();
    const stop = () => abort.abort(signal.reason);
    signal?.addEventListener("abort", stop, { once: true });
    const ask = (start, want) => {
      const answer = page({ start, num: want, returnGeometry, idsOnly, signal: abort.signal });
      answer.catch(() => {}); // Reported when its turn comes.
      return { start, want, answer };
    };
    const quarters = ({ start, want }) => {
      const part = Math.max(1, Math.floor(want / 4));
      num = Math.min(num, part);
      return Array.from({ length: Math.ceil(want / part) }, (_, index) => ({ start: start + index * part, want: Math.min(part, want - index * part) }));
    };
    const queue = []; // Consecutive ranges, the next one first; those without an answer are not requested yet.
    let next = 0;
    try {
      while (seen.size < goal) {
        signal?.throwIfAborted();
        const ahead = remote ? Math.min(most, mapController.resources?.limits.backgroundRequests ?? Infinity) : 1;
        for (let index = 0; index < ahead; index += 1) {
          if (!queue[index]) {
            if (next >= goal) break;
            queue[index] = { start: next, want: Math.min(num, goal - next) };
            next += queue[index].want;
          }
          if (!queue[index].answer) queue[index] = ask(queue[index].start, queue[index].want);
        }
        const range = queue.shift();
        const { start, want } = range;
        let result;
        try {
          result = await range.answer;
        } catch (error) {
          if (error.code !== RESPONSE_TOO_LARGE || want === 1) throw error;
          queue.unshift(...quarters(range));
          continue;
        }
        const expected = result.ids ? new Set(result.ids.map(featureKey)) : null;
        // A service may cut a page of IDs short by size as well as by count.
        if (expected && result.exceededTransferLimit && want > 1) { queue.unshift(...quarters(range)); continue; }
        const got = result.features.length;
        if (!got) throw new Error("The source returned an empty page before all matches were retrieved.");
        for (const feature of result.features) {
          const key = featureKey(feature.id);
          if (seen.has(key) || (expected && !expected.delete(key))) throw new Error("The source returned repeated or unexpected feature IDs.");
          seen.add(key);
          if (onRetain) retained += retainedIdBytes(key);
        }
        if (expected?.size || (expected && result.exceededTransferLimit)) throw new Error(t("spatial:read.missing", { defaultValue: "Some selected records were not returned. Narrow the selection or retry." }));
        if (!expected && goal === total && seen.size === total && result.exceededTransferLimit) throw new Error("The source reports more records than its count. Completeness could not be verified.");
        if (got < want) queue.unshift({ start: start + got, want: want - got }); // Cut short: the rest comes next.
        if (result.bytes) num = Math.max(1, Math.min(largest, num * 2, Math.floor((got * target) / result.bytes)));
        onRetain?.(retained);
        yield { features: result.features, total, completed: seen.size, bytes: result.bytes };
      }
    } finally {
      signal?.removeEventListener("abort", stop);
      abort.abort(); // Pages requested ahead of an error, or of a reader that stopped.
    }
    if (!snapshot.objectIds && await count() !== total) throw new Error(t("spatial:read.changed", { defaultValue: "The source count changed during retrieval. Retry the operation." }));
    if (remote && service.json?.editingInfo?.lastEditDate != null) {
      const current = await request(snapshot.url, {}, { ...transport, maxResponseBytes: DATA_LIMITS.pageBytes });
      if (current.editingInfo?.lastEditDate !== service.json.editingInfo.lastEditDate) throw new Error(t("spatial:read.edited", { defaultValue: "The source was edited during retrieval. Retry the operation." }));
    }
  }
  return { snapshot, geometry, field, fields: service?.fields || layer.fields, pageSize: size, paginated, count, page, readPages,
    warnings: remote ? ["Read from a live service; an unchanged count does not guarantee a consistent historical snapshot."] : [],
    sourceRevision: service?.json?.editingInfo?.lastEditDate ?? null };
}
