# STAC search

**Tools → Search STAC catalogs…** opens the search panel on a list of known servers (`STAC_SERVERS` in `js/stac-client.js`), or on another server's address. **Add data → Paste a link** recognises STAC APIs and opens the same panel. Scenes found are added as footprints: a `geojson` layer whose URL is the search itself. There is no `stac` layer type in map-v1, and no imagery is drawn.

## Detection

`js/data-link-detect.js` guesses from the address, then reads the landing page above it (`…/collections/…` and `…/search` are cut off first). Links that match nothing else are asked too, because many STAC roots, such as `https://earth-search.aws.element84.com/v1`, do not say what they are. A catalog stored as files has no search and gets a message instead.

## The search

One GET address holds the whole search, so the layer can load it again. `js/stac-client.js` reads the server's `conformsTo` to choose the parameters:

| Need | Parameter | Without it |
| --- | --- | --- |
| Cloud cover | `query`, or `filter` with `cql2-text` | The cloud field is turned off |
| Small answers | `fields`, naming `properties` | At most 100 scenes |
| Newest first | `sortby` | The server's own order |

What servers did when tested on 27 December 2026:

- Earth Search ignores `filter` without an error, so `query` is preferred and the scenes returned are checked against the limit.
- Given only `fields=-assets,-links`, Earth Search also drops the properties. The full list is sent.
- Without `fields`, 500 scenes make Earth Search fail, and Copernicus refuses more than 200. A search that fails for more than 100 scenes is tried once more with 100.
- For an area across the 180° line, Planetary Computer and Copernicus search the rest of the world instead. Such areas are refused.
- The USGS server (`landsatlook.usgs.gov/stac-server`) does not allow other websites to read it. The panel says so.

## Limits

- One request, up to 500 scenes. The panel says when there are more.
- A search with no last date finds newer scenes each time the map opens. Give both dates for a fixed set.
- Servers that need a sign-in are not supported.
- In the MapLibre engine each footprint has its scene's `id` and `collection`. The ArcGIS engine reads only the properties, and writes `eo:cloud_cover` as `eo_cloud_cover`, so a filter or style on such a field does not carry over between engines.
