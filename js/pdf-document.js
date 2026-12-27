import { brandName, brandWordmark } from "./brand.js";
// A small PDF writer for the app's reports: letter pages with the GISMap Online
// header band, wrapped Helvetica text, and JPEG images. No dependencies.
const textEncoder = new TextEncoder();

export const dataUrlBytes = (dataUrl) => Uint8Array.from(atob(String(dataUrl).split(",")[1] || ""), (character) => character.charCodeAt(0));

/**
 * Re-encodes an image as a JPEG asset for a PDF. With `width` and `height` the
 * image is letterboxed onto that canvas; with `maxSide` it keeps its own shape.
 */
export function imageToJpeg(source, { width, height, maxSide, quality = 0.92, background = "#ffffff" } = {}) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      const natural = { width: image.naturalWidth || 1, height: image.naturalHeight || 1 };
      const scaleToFit = maxSide ? Math.min(1, maxSide / Math.max(natural.width, natural.height)) : 1;
      const canvasWidth = width ?? Math.round(natural.width * scaleToFit);
      const canvasHeight = height ?? Math.round(natural.height * scaleToFit);
      const canvas = document.createElement("canvas");
      canvas.width = canvasWidth;
      canvas.height = canvasHeight;
      const context = canvas.getContext("2d");
      context.fillStyle = background;
      context.fillRect(0, 0, canvasWidth, canvasHeight);
      const scale = Math.min(canvasWidth / natural.width, canvasHeight / natural.height);
      const drawWidth = natural.width * scale;
      const drawHeight = natural.height * scale;
      context.drawImage(image, (canvasWidth - drawWidth) / 2, (canvasHeight - drawHeight) / 2, drawWidth, drawHeight);
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      resolve({ bytes: dataUrlBytes(dataUrl), width: canvasWidth, height: canvasHeight, dataUrl });
    };
    image.onerror = () => resolve(null);
    image.src = source;
  });
}

export const BRAND_LOGO = new URL("../assets/gis-map-online-mark-v2.png", import.meta.url).href;

/**
 * Print colours for each interface skin, so reports and briefings look like the
 * app they came from. `band` is the dark header and map frame, `accent` the
 * heading colour on white paper, `edge` the highlight stripe, `brand` the
 * wordmark on the band, and `soft` a light tint for table headers.
 */
