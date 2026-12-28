// Editorial additions to existing guides and examples. Rendered by site-outputs;
// product contracts remain in the capabilities, recipes and reference docs.
export const BUYER_GUIDES = {
  "interactive-map-maker": {
    fit: "For anyone who wants an interactive map to share: a project area, a public dataset, field sites, a story told place by place. Choose it when the map should start from real geographic data or grow beyond pins, and when you want to avoid accounts, installs and code.",
    steps: [
      "Open GISMap Online. Start from a blank map or open a working example from the examples catalog.",
      "Add data: add a public ArcGIS REST service or GeoJSON URL, open a supported file from your device, map a spreadsheet or Google Sheet with latitude and longitude columns, or sketch points, lines and polygons in the Draw panel.",
      "Style the layer by a category or value, check the legend and the attribute table, and switch the map engine to the 3D globe if terrain or height helps.",
      "Share a link, QR code or embed for maps of public data and reopen it in a fresh tab. For local files or drawings, export GeoJSON, KML or Shapefile, or save a project package.",
    ],
    alternative: "Use a consumer pin-map tool if you only need a handful of places on a familiar basemap. Use a hosted GIS platform when your organization needs managed data, user permissions and persistent team editing. Use desktop GIS for detailed editing and specialised analysis.",
    faqs: [
      ["Is it really free?", "Yes. GISMap Online is free to use and open source under the Apache License 2.0. Some sources you add, an optional AI provider or the separate GISMap SI product can have their own terms or charges."],
      ["Can I make a map without signing up?", "Yes. Making and sharing maps of public data needs no GISMap Online account or API key. A protected publisher service still needs its own permission."],
      ["Do I need to write code?", "No. You build the map in the app. Developers and AI agents can also write a map link or specification directly."],
      ["Can I put my own data on the map?", "Yes. Open a file from your device, such as GeoJSON, KML, a GPX track, a GeoPackage, a zipped Shapefile or a spreadsheet; it is read in your browser, not uploaded to GISMap Online. A share link cannot carry a local file's contents, so export the data or save a project package to hand it on."],
      ["Can I make a map from a spreadsheet?", "Yes. Open a CSV, TSV, Excel (.xlsx) or OpenDocument (.ods) file, or paste a Google Sheets link shared as anyone with the link can view. Rows with longitude and latitude columns in decimal degrees become points; columns are found by name, or you choose them. Addresses are not geocoded, and a share link cannot carry the rows, so export the result or save a project package to hand it on."],
      ["Can I draw on the map?", "Yes. The Draw panel sketches points, lines and polygons. Drawings can be downloaded as GeoJSON, KML, KMZ or zipped Shapefile."],
      ["Does it do 3D maps?", "Yes. The Map engine setting switches the same view to an ArcGIS 3D globe with terrain, tilt and rotation. Which 3D layers and styles are available depends on the engine and the source."],
    ],
    related: [["/examples/", "Open a working map from the examples catalog"], ["/geojson-viewer/", "Map a GeoJSON file or URL"], ["/ai-map-generator/", "Have an AI assistant make the map"], ["/share-embed-gis-map/", "Share or embed the result"]],
  },
  "online-gis": {
    fit: "For people who need to open, inspect, style or share geographic data in a browser instead of installing desktop GIS. Start with a public service or a file you control, then choose the workflow that matches the data and result you need.",
    steps: [
      "Open GISMap Online and add a public ArcGIS REST service, a public GeoJSON URL, or a supported file from your device.",
      "Inspect the fields, geometry, source terms and coverage before filtering or choosing a thematic style.",
      "Frame the map for the question you are answering, then use the table, style, workflow or briefing tools that fit the result.",
      "For public sources, share a link and reopen it in a fresh tab. For local data, choose an export or project package appropriate for the recipient.",
    ],
    alternative: "Use desktop GIS when you need detailed data editing, specialized analysis, or a workflow that must run without browser limits. Use a hosted platform when you need organizational access control, a managed data service, or a public application with its own persistent backend.",
    faqs: [
      ["Can I use online GIS without installing software?", "Yes. GISMap Online runs in a modern browser. The source, browser and renderer still determine what can load and which operations are available."],
      ["Can I share what I make?", "A share link can reproduce supported map configuration with public resources. It does not copy remote data, bypass access controls or include a local file's contents."],
      ["Which sources work best?", "Start with public, browser-accessible ArcGIS REST services and GeoJSON. Check a source's metadata and browser access before planning a map around it."],
    ],
    related: [["/arcgis-feature-service-viewer/", "Open a public FeatureServer"], ["/geojson-viewer/", "Open a GeoJSON file or URL"], ["/examples/", "Browse public data examples"]],
  },
  "ai-map-generator": {
    fit: "For people who want an assistant to prepare a GISMap Online configuration from a public dataset, and for developers choosing between a text-only assistant, a code-running agent, or the optional in-app Map assistant.",
    steps: [
      "Give the assistant a public source URL and the geographic question, then ask it to inspect source metadata before choosing fields or styles.",
      "Ask for a supported map specification and share link, with source attribution and an explicit account of what the assistant did and did not verify.",
      "Open the result in GISMap Online and check source access, fields, filters, legend, camera and rendering before sharing it.",
      "Use the in-app assistant only after configuring a provider you trust; its provider account, policy and charges are separate from GISMap Online.",
    ],
    alternative: "Use the normal viewer controls when you can configure the map faster by hand. Use a code-running or browser-driving agent when the task needs source inspection or rendering checks that a text-only assistant cannot perform.",
    faqs: [
      ["Does GISMap Online provide an AI model?", "No. An external assistant can write a supported link without connecting a provider to GISMap Online. The optional in-app assistant uses a provider you configure."],
      ["Does AI make the map correct?", "No. A valid specification is not proof that the live source loaded, that its data is current, or that the rendered result answers the question. Verify those parts before reporting success."],
      ["Can an assistant create more than a map?", "Supported agent recipes cover maps, briefings, tours, field tasks and other artifacts. Each recipe identifies its inputs, interfaces, verification steps and limits."],
    ],
    related: [["/ai-arcgis-map-generator/", "Follow the FeatureServer walkthrough"], ["/guides/ai-agents/", "Choose an agent authoring interface"], ["/agent-recipes/", "Browse supported agent recipes"]],
  },
  "share-embed-gis-map": {
    fit: "For people deciding how to hand off an interactive map: a public link, QR code, website embed, project package, PDF or Smart map image. Choose the format based on the recipient and whether the data must remain local or public.",
    steps: [
      "Confirm that every source in a public map is accessible to recipients and contains no credentials, private URLs or restricted data.",
      "Use Share & export to create a link or QR code for a public map; reopen it in a fresh browser before sending it.",
      "For a website, create the iframe embed and test it in the destination site for resize behavior, keyboard access and the site's iframe policy.",
      "Use a .gisx package when local data must travel with the project. Use a PDF or Smart map image when a static deliverable or attachment is more appropriate, and test imports or links after transfer.",
    ],
    alternative: "Use a hosted platform when recipients need managed permissions, collaborative editing or a service that GISMap Online does not host. A public link is not access control, and an embed is a live reference rather than a copied dataset.",
    faqs: [
      ["What does a public map link contain?", "It contains configuration for supported map state and public references. It does not copy a publisher's remote data or make a protected service public."],
      ["Can I embed a map on my website?", "Yes, for shareable public resources. The destination site's iframe policy and the availability of every referenced source still apply."],
      ["Which format keeps local data?", "Use a project package (.gisx) when the recipient needs the project and local datasets. Do not assume a normal share URL, QR code, or embed carries a local file."],
    ],
    related: [["/skills/gismap/references/sharing.md", "Read the sharing and embed reference"], ["/agent-recipes/project-package/", "Package a project with local data"], ["/agent-recipes/print-map/", "Create a print-ready deliverable"]],
  },
  "arcgis-feature-service-viewer": {
    fit: "For analysts, researchers and colleagues who have a public ArcGIS feature layer and need to inspect it or share a styled map without creating a GISMap Online account. You do not need to publish a separate website for a map that references an accessible public service.",
    steps: [
      "Choose Data → Add ArcGIS REST service and paste an HTTPS FeatureServer URL. Select a geographic layer if you started at the service root.",
      "Inspect a feature and its attributes. Confirm the fields, units and missing-value codes before choosing a filter or numeric style.",
      "Choose the layer style and frame the area you want to show. Compare the visible features and legend with the source metadata.",
      "Use Share & export to copy the map link or create an embed. Reopen the link in a fresh browser tab and check the layer, filter, style and view before sending it.",
    ],
    alternative: "Choose a publishing platform when you need to host data, manage recipient permissions or maintain an organization-wide service. Choose desktop GIS for editing and analysis beyond the operations offered in this viewer. A GISMap Online link does not grant access to a protected service.",
    faqs: [
      ["Do recipients need an ArcGIS Online account?", "A public service that permits browser access can be viewed without a GISMap Online account. A protected publisher service still needs its own access permissions; do not put credentials in a share link."],
      ["Does the map show every record?", "A successful map load does not establish completeness. The publisher's query capabilities, pagination, active filters and the browser's available resources affect what is loaded. Check counts and coverage before analysis or export."],
      ["Can I embed the result on another website?", "Share & export can produce an iframe for a map using shareable public resources. Test it on the destination site: the source must remain accessible, and the site's iframe policy can affect the result."],
    ],
    related: [["/examples/california-fire-perimeters/", "Work through a public fire-perimeter layer"], ["/ai-arcgis-map-generator/", "Make a FeatureServer map with AI"], ["/skills/gismap/references/sharing.md", "Sharing and embedding reference"]],
  },
  "geojson-viewer": {
    fit: "For people who already have geographic features as GeoJSON and want to inspect, style or share them in a browser. Use a local file to work with data on your device, or a public URL when recipients should reload the same published feed.",
    steps: [
      "Open a local GeoJSON file, or choose Data → Add Geo URL and paste a public HTTPS GeoJSON URL.",
      "Frame the layer and inspect a feature. Check longitude/latitude order, geometry and the types and units of its properties.",
      "Choose a style using the available fields. Use the table and supported filters to inspect the records behind the map.",
      "For a public URL, create a share link and reopen it. For local data that needs to travel with the project, use a project package (.gisx) and test importing it on the receiving device.",
    ],
    alternative: "Use a data preparation tool when you need to repair invalid geometry, reproject unsupported coordinates or clean inconsistent fields. Very large files may need filtering or a tiled format before they are practical in a browser.",
    faqs: [
      ["Can I open a GeoPackage, Shapefile or GPX file instead?", "Yes. Open a .gpkg file, a zipped Shapefile, or a GPX, FlatGeobuf, TopoJSON, GML or DXF file from your device the same way. Each vector layer in the file becomes a map layer, converted to longitude and latitude. A DXF drawing does not say which coordinate system it uses, so you are asked for it. These formats open as local files, not from a URL."],
      ["Is my local GeoJSON uploaded?", "Opening a local file does not upload it to a GISMap Online application database. Basemaps and remote services still make network requests. If you use a configured AI provider, your prompt and relevant map context can be sent to that provider."],
      ["Will a map link include my local file?", "No. A map link can reference public data but does not carry a local file's contents. A .gisx package is the option for transferring local datasets with a project; inspect its contents before sharing."],
      ["Will recipients see the same features tomorrow?", "A public feed can change. Record the source and observation time, and export an appropriate snapshot if you need a reproducible historical result and the publisher permits it."],
    ],
    related: [["/examples/usgs-earthquakes/", "Explore the USGS GeoJSON feed"], ["/agent-recipes/project-package/", "Package a project with local data"], ["/skills/gismap/references/sharing.md", "Choose a sharing format"]],
  },
  "3d-gis-viewer": {
    fit: "For a visual explanation of geographic data using terrain, tilted views or supported 3D layers. Start with the geographic question: terrain gives context, extrusion represents a numeric value, and point clouds or models show different kinds of source detail.",
    steps: [
      "Open a public dataset or a supported local file, and confirm that it appears in the expected location in a flat view.",
      "Choose the map engine and basemap appropriate to the layer. Tilt and rotate the camera, and enable terrain where supported.",
      "For extrusion, use a verified numeric field and sensible height units. For point clouds or models, check the source coordinate system, placement and height reference.",
      "Inspect the result from more than one angle. Save or share using the workflow's supported output, then reopen it and check camera, data, style and terrain.",
    ],
    alternative: "Use specialist GIS or 3D software for survey validation, detailed model editing or analysis that requires guarantees about geometric accuracy. An impressive 3D view does not by itself establish accurate heights or complete source coverage.",
    faqs: [
      ["Do all map engines support the same 3D features?", "No. MapLibre is the default renderer; the ArcGIS renderer is also available. Basemaps, terrain, layer formats and style support vary. Check the relevant recipe's engine requirements before constructing or sharing the map."],
      ["Can I display LiDAR or a 3D model?", "GISMap Online has workflows for supported LAS/LAZ point clouds and model formats such as glTF, OBJ and PLY. Placement, coordinate systems, browser memory and the selected workflow matter; use the LiDAR and 3D models recipe for its inputs and limits."],
      ["Can I turn an attribute into building or polygon height?", "Supported extrusion workflows can use a numeric field and multiplier. A thematic height is a representation of that value, not a measured building height unless the source field actually records it."],
    ],
    related: [["/agent-recipes/3d-extrusion/", "Create a thematic extrusion"], ["/agent-recipes/lidar-and-3d-models/", "LiDAR and model inputs and limits"], ["/geojson-viewer/", "Check vector data before styling"]],
  },
  "ai-arcgis-map-generator": {
    fit: "For someone with a public feature-service URL who wants an assistant to prepare the map configuration. An external chatbot can write a link; a code-running or browser-driving agent can also inspect and validate more of the result.",
    alternative: "Use the normal viewer controls when the source or desired style is easier to specify directly. Use a data preparation workflow first if the source fields, geometry or access rules do not support the requested map. AI cannot remove those limits.",
    faqs: [
      ["Do I need to connect an AI provider to GISMap Online?", "Not when an external assistant writes a map link for you. To use the in-app Map assistant, configure a supported provider in Tools → Connect to AI. The provider may require an account, API key or payment; local Ollama requires a running local service and model."],
      ["Does a valid AI-generated link mean the map is correct?", "No. Schema validation checks the configuration, not the live data or the rendered result. Inspect the source, open the map, check its fields, filter and legend, then reopen the shared link. Say which checks were actually completed."],
      ["Can the assistant make a briefing too?", "Supported map specifications can contain a briefing. Use the briefing recipe to check the slide structure, size limits and output. A map link does not copy the referenced public datasets or keep them online."],
    ],
    related: [["/ai-connection-guide/", "Connect the in-app assistant"], ["/agent-recipes/interactive-briefing/", "Create a map briefing"], ["/arcgis-feature-service-viewer/", "Open the source without AI"]],
  },
  "ai-agents": {
    fit: "For people asking an assistant to make a map, and developers integrating a code-running or browser-driving agent. Choose the interface that the agent actually has: calling the GISMap Online MCP server, writing a link, importing the standalone JavaScript utilities, or controlling an open GISMap Online page.",
    alternative: "A text-only assistant cannot prove that a remote source loaded or that a map rendered. Use an agent with the required tools or verify those steps yourself. The in-page API needs a browser session; it is not a hosted authoring endpoint.",
    faqs: [
      ["Can a text-only chatbot make a map?", "It can prepare a supported JSON map link using known source details. If it cannot inspect the publisher metadata or open a browser, source access and rendering remain unverified."],
      ["Which workflow should an agent start with?", "Start with the recipe for the requested result: an interactive map, briefing, tour, field task or another supported artifact. Each recipe lists inputs, interfaces, verification steps and limitations. Combine recipes only when their required settings and outputs are compatible."],
      ["What should the agent return?", "Return the actual link or artifact, source attribution, the checks completed and any remaining limits. Keep prepared, validated, loaded, rendered and verified results distinct. Never place private credentials in a URL."],
    ],
    related: [["/agent-recipes/", "Choose a task recipe"], ["/ai-arcgis-map-generator/", "Follow the public FeatureServer example"], ["/ai-connection-guide/", "Configure the in-app assistant"]],
  },
  "chatgpt-map-generator": {
    fit: "For someone using ChatGPT who wants to turn a public geographic data source into an interactive map link. ChatGPT can write a GISMap Online map specification or URL; opening the result in a browser is the step that checks the remote data and rendering.",
    alternative: "Use the normal GISMap Online controls when you already know the source and style. Configure the in-app assistant only when you choose to connect your own AI provider; a ChatGPT-written link does not require a GISMap Online API key.",
    faqs: [["Does ChatGPT need a GISMap Online plugin?", "No. A text-capable assistant can write a supported map URL from public source details. It cannot prove that a source loaded unless it can inspect the source or drive a browser."], ["Will ChatGPT host my map data?", "No. The URL stores a map configuration and points at a public source. The publisher still controls access, availability and updates."], ["What should I verify?", "Open the link, inspect the source fields, filter, legend and map extent, then reopen the shared URL. Report which checks were actually completed."]],
    related: [["/ai-map-generator/", "Choose the general AI map workflow"], ["/guides/ai-agents/", "Read agent interfaces and verification steps"], ["/agent-recipes/interactive-map/", "Use the interactive-map recipe"]],
  },
  "claude-map-generator": {
    fit: "For someone using Claude who wants to prepare a GISMap Online link for public geographic data. Claude can describe the source, layers and style in a portable map specification; a browser or code-capable workflow is needed to verify the live result.",
    alternative: "Use GISMap Online directly for an already-understood source, or use a browser-driving workflow when source inspection and rendering verification are required. The GISMap Online MCP server lets Claude make and check map links with tools instead of writing them by hand.",
    faqs: [["Can I connect Claude to GISMap Online?", "Yes. Add the GISMap Online MCP server as a custom connector in Claude. No GISMap Online account is needed. Claude can then create, style and validate maps and return links; the server does not load the data or draw the map."], ["Can Claude create an interactive map?", "Claude can prepare a supported GISMap Online map URL or specification. The map becomes interactive when opened in a compatible browser with access to its referenced public sources."], ["Does this send data to Claude?", "A link-writing workflow only uses the information you provide to Claude. The optional in-app assistant sends your question and bounded map context to the provider you configure; review the connection guide before using sensitive data."], ["How is this different from a static image?", "A GISMap Online link can preserve map configuration such as layers, styles and view. It does not copy remote data or overcome publisher access restrictions."]],
    related: [["/ai-map-generator/", "Choose the general AI map workflow"], ["/ai-connection-guide/", "Understand optional provider configuration"], ["/agent-recipes/interactive-briefing/", "Create a verified map briefing"]],
  },
  "ai-gis": {
    fit: "For people and developers deciding whether an AI agent can use GISMap Online. A chat-only model can write a portable map link; an MCP client can create, style and validate a map with tools; code-running agents can validate specifications; browser-driving agents can inspect public sources and verify rendering in an open GISMap Online page.",
    alternative: "Use a geoprocessing service or desktop GIS when the analysis has to run on a server. GISMap Online's hosted MCP server prepares map configurations; it does not load the data or draw the map. Use the interface your agent actually has, and do not describe a prepared URL as a verified geographic result until its source and rendering have been checked.",
    faqs: [["What can an AI agent create?", "Supported recipes cover interactive maps, briefings, guided tours, field-task packages, 3D views and location reports. Each recipe names its inputs, interface, checks and limitations."], ["Do agents need an account?", "Preparing a supported URL does not require a GISMap Online account. Referenced services, optional AI providers and related GISMap SI publishing can have separate access rules."], ["Can an agent call a hosted GISMap Online API?", "GISMap Online provides a hosted MCP server for creating, styling and validating interactive map configurations. Geographic data processing currently runs in the browser or through connected geographic services. Server-side geoprocessing is a separate capability. The in-browser API is a different interface and needs an open GISMap Online page."]],
    related: [["/guides/ai-agents/", "Choose an agent interface"], ["/agent-recipes/", "Browse supported agent workflows"], ["/skills/", "Download the agent skill"]],
  },
  "ai-dashboard-map-generator": { fit: "For a map with linked summaries or charts, not a generic business-intelligence claim. Start from a loaded queryable layer and verify that interacting with a chart changes the intended map selection or filter.", alternative: "Use a dedicated analytics platform when you need governed multi-user reporting, server-side refreshes or enterprise metrics. GISMap Online dashboards are browser artifacts tied to their map data and source availability.", faqs: [["Can an AI agent make a dashboard?", "An in-browser agent can create an Instant Dashboard from a loaded queryable layer. A link can preserve supported map configuration, but the browser still loads its public sources."], ["What should I check?", "Open the dashboard, activate a chart mark, confirm the matching map interaction, then clear it and reopen the link."], ["Does it host data?", "No. Public sources remain with their publishers; local data needs an appropriate project package."]], related: [["/agent-recipes/vibe-map/", "Use the dashboard recipe"], ["/ai-gis/", "Choose an agent interface"]] },
  "ai-hexagon-map-generator": { fit: "For summarising point observations or derived points into equal-area H3 or Turf hexagons, with a named count, density or numeric statistic.", alternative: "Use source polygons directly when their boundaries answer the question. Hexagons summarise observations and can hide variation, so they are not a replacement for source-level inspection.", faqs: [["Can AI create an H3 map?", "A supported map specification can run the hexbin operation in the browser and return a shareable map link."], ["What must be verified?", "Check the input points, selected resolution or cell size, statistic, skipped records and rendered legend."], ["Does a hexagon map prove a pattern?", "No. Cell size, aggregation and source coverage change the interpretation."]], related: [["/agent-recipes/hexagon-binning/", "Use the hexagon-binning recipe"], ["/ai-gis/", "Choose an agent interface"]] },
  "ai-location-intelligence": { fit: "For a structured PDF report about a stated place, based on the layers in a map. It is useful when the agent can separate source facts, its own inferences and limits.", alternative: "Use domain experts or authoritative operational systems for decisions requiring complete, current or regulated evidence. The report is not a substitute for field verification.", faqs: [["Can an AI make a location report?", "A supported workflow can prepare a map link and offer a fixed-section PDF report after the place and map layers are inspected."], ["What appears in the report?", "It identifies map data, sources, stated inferences and confidence. Review all claims before sharing."], ["Are coordinates private?", "Only use locations and sources you are permitted to share; linked public sources and any configured AI provider have separate privacy considerations."]], related: [["/agent-recipes/location-report/", "Use the location-report recipe"], ["/ai-connection-guide/", "Review AI data handling"]] },
  "online-lidar-viewer": { fit: "For opening a supported LAS or LAZ point cloud in a browser, inspecting its coordinate reference and viewing it in 3D. It is a visualization workflow, not a survey-validation promise.", alternative: "Use specialist point-cloud or survey software for classification, measurement validation, editing or very large datasets beyond browser memory.", faqs: [["Can I open LiDAR online?", "GISMap Online supports browser workflows for supported LAS/LAZ point clouds and can use a public URL or an appropriate local workflow."], ["What should I verify?", "Check the coordinate system, placement, point coloring or classification, terrain relation and browser performance."], ["Will a link carry local LiDAR?", "No. Use a project package for local files; public links reference public sources."]], related: [["/agent-recipes/lidar-and-3d-models/", "Use the LiDAR and 3D-model recipe"], ["/3d-gis-viewer/", "Read 3D viewer limits"]] },
  "ai-story-map-generator": { fit: "For turning a geographic question into an interactive briefing with ordered slides, sources and a shareable presentation link.", alternative: "Use a presentation tool when you need offline slides or a document-centric workflow. A briefing link still depends on its browser and referenced sources.", faqs: [["Can an AI make a story map?", "An agent can create a GISMap Online interactive briefing from supported layers and slides, then return a link to present it."], ["What should a briefing include?", "A clear geographic question, source links, intentional slide sequence and verification that each slide frames the intended feature or extent."], ["Does it make factual claims automatically?", "No. Inspect source data and review generated narrative before sharing."]], related: [["/agent-recipes/interactive-briefing/", "Use the interactive-briefing recipe"], ["/ai-gis/", "Choose an agent interface"]] },
};

