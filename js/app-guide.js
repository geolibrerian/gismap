import { INTERFACE_SKINS } from "./skin-catalog.js?v=0.110.0-skins";
/**
 * Where things are in GISMap Online, for the Map assistant (and anyone else
 * answering "how do I…?"). Keep it in step with the menus in index.html and
 * the Layout & display dialog in ui.js: a test checks the menu labels.
 */

/** The display settings the assistant may change (Map → Layout & display…), with their allowed values. */
export const DISPLAY_SETTINGS = Object.freeze({
  appearance: { label: "Appearance", values: ["system", "light", "dark"] },
  navigationLayout: { label: "Application navigation", values: ["side", "top"] },
  insightPosition: { label: "Map Insight position", values: ["upper-left", "lower-left", "bottom", "dock-left", "dock-right", "dock-top", "dock-bottom"] },
  tablePosition: { label: "Attribute table position", values: ["overlay-bottom", "dock-left", "dock-right", "dock-top", "dock-bottom"] },
  darkBasemapEnabled: { label: "Dark basemap in dark mode", values: [true, false] },
  clickMarkerEnabled: { label: "Show a crosshair where the map is clicked", values: [true, false] },
  highlightEnabled: { label: "Highlight the feature selected in Map Insight", values: [true, false] },
  highlightStyle: { label: "Selection style", values: ["fill", "outline"], help: "fill = filled polygon with outline; outline = outline only" },
  highlightColor: { label: "Highlight color", values: "a #rrggbb colour" },
  sidePanelNewsEnabled: { label: "Show news and ideas in the side panel", values: [true, false] },
});