export const PRINT_PALETTES = Object.freeze({
  gismap: { band: "#0f2921", frame: "#145b4e", accent: "#145d4d", edge: "#f3ae2b", brand: "#55cdb1", soft: "#e8f2ee" },
  "clean-light": { band: "#172033", frame: "#1d4f86", accent: "#145da0", edge: "#cf7b18", brand: "#7cc0f2", soft: "#e8f0f8" },
  "dark-analytical": { band: "#0c1217", frame: "#14454d", accent: "#176b77", edge: "#d7a64c", brand: "#52c4d1", soft: "#e5f1f3" },
  "tidal-95": { band: "#073b3a", frame: "#006d6b", accent: "#006d6b", edge: "#ef6f61", brand: "#8fe0d0", soft: "#e3f3ee" },
  portolan: { band: "#33251d", frame: "#5d4330", accent: "#8a5934", edge: "#c9a24f", brand: "#ead9b0", soft: "#f3ead4" },
  "velvet-orbit": { band: "#25102e", frame: "#5a1f63", accent: "#872f91", edge: "#f0bf61", brand: "#e06cef", soft: "#f4e6f6" },
  "violet-circuit": { band: "#080811", frame: "#2b1c4f", accent: "#5b3bb0", edge: "#35d7d0", brand: "#9a70ff", soft: "#ece8fb" },
  highway: { band: "#17202b", frame: "#2c3744", accent: "#d83b0b", edge: "#ff4b0b", brand: "#ffffff", soft: "#f0f2f3" },
  steeler: { band: "#303744", frame: "#4f5d73", accent: "#4f5d73", edge: "#b9b2bb", brand: "#dad5d2", soft: "#ebe7e4" },
  slice: { band: "#57332d", frame: "#704036", accent: "#9c4058", edge: "#e58b9d", brand: "#f8cbd0", soft: "#f9e7e3" },
  wavelength: { band: "#222326", frame: "#4b3030", accent: "#a83d2c", edge: "#ef804a", brand: "#ffb16e", soft: "#fff1e8" },
  connect: { band: "#063c40", frame: "#005963", accent: "#00656b", edge: "#f4cf22", brand: "#ffe45c", soft: "#fff6c9" },
  "trade-desk": { band: "#23211d", frame: "#7a4a2c", accent: "#7a4a2c", edge: "#d0702d", brand: "#f6f3ec", soft: "#f1ece2" },
  // Skins inspired by map subjects (js/data-skins.js) and places (js/place-skins.js).
  erg: { band: "#231a1c", frame: "#8c4a24", accent: "#96481d", edge: "#d98d4c", brand: "#f0a466", soft: "#f6ead7" },
  "rift-valley": { band: "#1f1a20", frame: "#a13a56", accent: "#a8365a", edge: "#ff93a8", brand: "#ff93a8", soft: "#faebeb" },
  "indigo-market": { band: "#151a38", frame: "#3d4aa3", accent: "#3d4aa3", edge: "#a9b6ff", brand: "#a9b6ff", soft: "#f1efe8" },
  fynbos: { band: "#1a211d", frame: "#46694f", accent: "#9c3b5e", edge: "#cc6286", brand: "#f09ab5", soft: "#ecf0e6" },
  celadon: { band: "#16211e", frame: "#2f6b5c", accent: "#296b5c", edge: "#5f9f8a", brand: "#9bd3bd", soft: "#e6ede6" },
  monsoon: { band: "#12221f", frame: "#1d6f5e", accent: "#945000", edge: "#ffb54a", brand: "#ffb54a", soft: "#ebf1eb" },
  tilework: { band: "#141f28", frame: "#0f6674", accent: "#0c6773", edge: "#1d9aa6", brand: "#5fd0d6", soft: "#efe8dc" },
  "rice-terrace": { band: "#18200f", frame: "#4a6d1f", accent: "#446c19", edge: "#7da833", brand: "#b4dc6b", soft: "#e8f0d9" },
  aegean: { band: "#0d1c33", frame: "#1450a3", accent: "#1450a3", edge: "#1f63c0", brand: "#8bbcff", soft: "#ecf2f9" },
  fjord: { band: "#14202a", frame: "#a3322c", accent: "#a3322c", edge: "#e0604f", brand: "#ff9c8a", soft: "#eaf0f3" },
  heathland: { band: "#211c25", frame: "#6d4880", accent: "#7a4a8f", edge: "#9a6cae", brand: "#d5a5e8", soft: "#eee9ef" },
  alpenglow: { band: "#1d1f31", frame: "#4b5a92", accent: "#a93857", edge: "#dd6f88", brand: "#ffa1ae", soft: "#f2ecf0" },
  redrock: { band: "#261814", frame: "#95401f", accent: "#9b411f", edge: "#cf6a3f", brand: "#f6a27c", soft: "#f5e5db" },
  boreal: { band: "#121d22", frame: "#1b6b57", accent: "#1b6b57", edge: "#5fcf9f", brand: "#7fe0b4", soft: "#ebf1ed" },
  tallgrass: { band: "#201b12", frame: "#7e4a1c", accent: "#8a4a17", edge: "#c08a2b", brand: "#f0b866", soft: "#f3eddb" },
  cenote: { band: "#0c2329", frame: "#0b6a73", accent: "#0b6a73", edge: "#1fa5a6", brand: "#5edbd2", soft: "#e7f3ef" },
  outback: { band: "#2a1510", frame: "#a83c1c", accent: "#a13a1b", edge: "#f07a3f", brand: "#ffa06a", soft: "#f6e5db" },
  "barrier-reef": { band: "#0a2230", frame: "#0a6480", accent: "#0a6480", edge: "#1c9cb8", brand: "#63d6e6", soft: "#e4f4f5" },
  tussock: { band: "#1d1f1a", frame: "#5c5a20", accent: "#765610", edge: "#c3a23d", brand: "#e4c869", soft: "#f0ecdc" },
  atoll: { band: "#071f33", frame: "#0a6a8a", accent: "#08697a", edge: "#5ce0d0", brand: "#5ce0d0", soft: "#e5f1f3" },
  altiplano: { band: "#24161f", frame: "#9c2b5e", accent: "#9c2b5e", edge: "#c23b7a", brand: "#ff9cc1", soft: "#f4ebdf" },
  canopy: { band: "#0f2116", frame: "#2a6b34", accent: "#a83a22", edge: "#f0644a", brand: "#ff9478", soft: "#e8f1e4" },
  patagonia: { band: "#182026", frame: "#2f6480", accent: "#28647f", edge: "#4d97b8", brand: "#95d2ec", soft: "#e8edef" },
  calcada: { band: "#1b1c1c", frame: "#2a2b2b", accent: "#0b6b57", edge: "#13957a", brand: "#62d6b6", soft: "#efefed" },
  "ice-shelf": { band: "#0c1a26", frame: "#125f86", accent: "#125f86", edge: "#3b87ad", brand: "#8fdcff", soft: "#e8f2f7" },
  arboretum: { band: "#141f18", frame: "#21573d", accent: "#21573d", edge: "#3f8a5c", brand: "#9fdcae", soft: "#f0f2e7" },
  "field-guide": { band: "#1f1c17", frame: "#6a4b2a", accent: "#6f4c26", edge: "#94703f", brand: "#e6b988", soft: "#eeece1" },
  watershed: { band: "#13202a", frame: "#1f5f86", accent: "#1f5f86", edge: "#3d8fc0", brand: "#86cdf0", soft: "#eaf0f0" },
  soundings: { band: "#0a1a26", frame: "#13607a", accent: "#13607a", edge: "#8be4e6", brand: "#8be4e6", soft: "#e7f0f2" },
  granite: { band: "#1a1d1e", frame: "#3d5a4c", accent: "#35594a", edge: "#7f8a88", brand: "#a9d3bd", soft: "#ecedec" },
  "core-sample": { band: "#211a1b", frame: "#7a3e37", accent: "#84423a", edge: "#b4705c", brand: "#efa897", soft: "#f1eae2" },
  seismograph: { band: "#1a1b1d", frame: "#a82a26", accent: "#a82a26", edge: "#d0453c", brand: "#ff9a8f", soft: "#efece5" },
  "fire-lookout": { band: "#1d1917", frame: "#a03f14", accent: "#a03f14", edge: "#ef7d33", brand: "#ffa45c", soft: "#f2ebe3" },
  isobar: { band: "#161d2b", frame: "#2f5fa8", accent: "#2b5aa2", edge: "#5b93e6", brand: "#9cc4ff", soft: "#eaeff5" },
  almanac: { band: "#231a14", frame: "#96322a", accent: "#96322a", edge: "#b0473a", brand: "#ffa392", soft: "#f5edda" },
  timetable: { band: "#141414", frame: "#855500", accent: "#7f5200", edge: "#ffc44d", brand: "#ffc44d", soft: "#eeede8" },
  tally: { band: "#1b1a26", frame: "#53408f", accent: "#53408f", edge: "#7763bd", brand: "#c3b2ff", soft: "#ebf1ea" },
});