export const EXAMPLE_CONTEXT = {
  "usgs-earthquakes": {
    question: "Where have earthquakes been reported in the past month?",
    method: "Open the USGS past-month GeoJSON feed and inspect the event locations and properties. Markers grow and change color in four magnitude steps: below 2.5, 2.5 to 4.4, 4.5 to 5.9, and 6 and above. A linked histogram counts the events by magnitude; click a bar to show only those events. On supported maps, events of magnitude 6 and above pulse. The pulse is decoration and does not show how far shaking was felt.",
    currency: "This is a rolling feed, not a fixed historical snapshot. Use the event time and feed metadata to establish the time covered when you open it. Reloading or sharing the URL can return a different set of events.",
    limitations: "This map describes reported events; it does not predict earthquakes. A missing point is not proof of no activity. Inspect source details and loaded records before summarizing an area.",
    related: [["/geojson-viewer/", "Create your own GeoJSON map"], ["/examples/historical-quakes/", "Use the historical earthquake briefing instead"]],
  },
  "air-quality-pm25": {
    question: "Which PM2.5 observations are available near a place, and how do countries compare?",
    method: "Station markers grow and change color in six plain concentration steps, which are not air-quality index categories. A linked box plot shows the 12 countries with the highest median. The map and chart include only nonnegative concentrations reported in µg/m³. Boxes show quartiles and the median; whiskers reach the furthest reading within 1.5 times the box height, and pointing at a box gives its lowest and highest readings. The number beside a country is how many stations it has, and some have only one. Click a box to filter the map to that country. On supported maps, stations at 55 µg/m³ and above have soft moving halos. The halos are decorative and do not show changing concentrations or pollutant transport. Inspect each station’s lastUpdated field before comparing observations.",
    currency: "The service publishes latest results, but each observation has its own reported time. The map does not supply a measurement averaging period. Check individual timestamps rather than treating the page-load time as the measurement time.",
    limitations: "Observation points do not establish conditions between monitors. The browser may show fewer records than the full service. This example does not convert concentrations into an air-quality index or supply health guidance.",
    related: [["/arcgis-feature-service-viewer/", "Inspect and style a feature layer"], ["/3d-gis-viewer/", "Add terrain as geographic context"]],
  },
  "california-fire-perimeters": {
    question: "Where does the historic record show mapped California fire perimeters?",
    method: "Open the perimeter layer, inspect the published year and acreage fields, then filter a period or style the polygons by a verified field. Transparent fills help reveal overlapping mapped footprints. Overlap is a reason to inspect the records, not a unique-area calculation.",
    currency: "The catalog describes a historical record spanning 1878–2025. Check the publisher metadata for the version and latest coverage before making a time-series comparison; this is not a current-incident feed.",
    limitations: "Historical records may omit fires or generalize their boundaries. Summing overlapping polygon acres can count the same land more than once. Perimeters do not show burn severity, active fire fronts or evacuation instructions.",
    related: [["/examples/ai/california-fire-refinement/", "Create maps by year and acreage"], ["https://www.fire.ca.gov/what-we-do/fire-resource-assessment-program/fire-perimeters", "Read CAL FIRE's perimeter documentation"], ["/arcgis-feature-service-viewer/", "Build your own filtered map"]],
  },
  "philadelphia-police-divisions": {
    question: "How can I explain administrative areas as a map presentation?",
    method: "The briefing uses police division polygons as its main layer and police districts as context. Feature slides frame each division; the overview and sources slides make the presentation understandable to someone who has not opened the underlying service. Download the map specification below to adapt its layers and slides.",
    currency: "The example's recorded source-edit date is September 22, 2021. It is a demonstration of briefing structure, not a statement that these boundaries are current. Inspect both linked source layers before using the presentation for a present-day question.",
    limitations: "These are boundary layers, not crime observations. The slides cannot support claims about crime totals, rates, policing outcomes or comparisons of safety. Published geometry measurements also require their original units and coordinate-system context.",
    related: [["/agent-recipes/interactive-briefing/", "Create your own map briefing"], ["/guides/ai-agents/", "Choose an agent authoring workflow"]],
  },
  "opening-day-wayfinding": {
    question: "How can a small field checklist travel as an assignment and report?",
    method: "This illustrative assignment attaches two ballpark features to a short checklist. Open the assignment, inspect its places and steps, then compare it with the separately supplied sample report. Make a new task for your own site and verify its coordinates and instructions before sending it.",
    currency: "The report is authored sample content, not evidence of a real site visit. Its check-in times and notes belong to that demonstration. Inspect the ballpark publisher's metadata for the current source record.",
    limitations: "A shared task or report link is readable by anyone who receives it; it is not an authenticated team record or automatic synchronization service. This map-based task example does not establish offline map availability. The separate Field Mode workspace supports local observations and task imports with its own transfer workflow.",
    related: [["/agent-recipes/field-tasks/", "Create a field-task package"], ["/field/", "Open the Field Mode workspace"], ["/docs/field-mode.md", "Read Field Mode's offline and transfer limits"]],
  },
};
