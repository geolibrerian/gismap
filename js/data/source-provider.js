import { describeArcGIS, parseQueryUrl, queryGeometry, requestArcGIS } from "../engines/maplibre/arcgis-service.js?v=0.101.0-data";
import { graphicToGeoJSONFeature } from "../export/export-core.js?v=0.18.2";

export const DATA_LIMITS = Object.freeze({ pageRows: 200, pageBytes: 8 * 1024 * 1024, outputBytes: 32 * 1024 * 1024, outputRows: 100000, workingRows: 20000, selectionRows: 20000 });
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
  if (explicit && objectIds?.length > DATA_LIMITS.selectionRows) throw new Error("The selection exceeds the in-memory limit. Narrow the selection.");
  const ids = explicit ? [...new Set((objectIds || []).map((id) => { featureKey(id); return id; }))] : null;
  if (explicit && !ids.length) throw new Error("No features are selected. Select records before continuing.");
  if (ids?.length > DATA_LIMITS.selectionRows) throw new Error("The selection exceeds the in-memory limit. Narrow the selection.");
  const extent = scope === "extent" ? geometry || mapController.getViewExtent() : geometry;
  if (scope === "extent" && !extent) throw new Error("The map extent is not available yet.");
  return Object.freeze({ uid: layer.uid, title: layer.title, url: remote ? url : null, scope,
    where: and(original?.where, !explicit && scope !== "source" ? layer.where : null, where),
    objectIds: ids ? Object.freeze(ids) : null, geometry: extent ? structuredClone(extent) : null,
    capturedAt: new Date().toISOString(), layer });
}