export const printPalette = (skin) => PRINT_PALETTES[skin === "retro-print" ? "portolan" : skin] || PRINT_PALETTES.gismap;

/** "#rrggbb" as a PDF colour operand ("r g b"). */
export const pdfColor = (hex) => {
  const value = String(hex).replace("#", "");
  return [0, 2, 4].map((index) => (parseInt(value.slice(index, index + 2), 16) / 255).toFixed(3)).join(" ");
};

/** The GISMap Online mark as a JPEG asset that blends into the PDF header band. */
export const loadBrandLogo = (palette = PRINT_PALETTES.gismap) => imageToJpeg(BRAND_LOGO, { width: 120, height: 120, background: palette.band });

/** A QR code for a link, as a JPEG asset (the same encoding as the share cards). */
export async function qrAsset(url, { dark = "#072f2b" } = {}) {
  if (!url || !globalThis.QRCode?.toCanvas) return null;
  const canvas = document.createElement("canvas");
  await globalThis.QRCode.toCanvas(canvas, url, { width: 600, margin: 2, errorCorrectionLevel: "L", color: { dark, light: "#ffffff" } });
  const dataUrl = canvas.toDataURL("image/jpeg", 0.95);
  return { bytes: dataUrlBytes(dataUrl), width: canvas.width, height: canvas.height };
}

const loadImage = (source) => new Promise((resolve) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => resolve(null);
  image.src = source;
});

/**
 * The branded QR card used by workflow sharing, API exports and PDF covers.
 * Keeping this in the document/export layer prevents each surface from drifting
 * into a different visual treatment.
 */
export async function brandedQrCanvas(url, {
  canvas = null,
  title = "GISMap Online",
  lines = [],
  footer = "Complete GISMap Online link encoded in this QR",
  palette = PRINT_PALETTES.gismap,
} = {}) {
  if (!url || !globalThis.QRCode?.toCanvas) return null;
  const target = canvas || document.createElement("canvas");
  target.width = 760;
  target.height = 960;
  const qrCanvas = document.createElement("canvas");
  await globalThis.QRCode.toCanvas(qrCanvas, url, { width: 520, margin: 2, errorCorrectionLevel: "L", color: { dark: palette.band, light: "#ffffff" } });
  const context = target.getContext("2d");
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, target.width, target.height);
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  const gradient = context.createLinearGradient(0, 0, target.width, target.height);
  gradient.addColorStop(0, palette.band);
  gradient.addColorStop(1, palette.frame);
  context.fillStyle = gradient;
  context.fillRect(0, 0, target.width, target.height);
  context.fillStyle = palette.edge;
  context.fillRect(0, 0, 12, target.height);
  const logo = await loadImage(BRAND_LOGO);
  if (logo) context.drawImage(logo, 48, 42, 118, 118);
  context.fillStyle = palette.brand;
  context.font = "700 34px system-ui, sans-serif";
  const wordmark = brandWordmark();
  context.fillText(wordmark.primary, 188, 87, 540);
  context.fillStyle = palette.edge;
  context.font = "700 20px system-ui, sans-serif";
  context.letterSpacing = "6px";
  context.fillText(wordmark.secondary, 190, 122);
  context.letterSpacing = "0px";
  context.fillStyle = "#ffffff";
  context.font = "700 38px Georgia, serif";
  context.fillText(String(title || "GISMap Online").slice(0, 54), 58, 218, 644);
  context.fillStyle = "rgb(255 255 255 / 72%)";
  context.font = "20px system-ui, sans-serif";
  lines.slice(0, 2).forEach((line, index) => context.fillText(String(line), 58, 250 + index * 28, 644));
  context.fillStyle = "#ffffff";
  context.fillRect(96, 300, 568, 568);
  context.drawImage(qrCanvas, 120, 324, 520, 520);
  context.fillStyle = "rgb(255 255 255 / 82%)";
  context.font = "16px system-ui, sans-serif";
  context.textAlign = "center";
  if (footer) context.fillText(String(footer), 380, 900, 680);
  context.fillStyle = palette.edge;
  context.font = "700 18px system-ui, sans-serif";
  context.fillText("gismap.online", 380, 930);
  context.textAlign = "left";
  return target;
}

