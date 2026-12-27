const text = (value, length = 160) => typeof value === "string" ? value.slice(0, length) : null;
const whole = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
const revision = (value) => Number.isFinite(value) ? value : null;

export const LINEAGE_VERSION = 1;
/** A filter longer than this is left out of the record, and the record says so. */
export const MAX_LINEAGE_FILTER = 2000;

/** A service address without credentials: sign-in details and query parameters never enter a project. */
export function sourceReference(url) {
  try {
    const { origin, pathname, protocol } = new URL(url);
    return /^https?:$/.test(protocol) ? `${origin}${pathname}`.slice(0, 500) : null;
  } catch { return null; }
}

function lineageSource(value, name, omitted) {
  if (!value || typeof value !== "object") return null;
  const where = typeof value.where === "string" && value.where !== "1=1" ? value.where : null;
  if (where?.length > MAX_LINEAGE_FILTER) omitted.add(`${name}.where`);
  return { kind: ["service", "working-layer", "local-layer", "drawings", "geojson"].includes(value.kind) ? value.kind : null,
    datasetId: typeof value.datasetId === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(value.datasetId) ? value.datasetId : null,
    url: sourceReference(value.url), title: text(value.title), scope: text(value.scope, 40),
    where: where && where.length <= MAX_LINEAGE_FILTER ? where : null, objectIdField: text(value.objectIdField, 128),
    capturedAt: text(value.capturedAt, 40), sourceRevision: revision(value.sourceRevision) };
}

/** What made a dataset, for people to read. It names what it leaves out, and is not a recipe to replay. */
function workingLineage(value) {
  if (value?.version !== LINEAGE_VERSION || value.operation !== "select") return null;
  const omitted = new Set(Array.isArray(value.omitted) ? value.omitted.slice(0, 10).map((item) => text(item, 40)).filter(Boolean) : []);
  const input = lineageSource(value.input, "input", omitted);
  const overlay = lineageSource(value.overlay, "overlay", omitted);
  return { version: LINEAGE_VERSION, operation: "select", predicate: text(value.predicate, 40), plan: text(value.plan, 40), input, overlay,
    startedAt: text(value.startedAt, 40), finishedAt: text(value.finishedAt, 40),
    candidateCount: whole(value.candidateCount), matchCount: whole(value.matchCount), completeness: text(value.completeness, 400), omitted: [...omitted].slice(0, 12) };
}

/** Only small known fields enter project configuration or cloned UI metadata. */
export function workingMetadata(value) {
  if (!value || typeof value.datasetId !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(value.datasetId)) return null;
  const lineage = workingLineage(value.lineage);
  return { datasetId: value.datasetId, title: text(value.title), operation: text(value.operation, 80),
    inputs: Array.isArray(value.inputs) ? value.inputs.slice(0, 10).filter((id) => typeof id === "string").map((id) => id.slice(0, 160)) : [],
    scope: text(value.scope, 40), createdAt: text(value.createdAt, 40), capturedAt: text(value.capturedAt, 40),
    sourceRevision: revision(value.sourceRevision),
    warnings: Array.isArray(value.warnings) ? value.warnings.slice(0, 5).map((warning) => text(warning, 400)).filter(Boolean) : [],
    complete: value.complete === true, temporary: true, ...(lineage ? { lineage } : {}) };
}
