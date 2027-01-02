// The Layers panel's note on a layer the map is not drawing at this zoom,
// because its publisher limits the scales it draws at.

import { formatLocale, t } from "./i18n/index.js?v=0.131.0-discover-language";

const formatScale = (value) => `1:${Math.round(value).toLocaleString(formatLocale())}`;

/**
 * The note's text, or "" when the layer draws. `state` is the controller's
 * scaleState(layer): the range in effect, which "Show anyway" clears. A layer
 * handle's own minScale/maxScale can still hold the publisher's limits then.
 */
export function layerScaleNote(state, scale) {
  if (!state || state.visibleAtCurrentScale) return "";
  const { minScale, maxScale } = state;
  if (minScale && scale > minScale) return t("shell:layer.hiddenZoomIn", { defaultValue: "Hidden at this zoom (publisher limit {{scale}}). Zoom in or show anyway.", scale: formatScale(minScale) });
  if (maxScale && scale < maxScale) return t("shell:layer.hiddenZoomOut", { defaultValue: "Hidden at this zoom (publisher limit {{scale}}). Zoom out or show anyway.", scale: formatScale(maxScale) });
  return "";
}