export async function brandedQrImage(url, options = {}) {
  const canvas = await brandedQrCanvas(url, options);
  if (!canvas) return null;
  const dataUrl = canvas.toDataURL("image/jpeg", 0.94);
  return { bytes: dataUrlBytes(dataUrl), width: canvas.width, height: canvas.height };
}

export async function brandedQrFile(url, { fileName = "gismap-qr.png", ...options } = {}) {
  const canvas = await brandedQrCanvas(url, options);
  if (!canvas) return null;
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return blob ? new File([blob], fileName, { type: "image/png" }) : null;
}

// The branded map frame's border, header band and legend strip, in canvas pixels.
const BRANDED_MAP = Object.freeze({ border: 18, header: 118, footer: 64 });

/**
 * Frames a map snapshot like the QR cards, for every PDF the app makes: a border
 * in the skin palette, the GISMap Online mark and name, a title and subtitle above, and an
 * optional pin legend below. `legend` items are { shape: "diamond" | "small-diamond"
 * | "circle", label }. `footerText` provides a plain left-aligned alternative
 * for exports, such as Smart Images, that do not have a truthful symbol legend.
 */
export async function brandedMapCanvas(mapImage, {
  title = "",
  subtitle = "",
  legend = [],
  footerText = "",
  mapWidth = 1200,
  palette = PRINT_PALETTES.gismap,
  brandText = "gismap.online",
} = {}) {
  const [map, logo] = await Promise.all([loadImage(mapImage.dataUrl), loadImage(BRAND_LOGO)]);
  if (!map) return null;
  const { border, header, footer } = BRANDED_MAP;
  const mapHeight = Math.round(mapWidth * (mapImage.height / mapImage.width));
  const canvas = document.createElement("canvas");
  canvas.width = mapWidth + border * 2;
  canvas.height = header + mapHeight + footer + border;
  const context = canvas.getContext("2d");
  const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, palette.band);
  gradient.addColorStop(1, palette.frame);
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = palette.edge;
  context.fillRect(0, 0, 10, canvas.height);
  if (logo) context.drawImage(logo, border + 14, 18, 82, 82);
  context.textBaseline = "alphabetic";
  context.fillStyle = palette.brand;
  context.font = "700 26px system-ui, sans-serif";
  const wordmark = brandWordmark();
  context.fillText(wordmark.primary, border + 112, 50, 300);
  context.fillStyle = palette.edge;
  context.font = "700 15px system-ui, sans-serif";
  context.fillText(wordmark.secondary.split("").join(" "), border + 114, 74);
  context.textAlign = "right";
  context.fillStyle = "#ffffff";
  context.font = "700 34px Georgia, serif";
  context.fillText(String(title).slice(0, 48), canvas.width - border - 10, 56, 760);
  context.fillStyle = "rgb(255 255 255 / 72%)";
  context.font = "20px system-ui, sans-serif";
  context.fillText(String(subtitle).slice(0, 90), canvas.width - border - 10, 90, 760);
  context.textAlign = "left";
  context.drawImage(map, border, header, mapWidth, mapHeight);
  context.strokeStyle = palette.brand;
  context.lineWidth = 3;
  context.strokeRect(border - 1.5, header - 1.5, mapWidth + 3, mapHeight + 3);
  const legendY = header + mapHeight + 40;
  let x = border + 10;
  const diamond = (cx, cy, size) => {
    context.fillStyle = "#d9951e";
    context.strokeStyle = "#ffffff";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(cx, cy - size); context.lineTo(cx + size, cy); context.lineTo(cx, cy + size); context.lineTo(cx - size, cy); context.closePath();
    context.fill(); context.stroke();
  };
  const shapes = {
    diamond: (cx, cy) => diamond(cx, cy, 10),
    "small-diamond": (cx, cy) => diamond(cx, cy, 7),
    circle: (cx, cy) => {
      context.fillStyle = "#0f8f6e";
      context.strokeStyle = "#ffffff";
      context.lineWidth = 3;
      context.beginPath(); context.arc(cx, cy, 9, 0, Math.PI * 2); context.fill(); context.stroke();
    },
  };
  legend.forEach(({ shape, label }) => {
    shapes[shape]?.(x + 12, legendY - 7);
    context.fillStyle = "#ffffff";
    context.font = "600 20px system-ui, sans-serif";
    context.fillText(label, x + 32, legendY);
    x += 44 + context.measureText(label).width;
  });
  if (!legend.length && footerText) {
    context.fillStyle = "#ffffff";
    context.font = "600 18px system-ui, sans-serif";
    context.fillText(String(footerText).slice(0, 92), x, legendY, canvas.width - border * 2 - 190);
  }
  context.fillStyle = palette.edge;
  context.font = "700 18px system-ui, sans-serif";
  context.textAlign = "right";
  context.fillText(brandText, canvas.width - border - 10, legendY);
  context.textAlign = "left";
  return canvas;
}

