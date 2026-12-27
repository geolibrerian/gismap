# Browser GIS workspace implementation

Implementation companion to the supplied 22 December 2026 “Selections, working layers and local analysis” specification. The existing vanilla JavaScript UI and both map engines remain. No GISMap SI, uploads or processing backend are used.

## Implemented increments

### Independent source reads

`js/data/source-provider.js` captures filters, explicit IDs and extents before asynchronous preparation. FeatureServer layers and queryable MapServer sublayers use the shared authenticated REST transport independently of display loading, simplification and truncation. Local layers use the existing adapter after a complete load.

The reader requests full geometry in WGS84 at seven decimals (about 1 cm), honors small service limits, orders pages by the object ID, verifies missing/repeated IDs and counts, and checks observable edit timestamps. Explicit selections go straight to bounded ID requests, including IDs beyond the display cap. Unsafe numeric IDs fail rather than silently round; string IDs remain strings. A count-bounded ID fallback handles sources without pagination. Query-URL and publisher definition constraints are retained when ignoring the display filter.

Results from live services carry a warning: unchanged counts and observable timestamps do not guarantee a historical snapshot. Unsupported coordinate systems, reported measures/true curves and unverifiable completeness fail before publication.

Pages adapt to the data. Points start at 2,000 rows and outlines at 250; later pages aim for 8 MiB from the size of the features seen so far. An answer over 32 MiB is asked for again in quarters, down to a single feature. Up to four pages of a service are requested at once and used in order. A reader that stops, fails or is cancelled aborts the rest.

Where the browser already holds a complete copy of a layer under the same filter, analysis uses it: points come from memory, and simplified lines and polygons ask the service only for object IDs and full outlines. Exports and extractions always read the service.

### Persistent selection and working layers

`js/data/selection-store.js` stores only stable IDs. Replace/add/subtract/intersect/clear and frozen snapshots are available through `gisMapOnline.selection`. Selection survives table paging, search, pan and identify; removing a layer releases its selection.

The table uses count plus page queries instead of retrieving every source ID. Checkboxes select individual records or the current page; “Select all matching” is a separate bounded operation. Identify has explicit add/remove and single-feature save actions. New exports support selected records, including records hidden by later filters; empty selections cannot widen to a whole-layer export.

`js/data/working-store.js` creates independent, named local snapshots. Table and layer controls offer extraction; result controls offer analysis, table and direct GeoJSON saving. Analysis outputs use the same store and can become the next input or overlay. Empty results leave the inputs intact. Incomplete working inputs cannot silently become complete analytical outputs.

An analysis larger than its limit has two outcomes. Existing calls, the Tools panel and shared maps return the result from the features that fit, labelled “(incomplete)”, as before. A call that names an `output` needs complete input and fails otherwise, unless it passes `output.allowIncomplete: true`. When a service cannot give full detail, existing filtered or view calls use the map's own copy and say so in `summary` and `warnings`; calls that name an `output` fail.

Each output has its own dataset ID, file, archive path and bounded lineage metadata. Same-title outputs survive project packaging and reopening independently. Local project references and `.gis` saves explicitly distinguish references from data bytes. Replacing a project warns about temporary layers. The underlying small local-file adapters still parse the result file to attach it to a map.

### Memory and cancellation

- One unconsumed export batch at a time, plus at most four pages requested ahead.
- GeoJSON writing retains encoded Blob chunks rather than a second full feature array and a final whole-collection JSON string. This is a bounded download fallback, **not disk streaming**.
- KML/KMZ conversions retain the feature collection within explicit limits; KML is written in the export worker.
- Shapefiles are written in the export worker by `js/export/shapefile-writer.js`, which encodes each batch of shapes as it arrives and holds the attributes as packed bytes until the column widths are known. In desktop Chromium the tab peaked about 0.7 GB above its starting point for files near the limit (456 MB of attributes, 490 MB of outlines), and packaging one took about a second.
- Table navigation aborts obsolete page requests; table close/search aborts its source job.
- Export cancellation settles the caller during preparation, fetch, worker conversion and ZIP packaging, suppressing late downloads. Libraries that ignore AbortSignal may finish their current operation, but its result is discarded.
- MapLibre uses one preview scan, with two concurrent preview page requests; removing/replacing a layer aborts that load. Progress caches keep only counts, and the progressive display lookup is released after completion.
- ArcGIS reuses the original GeoJSON Blob where possible and releases owned Blob URLs, assets and local SDK layers on removal/reset.
- Working-layer metadata never contains full feature collections. Identified geometry is no longer copied into application state.

