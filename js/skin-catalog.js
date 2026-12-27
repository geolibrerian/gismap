import { DATA_SKINS, skinsForLayers } from "./data-skins.js?v=0.110.0-skins";
import { PLACE_SKINS, SKIN_REGIONS, skinsForPlace } from "./place-skins.js?v=0.110.0-skins";

/**
 * Interface skins are complete visual systems. Exactly one skin is active for
 * the whole document — map workspace, presentations, mobile navigation,
 * sheets and dialogs — so the interface never mixes two looks at once.
 *
 * Every skin renders light or dark. "gismap" (Fieldwork / Observatory)
 * follows the Light/Dark/System appearance setting; every other skin opens in
 * its native tone and remembers its own light/dark choice. The counterpart
 * palettes live in css/fieldwork.css. Skins inspired by a map's subject or
 * its place come from js/data-skins.js, js/place-skins.js and
 * css/place-data-skins.css.
 */
export const DEFAULT_SKIN = "gismap";

export const INTERFACE_SKINS = Object.freeze([
  Object.freeze({ id: "gismap", label: "Fieldwork / Observatory", description: "Chalk and pine · light / dark studio", tone: "auto" }),
  Object.freeze({ id: "clean-light", label: "Clean Light", description: "Modern analytical workspace", tone: "light" }),
  Object.freeze({ id: "dark-analytical", label: "Midnight", description: "Quiet professional night interface", tone: "dark" }),
  Object.freeze({ id: "tidal-95", label: "Pacific ’94", description: "Classic digital cartography", tone: "light" }),
  Object.freeze({ id: "portolan", label: "Copperplate", description: "Historical atlas and field journal", tone: "light" }),
  Object.freeze({ id: "velvet-orbit", label: "Velvet Orbit", description: "Editorial presentation", tone: "dark" }),
  Object.freeze({ id: "violet-circuit", label: "Violet Circuit", description: "Operational console", tone: "dark" }),
  Object.freeze({ id: "highway", label: "Highway", description: "Clean technical map console", tone: "light" }),
  Object.freeze({ id: "steeler", label: "Steeler", description: "Soft striped field journal", tone: "light" }),
  Object.freeze({ id: "slice", label: "Slice", description: "Geological pink and warm brown", tone: "light" }),
  Object.freeze({ id: "wavelength", label: "Wavelength", description: "Warm signal lines on charcoal", tone: "dark" }),
  Object.freeze({ id: "connect", label: "Connect", description: "Bright yellow and playful teal", tone: "light" }),
  Object.freeze({ id: "trade-desk", label: "Trade Desk", description: "Editorial paper with commodity inks", tone: "light" }),
  ...DATA_SKINS,
  ...PLACE_SKINS,
]);

/** The skins as every list shows them: the standard set, map subjects, then one group per continent. */
export const SKIN_GROUPS = Object.freeze([
  Object.freeze({ id: "standard", label: "Standard", skins: Object.freeze(INTERFACE_SKINS.filter(({ region }) => !region)) }),
  ...[{ id: "data", label: "Map subjects" }, ...SKIN_REGIONS].map(({ id, label }) => Object.freeze({ id, label, skins: Object.freeze(INTERFACE_SKINS.filter(({ region }) => region === id)) })),
]);

const SKIN_IDS = new Set(INTERFACE_SKINS.map(({ id }) => id));

export const normalizeSkin = (value) => {
  const id = value === "retro-print" ? "portolan" : value;
  return SKIN_IDS.has(id) ? id : DEFAULT_SKIN;
};

export const skinOptionsMarkup = (selected = DEFAULT_SKIN) => SKIN_GROUPS
  .map(({ label: group, skins }) => `<optgroup label="${group}">${skins.map(({ id, label }) => `<option value="${id}"${id === selected ? " selected" : ""}>${label}</option>`).join("")}</optgroup>`)
  .join("");

/**
 * Up to three skins that suit a map, best first: what its visible layers are
 * about, then where it is. One place keeps its seat when the map has many
 * subjects. Each comes with a short `reason`.
 */
export function skinsForMap({ camera = null, layers = [] } = {}) {
  const places = skinsForPlace(camera);
  const subjects = skinsForLayers(layers, { limit: places.length ? 2 : 3 });
  return [...subjects, ...places].slice(0, 3);
}

const suggestionsMarkup = ({ camera, layers, card }) => {
  const suggested = skinsForMap({ camera, layers }).map(({ id, reason }) => card(INTERFACE_SKINS.find((skin) => skin.id === id), reason));
  return suggested.length ? `<section class="skin-group skin-group--map"><h3>For this map</h3><div class="skin-picker">${suggested.join("")}</div></section>` : "";
};

/**
 * The skin gallery: up to three skins that suit the map in view, then every
 * skin in folds, one open at a time, starting with the selected skin's group.
 * `card(skin, reason)` draws one skin; `reason` is set only for suggestions.
 * A suggestion is an offer: nothing here changes the skin.
 */