/**
 * The framed map as a JPEG asset. Its `mapBox` is where the map sits in the frame, so
 * a PDF can georeference just the map (see PdfDocument.addImageAt's `geo`).
 */
export async function brandedMapImage(mapImage, options = {}) {
  const canvas = await brandedMapCanvas(mapImage, options);
  if (!canvas) return null;
  const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
  const { border, header } = BRANDED_MAP;
  const mapWidth = options.mapWidth ?? 1200;
  const mapBox = { x: border, y: header, w: mapWidth, h: Math.round(mapWidth * (mapImage.height / mapImage.width)) };
  return { bytes: dataUrlBytes(dataUrl), width: canvas.width, height: canvas.height, mapBox };
}

// PDF strings escape backslashes and parentheses; URLs are otherwise plain ASCII here.
const pdfUri = (url) => String(url).replace(/[^\x20-\x7e]/g, "").replace(/[\\()]/g, "\\$&");

// The built-in PDF fonts use a limited encoding. Preserve the meaning of common
// map and measurement characters instead of emitting question marks.
// Accented letters lose only their accents, and emoji (often in AI-written text) are dropped.
export const pdfSafeText = (value) => String(value ?? "")
  .replace(/[µμ]/g, "u").replace(/³/g, "3").replace(/²/g, "2").replace(/°/g, " deg")
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[·•]/g, "-")
  .replace(/[≈∼]/g, "~").replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/×/g, "x").replace(/±/g, "+/-")
  .replace(/[→⇒]/g, "->").replace(/[←⇐]/g, "<-").replace(/…/g, "...").replace(/[\u00a0\u2009\u202f]/g, " ")
  .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7e]/g, "?");

const wrap = (value, maxChars) => String(value ?? "").split(/\n/).flatMap((paragraph) => {
  if (!paragraph.trim()) return [""];
  const words = paragraph.trim().split(/\s+/);
  const lines = [];
  let line = "";
  words.forEach((word) => {
    if (`${line} ${word}`.trim().length > maxChars && line) {
      lines.push(line);
      line = word;
    } else line = `${line} ${word}`.trim();
  });
  if (line) lines.push(line);
  return lines;
});

// Web maps draw in Web Mercator, so a map image is linear in EPSG:3857, not in degrees.
const WEB_MERCATOR_WKT = 'PROJCS["WGS 84 / Pseudo-Mercator",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Mercator_1SP"],PARAMETER["central_meridian",0],PARAMETER["scale_factor",1],PARAMETER["false_easting",0],PARAMETER["false_northing",0],UNIT["metre",1],AUTHORITY["EPSG","3857"]]';
const MERCATOR_LIMIT = 85.0511;

/**
 * A map extent { west, south, east, north } (degrees, north up) that can georeference a
 * page, or null. An extent across the antimeridian keeps east above west.
 */
export function geoExtent(extent) {
  if (!extent) return null;
  const { west, south, north } = extent;
  let { east } = extent;
  if (![west, south, east, north].every(Number.isFinite)) return null;
  if (east <= west) east += 360;
  if (east - west > 360 || south >= north || south < -MERCATOR_LIMIT || north > MERCATOR_LIMIT) return null;
  return { west, south, east, north };
}

/**
 * The geospatial viewport (ISO 32000-2 / OGC GeoPDF encoding) for a page rectangle
 * { x, y, width, height } in points that shows a Web Mercator map of `extent`, so GIS
 * readers (GDAL, QGIS, ArcGIS, Avenza, Acrobat) place it on the earth. Null when the
 * extent cannot georeference a page.
 */
export function geoViewport({ x, y, width, height }, extent, name = "Map") {
  const geo = geoExtent(extent);
  if (!geo || !(width > 0 && height > 0)) return null;
  const n = (value) => Number(value.toFixed(8));
  // Corners in the measure's unit square, from the lower left clockwise, and each one's latitude and longitude.
  const corners = [[0, 0, geo.south, geo.west], [0, 1, geo.north, geo.west], [1, 1, geo.north, geo.east], [1, 0, geo.south, geo.east]];
  const unit = corners.flatMap(([u, v]) => [u, v]).join(" ");
  const points = corners.flatMap(([, , latitude, longitude]) => [n(latitude), n(longitude)]).join(" ");
  const box = [x, y, x + width, y + height].map((value) => value.toFixed(2)).join(" ");
  return `<< /Type /Viewport /BBox [${box}] /Name (${pdfSafeText(name)}) /Measure << /Type /Measure /Subtype /GEO /Bounds [${unit}] /GPTS [${points}] /LPTS [${unit}] /GCS << /Type /PROJCS /EPSG 3857 /WKT (${WEB_MERCATOR_WKT}) >> /PDU [/M /SQM /DEG] >> >>`;
}

/** Where every PDF links back to: the header band and the "gismap.online" footer link. */
export const SITE_URL = "https://gismap.online/";

