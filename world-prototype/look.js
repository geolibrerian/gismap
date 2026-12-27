// How World looks: the site's interface skins (js/skin-catalog.js), here for the panels and buttons only. The 3D view keeps its own colours.
import { DEFAULT_SKIN, INTERFACE_SKINS, applyInterfaceSkin, normalizeSkin, normalizeSkinColors, resolveSkinTheme, setSkinThemeResolver, skinGalleryMarkup, skinTone } from "../js/skin-catalog.js?v=0.110.0-skins";

/** World's own choice: { skin, colors: { [skin]: { primary, secondary, tertiary } } }. The map keeps its skin with its project. */
export const LOOK_KEY = "gismap-online:world-look:v1";
/** Light or dark is one setting for the whole site, so it is read from and written to the map's display settings. */
export const DISPLAY_KEY = "gismap-online:display:v1";

const read = (storage, key) => { try { const value = JSON.parse(storage?.getItem(key)); return value && typeof value === "object" ? value : {}; } catch { return {}; } };
const write = (storage, key, value) => { try { storage?.setItem(key, JSON.stringify(value)); } catch { /* Private browsing: kept until the page closes. */ } };
const known = (id) => INTERFACE_SKINS.some((skin) => skin.id === id);

/** The skin an address asks for, or null. World's links and the map's Map engine menu can name one. */
export function skinInAddress(hash) {
  const id = new URLSearchParams(String(hash || "").replace(/^#/, "")).get("skin");
  return known(id) ? id : null;
}
/** The skin to start with: the address's, else the one last chosen in World, else the site's own. */
export const startingSkin = ({ hash = "", storage = null } = {}) => skinInAddress(hash) || normalizeSkin(read(storage, LOOK_KEY).skin);
export const savedColors = (storage) => Object.fromEntries(Object.entries(read(storage, LOOK_KEY).colors || {}).map(([id, colors]) => [id, normalizeSkinColors(colors)]).filter(([id, colors]) => known(id) && colors));
export const saveLook = (storage, { skin, colors = {} }) => write(storage, LOOK_KEY, { skin: normalizeSkin(skin), colors });

/** Light or dark for a skin, from the display settings the map saves. */
export function toneOf(skin, storage, prefersDark = false) {
  const { appearance, skinAppearance } = read(storage, DISPLAY_KEY);
  return resolveSkinTheme(skin, { houseTheme: appearance === "system" ? (prefersDark ? "dark" : "light") : appearance, choices: skinAppearance });
}
/** Saves light or dark for one skin, and leaves every other display setting as it was. */
export function saveTone(storage, skin, tone) {
  const settings = read(storage, DISPLAY_KEY), id = normalizeSkin(skin);
  write(storage, DISPLAY_KEY, skinTone(id) === "auto" ? { ...settings, appearance: tone } : { ...settings, skinAppearance: { ...settings.skinAppearance, [id]: tone } });
}

/* ---------------- On the page ---------------- */
const ACCENTS = [["primary", "Primary", "--green"], ["secondary", "Secondary", "--green-2"], ["tertiary", "Tertiary", "--amber"]];
const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/>', MOON = '<path d="M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10Z"/>';
const listeners = new Set();
let current = DEFAULT_SKIN, colors = {}, tones = {}, storage = null;
const prefersDark = () => matchMedia("(prefers-color-scheme: dark)").matches;
const tone = (skin) => tones[skin] || toneOf(skin, storage, prefersDark());

/** The skin in use, for World's links. */
export const skinNow = () => current;
/** Calls back whenever another skin is chosen. */
export const onSkin = (listener) => listeners.add(listener);

function wear(skin, palettes = colors) {
  applyInterfaceSkin(skin, { colors: palettes[skin] });
  const dark = document.documentElement.dataset.theme === "dark", button = document.getElementById("theme"), label = dark ? "Switch to light" : "Switch to dark";
  if (button) { button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${dark ? SUN : MOON}</svg>`; button.title = label; button.setAttribute("aria-label", label); }
}
/** Puts a skin on for this visit, as a map link asks, without saving it. */
export function wearSkin(id) { if (known(id) && id !== current) choose(id); }
function choose(skin) { current = skin; wear(skin); listeners.forEach((listener) => listener(skin)); }
/** Light or dark, kept for this visit even where nothing can be saved. */
function setTone(skin, value) { tones = { ...tones, [skin]: value }; saveTone(storage, skin, value); }

const hex = (value) => {
  const text = value.trim(), rgb = text.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (/^#[0-9a-f]{6}$/i.test(text)) return text;
  if (/^#[0-9a-f]{3}$/i.test(text)) return `#${[...text.slice(1)].map((digit) => digit + digit).join("")}`;
  return rgb ? `#${rgb.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, "0")).join("")}` : "#000000";
};

/** The map's skin dialog, without its map colours. Closing it any way but Apply puts the old look back. */
export function openSkins({ camera = null, layers = [] } = {}) {
  const dialog = document.getElementById("skins"), palettes = structuredClone(colors), draftTones = {}, before = { tones };
  let chosen = current, applied = false;
  const card = ({ id, label, description }, reason) => `<button type="button" class="skin-card skin-card--${id}${id === chosen ? " is-selected" : ""}" data-skin-id="${id}" aria-pressed="${id === chosen}"><span class="skin-mini"><i></i><b></b><em></em><small></small></span><strong>${label}</strong><small>${reason || description}</small></button>`;
  dialog.innerHTML = `<form method="dialog" class="dialog__shell">
    <header class="dialog__header"><div><span class="eyebrow">Appearance</span><h2 id="skins-title" tabindex="-1">Interface Skin</h2></div><button class="icon-button" value="cancel" aria-label="Close">×</button></header>
    <div class="dialog__content"><div class="presentation-picker"><p class="form-note">Choose a look for World's panels and buttons. The 3D view stays as it is.</p>
      <fieldset class="tones"><legend class="hidden">Light or dark</legend><button type="button" class="button--secondary" data-tone="light">Light</button><button type="button" class="button--secondary" data-tone="dark">Dark</button></fieldset>
      <fieldset class="skin-gallery"><legend>Interface skin</legend>${skinGalleryMarkup({ selected: chosen, camera, layers, card })}</fieldset>
      <fieldset class="skin-customize"><legend>Customize skin colors</legend><p class="form-note">Adjust this skin's accents. Colors are saved for World in this browser.</p><div>${ACCENTS.map(([key, label]) => `<label><span>${label}</span><input type="color" data-accent="${key}" aria-label="${label} color"></label>`).join("")}</div><button type="button" class="button--quiet" data-reset>Reset colors</button></fieldset>
    </div></div>
    <footer class="dialog__actions"><button value="cancel" class="button--secondary">Cancel</button><button value="apply" class="button--primary">Apply</button></footer></form>`;
  const all = (selector) => dialog.querySelectorAll(selector);
  const preview = () => {
    tones = { ...before.tones, ...draftTones }; wear(chosen, palettes);
    all("[data-skin-id]").forEach((entry) => { const on = entry.dataset.skinId === chosen; entry.classList.toggle("is-selected", on); entry.setAttribute("aria-pressed", String(on)); });
    all("[data-tone]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.tone === document.documentElement.dataset.theme)));
    const style = getComputedStyle(document.documentElement);
    for (const [key, , token] of ACCENTS) dialog.querySelector(`[data-accent="${key}"]`).value = hex(style.getPropertyValue(token));
  };
  dialog.onclick = ({ target }) => {
    const skin = target.closest("[data-skin-id]")?.dataset.skinId, value = target.closest("[data-tone]")?.dataset.tone;
    if (skin) chosen = skin; else if (value) draftTones[chosen] = value; else if (target.closest("[data-reset]")) delete palettes[chosen]; else return;
    preview();
  };
  dialog.oninput = ({ target }) => { if (!target.dataset.accent) return; palettes[chosen] = Object.fromEntries([...all("[data-accent]")].map((field) => [field.dataset.accent, field.value])); wear(chosen, palettes); };
  dialog.onsubmit = ({ submitter }) => { applied = submitter?.value === "apply"; };
  dialog.onclose = () => {
    tones = before.tones;
    if (applied) { colors = palettes; for (const [skin, value] of Object.entries(draftTones)) setTone(skin, value); saveLook(storage, { skin: chosen, colors }); choose(chosen); } else wear(current);
    dialog.innerHTML = "";
  };
  preview(); dialog.returnValue = ""; dialog.showModal(); dialog.querySelector("#skins-title").focus();
}

function start() {
  try { storage = localStorage; } catch { /* Private browsing. */ }
  setSkinThemeResolver(tone);
  colors = savedColors(storage); choose(startingSkin({ hash: location.hash, storage }));
  addEventListener("hashchange", () => wearSkin(skinInAddress(location.hash)));
  // The map, open in another tab, can change light and dark.
  addEventListener("storage", ({ key }) => { if (key === DISPLAY_KEY) { tones = {}; wear(current); } });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => wear(current));
  document.getElementById("theme").addEventListener("click", () => { setTone(current, document.documentElement.dataset.theme === "dark" ? "light" : "dark"); wear(current); });
}
if (globalThis.document) start();
