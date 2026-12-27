# Field Mode

Field Mode is GISMap Online's dedicated, mobile-first collector at `/field/`. It is a
separate installable PWA so a person can create and retain observations without
opening a map, loading a service, or having a network connection. It is the
offline workspace for Field Notes and imported Field Tasks. The existing Field
Notes surface remains map-centric; Field Mode is the map-optional field capture
and completion surface.

## The map

The **‹ Map** button returns to the main map. Field Mode is a page of its own, so the
app keeps a copy of the open map in the tab's session storage on the way out
(`js/return-map.js`) and reopens it, once, on the way back. Like a project saved
in the browser, the copy keeps any key in a layer's address so that layer loads
again; it never leaves the tab. Layers from local files must be chosen again unless the browser
kept the page itself. A note being written is kept in the tab in the same way.

**Show map** opens an optional map above the note form and the Notes and Tasks lists
(`field/field-map.js`). It shows saved notes and tasks that have a point, and a tap
places the note being written; it never replaces a GPS fix, typed coordinates or a
task's place. It is the app's own map: the same engine (MapLibre or ArcGIS) and basemap
as the map the person came from, or the ones saved in this browser when Field Mode is
opened directly. It goes through the engine interface, so do not call a map library
from Field Mode. The service worker keeps the engine files it has fetched, so bump its
`CACHE` name when an engine change matters here. It does not show the main map's data layers. The engine and its tiles
are requested only after someone opens the map; that choice is remembered on the device. The map needs a connection,
and everything else works without it.

The local-only release stores records, imported tasks, and attachment blobs in IndexedDB.
It supports text, manual or device-GPS point locations, photos, voice recordings,
and freehand screen-space sketches. Sketches are explicitly not presented as
georeferenced geometry. Location permission is requested only after the person
taps **Use device GPS**.

## Offline spatial analysis

Field Mode includes a locally vendored, version-pinned **Turf.js 7.4.0** browser
bundle (MIT licensed) and a small shared adapter at `js/turf-offline.js`. The
initial offline Analysis tab can measure geodesic distance and bearing, create a
GeoJSON point buffer, inspect local GeoJSON bounds and polygon area, and find
nearby saved point observations. These calculations are all local, use WGS84
longitude/latitude coordinate order, and do not query DuckDB or any remote map
service. The Field service worker caches the bundle with the application shell.
`tests/field-map.test.mjs` checks that its list covers every module Field Mode imports.

## Data and transfer

Records use `gismap.field-record.v1` and retain the observation's geometry,
properties, notes, attachment references, relationships, and `local-only` sync
state. `.gisfield` packages use `gismap.field-package.v1`; they include local
record attachments. GeoJSON export deliberately contains only geometry and text
properties. Compact QR records carry one text/location observation and never
include audio, photos, or sketches.

Notes retain a stable ID, observation/creation/modification timestamps, revision
history, and explicit local registration state. Field reports contain those
details, photos, sketches, a compact QR, and a link that opens the saved
location in the desktop map. A desktop map-enhanced report needs a portable
package or a future registration service to recover local-only media.

No account, upload, background synchronization, or offline speech transcription
is implied by this phase. Device keyboard dictation is separate from browser
audio capture. Offline map areas, sync conflict handling,
configurable forms, and a bridge to project notes remain later phases.