export const PDF_COLORS = Object.freeze({ ink: "0.09 0.16 0.14", muted: "0.36 0.44 0.41", accent: "0.08 0.36 0.30", link: "0.05 0.40 0.55" });

export class PdfDocument {
  /**
   * Letter portrait by default; pass pageWidth 792 / pageHeight 612 for
   * landscape. `palette` (see printPalette) colours the header and headings.
   */
  constructor({ heading, logo = null, homeUrl = SITE_URL, pageWidth = 612, pageHeight = 792, margin = 48, palette = PRINT_PALETTES.gismap, header = true }) {
    Object.assign(this, { heading, logo, homeUrl, pageWidth, pageHeight, margin, palette, header });
    this.colors = { ...PDF_COLORS, accent: pdfColor(palette.accent), soft: pdfColor(palette.soft) };
    this.pages = [];
    this.page = null;
    this.y = 0;
    this.newPage();
  }

  /** The top of the page body, below the header band and page heading. */
  get top() {
    return this.pageHeight - 132;
  }

  /**
   * Starts a page. `width` and `height` change the page size from this page on (such as a
   * landscape map page after portrait text); `header: false` leaves this page bare.
   */
  newPage({ width = this.pageWidth, height = this.pageHeight, header = this.header } = {}) {
    // The header band mirrors the QR cards: the skin's dark band, an edge stripe,
    // the mark, "GISMap" over a spaced "ONLINE". It links to the site.
    this.pageWidth = width;
    this.pageHeight = height;
    const { margin: left, pageWidth, pageHeight, palette } = this;
    if (!header) {
      // A bare page, for templates that draw their own design.
      this.page = { commands: [], images: [], links: [], viewports: [], width, height };
      this.pages.push(this.page);
      this.y = pageHeight - this.margin;
      return;
    }
    const band = pageHeight - 88;
    const wordmark = brandWordmark();
    this.page = { commands: [
      `${pdfColor(palette.band)} rg ${left} ${band} ${pageWidth - left * 2} 44 re f`,
      `${pdfColor(palette.edge)} rg ${left} ${band} 4 44 re f`,
      `${pdfColor(palette.brand)} rg BT /F2 15 Tf ${left + 52} ${band + 25} Td (${pdfSafeText(wordmark.primary)}) Tj ET`,
      `${pdfColor(palette.edge)} rg BT /F2 7.5 Tf 2.2 Tc ${left + 53} ${band + 11} Td (${pdfSafeText(wordmark.secondary)}) Tj ET 0 Tc`,
      `${this.colors.accent} rg BT /F2 11 Tf ${left} ${band - 22} Td (${pdfSafeText(this.heading)}) Tj ET`,
    ], images: [], links: [], viewports: [], width, height };
    if (this.logo) {
      this.page.images.push({ name: "ImLogo", asset: this.logo });
      this.page.commands.push(`q 36 0 0 36 ${left + 12} ${band + 4} cm /ImLogo Do Q`);
    }
    if (this.homeUrl) this.addLink([left, band, left + 212, band + 44], this.homeUrl);
    this.pages.push(this.page);
    this.y = this.top;
  }

  /** A bold "gismap.online" that opens the site, right-aligned at y (in the bottom margin by default) on the current page. */
  addSiteLink(y = 22, { size = 8, color = this.colors.accent } = {}) {
    const width = 60;
    return this.addTextAt("gismap.online", { x: this.pageWidth - this.margin - width, y, width, size, color, bold: true, link: SITE_URL, bottom: 0 });
  }

  /** Makes a rectangle [x1, y1, x2, y2] on the current page open a URL. */
  addLink(rect, url) {
    if (url) this.page.links.push({ rect: rect.map((value) => Number(value).toFixed(2)), url });
  }

  /**
   * Georeferences a rectangle { x, y, width, height } (points, from the lower left) of the
   * current page that shows a north-up Web Mercator map of `extent`. Returns whether it could.
   */
  georeference(rect, extent, { name = "Map" } = {}) {
    const viewport = geoViewport(rect, extent, name);
    if (viewport) this.page.viewports.push(viewport);
    return Boolean(viewport);
  }

  gap(points) {
    this.y -= points;
  }

  /** Wrapped text. With `link`, each line is underlined and opens the URL. */
  addLines(text, { size = 10, leading = 15, color = PDF_COLORS.ink, bold = false, maxChars = 91, link = null } = {}) {
    wrap(text, maxChars).forEach((line) => {
      if (this.y < this.margin + leading) this.newPage();
      const lineColor = link ? PDF_COLORS.link : color;
      this.page.commands.push(`${lineColor} rg BT /F${bold ? 2 : 1} ${size} Tf ${this.margin} ${this.y} Td (${pdfSafeText(line)}) Tj ET`);
      if (link) {
        // Helvetica averages about half the font size per character.
        const width = Math.min(this.pageWidth - this.margin * 2, line.length * size * 0.52);
        this.page.commands.push(`${lineColor} RG 0.6 w ${this.margin} ${this.y - 1.6} m ${(this.margin + width).toFixed(2)} ${this.y - 1.6} l S`);
        this.addLink([this.margin, this.y - 3, this.margin + width, this.y + size], link);
      }
      this.y -= leading;
    });
  }

