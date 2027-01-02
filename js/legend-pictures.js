// Marker pictures for legends drawn on a canvas: prints and movies. The map's own
// legend is HTML and shows the pictures by address instead.
import { MARKER_SYMBOLS } from "./renderer-spec.js?v=0.131.0-discover-language";
import { loadImage } from "./map-templates.js?v=0.131.0-discover-language";

/** The legend with each marker entry's `picture` loaded. One that fails keeps its colored dot. */
export async function withLegendPictures(legend = [], load = loadImage) {
  const loading = new Map();
  const picture = (name) => {
    if (!Object.hasOwn(MARKER_SYMBOLS, name)) return null;
    if (!loading.has(name)) loading.set(name, load(new URL(`..${MARKER_SYMBOLS[name].url}`, import.meta.url).href));
    return loading.get(name);
  };
  return Promise.all(legend.map(async (layer) => ({
    ...layer,
    entries: await Promise.all((layer.entries || []).map(async (entry) => {
      const image = entry.marker ? await picture(entry.marker) : null;
      return image ? { ...entry, picture: image } : entry;
    })),
  })));
}
