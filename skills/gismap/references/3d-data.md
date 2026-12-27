# 3D data: LiDAR point clouds, models and captures

GISMap Online draws point clouds, 3D models and photographic captures with three.js on the MapLibre engine (`?engine=maplibre`, the default), on the flat map. They are map-v1 layers, so a chatbot can write them into a `#map=json:` link.

```json
{ "version": 1, "basemap": "gray-vector", "layers": [
  { "url": "https://example.org/survey/span-12.laz", "type": "pointcloud",
    "scene3d": { "crs": "EPSG:26910", "classes": [3, 4, 5, 13, 14], "colorBy": "classification", "pointSize": 2 } },
  { "url": "https://example.org/assets/lattice-tower.glb", "type": "model",
    "scene3d": { "anchor": [-122.41, 37.77, 0], "heading": 35, "scale": 1, "upAxis": "y" } }
] }
```

- **Point clouds, streamed:** COPC (`.copc.laz`) and EPT (the address of its `ept.json`). The map loads the detail the view needs, up to `maxPoints` at once, so clouds of billions of points work. A COPC host must answer byte-range requests.
- **Point clouds, read whole:** LAS 1.0–1.4 (formats 0–10), LAZ, XYZ/PTS text, thinned evenly to `maxPoints` (default 1,500,000; lower on phones). Convert large surveys to COPC instead.
- **Point cloud options:** The CRS comes from the file (GeoTIFF keys or WKT) or `scene3d.crs` (`EPSG:<code>`, proj4 or WKT); units (metres, international or US survey feet) are converted. `colorBy`: `auto`, `rgb`, `classification` (ASPRS), `elevation`, `intensity`, `returns` (return number). `classes` keeps only listed ASPRS classes: 2 ground, 3–5 vegetation, 6 building, 13 guard wire, 14 conductor, 15 transmission tower, 16 wire-structure connector. `hideClasses` leaves classes out, such as `[7, 18]` for noise. `elevationRange: [low, high]` keeps only points between two surveyed elevations in metres (`null` leaves an end open), and `colorRange` sets the elevations the elevation colors run between. `pointShape` is `square` or `circle`. `animate: { "type": "reveal", "durationMs": 8000, "loop": true }` reveals points from low to high on the shared animation clock.
- **Models:** glTF/GLB (preferred for CAD exports), OBJ, PLY. Place with `anchor` [lon, lat, altitude] plus `heading` (degrees clockwise from north), `scale` (model units to metres) and `upAxis` (`y` for glTF, often `z` for CAD); or give `crs` when the vertices are absolute projected coordinates.
- **Captures (`"type": "splat"`):** Gaussian splats as SPZ, SOG, PLY, SPLAT or KSPLAT. `anchor` is required; `heading`, `pitch`, `roll` (degrees), `scale` (units to metres) and `upAxis` (`-y` by default, or `y`, `z`) adjust it. Name the type for a `.ply` capture. Captures rarely carry a position or true scale, so say when a placement is a guess, and do not measure from one. In the app, **Style → Line up with matching spots** fits a capture to the map or a point cloud from three or more pairs of clicks and shows the error in meters; four or more test the fit. The solved `scene3d` is saved and shared with the spots, in `matching`, and the legend shows the error measured from them. Keep `matching` when you copy or edit such a layer, and never make spots up. The hosted MCP server may not accept this type yet; write the link instead.
- **Heights:** `heightReference: "ground"` (default) puts the data's ground level on the map's terrain; `"absolute"` keeps surveyed elevations. `zOffset` adjusts both, and `verticalExaggeration` point clouds and models.
- **In an open page:** `await gisMapOnline.layers.add(url, { type: "pointcloud", scene3d })`, then `layers.update(id, { scene3d: { colorBy: "elevation" } })` to restyle it. Local files are added from Add data; they stay in the project and never go into links.

Limits: files must allow browser access (CORS). Not yet available: 3D Tiles, point picking, height above ground, clearance (vegetation-to-conductor) measurement, IFC, DWG and DXF (convert to glTF), the globe and the ArcGIS engine. Report these instead of claiming them.
