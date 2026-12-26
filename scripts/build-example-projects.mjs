// Writes js/example-projects.js, the example projects in the Starter Catalog,
// from the published examples. Run it after changing one of them or this list:
//   node scripts/build-example-projects.mjs
import {readFile,writeFile} from 'node:fs/promises';
const {SHOWCASE_MAPS}=await import('./showcase-examples.mjs');
const {FIRE_STRATA}=await import('./fire-refinement.mjs');
const {GEOLOGY_STRATA}=await import('./geology-strata.mjs');
const {WILDFIRE_CHART_SPEC}=await import('./ai-examples.mjs');
const {createMapSpecLink}=await import('../js/map-spec.js');
const strip=u=>u.replace('https://gismap.online/','').trim();
const spec=async s=>strip((await createMapSpecLink(s)).url);
const show=(t,i=0)=>SHOWCASE_MAPS.find(m=>m.title===t).links[i][0].slice(1);
const file=async p=>strip(await readFile(new URL(`../${p}`,import.meta.url),'utf8'));
const L=[
['historical-quakes-briefing','Briefing','Historical Quakes','Finished slides with moving map views and a seismic pulse, built on a stable earthquake archive.','?briefingExample=historical-quakes'],
['oakland-christmas-trees','Seasonal','Oakland’s trees, dressed for Christmas','Every standing tree in Oakland’s public inventory as a Christmas tree with blinking lights, opening over Lake Merritt.',show("Oakland's trees, dressed for Christmas")],
['ballparks-by-state','Briefing','Major League ballparks by state','Slides for eight states over population density, with each ballpark colored by league.',await file('examples/ai/mlb-ballparks-by-state/link.txt')],
['classic-ballparks-tour','Guided tour','Eight classic ballparks','A tour that flies from Fenway Park to seven more ballparks, with a caption at each stop.',(await file('examples/tours/classic-ballparks/link.txt')).replace('?tourOnly=1','')],
['wildfires-by-state-charts','Map with charts','U.S. wildfire incidents by state','Current incidents colored by state, with linked charts of incidents and acres burned.',await spec(WILDFIRE_CHART_SPEC)],
['california-animated-fires-1960s','Animated map','California animated fires, 1960s','CAL FIRE’s mapped perimeters from the 1960s with a decorative flame effect over 3D terrain.',show('California animated fires, 1960s')],
['california-fires-by-decade','3D map','California fires by decade','Every fire of 1,000 acres or more since 1950, stacked in 3D by decade.',await spec(FIRE_STRATA)],
['arizona-rock-by-age','3D map','Arizona rock by age','The state geologic map stacked by age, from Proterozoic up to Holocene.',await spec(GEOLOGY_STRATA)],
['ventura-population-hexagons','Spatial analysis','Ventura County population in hexagons','Census blocks turned into dots, summed into hexagons and raised in 3D as the map opens.',show('Ventura County population in hexagons',1)],
];
const out=`// Finished example projects in the Starter Catalog. Each opens through its own
// launch address, exactly as the same example does from the Examples page, so it
// starts as a new unsaved project and never writes into one the user has saved.
// \`link\` is relative to the app's folder (js/app-root.js). The #map= and #tour=
// payloads are packed from their sources by scripts/build-example-projects.mjs;
// tests/example-projects.test.mjs checks that they still match.
export const EXAMPLE_PROJECTS = Object.freeze([
${L.map(([id,kind,title,description,link])=>`  {
    id: ${JSON.stringify(id)}, kind: ${JSON.stringify(kind)}, title: ${JSON.stringify(title)},
    description: ${JSON.stringify(description)},
    link: ${JSON.stringify(link)},
  },`).join('\n')}
]);
`;
await writeFile(new URL('../js/example-projects.js',import.meta.url),out);
for(const l of L)console.log(l[0],l[4].length);
