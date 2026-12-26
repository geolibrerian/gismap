// The Oakland Christmas trees example: every tree in Oakland's public tree
// inventory (August 2023) drawn as a Christmas tree with blinking lights. The
// layer holds 70,420 records and the map engines load up to 50,000 per layer, in
// species order, so one layer would lose whole species. Two layers, split by
// trunk diameter (DBH, inches), show them all and draw the big trees bigger.
// The inventory's 2,123 stumps are left out.
export const OAKLAND_TREES_SOURCE = 'https://services.arcgis.com/9tC74aDHuml0x5Yz/arcgis/rest/services/Oakland_Public_Tree_Inventory_/FeatureServer/0';
const trees = (title, size, where) => ({ url: OAKLAND_TREES_SOURCE, type: 'feature', title, where: `Species___common <> 'Stump' AND ${where}`, renderer: { type: 'simple', marker: 'christmastree', size } });
export const OAKLAND_CHRISTMAS = {
  version: 1, title: "Oakland's trees, dressed for Christmas", basemap: 'open-dark',
  camera: { center: [-122.2585, 37.8083], zoom: 16.3, tilt: 50, heading: 20 }, legend: true,
  layers: [
    trees('Big trees (trunk 12 inches or more)', 13, 'DBH >= 12'),
    trees('Little trees (trunk under 12 inches)', 8, 'DBH < 12'),
  ],
};
export const OAKLAND_CHRISTMAS_LINK = `https://gismap.online/#map=json:${encodeURIComponent(JSON.stringify(OAKLAND_CHRISTMAS))}`;
