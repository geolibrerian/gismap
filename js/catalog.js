// Compact, portable renderer JSON for the examples.  Keep the primary visual
// readable in both adapters; ArcGIS can add the optional cinematic effect,
// while MapLibre retains the same data symbols without requiring an SDK-only
// renderer.
const pointMarker = (color, size = 10) => ({
  type: "simple",
  symbol: { type: "simple-marker", style: "circle", color, size, outline: { color: "#fffaf2", width: 1.5 } },
});
// Points in classes, lowest first: [upper bound, label, color, size]. Marks grow
// with the value, so the order also reads without color.
const pointClasses = (field, minValue, classes, outline) => {
  let lower = minValue;
  return {
    type: "class-breaks", field,
    classBreakInfos: classes.map(([maxValue, label, color, size]) => {
      const info = { minValue: lower, maxValue, label, symbol: { type: "simple-marker", style: "circle", color, size, outline: { color: outline, width: size > 6 ? 1 : 0.4 } } };
      lower = maxValue;
      return info;
    }),
  };
};
const areaFill = (color, outline = "#b84427") => ({
  type: "simple",
  symbol: { type: "simple-fill", color, outline: { color: outline, width: 1.5 } },
});

// The incident service mixes wildfires with planned (prescribed) burns; only the first are drawn as fires.
const INCIDENT_KINDS = {
  type: "unique-value", field: "IncidentTypeCategory",
  uniqueValueInfos: [
    { value: "WF", label: "Wildfire", symbol: { type: "picture-marker", url: "/assets/symbols/fire.svg", width: 16, height: 16 } },
    { value: "RX", label: "Prescribed fire (planned)", symbol: { type: "simple-marker", style: "circle", color: "#7fb39a", size: 7, outline: { color: "#1d1917", width: 1 } } },
  ],
  defaultSymbol: { type: "simple-marker", style: "circle", color: "#d9c6b6", size: 7, outline: { color: "#1d1917", width: 1 } }, defaultLabel: "Other incident",
};

/**
 * Public service catalog used by Popular Data Services and generated examples.
 * Keep uncertain terms explicit and leave lastChecked null until validation runs.
 */