export async function openSource(mapController, snapshot, { signal, request = requestArcGIS, describe = describeArcGIS } = {}) {
  const transport = { signal, auth: mapController.authController, maxResponseBytes: DATA_LIMITS.pageBytes };
  signal?.throwIfAborted();
  const remote = Boolean(snapshot.url);
  const service = remote ? await describe(snapshot.url, transport) : null;
  let layer = snapshot.layer;
  if (!remote) layer = await mapController.loadLayer(snapshot.uid); // Never accept a capped local/display copy.
  signal?.throwIfAborted();
  const field = service?.objectIdField || layer.objectIdField;
  if (remote && service.kind && service.kind !== "feature") throw new Error("This service has no queryable feature layer.");
  if (!field) throw new Error("This source has no stable feature ID.");
  const size = Math.max(1, Math.min(DATA_LIMITS.pageRows, service?.maxRecordCount || layer.maxRecordCount || DATA_LIMITS.pageRows));
  const paginated = remote ? service.paginated : layer.paginated !== false;
  const base = { where: and(service?.json?.definitionExpression, snapshot.where) };
  const geometry = snapshot.geometry;
  if (!remote && geometry && mapController.getEngineId?.() === "maplibre") throw new Error("Exact spatial extraction from local files is not available in MapLibre yet. Use Select by location in Spatial Analysis, or switch to the ArcGIS engine.");
  if (remote && geometry) {
    const shape = queryGeometry(geometry);
    if (!shape) throw new Error("Unsupported query geometry.");
    Object.assign(base, { geometry: JSON.stringify(shape.geometry), geometryType: shape.geometryType, inSR: String(shape.geometry.spatialReference?.wkid || 4326), spatialRel: "esriSpatialRelIntersects" });
  } else if (geometry) Object.assign(base, { geometry, spatialRelationship: "intersects" });
  const queryUrl = remote ? new URL(snapshot.url) : null;
  if (queryUrl) queryUrl.pathname = `${queryUrl.pathname.replace(/\/$/, "")}/query`;
  const ask = (params, querySignal = signal) => request(queryUrl.href, { ...base, ...params }, { ...transport, signal: querySignal });
  const localOptions = { signal, layerDefaults: false };
  const count = async () => {
    signal?.throwIfAborted();
    if (snapshot.objectIds) return snapshot.objectIds.length;
    const value = remote ? (await ask({ returnCountOnly: true })).count : await mapController.queryFeatureCount(snapshot.uid, base, localOptions);
    if (!Number.isSafeInteger(value) || value < 0) throw new Error("The source did not return a valid feature count.");
    return value;
  };
  const page = async ({ start = 0, num = size, ids = null, returnGeometry = true, idsOnly = false, signal: pageSignal = signal } = {}) => {
    pageSignal?.throwIfAborted();
    num = Math.max(1, Math.min(size, num));
    let result;
    if (remote) {
      result = await ask({ outFields: idsOnly ? field : "*", returnGeometry, outSR: 4326,
        ...(ids ? { objectIds: ids.join(",") } : { resultOffset: start, resultRecordCount: num, orderByFields: `${field} ASC` }) }, pageSignal);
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
      featureKey(id);
      const feature = graphicToGeoJSONFeature(remote && row.geometry ? { ...row, geometry: { ...row.geometry, spatialReference: row.geometry.spatialReference || result.spatialReference || { wkid: 4326 } } } : { ...row, attributes: row.attributes || row.properties });
      feature.id = id;
      return feature;
    });
    return { features, exceededTransferLimit: Boolean(result.exceededTransferLimit) };
  };
  async function* readPages({ maxFeatures = DATA_LIMITS.outputRows, returnGeometry = true, idsOnly = false } = {}) {
    const total = await count();
    if (total > maxFeatures) throw new Error(`This operation is limited to ${maxFeatures.toLocaleString()} features in memory. Narrow the filter or selection.`);
    let ids = snapshot.objectIds;
    if (!ids && !paginated) {
      if (total > DATA_LIMITS.selectionRows) throw new Error("This source cannot page safely at this size. Narrow the filter.");
      ids = remote ? (await ask({ returnIdsOnly: true })).objectIds : await mapController.queryObjectIds(snapshot.uid, base, localOptions);
      if (!Array.isArray(ids) || ids.length !== total || new Set(ids.map(featureKey)).size !== total) throw new Error("The source returned an incomplete or repeated ID list.");
    }
    const seen = new Set(); // Bounded by maxFeatures; never retain geometry between pages.
    let offset = 0;
    while (seen.size < total) {
      signal?.throwIfAborted();
      const wanted = ids?.slice(offset, offset + size);
      const result = await page({ start: offset, num: Math.min(size, total - seen.size), ids: wanted, returnGeometry, idsOnly });
      const expected = wanted ? new Set(wanted.map(featureKey)) : null;
      if (!result.features.length) throw new Error("The source returned an empty page before all matches were retrieved.");
      for (const feature of result.features) {
        const key = featureKey(feature.id);
        if (seen.has(key) || (expected && !expected.delete(key))) throw new Error("The source returned repeated or unexpected feature IDs.");
        seen.add(key);
      }
      if (expected?.size || (wanted && result.exceededTransferLimit)) throw new Error("Some selected records were not returned. Narrow the selection or retry.");
      if (seen.size > total || seen.size > maxFeatures) throw new Error("The source changed or exceeded the feature budget during retrieval.");
      if (!wanted && seen.size === total && result.exceededTransferLimit) throw new Error("The source reports more records than its count. Completeness could not be verified.");
      offset += result.features.length;
      yield { features: result.features, total, completed: seen.size };
    }
    if (!snapshot.objectIds && await count() !== total) throw new Error("The source count changed during retrieval. Retry the operation.");
    if (remote && service.json?.editingInfo?.lastEditDate != null) {
      const current = await request(snapshot.url, {}, transport);
      if (current.editingInfo?.lastEditDate !== service.json.editingInfo.lastEditDate) throw new Error("The source was edited during retrieval. Retry the operation.");
    }
  }
  return { snapshot, field, fields: service?.fields || layer.fields, pageSize: size, paginated, count, page, readPages,
    warnings: remote ? ["Read from a live service; an unchanged count does not guarantee a consistent historical snapshot."] : [],
    sourceRevision: service?.json?.editingInfo?.lastEditDate ?? null };
}
