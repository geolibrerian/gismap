// Dashboard looks: fonts, colors and effects on top of the base theme mode.
// Everything here is chosen from fixed lists or checked as #rrggbb, so a file,
// a link or an agent can never put its own CSS or a font address into the page.
// Pure functions, so the schema, share links and tests can use them headless.

const SANS = "system-ui, sans-serif", SERIF = "Georgia, 'Times New Roman', serif", MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** Font choices. `google` is the css2 family spec, loaded only when the font is used. */
export const FONTS = Object.freeze({
  "system-sans": { label: "System sans", group: "Sans", stack: SANS },
  "dm-sans": { label: "DM Sans", group: "Sans", stack: `"DM Sans", ${SANS}`, google: "DM+Sans:wght@400;500;600;700" },
  inter: { label: "Inter", group: "Sans", stack: `"Inter", ${SANS}`, google: "Inter:wght@400;500;600;700" },
  "ibm-plex-sans": { label: "IBM Plex Sans", group: "Sans", stack: `"IBM Plex Sans", ${SANS}`, google: "IBM+Plex+Sans:wght@400;500;600;700" },
  "space-grotesk": { label: "Space Grotesk", group: "Sans", stack: `"Space Grotesk", ${SANS}`, google: "Space+Grotesk:wght@400;500;600;700" },
  "barlow-condensed": { label: "Barlow Condensed", group: "Sans", stack: `"Barlow Condensed", ${SANS}`, google: "Barlow+Condensed:wght@400;500;600;700" },
  rajdhani: { label: "Rajdhani", group: "Sans", stack: `"Rajdhani", ${SANS}`, google: "Rajdhani:wght@400;500;600;700" },
  "system-serif": { label: "System serif", group: "Serif", stack: SERIF },
  newsreader: { label: "Newsreader", group: "Serif", stack: `"Newsreader", ${SERIF}`, google: "Newsreader:opsz,wght@6..72,400;6..72,600" },
  "playfair-display": { label: "Playfair Display", group: "Serif", stack: `"Playfair Display", ${SERIF}`, google: "Playfair+Display:wght@400;600;700" },
  "source-serif": { label: "Source Serif", group: "Serif", stack: `"Source Serif 4", ${SERIF}`, google: "Source+Serif+4:opsz,wght@8..60,400;8..60,600" },
  "libre-baskerville": { label: "Libre Baskerville", group: "Serif", stack: `"Libre Baskerville", ${SERIF}`, google: "Libre+Baskerville:wght@400;700" },
  "system-mono": { label: "System mono", group: "Mono", stack: MONO },
  "ibm-plex-mono": { label: "IBM Plex Mono", group: "Mono", stack: `"IBM Plex Mono", ${MONO}`, google: "IBM+Plex+Mono:wght@400;500;600" },
  "jetbrains-mono": { label: "JetBrains Mono", group: "Mono", stack: `"JetBrains Mono", ${MONO}`, google: "JetBrains+Mono:wght@400;500;700" },
  "space-mono": { label: "Space Mono", group: "Mono", stack: `"Space Mono", ${MONO}`, google: "Space+Mono:wght@400;700" },
  "share-tech-mono": { label: "Share Tech Mono", group: "Mono", stack: `"Share Tech Mono", ${MONO}`, google: "Share+Tech+Mono" },
  vt323: { label: "VT323 (terminal)", group: "Mono", stack: `"VT323", ${MONO}`, google: "VT323" },
  oswald: { label: "Oswald", group: "Display", stack: `"Oswald", ${SANS}`, google: "Oswald:wght@400;500;600" },
  "bebas-neue": { label: "Bebas Neue", group: "Display", stack: `"Bebas Neue", ${SANS}`, google: "Bebas+Neue" },
  orbitron: { label: "Orbitron", group: "Display", stack: `"Orbitron", ${SANS}`, google: "Orbitron:wght@400;600;700" },
  "saira-stencil": { label: "Saira Stencil", group: "Display", stack: `"Saira Stencil One", ${SANS}`, google: "Saira+Stencil+One" },
  "black-ops-one": { label: "Black Ops One (stencil)", group: "Display", stack: `"Black Ops One", ${SANS}`, google: "Black+Ops+One" },
  "special-elite": { label: "Special Elite (typewriter)", group: "Display", stack: `"Special Elite", ${SERIF}`, google: "Special+Elite" },
});

/** Where each font applies. */
export const FONT_ROLES = Object.freeze({ title: "Titles", body: "Text and labels", numbers: "Numbers" });