  /** Wrapped text in a box of its own (a column of a landscape slide). Returns the y below it. */
  addTextAt(text, { x, y, width, size = 10, leading = size * 1.45, color = PDF_COLORS.ink, bold = false, link = null, bottom = this.margin } = {}) {
    const maxChars = Math.max(8, Math.floor(width / (size * 0.5)));
    let lineY = y;
    for (const line of wrap(text, maxChars)) {
      if (lineY < bottom) break;
      const lineColor = link ? PDF_COLORS.link : color;
      this.page.commands.push(`${lineColor} rg BT /F${bold ? 2 : 1} ${size} Tf ${x.toFixed(2)} ${lineY.toFixed(2)} Td (${pdfSafeText(line)}) Tj ET`);
      if (link) this.addLink([x, lineY - 3, x + Math.min(width, line.length * size * 0.52), lineY + size], link);
      lineY -= leading;
    }
    return lineY;
  }

  /**
   * An image fitted inside a box, centred; returns the drawn rectangle. With `geo` (a map
   * extent) the map is georeferenced: the whole image, or the asset's `mapBox`
   * ({ x, y, w, h } in image pixels from the top left) when the map sits in a frame.
   */
  addImageAt(asset, { x, y, width, height, link = null, border = null, geo = null } = {}) {
    if (!asset?.bytes?.length) return null;
    const scale = Math.min(width / asset.width, height / asset.height);
    const drawWidth = asset.width * scale;
    const drawHeight = asset.height * scale;
    const left = x + (width - drawWidth) / 2;
    const bottom = y - height + (height - drawHeight) / 2;
    const name = `Im${this.pages.length}x${this.page.images.length}`;
    this.page.images.push({ name, asset });
    this.page.commands.push(`q ${drawWidth.toFixed(2)} 0 0 ${drawHeight.toFixed(2)} ${left.toFixed(2)} ${bottom.toFixed(2)} cm /${name} Do Q`);
    if (border) this.page.commands.push(`${pdfColor(border)} RG 1.5 w ${left.toFixed(2)} ${bottom.toFixed(2)} ${drawWidth.toFixed(2)} ${drawHeight.toFixed(2)} re S`);
    if (link) this.addLink([left, bottom, left + drawWidth, bottom + drawHeight], link);
    if (geo) {
      const box = asset.mapBox || { x: 0, y: 0, w: asset.width, h: asset.height };
      this.georeference({ x: left + box.x * scale, y: bottom + (asset.height - box.y - box.h) * scale, width: box.w * scale, height: box.h * scale }, geo);
    }
    return { x: left, y: bottom, width: drawWidth, height: drawHeight };
  }

  /** A filled rectangle in a palette colour ("#rrggbb"). */
  fillRect(x, y, width, height, hex) {
    this.page.commands.push(`${pdfColor(hex)} rg ${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f`);
  }

  heading2(text) {
    this.addLines(text, { size: 13, leading: 18, color: this.colors.accent, bold: true });
  }

  /** Places an image at full text width (or narrower to respect maxHeight), starting a page if it does not fit. */
  addImage(asset, { maxHeight = 360, gapAfter = 18, link = null, maxWidth: widthLimit = null } = {}) {
    if (!asset?.bytes?.length) return;
    const maxWidth = widthLimit ?? this.pageWidth - (this.margin * 2);
    const ratio = asset.height / asset.width;
    const imageHeight = Math.min(maxHeight, maxWidth * ratio);
    const imageWidth = imageHeight / ratio;
    if (this.y - imageHeight < this.margin) this.newPage();
    const name = `Im${this.pages.length}x${this.page.images.length}`;
    this.page.images.push({ name, asset });
    this.page.commands.push(`q ${imageWidth.toFixed(2)} 0 0 ${imageHeight.toFixed(2)} ${this.margin} ${(this.y - imageHeight).toFixed(2)} cm /${name} Do Q`);
    if (link) this.addLink([this.margin, this.y - imageHeight, this.margin + imageWidth, this.y], link);
    this.y -= imageHeight + gapAfter;
  }

