// The Layers panel's note on a layer the map is not drawing at this zoom,
// because its publisher limits the scales it draws at.

const formatScale = (value) => `1:${Math.round(value).toLocaleString()}`;

/**
 * The note's text, or "" when the layer draws. `state` is the controller's
 * scaleState(layer): the range in effect, which "Show anyway" clears. A layer
 * handle's own minScale/maxScale can still hold the publisher's limits then.
 */
export function layerScaleNote(state, scale) {
  if (!state || state.visibleAtCurrentScale) return "";
  const { minScale, maxScale } = state;
  if (minScale && scale > minScale) return `Hidden at this zoom (publisher limit ${formatScale(minScale)}). Zoom in or show anyway.`;
  if (maxScale && scale < maxScale) return `Hidden at this zoom (publisher limit ${formatScale(maxScale)}). Zoom out or show anyway.`;
  return "";
}