/** The colors a look can set; anything left out comes from the theme mode. */
export const COLOR_ROLES = Object.freeze({ background: "Background", surface: "Widgets", text: "Text", muted: "Quiet text", line: "Lines and borders", accent: "Accent: bars and lines", highlight: "Highlight: selection" });

export const EFFECTS = Object.freeze({
  texture: Object.freeze({ label: "Background texture", values: { none: "None", dots: "Dot screen", grid: "Grid", scanlines: "Scan lines" }, fallback: "none" }),
  frame: Object.freeze({ label: "Widget borders", values: { solid: "Solid", dashed: "Dashed", none: "None" }, fallback: "solid" }),
  corners: Object.freeze({ label: "Corners", values: { theme: "Theme", square: "Square", round: "Round" }, fallback: "theme" }),
  titles: Object.freeze({ label: "Titles", values: { normal: "As written", caps: "Spaced capitals" }, fallback: "normal" }),
  glow: Object.freeze({ label: "Glow", values: { off: "Off", on: "On" }, fallback: "off" }),
  mapTint: Object.freeze({ label: "Map", values: { off: "As styled", tint: "Tinted to the accent" }, fallback: "off" }),
});

const HEX = /^#[0-9a-f]{6}$/i;

/** Ready-made looks. Each one sets a mode and a complete style. */
export const LOOKS = Object.freeze({
  radar: {
    label: "Radar scope", description: "Amber on black, mono type, a dot screen and a tinted map.", mode: "dark",
    fonts: { title: "share-tech-mono", body: "ibm-plex-mono", numbers: "share-tech-mono" },
    colors: { background: "#0a0804", surface: "#110d06", text: "#f5c15c", muted: "#b48a3c", line: "#6b5020", accent: "#f2a93b", highlight: "#ffe08a" },
    effects: { texture: "dots", frame: "dashed", corners: "square", titles: "caps", glow: "on", mapTint: "tint" },
  },
  terminal: {
    label: "Terminal", description: "Phosphor green, a terminal face and scan lines.", mode: "dark",
    fonts: { title: "vt323", body: "jetbrains-mono", numbers: "vt323" },
    colors: { background: "#020a04", surface: "#04120a", text: "#7dff9b", muted: "#3fae5f", line: "#1d5a2f", accent: "#39ff6a", highlight: "#d4ff4f" },
    effects: { texture: "scanlines", frame: "solid", corners: "square", titles: "caps", glow: "on", mapTint: "tint" },
  },
  blueprint: {
    label: "Blueprint", description: "White lines on drafting blue, condensed type and a grid.", mode: "dark",
    fonts: { title: "barlow-condensed", body: "ibm-plex-sans", numbers: "jetbrains-mono" },
    colors: { background: "#123a66", surface: "#164576", text: "#eef5ff", muted: "#a9c4e6", line: "#6f98c9", accent: "#bfe1ff", highlight: "#ffd166" },
    effects: { texture: "grid", frame: "dashed", corners: "square", titles: "caps", glow: "off", mapTint: "off" },
  },
  journal: {
    label: "Field journal", description: "Warm paper, book serifs and ink-brown charts.", mode: "light",
    fonts: { title: "playfair-display", body: "source-serif", numbers: "libre-baskerville" },
    colors: { background: "#efe6d2", surface: "#f8f1e1", text: "#2f251a", muted: "#776650", line: "#cbb994", accent: "#8a4b2a", highlight: "#c08a2e" },
    effects: { texture: "none", frame: "solid", corners: "theme", titles: "normal", glow: "off", mapTint: "off" },
  },
  bulletin: {
    label: "Bulletin", description: "Newsprint white, poster headlines and a signal-red accent.", mode: "light",
    fonts: { title: "bebas-neue", body: "inter", numbers: "oswald" },
    colors: { background: "#f4f3ef", surface: "#ffffff", text: "#141414", muted: "#5d5d5d", line: "#1a1a1a", accent: "#d7261e", highlight: "#f0b400" },
    effects: { texture: "none", frame: "solid", corners: "square", titles: "caps", glow: "off", mapTint: "off" },
  },
  stencil: {
    label: "Stencil", description: "Olive drab, stencil titles and a typewriter body.", mode: "dark",
    fonts: { title: "black-ops-one", body: "special-elite", numbers: "saira-stencil" },
    colors: { background: "#1f2316", surface: "#282d1c", text: "#e8e2c4", muted: "#a9a383", line: "#555b3c", accent: "#c9b458", highlight: "#e86f3a" },
    effects: { texture: "grid", frame: "solid", corners: "square", titles: "caps", glow: "off", mapTint: "off" },
  },
});

