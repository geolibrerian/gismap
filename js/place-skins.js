/**
 * Interface skins inspired by places: four for each continent and one for
 * Antarctica. This file holds their names and where they belong; their colours
 * and header bands are in css/place-data-skins.css.
 *
 * `areas` are rough boxes ([west, south, east, north] in degrees) used only to
 * suggest skins for the map in view (`skinsForPlace`). They are not boundaries
 * and are never drawn. The map's own center is the only location used.
 */

/** Gallery groups, in alphabetical order with Antarctica last. */
export const SKIN_REGIONS = Object.freeze([
  Object.freeze({ id: "africa", label: "Africa" }),
  Object.freeze({ id: "asia", label: "Asia" }),
  Object.freeze({ id: "europe", label: "Europe" }),
  Object.freeze({ id: "north-america", label: "North America" }),
  Object.freeze({ id: "oceania", label: "Oceania" }),
  Object.freeze({ id: "south-america", label: "South America" }),
  Object.freeze({ id: "antarctica", label: "Antarctica" }),
]);

const skin = (region, id, label, description, tone, place, ...areas) => Object.freeze({ id, label, description, tone, region, place, areas: Object.freeze(areas) });

export const PLACE_SKINS = Object.freeze([
  skin("africa", "erg", "Erg", "Dune sand and long violet shadows", "light", "The Sahara", [-17, 16, 36, 34]),
  skin("africa", "rift-valley", "Rift Valley", "Soda-lake pink on dark basalt", "dark", "East Africa", [28, -12, 52, 16]),
  skin("africa", "indigo-market", "Indigo Market", "Dye-pit blue and undyed cotton", "dark", "West Africa", [-18, 4, 16, 17]),
  skin("africa", "fynbos", "Fynbos", "Protea pink and silver-green leaves", "light", "Southern Africa", [11, -35, 41, -15]),

  skin("asia", "celadon", "Celadon", "Jade glaze with a fine crackle", "light", "East Asia", [100, 21, 146, 50]),
  skin("asia", "monsoon", "Monsoon", "Wet leaves, slate and marigold", "dark", "South Asia", [66, 5, 97, 30]),
  skin("asia", "tilework", "Tilework", "Turquoise tile on desert brick", "light", "West and Central Asia", [35, 12, 63, 38], [44, 30, 88, 50]),
  skin("asia", "rice-terrace", "Terrace View", "Flooded fields in stepped greens", "light", "Southeast Asia", [92, -11, 131, 22]),

  skin("europe", "aegean", "Aegean", "Whitewash and deep sea blue", "light", "The Mediterranean", [-10, 34.5, 4, 43], [4, 34.5, 30, 43.4]),
  skin("europe", "fjord", "Fjord", "Deep water, slate and boathouse red", "dark", "The Nordic countries", [4, 55, 32, 72], [-25, 62, -13, 67]),
  skin("europe", "heathland", "Heathland", "Heather, peat and yellow lichen", "light", "Britain and Ireland", [-11, 49.8, 2, 61]),
  skin("europe", "alpenglow", "Alpenglow", "Rose light on blue peaks", "light", "The Alps", [5, 43.8, 17, 48.5]),

  skin("north-america", "redrock", "Redrock", "Layered sandstone and juniper", "light", "The Southwest", [-117, 30, -103, 42]),
  skin("north-america", "boreal", "Boreal", "Spruce, birch and northern lights", "dark", "The northern forest", [-168, 50, -52, 72], [-96, 45.5, -60, 50]),
  skin("north-america", "tallgrass", "Tallgrass", "Bluestem, gold and prairie soil", "light", "The Great Plains", [-105, 30, -87, 50]),
  skin("north-america", "cenote", "Cenote", "Clear water in pale limestone", "light", "Mexico, Central America and the Caribbean", [-115, 7.5, -86, 30], [-92, 7.5, -59, 27]),

  skin("oceania", "outback", "Outback", "Iron-red earth and spinifex", "dark", "Inland Australia", [113, -36, 145, -17]),
  skin("oceania", "barrier-reef", "Barrier Reef", "Shallow turquoise and coral", "light", "The Coral Sea coast", [142, -28, 160, -9]),
  skin("oceania", "tussock", "Tussock", "Golden grass and braided rivers", "light", "Aotearoa New Zealand", [165, -48, 180, -33]),
  skin("oceania", "atoll", "Atoll", "Lagoon rings in deep ocean", "dark", "The Pacific Islands", [131, -9, 180, 21], [160, -25, 180, -9], [-180, -28, -124, 29]),

  skin("south-america", "altiplano", "Altiplano", "Woven magenta, ochre and teal", "light", "The Andes", [-81, -6, -74, 8], [-80, -19, -68, -6], [-72, -30, -64, -14]),
  skin("south-america", "canopy", "Canopy", "Forest green and macaw scarlet", "dark", "The Amazon", [-75, -15, -48, 7]),
  skin("south-america", "patagonia", "Patagonia", "Glacier blue and windblown steppe", "light", "Patagonia", [-76, -56, -62, -38]),
  skin("south-america", "calcada", "Calçada", "Black-and-white wave paving", "light", "Coastal Brazil", [-52, -30, -34, -2]),

  skin("antarctica", "ice-shelf", "Ice Shelf", "Blue ice and expedition orange", "light", "Antarctica", [-180, -90, 180, -60]),
]);