/** The guide: one entry per menu item or setting, with the words people use for it. */
export const APP_GUIDE = Object.freeze([
  // Project menu
  { path: "Project → Select project · Create project · Save project", keywords: "project open new save", text: "Projects keep layers, styles, views, briefings and tours. Save project stores the current map in this browser." },
  { path: "Project → Select project → Recent sessions", keywords: "recover restore autosave unsaved lost crash closed tab reload recent session draft version", text: "Unsaved work is kept in this browser by itself: the last 5 maps that were not saved as projects, and the latest version of a saved project beside its saved version, with what differs. Open either one. Local files up to 64 MB are kept as copies; for larger ones you may be asked to choose the file again." },
  { path: "Project → Delete projects…", keywords: "delete remove erase clean up saved projects bulk several", text: "Deletes projects saved in this browser, after a confirmation. With more than 10 saved, tick several (or Select all) and delete them together. It can't be undone; download a project first to keep a copy." },
  { path: "Project → Copy share link", keywords: "share link url copy", text: "Copies a link that opens the map as it is now." },
  { path: "Tools → Dashboard Studio · Create dashboard", keywords: "dashboard studio charts metrics table builder", text: "Opens Dashboard Studio: build a dashboard of the map, numbers, charts and a table from the current map or a template, saved in this browser and exported as a .gisdashboard file." },
  { path: "Project → Share & export… · Share map link & QR… · Map PDF", keywords: "share export qr code pdf print image", text: "Share a link or QR code, or export the map as a PDF." },
  { path: "Project → Download project… · Import project, tour, or Smart Image · Export guided tour (.gisatlas)", keywords: "download import export file gmo gmop gmoatlas backup", text: "Save the project or a tour as a file, and open one again." },
  { path: "Project → Open from a photo or QR code…", keywords: "photo qr scan image", text: "Opens a map from a Smart Image or a photo of its QR code." },
  { path: "Map → Layout & display…", keywords: "settings layout display appearance dark mode light theme navigation top side panel insight table position dock selection highlight outline fill polygon colour color crosshair click marker default basemap engine news what's new hide turn off", text: "Display settings, in four tabs. General: appearance (system, light, dark), language, and news in the side panel. Map: map engine, default basemap, and a dark basemap in dark mode. Panels: Map Insight, attribute table and coordinates positions, and how far to pan before Map Insight closes; Classic mode also has navigation (side panel or top bar). Map clicks: crosshair on click, highlight of the selected feature, Selection style (Filled polygon with outline, or Outline only) and the highlight color.", setting: true },
  { path: "Tools → Add a Server", keywords: "arcgis sign in login account portal enterprise token standalone gismap si beta", text: "Choose a Portal or standalone server configuration to use secured layers, or find the GISMap SI beta signup." },
  { path: "Tools → Connect to AI", keywords: "ai model ollama openai anthropic key provider assistant settings", text: "Choose the AI model the Map, Analysis and Charts assistants use: Ollama on this computer, or a provider with your own key." },
  { path: "Tools → Run JavaScript tool…", keywords: "custom tool javascript plugin script", text: "Loads your own JavaScript tool into the app." },
  { path: "Project → About", keywords: "about version build home gismap online", text: "Shows this installation's version and the GISMap Online home version." },
  // Data menu
  { path: "Data → Add local spatial file", keywords: "file upload kml kmz shapefile shp geopackage gpkg gpx gps flatgeobuf fgb topojson gml dxf cad geojson local", text: "Adds a file from this computer." },
  { path: "Data → Add local spatial file or spreadsheet", keywords: "csv tsv excel xlsx ods spreadsheet latitude longitude x y", text: "Adds a spreadsheet as points. Coordinate columns are recognized by name, or you choose them." },
  { path: "Data → Add data from a link…", keywords: "url link paste address detect automatic arcgis featureserver mapserver wms wfs ogc api stac satellite imagery scenes footprints cloud cover geojson geoparquet parquet pmtiles vector tiles tilejson google sheet csv service feed", text: "Paste a link to a service, feed or file. GISMap works out whether it is ArcGIS, WMS, WFS, OGC API, STAC, GeoJSON, GeoParquet, vector tiles, PMTiles, a CSV or a Google Sheet, explains why, and uses the matching loader. Open as overrides the guess. A STAC API link opens a search by area, date and cloud cover that adds scene footprints, not the images." },
  { path: "Data → Add Google Sheet", keywords: "google sheets spreadsheet public", text: "Reads a sheet that anyone with the link can view, once, as a local layer." },
  { path: "Data → Add Geo URL", keywords: "geojson url feed", text: "Adds supported GeoJSON or GeoParquet from a web address." },
  { path: "Data → Add ArcGIS REST service", keywords: "arcgis rest featureserver mapserver imageserver service url layer add", text: "Adds an ArcGIS FeatureServer, MapServer or ImageServer layer by URL." },
  { path: "Data → Add WMS service · Add WFS service", keywords: "wms wfs ogc", text: "Adds an OGC WMS or WFS service." },
  { path: "Data → Popular data services", keywords: "popular datasets examples catalog public data", text: "Curated public datasets to add in one click." },
  // Map menu
  { path: "Map → Map engine", keywords: "engine arcgis maplibre 3d globe switch", text: "Switches between the ArcGIS engine (3D globe) and MapLibre. The page reloads with the same view." },
  { path: "Map → Basemap", keywords: "basemap background map satellite imagery streets topo dark", text: "Chooses the background map. Each engine has its own basemaps; on MapLibre, Skin follows the app's skin colours." },
  { path: "Map → Terrain surface", keywords: "terrain elevation ground 3d", text: "Chooses the 3D ground surface (ArcGIS engine)." },
  { path: "Map → 3D buildings", keywords: "buildings 3d extruded heights city skyline", text: "Shows or hides extruded 3D buildings on MapLibre basemaps (on by default; tilt the map and zoom to a city to see them). They take the skin's colours on the Match Interface Skin basemap." },
  { path: "Map → Add Bookmarks panel · Add Draw panel", keywords: "bookmarks saved views draw sketch graphics", text: "Adds the Bookmarks or Draw panel to the side panel." },
  // Modes menu
  { path: "Modes → Interface Skin…", keywords: "interface appearance presentation skin theme look style colours colors interface " + INTERFACE_SKINS.map(({ id, label }) => `${id} ${label}`).join(" ").toLowerCase(), text: `Interface skins change the app's look (on MapLibre the Match Interface Skin basemap follows it): ${INTERFACE_SKINS.map(({ label, description }) => `${label} (${description})`).join(", ")}.` },
  { path: "Modes → Briefing mode · Tours mode · Field collection · Field tasks · Standard map", keywords: "briefing tour tours guided chapter chapters stops atlas field task offline observation data collection mode workflow", text: "Switches the app between its modes. To make a tour in Tours mode, choose Add chapter at each stop, then Save chapter, then Present; its ⋯ menu has Tour settings and Share & export. The Tour panel lists every step. Field collection opens the installable, offline-first observation collector; it can work without a map or network connection." },
  // Tools menu
  { path: "Tools → Map assistant", keywords: "assistant chat ai", text: "Opens this assistant." },
  { path: "Tools → Analysis assistant", keywords: "analysis analyse analyze statistics sql duckdb query spatial turf buffer hexbin cluster count join question numbers assistant ai", text: "An AI assistant for analysing data: it answers questions in plain words by running the Spatial Analysis tools (Turf) and SQL (DuckDB) in the browser, and can add results to the map. It uses the model from Tools → Connect to AI." },
  { path: "Tools → Charts assistant", keywords: "chart charts graph plot bar line histogram donut pie scatter dashboard natural language assistant ai", text: "An AI assistant for charts: describe a chart in plain words and it builds a chart panel linked to the map, and changes it on request. It uses the model from Tools → Connect to AI." },
  { path: "Tools → Search STAC catalogs…", keywords: "stac satellite imagery images scenes footprints sentinel landsat naip planetary computer copernicus earth search nasa veda cloud cover date catalog", text: "Searches public STAC catalogs of satellite and aerial scenes by collection, area, dates and cloud cover, and adds the footprints of the scenes found. It offers Earth Search, Microsoft Planetary Computer, Copernicus Data Space and NASA VEDA, or another server's address. The images themselves are not drawn." },
  { path: "Tools → Legend · Measurement · Elevation profile · Compass", keywords: "legend measure distance area elevation profile compass gallery widget", text: "Map tools; availability depends on the map engine." },
  // Panels
  { path: "Side panel → Places", keywords: "search address place find geocode go to coordinates", text: "Search for an address, place or longitude, latitude. On MapLibre, press Enter to search." },
  { path: "Side panel → Intelligence (Map Insight)", keywords: "click identify feature info popup insight attributes location intelligence map report pdf table tables", text: "Click the map to see the features there and the address. The selected feature is highlighted, as set in Map → Layout & display…. Download location report saves a PDF about the place; Write report with AI has the connected model write its findings. The Map and Analysis assistants can make this PDF too. For findings about a whole layer or many places, they make a map report with tables instead: ask for a PDF report." },
  { path: "Side panel → Layers", keywords: "layers style symbology filter opacity table remove order", text: "Each layer's menu changes its style, filter and opacity, opens its attribute table, or removes it." },
]);

