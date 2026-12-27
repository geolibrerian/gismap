/**
 * Interface skins inspired by what a map is about: trees, fires, rivers and so
 * on. This file holds their names and how a layer's subject is recognized;
 * their colours and header bands are in css/place-data-skins.css.
 *
 * A subject is read from what the app already knows about a layer: its title,
 * the name of its service, its geometry and its field names. No rows are read
 * and nothing is requested or sent. It is only ever used to suggest a skin.
 */
const skin = (id, label, description, tone, topic) => Object.freeze({ id, label, description, tone, region: "data", topic });

export const DATA_SKINS = Object.freeze([
  skin("arboretum", "Arboretum", "Warm ivory, evergreen and pale sage", "light", "Trees"),
  skin("field-guide", "Field Guide", "Feather brown and reed on plate paper", "light", "Wildlife"),
  skin("watershed", "Watershed", "River blue on pale silt", "light", "Rivers and water"),
  skin("soundings", "Soundings", "Chart-room blue and pale aqua", "dark", "Sea depth"),
  skin("granite", "Granite", "Cool stone with spruce accents", "light", "Elevation"),
  skin("core-sample", "Core Sample", "Banded rock and museum labels", "light", "Geology"),
  skin("seismograph", "Seismograph", "Drum paper, ink trace and red needle", "light", "Earthquakes"),
  skin("fire-lookout", "Fire Lookout", "Charred timber and ember orange", "dark", "Wildfire"),
  skin("isobar", "Isobar", "Storm slate with warm and cold fronts", "dark", "Weather"),
  skin("almanac", "Almanac", "Barn red, straw and furrow", "light", "Farms and crops"),
  skin("timetable", "Timetable", "Departure-board amber on black", "dark", "Transport"),
  skin("tally", "Tally", "Ledger paper and violet ink", "light", "Population"),
]);

/**
 * How each subject is recognized, most specific first: a "forest fire" layer is
 * about fire, and a "tree census" is about trees. `words` are matched as whole
 * words. Generic nouns are plural only, because in the singular they are mostly
 * place names (Salt Lake City, Lake County). `not` holds uses that mean
 * something else, `shapes` the geometries that make sense, and `fields` sets of
 * field names that together say the same when the names of the layer do not.
 */
const SUBJECTS = Object.freeze([
  { id: "seismograph", words: /earthquakes?|quakes?|seismic|seismicity|epicent(er|re)s?|sismos?|sismicidad|terremotos?|seismes?/, not: /retrofit|seismic (survey|reflection|hazard zones?)/, shapes: ["point", "polygon"], fields: [[/^mag(nitude)?$/, /^(depth|depth km|felt|mmi)$/]] },
  { id: "fire-lookout", words: /wild ?fires?|fires|fire (perimeters?|incidents?|history|severity)|burn(ed)? (areas?|severity|scars?)|(modis|viirs|firms) .*(hot ?spots?|thermal|fire)|incendios?|feux/, not: /fire (stations?|hydrants?|districts?|departments?|alarms?|escapes?)|structure fires|fires? response/, fields: [[/^(fire name|firename|incident name)$/, /^(acres|gis acres|daily acres|containment|percent contained)$/]] },
  { id: "arboretum", words: /trees|street trees?|tree (inventory|canopy|cover|census|points?|species|plantings?)|urban forest(ry)?|basal area|forests|forest (cover|canopy|insects?|health|type)|woodlands?|arboles|arbolado|arbres/, not: /decision trees|family trees/, shapes: ["point", "polygon"], fields: [[/^(species|common name|botanical( name)?|scientific( name)?|genus|spp.*)$/, /^(dbh|diameter|trunk.*|crown.*|canopy.*)$/]] },
  { id: "soundings", words: /bathymetr(y|ic)|batimetria|soundings|sea ?floor|ocean depths?|water depths?|depth (contours?|curves?)|isobaths?|nautical charts?/, fields: [[/^(sounding|depth m|depth ft|depth fathoms|fathoms|isobath)$/]] },
  { id: "field-guide", words: /birds?|wildlife|fauna|habitats?|mammals?|whales?|(sea )?turtles?|butterfl(y|ies)|nest(s|ing)|biodiversity|(animal|bear|species) (sightings?|occurrences?|observations?|ranges?)|ebird|gbif|inaturalist|flyways?|aves/, not: /habitat for humanity/ },
  { id: "core-sample", words: /geolog(y|ic|ical|ia)|geologic(al)? units?|litholog(y|ic)|bedrock|stratigraph(y|ic)|faults|fault lines?|quaternary|minerals?|boreholes?|volcano(es)?|fossils|rocks|rock (age|types?|units?)/, not: /bedrock (city|court)/ },
  { id: "almanac", words: /crops?|croplands?|farms|farmlands?|agricultur(e|al)|agricultura|vineyards?|orchards?|cultivos|soils|irrigat(ed|ion)|livestock|grapes|corn|wheat|soybeans?|harvests?/, not: /(wind|solar|server|tank) farms/ },
  { id: "isobar", words: /weather|storms?|hurricanes?|cyclones?|typhoons?|tornado(es)?|precipitation|rainfall|snowfall|wind (speeds?|gusts?|direction)|temperatures?|climate|drought|lightning|nexrad|ndfd|huracanes|clima|lluvias?/, not: /storm ?(drains?|sewers?|water)|climate action|storm damage/ },
  { id: "watershed", words: /rivers|streams|creeks|lakes|(river|stream|water) gau?ges?|watersheds?|sub ?basins?|hydrograph(y|ic)|hydrolog(y|ic)|hydro ?lines?|wetlands|floods?|flood ?(plains?|zones?|hazards?)|nhd( ?plus)?|reservoirs|aquifers?|waterways?|drainage basins?|rios|cuencas|inundaci(on|ones)/, not: /flood ?lights?/ },
  { id: "timetable", words: /transit|bus(es)? (stops?|routes?|lines?)|subways?|metro (stations?|stops?|lines?|rail)|rail(ways?|roads?)|rail (lines?|stations?)|trains?|(light|commuter) rail|trams?|ferr(y|ies)|gtfs|bike ?(share|lanes?|routes?|ways?)|roads|highways?|street (centerlines?|network)|traffic|airports?|flights|paradas|carreteras/, not: /rail ?trails?/, fields: [[/^stop id$/, /^stop (name|code|lat)$/], [/^route id$/, /^route (type|short name|long name)$/]] },
  { id: "granite", words: /elevations?|terrain|contours?|contour lines?|hill ?shades?|dem|dtm|slopes?|relief|altitudes?|summits|peaks|mountains|curvas de nivel/, not: /(building|base flood) elevations?/, fields: [[/^(contour|contour elev|elev|elevation)$/, /^(contour type|index|contour interval|interval)$/]] },
  { id: "tally", words: /population|poblacion|census|censo|demographics?|households?|residents|acs|housing units|people per|age groups?|median income/, not: /(bird|tree|species|wildlife|plant) (population|census)/ },
].map((entry) => Object.freeze({ ...entry, words: new RegExp(`\\b(?:${entry.words.source})\\b`), not: entry.not ? new RegExp(`\\b(?:${entry.not.source})\\b`) : null })));

