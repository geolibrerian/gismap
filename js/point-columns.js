// 3D columns on point layers (ArcGIS engine): which drawing path a layer's 3D
// style takes, and reading or sizing the columns. No SDK or DOM here.

const isPoint = (geometryType) => geometryType === "point" || geometryType === "multipoint";

/**
 * How the Style panel's "Show as a 3D chart" draws a layer: "chart" (setSpatialChart, polygons),
 * "columns" (setLayerSymbology with extrusionEnabled, points on ArcGIS), or null when it cannot.
 */
export function extrusionRoute({ engineId, geometryType } = {}) {
  if (geometryType === "polygon") return "chart";
  return engineId === "arcgis" && isPoint(geometryType) ? "columns" : null;
}

/**
 * The columns a renderer draws, or null: { source: "field" | "fixed", field, multiplier, value, width }.
 * Reads both the SDK's autocast form and its saved JSON ("PointSymbol3D", "Object", "sizeInfo").
 */
export function readPointColumns(renderer) {
  const symbol = renderer?.symbol ?? renderer?.classBreakInfos?.[0]?.symbol ?? renderer?.uniqueValueInfos?.[0]?.symbol ?? renderer?.uniqueValueGroups?.[0]?.classes?.[0]?.symbol ?? renderer?.defaultSymbol;
  // Below-ground wells are cylinders too, but hang from their top.
  const column = symbol?.symbolLayers?.find((item) => /^object$/i.test(item.type) && item.resource?.primitive === "cylinder" && item.anchor === "bottom");
  if (!column) return null;
  const height = renderer.visualVariables?.find((variable) => /^size/.test(variable.type) && variable.axis === "height");
  const expression = String(height?.valueExpression || "");
  const name = expression.match(/\$feature\[("(?:[^"\\]|\\.)*")\]/)?.[1];
  return {
    source: height ? "field" : "fixed",
    field: name ? JSON.parse(name) : height?.field || null,
    multiplier: Number(expression.match(/\*\s*([0-9.]+(?:e[+-]?\d+)?)\s*$/i)?.[1] ?? 1),
    value: height ? null : Number(column.height) || 0,
    width: Number(column.width) || 0,
  };
}

/** Column sizes that read at the current zoom: the tallest is about 8% of the view's width. */
export function fitPointColumns({ max, zoom = 8, niceScale }) {
  const across = 40_075_000 / 2 ** zoom;
  return { multiplier: niceScale(max, across * 0.08), value: niceScale(1, across * 0.08), width: niceScale(1, across * 0.006) };
}
