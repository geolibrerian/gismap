> **Status:** 2026-12-26. Built: streamed point clouds, photographic captures in the map (track 1, drawn by Spark), and the World prototype (`world-prototype/`). Since 2026-12-27 World is published and opens from **Map → Map engine → World prototype** in a new tab. It is still a prototype: it is kept out of search and the sitemap, and is not advertised in `skills/`, `llms*.txt` or `api/`.

# GISMap World: a digital twin with splats and SDF

Two tracks, decided on 2026-12-26:

1. **Captures in GISMap Online, drawn by Spark. Built.** Photographic captures (Gaussian splats) sit beside map layers and point clouds, in real coordinates.
2. **World, a separate prototype, opened from the Map engine menu.** The world itself is a signed distance field ("how far is the nearest surface?") built from a survey, and splats are only how it is drawn. The idea comes from [mote](https://github.com/3merillon/mote) (MIT). Nothing that was not surveyed is made up.

They stay apart because they need different things from the browser. World needs WebGPU and its own canvas. The map draws with WebGL, and map layers can hide or show through a capture only when both share one canvas. A map link joins them: both open the same place, direction and tilt.

## Questions still open

1. **What is the first real place, and who supplies its data?** A site with a point cloud and a capture that share control points would test alignment. The files used here cannot.
2. **Is phone support required for captures?** They follow the same limits as point clouds, but no phone has been tried.

# Track 2: the World prototype

Choose **World prototype** in the Map engine menu. It is listed with the engines but is not one: it cannot draw inside the map or be saved as the engine to use (`js/engine-picker.js`). A map without a streamed point cloud opens the example, and World says so.

To open it directly, run any static server at the repository root and open `/world-prototype/`, or add a map link's `#map=` part to that address. It uses the link's first COPC or EPT layer, at the link's place. Without a link it opens a stretch of the Willamette River bank. `?size=` sets the width of the site in meters, 100 to 500.

## How it works

1. `site.js` reads the survey's points for the site and splits ground from the rest. One ground point in ten is kept out for checking.
2. `field.js` builds the distance field from the ground points, in small blocks near the surface only. A cell is never finer than the survey's point spacing.
3. Where no ground was measured nearby, coarser blocks fill the gap. That ground counts as **estimated**: it is hatched in every coloring, and the reading under the pointer says so. Where even the coarsest block has nothing, there is a hole.
4. `renderer.js` draws one splat per cell with WebGPU: depth, then blending by weight, then light. There is no sorting. Trees and buildings are drawn as the survey's own points, not as surfaces.

## Results

Public Autzen LiDAR (Oregon), 300 m sites, Apple M5, built-in Chrome 156. "95% within" compares the surface with the ground points kept out of it. The target was 25 cm.

| | River bank | Stadium |
|---|---|---|
| Survey points | 787,784 | 643,489 |
| Point spacing / cell | 45 cm / 50 cm | 52 cm / 75 cm |
| Measured ground, 95% within | **14 cm** | **8 cm** |
| Steeper than 1 in 5, 95% within | 19 cm | 14 cm |
| Best flat plane, 95% within | 4.7 m | 7.5 m |
| Ground that is estimated, by area | 14% | 22% |

Those figures describe places that have ground points nearby. To test **estimated** ground, whole squares of ground points were removed from the river site and predicted:

| Gap | Half within | 95% within |
|---|---|---|
| 4 m | 4 cm | 27 cm |
| 8 m | 6 cm | 48 cm |
| 16 m | 8 cm | 68 cm |
| 32 m | 14 cm | 1.3 m, and about a fifth of it left as a hole |

So measured ground passes and estimated ground does not. The hatching has to stay.

**Speed.** Accuracy is settled; smoothness is not. Drawing the river site takes the graphics card about 5 ms a frame while circling and about 3 ms while walking, at 2048 × 1536, with 677,298 splats and points and about 79 MB of graphics memory. Those times were taken with the browser pane hidden, so they do not show whether motion looks smooth. To check, open the page and run `await world.bench()` in the browser console, once while circling and once on foot: `betweenFramesMs` should stay near 17 on a 60 Hz screen. Other computers and phones have not been tried. Building the field took between 0.7 and 3.4 seconds after the download.

## Limits

- One small site at a time. There are no levels of detail between a site and a region.
- The field is a surface of the ground only. Buildings, trees and bridges are points.
- It needs points classified as ground, from COPC or EPT with a web address. Local files do not work yet.
- Only the first point cloud of a map is used. Going back to the map keeps its other layers.
- Errors are against the same survey, not against independent control points. They say how faithful the surface is to the survey, not how right the survey is.
- Colors come from the survey, including its shadows.

## Picking it up again

The prototype opens from a map link, so it needs nothing from the map to go on. First run `await world.bench()` with the page in view, because smoothness was never measured. Then:

1. Try a second survey from another source, with checkpoints measured on the ground.
2. Build surfaces for buildings, which need walls and sharp edges.
3. Move the field building to the graphics card, then stream neighboring sites.

**Not mote's code.** The prototype shares the idea only. mote itself needs a newer browser than the one tested here and builds its Earth from a coarse height map with invented detail. If any of its code is ever used, keep its MIT notice.

# Track 1: captures in the map

A `splat` layer draws a photographic capture (Gaussian splats) on MapLibre's flat map, with terrain, buildings, point clouds and models hiding what is behind them. Files: SPZ, SOG, PLY (plain or compressed), `.splat` and `.ksplat`.

## How it works

1. **A true camera** (`js/engines/three/view-camera.js`). MapLibre gives one matrix. Spark needs the lens and the position apart, to size and sort splats. `splitView` separates them. Only layers that ask for it (`trueCamera`) use it, so points, models and effects draw exactly as before.
2. **One stage** (`js/engines/three/splats.js`). All captures share one Spark renderer, so they are sorted together and share one budget: the device's point limit. Larger captures get levels of detail when they load. Positions are counted from the capture nearest the middle of the map, so splats hold still at street level.
3. **Keeping out of the map's way.** Spark also works between map frames, on the graphics context the map uses. A guard around the renderer resets three.js before that work and tells MapLibre to reset after it. Spark's faster vertex order is switched back, because it would apply to every shader.
4. **Placement** (`js/scene3d.js`, `js/splat-controls.js`). `anchor`, `heading`, `pitch`, `roll`, `scale`, `upAxis`, `heightReference` and `zOffset` travel in links, map JSON and projects. A file added without them starts in the middle of the map; **Style** places, turns and sizes it, and can set its lowest part on the ground.
5. **A `.ply` can be a mesh or a capture.** Its header decides: captures name `f_dc_0`, or `packed_position` when compressed.

Spark 2.5.0 (MIT) loads from the CDN, about 2.9 MB, only when the first capture is added. This site does not ship a copy. Its built file also holds fflate (MIT) and its own compiled Rust code, whose dependencies' licenses have not been checked; check them before hosting a copy.

## Results

Apple M5, built-in Chrome 156, with files made for the test (13,525 and 2.25 million splats) and one of Spark's own samples.

| Check | Result |
|---|---|
| Known points of a capture against the map's own projection | within 0.22 pixels at zoom 17.5 to 19, tilt 0 to 75 |
| Map after 60 camera jumps with 2.25 million splats, capture then hidden, against never adding it | 0.014% of pixels differ |
| Graphics errors during those jumps | 0 |
| Opening 2.25 million splats (126 MB, local server) | 1.2 to 1.8 s |
| Added and removed three times | map unchanged |
| Graphics memory after adding and removing five times | nothing left behind after the first |
| Terrain, 3D buildings, a point cloud and a model in front of a capture | hidden as they should be |
| Basemap change, window resize, hide, opacity | worked |
| Reopened from a link and from a project package; Smart Image export | the capture is there, in place |
| Time until the still map goes idle, with a capture and without | 3.7 s and 3.4 s, so it does not keep the map drawing |

### Lining up with matching spots

**Style → Line up with matching spots** asks for the same spot twice: first in the capture, then on the map. With three pairs or more it finds the place, turn and size that fit best (least squares, never a mirror image), and the tilt too when asked. The math is in `js/capture-align.js`.

- **In the capture**, the pick is where half of what can be seen along the ray has been reached, so faint floaters in front do not count.
- **On the map**, a drawn point-cloud point near the click wins, and otherwise the terrain. 3D buildings fade out while picking, because a click on one would take the ground behind it. 3D models are not hidden and cannot be picked: a click on one takes the ground behind it.
- **The error shown** is measured from the placement as it is saved: each pair, and all of them together (root mean square). With four pairs or more, each is also left out in turn to see how far off it lands. Three pairs leave little to test, and the panel says so.
- **The pairs are saved** with the layer (`scene3d.matching`) in projects, share links and map JSON. The error is not: it is measured from the pairs and the placement each time, so it is still right after someone moves the capture. The legend and the layer list show it to anyone who opens the map, or say that the placement was not checked. Heights counted from the map's ground need its terrain in full detail, so for those the error waits until the map has been zoomed in on the capture.
- Heights are kept from sea level when terrain is on, so the capture does not move as terrain sharpens. On a flat map they count from the flat ground.

Checked with a made-up court of 8 posts and a point cloud of the same court, so the right answer was known. Click positions came from MapLibre's own projection, not from the app's:

| Check | Result |
|---|---|
| Heights from 0 to 160 m, drawn by three.js against MapLibre's projection | within 0.001 pixels (0.24 at 79 m before the fix below); also on a summit at 4,392 m |
| Picks in the capture | within 5 mm |
| Picks on splats tilted every way (a ball of 60,000 flat ones, 17 m in radius) | within 25 mm of its surface |
| Picks on terrain | within 1 mm of the drawn ground |
| 8 exact pairs on a cloud with points 0.35 m apart | shown error 0.14 m, true error 0.04 m |
| 5 pairs clicked by eye at zoom 18.6 | shown 0.23 m, left-out test 0.36 m, true 0.27 m; turn within 0.01°, size within 0.1% |
| One pick among 2.5 million splats | about 90 ms, or 4 ms with levels of detail |

In the by-eye run nearly all of the true error was height: the test floor was made of round blobs 0.2 m wide, and picks land on their fuzzy top. **A thick, soft surface reads high by about its own thickness, and pairs that all share that shift do not show it.** The table's other rows used a flat floor.

The checks turned up a fault in every 3D layer. MapLibre sizes heights on an Earth of 6,371,008.8 m radius, while Web Mercator distances use 6,378,137 m, so point clouds, models, below-ground layers and captures drew 0.11% lower than the terrain: 9 cm at 79 m above the sea, 1.7 m at 1,500 m. `HEIGHT_RATIO` in `three-host.js` corrects it. The matching error could not have shown it, because every pair in one view shares the shift.

**Not measured:** lining up a real capture of a real place, how smooth motion looks (the browser pane was hidden), phones, and other computers.

The checks also turned up an older camera fault. After an animated move, MapLibre kept a guessed ground height for the next instant jump, such as opening a project, so tilted views on high ground came up blank or looked past the layer. `#move` in the MapLibre engine now releases it.

## Limits

- MapLibre's flat map only. The globe and the ArcGIS engine do not draw captures.
- The whole file is downloaded. Spark's streaming format (RAD) and captures in glTF or 3D Tiles are not supported.
- Clicking a capture does nothing outside of picking spots, and measuring does not touch it.
- In map JSON, a `.ply` capture needs `"type": "splat"`. Without it the placement is read as a mesh's, which counts up the other way.
- A flat capture set on sloping ground is partly buried; raise it.
- Most captures carry no coordinates and no true scale, so they start as a guess until they are lined up.
- A capture keeps up to 40 pairs, which fit in a share link. A map with several can be too long for a QR code.
- Spots picked on a point cloud with terrain off cannot be measured with terrain on, and the map says so.
- The error is only as honest as the spots: map JSON written by hand could hold made-up ones.
- A capture lined up on a point cloud that is set on the ground stays where the cloud stood then. If the cloud moves later, line it up again.

## Clearance, a second use of distance fields

A field can also answer "how close is this tree to that conductor?" or draw a smooth 5 m buffer around a pipe. The utility data the app already targets needs it. First step: build a field in a worker from the points of chosen classes inside a small box, and color other points by distance. Report the grid spacing with every distance, because it limits the accuracy. Points give *unsigned* distance; inside and outside need a closed mesh.

## What comes next

1. **Coordinates from the file**, or from a small file beside it, when there are any.
2. **Clearance coloring** from a distance field.
3. **Streaming** for captures too large to download whole.

## Risks

- **Sorting.** Splats are see-through. Points and models hide them correctly, but two see-through layers can still draw in the wrong order.
- **Trust.** A capture looks exact when it is not. The Style panel shows the error of a lined-up capture and says it is not a survey; measuring should snap to points or meshes, never to splats.
- **Privacy and rights.** Captures can show faces, license plates and private land, and each file has its own license. Links should name the source and its license.

## Renderers looked at

- three.js 0.188 `GaussianSplat` needs `WebGPURenderer`, so it would need its own canvas and nothing in the map could hide it.
- `maplibre-gl-splat` 0.3.0 (MIT) joins MapLibre and an older Spark (0.1). Only its package data was read.