/**
 * Cleans a style from a file, link or agent: unknown fonts, bad colors and
 * unknown effect values are dropped, so the result is always safe to apply.
 * Returns { fonts, colors, effects, look } with only the parts that are set.
 */
export function normalizeStyle(input = {}) {
  const source = input && typeof input === "object" ? input : {};
  const fonts = {}, colors = {}, effects = {};
  for (const role of Object.keys(FONT_ROLES)) if (Object.hasOwn(FONTS, source.fonts?.[role] ?? "")) fonts[role] = source.fonts[role];
  for (const role of Object.keys(COLOR_ROLES)) if (HEX.test(source.colors?.[role] ?? "")) colors[role] = source.colors[role].toLowerCase();
  for (const [name, effect] of Object.entries(EFFECTS)) {
    const value = source.effects?.[name];
    if (typeof value === "string" && Object.hasOwn(effect.values, value) && value !== effect.fallback) effects[name] = value;
  }
  const look = Object.hasOwn(LOOKS, source.look ?? "") ? source.look : null;
  return { fonts, colors, effects, ...(look ? { look } : {}) };
}

/** True when a style changes nothing. */
export function isPlainStyle(style) {
  return !style || !Object.keys(style.fonts || {}).length && !Object.keys(style.colors || {}).length && !Object.keys(style.effects || {}).length;
}

/** A look's mode and style, ready for the document. */
export function lookStyle(id) {
  const look = LOOKS[id];
  if (!look) return null;
  return { mode: look.mode, style: normalizeStyle({ ...structuredClone(look), look: id }) };
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255).map((c) => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Basemaps that are dark already; a tinted map is flipped when it and the look disagree. */
export function isDarkBasemap(id) {
  return /dark|fiord|night|imagery|satellite|hybrid/i.test(String(id || ""));
}

/** Contrast ratio between two #rrggbb colors. */
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Black or white, whichever reads better on the color. */
export function textOn(hex) {
  return contrast(hex, "#000000") >= contrast(hex, "#ffffff") ? "#000000" : "#ffffff";
}

const COLOR_VARS = { background: "--dash-bg", surface: "--dash-surface", text: "--dash-ink", muted: "--dash-muted", line: "--dash-line", accent: "--dash-accent", highlight: "--dash-highlight" };
const FONT_VARS = { title: "--dash-font-title", body: "--dash-font-body", numbers: "--dash-font-numbers" };

/** Every custom property a style can set, so a page can clear them all. */
export const STYLE_VARS = Object.freeze([...Object.values(COLOR_VARS), ...Object.values(FONT_VARS), "--dash-accent-strong", "--dash-on-accent"]);
export const COLOR_VAR = Object.freeze({ ...COLOR_VARS });

/**
 * What the page needs to show a style: CSS custom properties, data attributes
 * for the effects, and the font families to load.
 */
export function styleOutput(style) {
  const clean = normalizeStyle(style);
  const vars = {};
  for (const [role, value] of Object.entries(clean.colors)) vars[COLOR_VARS[role]] = value;
  if (clean.colors.accent) {
    vars["--dash-accent-strong"] = clean.colors.accent;
    vars["--dash-on-accent"] = textOn(clean.colors.accent);
  }
  for (const [role, key] of Object.entries(clean.fonts)) vars[FONT_VARS[role]] = FONTS[key].stack;
  const attributes = Object.fromEntries(Object.keys(EFFECTS).map((name) => [name, clean.effects[name] || EFFECTS[name].fallback]));
  const families = [...new Set(Object.values(clean.fonts).map((key) => FONTS[key].google).filter(Boolean))];
  return { vars, attributes, families };
}

/** Readability warnings for the editor: text and accent against the backgrounds. */
export function styleWarnings(style, base = {}) {
  const colors = { ...base, ...(style?.colors || {}) };
  const warnings = [];
  const check = (fore, back, minimum, message) => {
    if (HEX.test(colors[fore] || "") && HEX.test(colors[back] || "") && contrast(colors[fore], colors[back]) < minimum) warnings.push(message);
  };
  check("text", "surface", 4.5, "Text is hard to read on the widget color.");
  check("text", "background", 4.5, "Text is hard to read on the background.");
  check("muted", "surface", 3, "Quiet text is hard to read on the widget color.");
  check("accent", "surface", 3, "The accent is hard to see on the widget color.");
  return warnings;
}

/** The Google Fonts stylesheet address for a set of families, or null. */
export function fontsHref(families) {
  const list = [...new Set(families)].filter((family) => Object.values(FONTS).some((font) => font.google === family)).sort();
  return list.length ? `https://fonts.googleapis.com/css2?${list.map((family) => `family=${family}`).join("&")}&display=swap` : null;
}
