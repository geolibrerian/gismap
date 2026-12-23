/** Only small known fields enter project configuration or cloned UI metadata. */
export function workingMetadata(value) {
  if (!value || typeof value.datasetId !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(value.datasetId)) return null;
  const text = (value, length = 160) => typeof value === "string" ? value.slice(0, length) : null;
  return { datasetId: value.datasetId, title: text(value.title), operation: text(value.operation, 80),
    inputs: Array.isArray(value.inputs) ? value.inputs.slice(0, 10).filter((id) => typeof id === "string").map((id) => id.slice(0, 160)) : [],
    scope: text(value.scope, 40), createdAt: text(value.createdAt, 40), capturedAt: text(value.capturedAt, 40),
    sourceRevision: Number.isFinite(value.sourceRevision) ? value.sourceRevision : null,
    warnings: Array.isArray(value.warnings) ? value.warnings.slice(0, 5).map((warning) => text(warning, 400)).filter(Boolean) : [],
    complete: value.complete === true, temporary: true };
}
