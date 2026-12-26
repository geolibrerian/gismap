# Memory and load management: validation

What was checked for the memory manager and the **Memory & performance** panel, 26 December 2026, on an Apple silicon Mac. Results marked † come from an earlier base of this work and were not repeated after it moved to the current `main`; the rest were checked again there.

**Not tested on a phone.** Every phone result below is the app's browser at 375 × 812 with touch and a phone user agent, on a Mac with a Mac's memory. It shows that the phone limits apply, the panel fits and recovery works. It does not show that crashes on real phones have stopped, and the budgets are proposed starting points, not measured device limits.

## How it decides

| | Lightest | Phone | Tablet, or 4 GB computer | Other computers |
| --- | --- | --- | --- | --- |
| Total budget | 192 MB | 320 MB | 900 MB | 3 GB |
| Features per layer | 5,000 | 15,000 | 30,000 | 50,000 |
| Feature data, all layers | 48 MB | 96 MB | 320 MB | 1.5 GB |
| First outline detail | about 400 m | about 200 m | about 100 m | about 50 m |
| Drawing resolution, at most | 1.5× | 2× | 2× | the screen's |
| Local file | 15 MB | 30 MB | 80 MB | 100 MB |

Any device drops one column to the left after it loses its graphics memory or the page is closed unexpectedly, until the tab is closed or a person chooses a setting. The figures are in [memory-profile.js](../js/data/memory-profile.js).

Sizes are estimates. iPhones report no memory figures to a page, so the manager adds up what the app itself holds and watches for two signs of trouble: a lost graphics context, and a page that ended while on screen.

## What was seen

| Check | Result |
| --- | --- |
| Estimate against measured heap, 2,000 US counties † | 73.8 MB estimated, 54 to 70 MB measured at 50 m detail; 29.9 MB estimated, 21 to 28 MB measured at 200 m |
| US counties on the phone profile | All 3,144 shown, about 142 MB with drawing copies |
| California fire perimeters on the phone profile | First 15,000 of 23,334, with a message; about 199 MB of 320 MB in all |
| Hide a layer, then Free up memory | 142 MB to 40 MB; showing it again redraws it without a download |
| New layer made from the partly loaded fires, `YEAR_ = 2020` | All 504 fires, the service's own count: it reads the service, not the part on screen |
| Forced graphics loss, MapLibre, phone profile | Layers redrawn; lighter settings used; the project file did not change |
| Forced graphics loss, MapLibre, desktop | The same 1,887 county shapes drawn before and after, opacity kept |
| Forced graphics loss with a 3D model | Model redrawn |
| Forced graphics loss with 3D columns (deck.gl), 3,144 counties | Columns redrawn, also after a second loss. At first they were not: deck.gl keeps its state on the drawing context and took up the dead one |
| Hide a layer with 3D columns, then Free up memory | Columns gone while hidden, drawn again when shown |
| Layer opacity and zoom changed during a graphics loss | Kept |
| Tapping the map during a graphics loss, with terrain | Ignored until it is redrawn. Before that was added, MapLibre logged an error for each tap; the map still recovered |
| Graphics not returned | After about 8 seconds, a notice offers Download project and Reload. The project downloaded then was complete and matched the one before the loss, apart from its time |
| Graphics returned after that notice | Layers redrawn, opacity kept, notice gone |
| Terrain | Returns after a loss on settings that keep it; the lightest settings leave it out. The project file is the same either way |
| Saved project on the lightest and full settings | Identical, apart from its time. No device limit is written. The same with a partly loaded layer † |
| Page marked as ended while on screen | Opens with lighter settings and says why. The mark was set by hand; no real crash was caused |
| Print preview at 1.5× | Raised to 2× for the picture, then back to 1.5× |
| DuckDB with the phone limit | Reports the limit it was given and answers a query |
| ArcGIS engine | Its own memory figures appear by layer; quality follows the chosen setting |

`tests/memory.test.mjs` covers the budgets, request limit, download limits, manager, crash mark, partial layers, refresh, resting hidden layers, 3D columns and graphics recovery, with stand-ins for MapLibre and deck.gl.

## Still open

- The query engine is counted as 64 MB plus imported files, not its real use, though it has its own limit (192 MB on a phone). A running analysis is limited but not shown in the panel.
- Real iPhone and Android checks: several large layers, switching apps, long sessions. Adjust the budgets from those.
- Recovery of the ArcGIS engine after a graphics loss was not forced in a browser.
- On the phone profile, charts, flow maps and AI feature queries refuse a layer that is only partly loaded, with a message. A filter that brings the layer under the limit makes them work.