export const POPULAR_SERVICES = [
  {
    id: "esri-usa-wildfires", slug: "usa-wildfires", provider: "Esri Disaster Response",
    title: "USA Wildfires", category: "Wildfires", serviceType: "feature",
    description: "Current wildfire incidents and daily fire perimeter data for the United States.",
    whyUseful: "Compare active incidents and mapped fire perimeters, inspect operational attributes, and relate wildfire activity to terrain and nearby places.",
    url: "https://rhvpkkiftonktxq3.svcs9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/USA_Wildfires_v1/FeatureServer",
    layers: [
      { url: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/USA_Wildfires_v1/FeatureServer/0", title: "Current incidents", serviceType: "feature", renderer: INCIDENT_KINDS, animatedEffect: { type: "fire", intensity: 0.75, showFlat: true, filter: { field: "IncidentTypeCategory", op: "eq", value: "WF" } } },
      { url: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/USA_Wildfires_v1/FeatureServer/1", title: "Current perimeters", serviceType: "feature", renderer: areaFill("rgba(239, 125, 51, 0.3)", "#ef7d33"), ignoreServiceScaleRange: true },
    ],
    basemap: "skin", skin: "fire-lookout", legend: true,
    charts: [{
      type: "bar", title: "Largest incidents · acres reported", layer: 0,
      dimension: "IncidentName", measure: { field: "DailyAcres", aggregation: "sum" },
      placement: "bottom", style: { topN: 8, other: "hide" },
    }],
    steps: [
      { title: "Wildfires and planned burns", desktop: "#viewDiv", mobile: "#viewDiv", description: "This service lists two kinds of incident. A flame marks a wildfire (WF). A green dot marks a prescribed fire (RX), which crews light on purpose to clear fuel. In winter most of the list can be planned burns." },
      { title: "Compare their size", desktop: '.application-panel[data-panel-type="charts"]', mobile: "#viewDiv", description: "The chart ranks incidents by the acres last reported, in the colors of the map. Click a bar to go to that fire and show it alone. Show all map data brings the rest back." },
      { title: "The flames are decoration", desktop: "#viewDiv", mobile: "#viewDiv", description: "Each flame stands on the reported location. Its movement does not show how a fire behaves or spreads, and a flame is not a mapped edge. Orange outlines are the published perimeters; many incidents have none." },
      { title: "Inspect an incident", desktop: "#viewDiv", mobile: "#viewDiv", description: "Select a fire to read its acres, containment, cause and the date of its last report. Reports can lag events. Use official sources for evacuation and safety decisions." },
      { title: "Make it your own", desktop: "#layers-list .layer-card:first-of-type", mobile: '[data-mobile-panel="layers-panel"]', description: "Filter by state or type, and the chart follows. Style changes the symbols or turns the animation off, Modes → Interface Skin changes the look, and Share makes a link to your version." },
    ],
    sourceOrganization: "Esri Disaster Response Program",
    sourcePage: "https://rhvpkkiftonktxq3.svcs9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/USA_Wildfires_v1/FeatureServer",
    licenseOrTerms: "Review the service metadata and publisher terms before reuse.",
    tags: ["wildfire", "incident", "fire perimeter", "hazard", "FeatureServer"],
    lastChecked: null, featured: true,
  },
  {
    id: "esri-modis-hotspots-recent", slug: "modis-active-fires", provider: "Esri Disaster Response",
    title: "Recent MODIS Hotspot Data", category: "Wildfires", serviceType: "feature",
    description: "Recent thermal anomalies detected by the MODIS satellite instruments.",
    whyUseful: "Explore recent satellite-detected thermal anomalies and compare their distribution with terrain, communities, and other public layers.",
    url: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/arcgis/rest/services/MODIS_Thermal_v1/FeatureServer/0",
    renderer: pointMarker("#f2a33a", 7),
    animatedEffect: { type: "glow", intensity: 0.65, showFlat: true },
    sourceOrganization: "Esri Disaster Response Program",
    sourcePage: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/arcgis/rest/services/MODIS_Thermal_v1/FeatureServer/0",
    licenseOrTerms: "Review the service metadata and publisher terms before reuse.",
    tags: ["MODIS", "wildfire", "thermal anomaly", "satellite", "FeatureServer"],
    lastChecked: null, featured: true,
  },
  {
    id: "esri-active-hurricanes", slug: "active-hurricanes", provider: "Esri Disaster Response",
    title: "Active Hurricanes", category: "Weather", serviceType: "feature",
    description: "Current tropical cyclone tracks, forecasts, and related observations.",
    whyUseful: "View the multiple forecast, track, warning, and wind-field layers commonly published for active tropical systems.",
    url: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/Active_Hurricanes_v1/FeatureServer",
    sourceOrganization: "Esri Disaster Response Program",
    sourcePage: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/Active_Hurricanes_v1/FeatureServer",
    licenseOrTerms: "Review the service metadata and publisher terms before reuse.",
    tags: ["hurricane", "tropical cyclone", "forecast", "weather", "FeatureServer"],
    lastChecked: null, featured: false,
  },
  {
    id: "esri-recent-hurricanes", slug: "recent-hurricanes", provider: "Esri Disaster Response",
    title: "Recent Hurricanes", category: "Weather", serviceType: "feature",
    description: "Recent tropical cyclone tracks and observations published for hurricane analysis.",
    whyUseful: "Inspect recent storm paths and compare related layers such as wind swaths, warnings, and forecast information.",
    url: "https://rhvpkkiftonktxq3.svcs9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/Recent_Hurricanes_v1/FeatureServer",
    sourceOrganization: "Esri Disaster Response Program",
    sourcePage: "https://rhvpkkiftonktxq3.svcs9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/Recent_Hurricanes_v1/FeatureServer",
    licenseOrTerms: "Review the service metadata and publisher terms before reuse.",
    tags: ["hurricane", "tropical cyclone", "recent", "weather", "FeatureServer"],
    lastChecked: null, featured: false,
  },
  {
    id: "esri-air-quality-pm25", slug: "air-quality-pm25", provider: "Esri Disaster Response",
    title: "PM2.5 observations", category: "Environment", serviceType: "feature",
    description: "Explore reported fine-particle concentrations and compare their distributions by country.",
    whyUseful: "Select a station to check its concentration and reported time. The chart shows how readings spread within the countries with the highest medians, not an air-quality index or a time trend.",
    url: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/Air_Quality_PM25_Latest_Results/FeatureServer",
    layers: [{ url: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/Air_Quality_PM25_Latest_Results/FeatureServer/0", title: "OpenAQ – PM2.5 (µg/m³)", serviceType: "feature", where: "unit = 'µg/m³' AND value >= 0" }],
    // Plain concentration steps, not air-quality index categories.
    renderer: pointClasses("value", 0, [
      [5, "0–5 µg/m³", "#4a8fa8", 3.5], [15, "5–15", "#74c0a8", 4.5], [35, "15–35", "#f2d06b", 6],
      [55, "35–55", "#f59b4c", 7.5], [150, "55–150", "#ef5f53", 9], [100000, "Over 150", "#d65cc0", 11],
    ], "#161d2b"),
    animatedEffect: { type: "air-quality", intensity: 0.8, showFlat: true, colorBy: { layer: true }, filter: { field: "value", op: "gte", value: 55 } },
    basemap: "skin", skin: "isobar", legend: true,
    charts: [{
      type: "boxplot", title: "PM2.5 by country · 12 highest medians, µg/m³", layer: 0,
      dimension: "country_name", measure: { field: "value", aggregation: "avg" },
      placement: "bottom", style: { topN: 12, other: "hide", sort: "value" },
    }],
    steps: [
      { title: "Explore PM2.5 observations", desktop: "#viewDiv", mobile: "#viewDiv", description: "Each dot is a station’s latest reported fine-particle concentration in µg/m³. Color and size step up with the value. Observation times vary; check lastUpdated before comparing stations." },
      { title: "Read the distribution", desktop: '.application-panel[data-panel-type="charts"]', mobile: "#viewDiv", description: "These are the 12 countries with the highest median. A box spans the middle half of a country’s stations and the line in it marks the median. Whiskers leave out stray readings. The number after each name is how many stations it rests on, and some have only one or two. Click a box to show that country alone." },
      { title: "Halos mark the high readings", desktop: "#viewDiv", mobile: "#viewDiv", description: "On supported maps a soft halo surrounds stations reporting 55 µg/m³ or more. Its size and speed are decorative and do not show how particles move. The colors are concentration steps, not air-quality index categories." },
      { title: "Inspect a station", desktop: "#viewDiv", mobile: "#viewDiv", description: "Select a station to inspect its value, unit, provider and lastUpdated time. Coverage is uneven; observations do not establish conditions between monitors." },
      { title: "Make it your own", desktop: '#layers-list .layer-card:first-of-type', mobile: '[data-mobile-panel="layers-panel"]', description: "Filter the layer to focus the chart and map. Chart settings let you change the presentation. Use Style to adjust the symbols or disable animation, then Share your configured map." },
    ],
    sourceOrganization: "Esri Disaster Response Program",
    sourcePage: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/Air_Quality_PM25_Latest_Results/FeatureServer",
    licenseOrTerms: "Review individual provider fields, service metadata, and publisher terms before reuse.",
    tags: ["PM2.5", "air quality", "environment", "sensors", "FeatureServer"],
    lastChecked: "2026-10-06", featured: true,
  },
  {
    id: "calfire-historic-fire-perimeters", slug: "california-fire-perimeters", provider: "CAL FIRE",
    title: "California Historic Fire Perimeters", category: "Wildfires", serviceType: "feature",
    description: "Mapped perimeters of California wildfires from 1878 to 2025, from CAL FIRE's historic fire perimeter record.",
    whyUseful: "See where fires have burned and how often the same places have burned again. Each perimeter carries its fire name, year, decade and mapped acres for filtering and styling.",
    url: "https://services1.arcgis.com/jUJYIo9tSA7EHvfZ/arcgis/rest/services/California_Historic_Fire_Perimeters/FeatureServer/0",
    layers: [{ url: "https://services1.arcgis.com/jUJYIo9tSA7EHvfZ/arcgis/rest/services/California_Historic_Fire_Perimeters/FeatureServer/0", title: "California Historic Fire Perimeters", serviceType: "feature" }],
    renderer: { type: "simple", symbol: { type: "esriSFS", style: "esriSFSSolid", color: [255, 72, 48, 40], outline: { type: "esriSLS", style: "esriSLSSolid", color: [255, 72, 48, 255], width: 1 } } },
    sourceOrganization: "CAL FIRE Fire and Resource Assessment Program (FRAP)",
    sourcePage: "https://services1.arcgis.com/jUJYIo9tSA7EHvfZ/arcgis/rest/services/California_Historic_Fire_Perimeters/FeatureServer/0",
    licenseOrTerms: "Review the CAL FIRE fire perimeter data limitations before analysis: some historical fires are missing or generalized.",
    tags: ["wildfire", "fire perimeter", "California", "CAL FIRE", "history", "FeatureServer"],
    lastChecked: "2026-11-07", featured: true,
  },
  {
    id: "usfs-nidrm-insect-disease-risk", slug: "forest-insect-disease-risk", provider: "USDA Forest Service",
    title: "Forest Insect and Disease Risk", category: "Environment", serviceType: "map-image",
    description: "Share of tree basal area projected to die from insects and diseases from 2024 to 2038, from the USDA Forest Service national risk map.",
    whyUseful: "The 2024 National Insect and Disease Risk Map combines 172 pest and pathogen hazard models. See where forests stand to lose the most live trees to bark beetles, defoliators, root diseases and other pests, and compare risk with fire history, ownership and terrain.",
    url: "https://imagery.geoplatform.gov/iipp/rest/services/Forest_Management/USFS_FHAAST_NIDRM_Map_CompositeData/MapServer",
    layers: [{ url: "https://imagery.geoplatform.gov/iipp/rest/services/Forest_Management/USFS_FHAAST_NIDRM_Map_CompositeData/MapServer/3", title: "Projected basal area loss (%)", serviceType: "map-image" }],
    sourceOrganization: "USDA Forest Service — Forest Health Assessment and Applied Sciences Team (FHAAST)",
    sourcePage: "https://imagery.geoplatform.gov/iipp/rest/services/Forest_Management",
    licenseOrTerms: "U.S. Government work published through the GeoPlatform Imagery and Image Products Platform; review the service metadata. Risk is a 15-year projection, not observed mortality.",
    tags: ["forestry", "forest health", "insects", "disease", "bark beetle", "USFS", "MapServer"],
    lastChecked: "2026-11-07", featured: true,
  },
  {
    id: "esri-usgs-seismic-activity", slug: "usgs-seismic-activity", provider: "USGS / Esri",
    title: "USGS Seismic Activity", category: "Earthquakes", serviceType: "feature",
    description: "Recent earthquake and seismic activity reported by the USGS.",
    whyUseful: "Explore recent seismic events as queryable ArcGIS feature layers.",
    url: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/USGS_Seismic_Data_v1/FeatureServer",
    sourceOrganization: "U.S. Geological Survey / Esri",
    sourcePage: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/USGS_Seismic_Data_v1/FeatureServer",
    licenseOrTerms: "Review the service metadata, USGS source guidance, and publisher terms.",
    tags: ["USGS", "earthquake", "seismic", "hazards", "FeatureServer"],
    lastChecked: null, featured: false,
  },
  {
    id: "usgs-recent-earthquakes-map", slug: "usgs-recent-earthquakes-map-service", provider: "USGS",
    title: "USGS Recent Earthquakes Map Service", category: "Earthquakes", serviceType: "map-image",
    description: "A USGS ArcGIS MapServer presenting recent earthquake activity.",
    whyUseful: "Compare a rendered ArcGIS MapServer with queryable feature and GeoJSON earthquake sources.",
    url: "https://earthquake.usgs.gov/arcgis/rest/services/eq/Recent_Earthquakes/MapServer",
    sourceOrganization: "U.S. Geological Survey — Earthquake Hazards Program",
    sourcePage: "https://earthquake.usgs.gov/arcgis/rest/services/eq/Recent_Earthquakes/MapServer",
    licenseOrTerms: "U.S. Geological Survey source; review service metadata and USGS usage guidance.",
    tags: ["USGS", "earthquake", "MapServer", "hazards"],
    lastChecked: null, featured: false,
  },
  {
    id: "esri-ndfd-wind-gusts", slug: "ndfd-wind-gusts", provider: "NWS / Esri",
    title: "NDFD Wind Gusts", category: "Weather", serviceType: "feature",
    description: "Forecast wind-gust conditions from the National Digital Forecast Database.",
    whyUseful: "Explore forecast wind-gust values spatially and inspect their time-related attributes.",
    url: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/NDFD_WindGust_v1/FeatureServer",
    sourceOrganization: "National Weather Service / Esri",
    sourcePage: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/NDFD_WindGust_v1/FeatureServer",
    licenseOrTerms: "Review the service metadata and publisher terms before reuse.",
    tags: ["NDFD", "wind gust", "forecast", "weather", "FeatureServer"],
    lastChecked: null, featured: false,
  },
  {
    id: "esri-ndfd-precipitation", slug: "ndfd-precipitation", provider: "NWS / Esri",
    title: "NDFD Precipitation", category: "Weather", serviceType: "feature",
    description: "Forecast precipitation from the National Digital Forecast Database.",
    whyUseful: "Inspect forecast precipitation values and compare them with other environmental or infrastructure data.",
    url: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/NDFD_Precipitation_v1/FeatureServer",
    sourceOrganization: "National Weather Service / Esri",
    sourcePage: "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/NDFD_Precipitation_v1/FeatureServer",
    licenseOrTerms: "Review the service metadata and publisher terms before reuse.",
    tags: ["NDFD", "precipitation", "forecast", "weather", "FeatureServer"],
    lastChecked: null, featured: false,
  },
  {
    id: "esri-ndfd-daily-temperature", slug: "ndfd-daily-temperature", provider: "NWS / Esri",
    title: "NDFD Daily Temperature", category: "Weather", serviceType: "feature",
    description: "Daily temperature forecasts from the National Digital Forecast Database.",
    whyUseful: "Explore forecast temperature patterns and inspect time-related attributes across the published grid features.",
    url: "https://rhvpkkiftonktxq3.svcs9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/NDFD_DailyTemperature_v1/FeatureServer",
    sourceOrganization: "National Weather Service / Esri",
    sourcePage: "https://rhvpkkiftonktxq3.svcs9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/NDFD_DailyTemperature_v1/FeatureServer",
    licenseOrTerms: "Review the service metadata and publisher terms before reuse.",
    tags: ["NDFD", "temperature", "forecast", "weather", "FeatureServer"],
    lastChecked: null, featured: false,
  },
  {
    id: "esri-historical-quakes", slug: "historical-quakes", provider: "Esri Disaster Response",
    title: "Historical Quakes", category: "Earthquakes", serviceType: "feature",
    description: "A stable historical earthquake archive published as an ArcGIS FeatureServer, with source-authored magnitude symbols.",
    whyUseful: "Explore seismic history, identify large events, and build a source-styled, observed-time briefing without relying on a changing feed.",
    url: "https://rhvpkkiftonktxq3.svcs9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/Historical_Quakes/FeatureServer",
    sourceOrganization: "Esri Disaster Response Program",
    sourcePage: "https://rhvpkkiftonktxq3.svcs9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/Historical_Quakes/FeatureServer",
    // This service is also the stable, finished briefing tutorial. Keep the
    // launcher in the catalog so generated Examples pages can link to the
    // authored briefing rather than only opening the raw layer.
    briefingTutorial: "historical-quakes",
    // The publisher draws the archive only when zoomed in past 1:25,000,000, so it opens on Japan.
    camera: { center: [140, 37], zoom: 5 },
    licenseOrTerms: "Review the service metadata and publisher terms before reuse.",
    tags: ["earthquake", "historical", "seismic", "hazards", "FeatureServer"],
    lastChecked: null, featured: true,
  },
  {
    id: "usgs-earthquakes-month", slug: "usgs-earthquakes", provider: "USGS",
    title: "Earthquakes — past 30 days", category: "Earthquakes", serviceType: "geojson",
    description: "Continuously updated GeoJSON feed of global earthquake activity.",
    whyUseful: "Explore a live global point feed, inspect magnitude and event attributes, filter records, and export selected data.",
    url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_month.geojson",
    renderer: pointClasses("mag", -10, [
      [2.49, "Below 2.5", "#8f9aa3", 3], [4.49, "2.5 to 4.4", "#4d6f88", 5], [5.99, "4.5 to 5.9", "#d0453c", 9], [12, "6 and above", "#7f1714", 20],
    ], "#fdfcf7"),
    animatedEffect: { type: "pulse", intensity: 0.8, showFlat: true, color: "#d0453c", filter: { field: "mag", op: "gte", value: 6 } },
    basemap: "skin", skin: "seismograph", legend: true,
    charts: [{
      type: "histogram", title: "Earthquakes by magnitude", layer: 0,
      measure: { field: "mag", aggregation: "count" }, placement: "bottom",
    }],
    steps: [
      { title: "A month of earthquakes", desktop: "#viewDiv", mobile: "#viewDiv", description: "Each dot is an event the USGS reported in the past 30 days. Dots grow and turn red with magnitude, and the strongest trace the edges of the tectonic plates. The feed also holds some quarry blasts and explosions; the type field tells them apart." },
      { title: "Most are small", desktop: '.application-panel[data-panel-type="charts"]', mobile: "#viewDiv", description: "The chart counts events in half-magnitude steps, in the colors of the map. Each whole step up in magnitude is about 32 times the energy. Click a bar to show only those events; Show all map data brings the rest back." },
      { title: "Why small ones crowd the United States", desktop: "#viewDiv", mobile: "#viewDiv", description: "Dense local networks catch tiny earthquakes there. In most of the world this feed lists only events of about magnitude 4 and up, so compare places by the larger ones." },
      { title: "A pulse for the strongest", desktop: "#viewDiv", mobile: "#viewDiv", description: "On supported maps, events of magnitude 6 and above send out rings. The rings are decorative; they do not show the area that felt shaking. Select an event for its magnitude, place and time." },
      { title: "Make it your own", desktop: '#layers-list .layer-card:first-of-type', mobile: '[data-mobile-panel="layers-panel"]', description: "The feed keeps updating, so a shared link shows the latest 30 days. Filter by magnitude or place, change the symbols under Style, then Share your map." },
    ],
    sourceOrganization: "U.S. Geological Survey — Earthquake Hazards Program",
    sourcePage: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php",
    licenseOrTerms: "U.S. Geological Survey source; follow the linked feed policy and USGS usage guidance.",
    tags: ["USGS", "earthquake", "GeoJSON", "live feed", "global"],
    lastChecked: null, featured: true, refreshInterval: 5,
  },
  {
    id: "esri-world-countries", slug: "world-countries-generalized", provider: "Esri",
    title: "World countries — generalized", category: "Census / demographics", serviceType: "feature",
    description: "Generalized country boundaries from an ArcGIS feature service.",
    whyUseful: "Use lightweight country polygons as geographic context or as a simple FeatureServer example.",
    url: "https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/World_Countries_(Generalized)/FeatureServer/0",
    sourceOrganization: "Esri",
    sourcePage: "https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/World_Countries_(Generalized)/FeatureServer/0",
    licenseOrTerms: "Review the service item, metadata, and Esri terms before reuse.",
    tags: ["countries", "boundaries", "world", "FeatureServer"],
    lastChecked: null, featured: false,
  },
];

export const EXAMPLE_CATEGORIES = [
  "Wildfires", "Earthquakes", "Weather", "Transportation",
  "Census / demographics", "Satellite / imagery", "Environment", "Public infrastructure",
];
