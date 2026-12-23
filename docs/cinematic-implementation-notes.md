# Cinematic Mode implementation notes

## Architecture checkpoint — 2026-10-23

- Presentation modes are normalized in `js/project.js` and rendered by `UIController` in `js/ui.js`; the current mode list is template-based rather than a standalone registry.
- `js/animation-clock.js` already owns an engine-neutral requestAnimationFrame clock. Cinematic wraps it rather than allowing a renderer-specific clock.
- Both current renderers expose the same transient `setFeatureFilter()`/`getFeatureFilter()` contract through `MapController`. MapLibre filters loaded vector features; ArcGIS sets `LayerView.filter`. This is the Phase 1 rendering seam.
- Existing time code is briefing-specific (`js/briefing-timeline*.js`) and produces slides. It is not reused for cinematic playback because Cinematic needs timestamped observation steps, not generated intervals.
- Projects persist `presentation` via `ProjectManager`; the initial cinematic spec is deliberately separate and versioned under `presentation.cinematic` in the next UI integration step. It references existing layer IDs and does not duplicate layer bytes.

## Chosen first slice

`js/cinematic/temporal-adapter.js` validates explicit time-field selection and creates a bounded normalized observation model from queried features. It declines numeric-year inference and rows without valid time or stable identity. `timeline-controller.js` maps a shared clock over the observed range. `mode.js` applies only transient object-ID filters, restoring the prior filter on destroy. Polygon snapshots step between observed states; no geometry interpolation is performed.

Playback advances uniformly between observation indexes instead of mapping animation velocity directly to calendar time. This prevents clusters of closely timestamped records from flashing by after a long quiet interval. The initial UI uses a 120-second base duration at the saved **Slow** rate (0.25×); authors can change speed during playback. The time label reserves two lines and uses tabular numerals, so a wrapped date cannot move the controls.

The **Cumulative** display mode explicitly retains all observed records from the first timestamp through the active timestamp. It remains a display choice—not an assertion that individual phenomena persisted or that any geometry was interpolated—and its label states that distinction.

## Optional Three.js visual effects

MapLibre can opt into a decorative effect per cinematic layer (`animation.effect.type`): `glow`, `fire` (flame curtain, burning edge and embers), `pulse` (seismic rings sized by a magnitude field), `wind` (streaks blowing along a direction field, faster with a speed field), `water` (moving caustics inside polygons) and `flow` (comets travelling along lines). `auto` picks one from the layer title, geometry and fields; v0.1 specs with `outline.glow: true` load as `glow`. The catalogue and geometry live in `js/cinematic/cinematic-effects.js`; the shaders in `js/cinematic/effects-three.js`.

Effects never change observed geometry: every vertex sits on an exact source coordinate, and widths, heights and motion are applied on the GPU in screen pixels (so a glow is the same width at any zoom). Features first observed at the current tick are flagged `fresh` and flare as they appear; older ones in a build-up settle. Motion reads one continuous clock, so stepping observations never restarts an animation, and `prefers-reduced-motion` freezes it.

