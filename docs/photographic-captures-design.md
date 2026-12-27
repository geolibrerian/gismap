> **Status:** 2026-12-26. Built. Drawn by [Spark](https://github.com/sparkjsdev/spark) (MIT).

# Photographic captures in the map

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

## Questions still open

1. **What is the first real place, and who supplies its data?** A site with a point cloud and a capture that share control points would test alignment. The files used here cannot.
2. **Is phone support required for captures?** They follow the same limits as point clouds, but no phone has been tried.