const words = (text) => String(text || "").toLowerCase().split(/[^a-z0-9#]+/).filter((word) => word.length > 2);

/** The guide entries that best match a question, best first. */
export function searchGuide(query, { limit = 4 } = {}) {
  const wanted = words(query);
  return APP_GUIDE.map((entry) => {
    const text = words(`${entry.path} ${entry.keywords} ${entry.text}`);
    return { entry, score: wanted.filter((word) => text.some((candidate) => candidate.startsWith(word) || word.startsWith(candidate))).length };
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, limit).map(({ entry }) => ({ where: entry.path, what: entry.text }));
}

/** One line per menu, for the assistant's instructions. */
export function guideOutline() {
  const menus = new Map();
  for (const { path } of APP_GUIDE) {
    const [menu, items] = path.split(" → ");
    menus.set(menu, [...(menus.get(menu) || []), items]);
  }
  return [...menus].map(([menu, items]) => `- ${menu}: ${items.join("; ")}`);
}

/** A display setting checked against DISPLAY_SETTINGS: { key, value } or an Error with a hint. */
export function validateDisplaySetting(setting, value) {
  const definition = DISPLAY_SETTINGS[setting];
  if (!definition) return Object.assign(new Error(`Unknown setting "${setting}".`), { hint: `Use one of: ${Object.keys(DISPLAY_SETTINGS).join(", ")}.` });
  if (setting === "highlightColor") {
    return /^#[0-9a-f]{6}$/i.test(String(value)) ? { key: setting, value: String(value).toLowerCase() } : Object.assign(new Error("The colour must be #rrggbb."), { hint: "Such as #00b8d9." });
  }
  const coerced = typeof definition.values[0] === "boolean" && typeof value === "string" ? value === "true" : value;
  return definition.values.includes(coerced) ? { key: setting, value: coerced } : Object.assign(new Error(`"${value}" is not a value of ${setting}.`), { hint: `Use one of: ${definition.values.join(", ")}.` });
}