/** Coarse continent outlines ([longitude, latitude] corners), for places outside every skin's own area. */
const CONTINENTS = Object.freeze({
  antarctica: [[[-180, -90], [180, -90], [180, -60], [-180, -60]]],
  africa: [[[-26, 12], [-18, 28], [-6, 35.9], [11, 37.8], [20, 33.5], [32.5, 31.6], [34, 28], [43, 12.6], [52, 12.4], [60, -20], [35, -37], [17, -37], [6, -5], [-10, 3]]],
  europe: [[[-32, 36], [-6, 35.9], [11, 37.8], [15, 35], [25, 34], [28, 35.5], [26, 39], [27, 41], [29.1, 41.2], [41, 42.6], [49, 42], [52, 51], [60, 55], [66, 68], [66, 82], [-10, 82], [-26, 67]]],
  asia: [[[26, 39], [28, 35.5], [32.5, 31.6], [34, 28], [43, 12.6], [52, 12.4], [70, 4], [80, -2], [95, -12], [127, -12], [131, -5], [131, 3], [150, 30], [150, 45], [180, 62], [180, 80], [66, 82], [66, 68], [60, 55], [52, 51], [49, 42], [41, 42.6], [29.1, 41.2], [27, 41]]],
  oceania: [[[110, -12], [127, -12], [131, -5], [131, 3], [146, 26], [180, 30], [180, -56], [110, -56]], [[-180, 30], [-150, 30], [-122, 5], [-105, -30], [-130, -56], [-180, -56]]],
  "south-america": [[[-78, 7.2], [-77.3, 8.7], [-75, 12.2], [-71.5, 12.9], [-60, 11.6], [-50, 7], [-32, -3], [-32, -24], [-50, -40], [-52, -59.9], [-78, -59.9], [-82, -35], [-93, 0], [-84, 3]]],
  "north-america": [[[-180, 50], [-180, 54], [-169, 60], [-168.6, 73], [-120, 84], [-10, 84], [-20, 70], [-42, 58], [-48, 45], [-58, 30], [-58, 13], [-60, 11.6], [-71.5, 12.9], [-75, 12.2], [-77.3, 8.7], [-78, 7.2], [-84, 4], [-96, 12], [-120, 18], [-132, 35], [-150, 52]]],
});

const inBox = ([west, south, east, north], [longitude, latitude]) => longitude >= west && longitude <= east && latitude >= south && latitude <= north;
/** Rough distance, in degrees, from a point to a box (0 inside); enough to rank the skins of one continent. */
function boxDistance([west, south, east, north], [longitude, latitude]) {
  const dx = Math.max(west - longitude, 0, longitude - east) * Math.cos((latitude * Math.PI) / 180);
  return Math.hypot(dx, Math.max(south - latitude, 0, latitude - north));
}
const boxSize = ([west, south, east, north]) => (east - west) * (north - south);

function inRing(ring, [x, y]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The region of a [longitude, latitude], or null far out at sea. */
export function regionAt(point) {
  return Object.keys(CONTINENTS).find((id) => CONTINENTS[id].some((ring) => inRing(ring, point))) || null;
}

/** Below this zoom the map shows more than one continent, so its center says little. */
const MIN_PLACE_ZOOM = 3;

/**
 * Up to `limit` skins for a map camera ({ center: [longitude, latitude], zoom }),
 * best first: skins of the place itself, the most specific area leading, then
 * the nearest others from the same continent. Each comes with a short `reason`.
 */
export function skinsForPlace(camera, { limit = 3 } = {}) {
  const [x, latitude] = (camera?.center || []).map(Number);
  if (!Number.isFinite(x) || !Number.isFinite(latitude) || !(Number(camera.zoom) >= MIN_PLACE_ZOOM)) return [];
  // Maps that repeat sideways can report longitudes past ±180.
  const point = [((((x + 180) % 360) + 360) % 360) - 180, latitude];
  const local = PLACE_SKINS
    .map((entry) => ({ entry, size: Math.min(...entry.areas.filter((area) => inBox(area, point)).map(boxSize)) }))
    .filter(({ size }) => Number.isFinite(size))
    .sort((a, b) => a.size - b.size)
    .map(({ entry }) => ({ id: entry.id, reason: entry.place }));
  const region = regionAt(point) || PLACE_SKINS.find(({ id }) => id === local[0]?.id)?.region;
  const label = SKIN_REGIONS.find(({ id }) => id === region)?.label;
  const nearby = PLACE_SKINS
    .filter((entry) => entry.region === region && !local.some(({ id }) => id === entry.id))
    .map((entry) => ({ entry, distance: Math.min(...entry.areas.map((area) => boxDistance(area, point))) }))
    .sort((a, b) => a.distance - b.distance)
    .map(({ entry }) => ({ id: entry.id, reason: label }));
  return [...local, ...nearby].slice(0, limit);
}