## Initial limits

| Resource | Limit |
| --- | --- |
| Source page | Up to 2,000 rows (5,000 from a local layer), respecting lower service limits; aims for 8 MiB |
| Encoded source response | 32 MiB before JSON parsing, then smaller pages |
| Pages requested at once | 4 per read |
| Selected IDs | 20,000 across the session |
| GeoJSON export | 500,000 features / 512 MiB encoded output |
| Layer created from a selection or filter | 20,000 features / 32 MiB encoded output |
| Working-layer files | 128 MiB total, reserving 32 MiB before each extraction |
| Analysis input | 20,000 features per source (hexagons 100,000 points, random points 50,000 polygons) / 64 MiB |
| Analysis output added to the map | 256 MiB encoded; no feature limit of its own |
| KML and KMZ export | 100,000 features / 256 MiB encoded input |
| Shapefile export | 100,000 features / 512 MiB of files |

These are conservative encoded-data limits, not measurements of decoded heap, WASM or GPU memory. A single complex geometry can still dominate memory. There is no global request scheduler yet; preview, table, analysis and export traffic have separate limits. For scale, the 23,334 California Historic Fire Perimeters are 218 MB of GeoJSON in full detail, or 139 MB as a Shapefile; their simplified display copy is about 25 MB. Large local imports still use existing whole-file parsers and their existing guards.

## API example

```js
gisMapOnline.selection.update({ layerId: poles.id, objectIds: [12, 27], mode: "add" });
const selected = gisMapOnline.selection.snapshot({ layerId: poles.id });
const subset = await gisMapOnline.layers.extract({
  input: selected,
  output: { kind: "temporary", title: "Poles to inspect" }
});
const buffers = await gisMapOnline.analysis.run("buffer", {
  input: subset.layer.id,
  options: { distanceKm: 0.1 },
  output: { kind: "temporary", title: "Inspection buffers" }
});
```

Existing `analysis.run(..., { addToMap: false })` returns a collection as before. Named working outputs currently support the temporary destination; save their local file or use the existing `.gisx` package action afterward.

## Validation

Targeted tests cover frozen filters, truncated/unready previews, selected IDs beyond a million-row source's preview, FeatureServer/MapServer requests, bounded pages, missing/duplicate/unsafe IDs, transport cancellation, worker failure, byte limits, selection persistence and output isolation.

An integration test uses the actual MapLibre adapter and export controller to retrieve 42 filtered matches while overview loading remains pending. Another uses real Turf and the MapLibre local adapter to select 12 poles, remove the parent, buffer by 100 metres, select local parcels, save and reopen the result with original geometry and attributes. Package tests exercise the actual project manager and local adapter with a ZIP test double; archive entry paths and restored outputs are verified, not ZIP compression itself. Ten ArcGIS adapter add/remove cycles verify asset and Blob-URL cleanup with an SDK test double.

Run `node --test tests/*.test.mjs`.

## Remaining work

- Tests on real phones, device heap/GPU measurements and quota failure testing. The 12-pole workflow and compressed `.gisx` round trips have been run in desktop Chromium on both engines.
- Areas other than the map view against local files in MapLibre: refused, because its query adapter compares bounding boxes. The map view is resolved to exact shapes, and Select by location uses the geometry operation.
- Historical-moment service reads, bounded range/partition fallback for large non-paginating services and a shared request/memory scheduler.
- Disk-backed working storage, streaming file writers, local incremental parsers, worker-based geometry analysis, spatial indexes and interrupted-job recovery.
- Shared chart selections, exact hidden-selection counts, map rectangle/lasso tools, table sorting and durable selection sets. Identify's existing transient UI state remains separate from the new explicit selection store.

REST behavior is based on the [ArcGIS feature query reference](https://developers.arcgis.com/rest/services-reference/enterprise/query-feature-service-layer/).

### Select by location in large services

Select by location asks a service only for features near the overlay, and checks each page
in its own worker (`js/spatial-select-worker.js`). Other operations still read their input
whole and run on the page. See [the specification](browser-gis-next-phase-spec.md) and
[its validation](browser-gis-select-validation.md). Still pending: streaming storage and a
check on real phones.