/** "USA_WildfiresCurrent%20v1" → "usa wildfires current v1": plain lower-case words, without accents. */
const plain = (value) => {
  let text = String(value ?? "");
  try { text = decodeURIComponent(text); } catch { /* A stray % is only punctuation. */ }
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[^A-Za-z0-9.]+/g, " ").toLowerCase().trim();
};

/** The part of a layer's address that names the data: its service, or its file. Never the host. */
export function serviceName(url) {
  const path = String(url || "").split(/[?#]/)[0].replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "");
  const service = path.match(/\/([^/]+)\/(?:Feature|Map|Image|VectorTile|Scene)Server\b/i)?.[1];
  return service || path.split("/").filter(Boolean).pop()?.replace(/\.[a-z0-9]+$/i, "") || "";
}

const shapeOf = (geometryType) => ({ multipoint: "point", linestring: "polyline", multilinestring: "polyline", multipolygon: "polygon" })[plain(geometryType).replace("esri geometry ", "")] || plain(geometryType).replace("esri geometry ", "") || null;

/**
 * The skin whose subject a layer is about, as an id, or null when nothing is
 * clear. The title counts first, then the service's name, then the fields.
 */
export function layerSubject(layer) {
  const shape = shapeOf(layer?.geometryType);
  const fits = ({ shapes }) => !shape || !shapes || shapes.includes(shape);
  for (const name of [plain(layer?.title), plain(serviceName(layer?.url))]) {
    const found = name && SUBJECTS.find((subject) => fits(subject) && subject.words.test(name) && !subject.not?.test(name));
    if (found) return found.id;
  }
  const fields = (layer?.fields || []).flatMap(({ name, alias }) => [plain(name), plain(alias)]);
  return SUBJECTS.find((subject) => fits(subject) && subject.fields?.some((set) => set.every((pattern) => fields.some((field) => pattern.test(field)))))?.id || null;
}

/**
 * Skins for the layers a map shows, the subject with the most layers first.
 * Layers that are switched off do not count. Each comes with its `reason`.
 */
export function skinsForLayers(layers, { limit = 3 } = {}) {
  const counts = new Map();
  for (const layer of layers || []) {
    if (!layer || layer.visible === false) continue;
    const id = layerSubject(layer);
    if (id) counts.set(id, (counts.get(id) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit)
    .map(([id]) => ({ id, reason: DATA_SKINS.find((entry) => entry.id === id).topic }));
}