  /**
   * A ruled table. `columns` are { label, width } in points (summing to the text
   * width); cells wrap within their column and rows move to a new page whole,
   * repeating the header.
   */
  addTable(columns, rows, { size = 7, leading = 9, padding = 4 } = {}) {
    const charsFor = (width) => Math.max(4, Math.floor((width - padding * 2) / (size * 0.5)));
    const cellLines = (value, width) => wrap(value, charsFor(width)).flatMap((line) => {
      const max = charsFor(width);
      const chunks = [];
      for (let index = 0; index < line.length; index += max) chunks.push(line.slice(index, index + max));
      return chunks.length ? chunks : [""];
    });
    const drawRow = (cells, { header = false } = {}) => {
      const lines = cells.map((value, index) => cellLines(value, columns[index].width));
      const height = Math.max(...lines.map((cell) => cell.length)) * leading + padding * 2;
      if (this.y - height < this.margin) {
        this.newPage();
        if (!header) drawRow(columns.map((column) => column.label), { header: true });
      }
      const top = this.y;
      if (header) this.page.commands.push(`${this.colors.soft} rg ${this.margin} ${(top - height).toFixed(2)} ${this.pageWidth - this.margin * 2} ${height.toFixed(2)} re f`);
      let x = this.margin;
      lines.forEach((cell, index) => {
        cell.forEach((line, lineIndex) => {
          this.page.commands.push(`${header ? this.colors.accent : PDF_COLORS.ink} rg BT /F${header ? 2 : 1} ${size} Tf ${(x + padding).toFixed(2)} ${(top - padding - size - lineIndex * leading).toFixed(2)} Td (${pdfSafeText(line)}) Tj ET`);
        });
        x += columns[index].width;
      });
      this.page.commands.push(`0.75 0.80 0.78 RG 0.5 w ${this.margin} ${(top - height).toFixed(2)} m ${this.pageWidth - this.margin} ${(top - height).toFixed(2)} l S`);
      this.y = top - height;
    };
    drawRow(columns.map((column) => column.label), { header: true });
    rows.forEach((row) => drawRow(row.map((value) => String(value ?? ""))));
    this.y -= 12;
  }

  toBlob() {
    const objects = [null];
    const reserve = () => { objects.push(""); return objects.length - 1; };
    const setObject = (id, value) => { objects[id] = value; };
    const catalogId = reserve();
    const infoId = reserve();
    const pagesId = reserve();
    const regularFontId = reserve();
    const boldFontId = reserve();
    setObject(regularFontId, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
    setObject(boldFontId, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
    const imageIds = new Map();
    const imageObject = (asset) => {
      if (imageIds.has(asset)) return imageIds.get(asset);
      const imageId = reserve();
      const header = textEncoder.encode(`<< /Type /XObject /Subtype /Image /Width ${asset.width} /Height ${asset.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${asset.bytes.length} >>\nstream\n`);
      const footer = textEncoder.encode("\nendstream");
      const bytes = new Uint8Array(header.length + asset.bytes.length + footer.length);
      bytes.set(header);
      bytes.set(asset.bytes, header.length);
      bytes.set(footer, header.length + asset.bytes.length);
      setObject(imageId, bytes);
      imageIds.set(asset, imageId);
      return imageId;
    };
    const pageIds = this.pages.map((currentPage) => {
      const stream = currentPage.commands.join("\n");
      const contentId = reserve();
      setObject(contentId, `<< /Length ${textEncoder.encode(stream).length} >>\nstream\n${stream}\nendstream`);
      const pageId = reserve();
      const xObjects = currentPage.images.map(({ name, asset }) => `/${name} ${imageObject(asset)} 0 R`).join(" ");
      const annotations = currentPage.links.map(({ rect, url }) => {
        const annotationId = reserve();
        setObject(annotationId, `<< /Type /Annot /Subtype /Link /Rect [${rect.join(" ")}] /Border [0 0 0] /A << /S /URI /URI (${pdfUri(url)}) >> >>`);
        return `${annotationId} 0 R`;
      });
      const viewports = currentPage.viewports?.length ? ` /VP [${currentPage.viewports.join(" ")}]` : "";
      setObject(pageId, `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${currentPage.width ?? this.pageWidth} ${currentPage.height ?? this.pageHeight}] /Resources << /Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R >>${xObjects ? ` /XObject << ${xObjects} >>` : ""} >>${annotations.length ? ` /Annots [${annotations.join(" ")}]` : ""}${viewports} /Contents ${contentId} 0 R >>`);
      return pageId;
    });
    setObject(pagesId, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
    // Geospatial viewports are Adobe's extension level 3 to PDF 1.7 (now ISO 32000-2).
    const geospatial = this.pages.some((currentPage) => currentPage.viewports?.length);
    setObject(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R${geospatial ? " /Extensions << /ADBE << /BaseVersion /1.7 /ExtensionLevel 3 >> >>" : ""} >>`);
    const name = pdfSafeText(brandName());
    setObject(infoId, `<< /Title (${pdfSafeText(this.heading || brandName())}) /Author (${name}) /Creator (${name}) /Producer (${name}) >>`);
    const chunks = [textEncoder.encode(`%PDF-${geospatial ? "1.7" : "1.4"}\n%????\n`)];
    let length = chunks[0].length;
    const offsets = [0];
    objects.slice(1).forEach((object, index) => {
      offsets[index + 1] = length;
      const head = textEncoder.encode(`${index + 1} 0 obj\n`);
      const body = typeof object === "string" ? textEncoder.encode(object) : object;
      const tail = textEncoder.encode("\nendobj\n");
      chunks.push(head, body, tail);
      length += head.length + body.length + tail.length;
    });
    const xrefOffset = length;
    chunks.push(textEncoder.encode(`xref\n0 ${objects.length}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`));
    return new Blob(chunks, { type: "application/pdf" });
  }
}