On terrain, heights are sampled per vertex rather than once per effect (the v0.1 glow used the first vertex's height for the whole outline, which floated or sank the rest and drew the offset "halo"). A terrain lookup costs about 20 µs, so at most ~5,000 are taken per geometry and heights between samples are interpolated along the path; they refresh while terrain tiles load and after zoom-level changes. Budgets: 2,500 paths / 150,000 vertices / 8,000 points per snapshot. Items are disposed whenever a snapshot is replaced or Cinematic Mode exits. ArcGIS keeps the same feature-filter playback without an effect.

On polygons, `border: false` drops the outline and `interior: true` draws the inside (`areaInterior()`), colored by `interiorColor`. Unset, only `water` fills the inside, in the effect's own `color`, as before. Every interior is a ground mesh; flames stand on it for `fire`, the effect's own symbol for weather, wind, pulse and air quality (`AREA_SYMBOLS`), and nothing for the rest (soft light, or crust for lava). `fire-area`, briefly a separate type, reads as `fire` with an interior. Quakes, traffic, trains and flights fill with soft light: their marks would claim places inside. `areaBuffers()` triangulates each polygon (holes stay empty) and halves long edges, longest first, with up to 3,000 vertices inside, so terrain heights are sampled inside the area and not only on its outline. `areaSeeds()` plants flames or symbols around the view on a jittered grid fixed to the ground (flames 14 to 28 px apart, sparser towards the horizon), so density stays even at any zoom and a flame keeps its place as the map moves. It replants only when the view has moved about a fifth of its radius, crossed a grid step or loaded terrain, and takes heights from the ground mesh, so it costs no terrain lookups. At most 6,000 flames on Cinematic, 2,500 on Balanced (newest areas only) and none on Eco.

`js/effect-colors.js` is the one color, border and interior control for effects; it stores `color: null` for Default. Older styles saved the picker's starting value untouched, so `chosenEffectColor()` treats any catalogue or skin default as "not chosen". Effects with fixed colors (fire, lava, pulse) are recolored through `uTint`/`uTinted`, dark to nearly white in the chosen color.

## Strata timeline

`strata` is a native effect (plain MapLibre `fill-extrusion` layers) offered only in Cinematic mode (`cinematicOnly` in the catalogue), because it needs a timeline. `strataData()` in `js/cinematic/cinematic-effects.js` builds one GeoJSON source from every observation of the track, keyed by the observation's `index`. When the layer has a stacked 3D chart (`temporal-strata`, `stacked-footprints` or `exploded-timeline`), the chart's groups, slot separation, gap, thickness field and colours decide each slab, so playback matches the static Style-panel view. Otherwise each playback tick gets a slot, binned to at most 40 and earliest lowest. Records whose group value is not one of the chart's groups are not stacked; their outlines still show.

The source is built once per track. Each step only changes two filters: settled slabs, and the step's new slabs, which fall about four slots onto the stack and fade in over 1.2 s on the effects clock. A paused effects clock or reduced motion shows them already landed. While the effect draws, the engine hides the layer's own chart and fill (`record.strataEffect`) so slabs are not drawn twice; outlines stay as ground footprints, and clearing the effect gives the chart back. Choosing Strata timeline switches the scene to Build up (cumulative), since the stack is the build-up.

## Grow from the ground

`grow` is a native effect for polygons, and Auto's pick for hexagon bins (`isHexagonLayer`: an `h3_id` or `cell_id` with a `point_count`). The engine draws the track's features in its own `fill-extrusion` layer, keeping their attributes so the layer's own colour expression (its renderer's fill) and, when the layer is already raised in 3D, its own height expression still apply. A flat layer rises to its value, sized to the view, like Rise. While it draws, the layer's own fill and extrusion are hidden (`record.growEffects`, one entry per drawing effect, so a Cinematic track and the layer's own Animated effect can overlap); clearing the last one gives them back.

`growAmount()` runs 0–1 over 5 s (then holds), or over the track's loop. `growHeight()` turns it into a per-feature height: each feature starts in turn by its value rank (`order`, lowest first, 60% of the run spread across the ranks) and eases up to its full height, so the tallest cells arrive last.


## Earthquake glow and the timeline chart

`quake` draws two parts. Every point gets a screen-sized epicentre dot (the shared quad mesh). Fresh points, and settled ones in the upper half of the magnitude range, also get a ground disc from `discBuffers()`: a polar grid (5 rings × 18 segments) whose vertices are real lng/lat positions around the epicentre, `quakeRadiusMetres(M)` out at the rim. Because each vertex has its own lng/lat, the existing per-vertex terrain sampler drapes the disc over the relief; nothing in the shader offsets it in screen space. The disc count per item is capped by the quality tier (`discs`), which bounds terrain lookups to about 2,000–9,000 per rebuild, most of them cached after the first step.

`timeline-chart.js` bins the lead track's observations (the local window's model while it is on) into calendar periods: the coarsest of year, month, day or hour that gives at least eight bars, grouping years when a record spans more than 120. `auto` sums seismic energy for a magnitude field and counts records otherwise. `CinematicModeController.timelineChart()` caches the result per model and setting, so the overlay draws its bars once per chart and each step only moves an SVG clip rectangle and the playhead. Sequences and Ambient scenes have no chart. `drawTimelineChart()` in `clip-export.js` draws the same bars into exported frames.