export function skinGalleryMarkup({ selected = DEFAULT_SKIN, camera = null, layers = [], card }) {
  const active = normalizeSkin(selected);
  return `<div data-skin-suggestions>${suggestionsMarkup({ camera, layers, card })}</div>${SKIN_GROUPS.map(({ id: group, label, skins }) => `<details class="skin-group skin-group--${group}" name="skin-group"${skins.some(({ id }) => id === active) ? " open" : ""}><summary><span>${label}</span><span class="skin-group__colors" aria-hidden="true">${skins.slice(0, 4).map(({ id }) => `<i class="skin-card--${id}"></i>`).join("")}</span><small>${skins.length === 1 ? "1 skin" : `${skins.length} skins`}</small></summary><div class="skin-picker">${skins.map((skin) => card(skin)).join("")}</div></details>`).join("")}`;
}

/** What can change the suggestions while a gallery is open: a map that is still loading, mostly. */
const SUGGESTION_EVENTS = ["view:stationary", "layer:added", "layer:removed", "layer:changed", "layers:reset"];

/**
 * Keep "For this map" current in the gallery `find()` returns (null while none
 * is open). `options()` gives what skinGalleryMarkup takes. Returns a function
 * that stops it.
 */
export function followSkinSuggestions({ events, find, options }) {
  let drawn = null;
  let host = null;
  const refresh = () => {
    const current = find()?.querySelector("[data-skin-suggestions]") || null;
    if (!current) return;
    const markup = suggestionsMarkup(options());
    const ids = skinsForMap(options()).map(({ id }) => id).join();
    if (current !== host) { host = current; drawn = [...current.querySelectorAll(".skin-card")].map((entry) => entry.dataset.skinId).join(); }
    if (ids === drawn) return;
    drawn = ids;
    // Someone on a suggestion with the keyboard stays on it if it is still offered.
    const focused = current.contains(document.activeElement) ? document.activeElement.dataset.skinId : null;
    current.innerHTML = markup;
    if (focused) current.querySelector(`[data-skin-id="${focused}"]`)?.focus();
  };
  const subscriptions = SUGGESTION_EVENTS.map((topic) => events.subscribe(topic, refresh));
  return () => subscriptions.forEach((subscription) => subscription.remove());
}

export const skinTone = (skin) => INTERFACE_SKINS.find(({ id }) => id === normalizeSkin(skin))?.tone || "light";

/** The light/dark rendering of a skin: house appearance for "gismap", otherwise the skin's saved choice or native tone. */
export const resolveSkinTheme = (skin, { houseTheme = "light", choices = {} } = {}) => {
  const id = normalizeSkin(skin);
  const tone = skinTone(id);
  if (tone === "auto") return houseTheme === "dark" ? "dark" : "light";
  return choices?.[id] === "dark" || choices?.[id] === "light" ? choices[id] : tone;
};

// The app registers how skins resolve (it owns the saved settings); without it,
// skins render in their native tone and the house skin follows data-theme.
let themeResolver = null;
// Without a resolver, data-theme holds the house appearance until another skin
// replaces it; keep it so returning to the house skin restores it.
const houseThemes = new WeakMap();
export const setSkinThemeResolver = (resolver) => { themeResolver = typeof resolver === "function" ? resolver : null; };

/** Resolve whether a skin renders dark, given the user's appearance theme. */
export const skinIsDark = (skin, theme = "light") => (themeResolver ? themeResolver(normalizeSkin(skin)) : resolveSkinTheme(skin, { houseTheme: theme })) === "dark";

/**
 * Apply one skin to the whole document. Tokens live on :root so elements
 * outside #app (bottom navigation, dialogs, toasts) share the same look.
 */
export const normalizeSkinColors = (colors) => {
  if (!colors || typeof colors !== "object") return null;
  const result = {};
  for (const key of ["primary", "secondary", "tertiary"]) {
    if (typeof colors[key] === "string" && /^#[0-9a-f]{6}$/i.test(colors[key])) result[key] = colors[key];
  }
  return Object.keys(result).length ? result : null;
};

export const applyInterfaceSkin = (skin, { documentRef = globalThis.document, colors = null } = {}) => {
  const root = documentRef?.documentElement;
  if (!root) return normalizeSkin(skin);
  const id = normalizeSkin(skin);
  const previous = root.dataset.skin;
  if (!previous || skinTone(previous) === "auto") houseThemes.set(root, root.dataset.theme);
  root.dataset.skin = id;
  // Subject and place skins carry a header band; the region marks them for css/place-data-skins.css.
  const region = INTERFACE_SKINS.find((entry) => entry.id === id)?.region;
  if (region) root.dataset.skinRegion = region;
  else delete root.dataset.skinRegion;
  const palette = normalizeSkinColors(colors);
  for (const [key, token] of [["primary", "--green"], ["secondary", "--green-2"], ["tertiary", "--amber"]]) {
    if (palette?.[key]) root.style.setProperty?.(token, palette[key]);
    else root.style.removeProperty?.(token);
  }
  const theme = themeResolver ? themeResolver(id) : resolveSkinTheme(id, { houseTheme: houseThemes.get(root) ?? root.dataset.theme });
  root.dataset.theme = theme;
  const dark = theme === "dark";
  root.style.colorScheme = dark ? "dark" : "light";
  documentRef.body?.classList?.toggle("calcite-mode-dark", dark);
  const app = documentRef.querySelector?.("#app");
  if (app) app.dataset.presentationSkin = id;
  return id;
};
