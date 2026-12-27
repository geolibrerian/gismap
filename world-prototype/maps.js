// The pictures laid over the ground, and who made them.
const ESRI = "https://services.arcgisonline.com/ArcGIS/rest/services", USGS = "https://basemap.nationalmap.gov/arcgis/rest/services";
const arcgis = (service, tail = "") => (z, x, y) => `${service}/MapServer/tile/${z}/${y}/${x}${tail}`;

/** `photo` pictures can also color LiDAR points and roofs. `named` ones carry their own place names. */
export const BASES = Object.freeze({
  satellite: { label: "Satellite and aerial", photo: true, deepest: 19, url: arcgis(`${ESRI}/World_Imagery`, "?blankTile=false"), credit: "Imagery: Esri, Maxar, Earthstar Geographics and the GIS user community" },
  usgs: { label: "USGS aerial (United States)", photo: true, deepest: 16, url: arcgis(`${USGS}/USGSImageryOnly`), credit: "Imagery: USGS The National Map" },
  topo: { label: "USGS topographic (United States)", named: true, deepest: 16, url: arcgis(`${USGS}/USGSTopo`), paper: "#dfe6e4", credit: "Map: USGS The National Map" },
  streets: { label: "Streets", named: true, deepest: 19, url: arcgis(`${ESRI}/World_Street_Map`), paper: "#bcd3dd", credit: "Map: Esri, HERE, Garmin, OpenStreetMap contributors and the GIS user community" },
  plain: { label: "Plain ground", url: null, deepest: 0, paper: "#d8d2c4", credit: "" },
});
export const CREDITS = Object.freeze({ ground: "Terrain: © Mapterhorn", places: "© OpenStreetMap contributors, OpenFreeMap" });
