// Basemap and ground names in the interface language. The lists themselves, in
// basemap-catalog.js and each engine, stay in English: projects, links and the API use them.
import { t } from "./i18n/index.js?v=0.130.0-assistant-reports";

const NAMES = [
  ['shell:option.terrain', '3D terrain'],
  ['shell:option.terrainLand', '3D terrain — land elevation only'],
  ['shell:option.flat', 'Flat ground'],
  ['shell:option.world', 'World elevation'],
  ['shell:option.bathymetry', 'Elevation + bathymetry'],
  ['shell:option.group3d', '3D basemaps'],
  ['shell:option.group2d', '2D basemaps'],
  ['shell:option.groupImagery', 'Imagery'],
  ['shell:option.topo3d', '3D Topographic'],
  ['shell:option.navigation3d', '3D Navigation'],
  ['shell:option.navigationDark3d', '3D Navigation (dark)'],
  ['shell:option.osm3d', '3D OpenStreetMap'],
  ['shell:option.gray3d', '3D Light gray'],
  ['shell:option.darkGray3d', '3D Dark gray'],
  ['shell:option.streets3d', '3D Streets'],
  ['shell:option.streetsDark3d', '3D Streets (dark)'],
  ['shell:option.topo', 'Topographic'],
  ['shell:option.streets', 'Streets'],
  ['shell:option.navigation', 'Navigation'],
  ['shell:option.gray', 'Light gray'],
  ['shell:option.darkGray', 'Dark gray'],
  ['shell:option.satellite', 'Satellite'],
  ['shell:option.hybrid', 'Satellite + labels'],
  ['shell:option.usgs', 'USGS Aerial Imagery'],
  ['shell:option.liberty', 'Liberty (detailed)'],
  ['shell:option.bright', 'Bright (streets)'],
  ['shell:option.positron', 'Positron (light)'],
  ['shell:option.dark', 'Dark'],
];
const KEYS = new Map(NAMES.map(([key, english]) => [english, key]));

/** The name to show for an option or a group of them; one that is not listed, such as a product name, stays as it is. */
export const optionName = (label) => (KEYS.has(label) ? t(KEYS.get(label), { defaultValue: label }) : label);
