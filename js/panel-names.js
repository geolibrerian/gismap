// The side panels' names, and the text of the menu items that show and hide them.
import { t } from "./i18n/index.js?v=0.130.0-assistant-reports";

export const DOCKABLE_PANELS = Object.freeze({ places: "Places", bookmarks: "Bookmarks", draw: "Draw", intelligence: "Intelligence", layers: "Layers", observations: "Notes & Tasks" });
// The panels' own headings, so a menu item names a panel as its heading does.
const KEYS = Object.freeze({ places: "workspace:places.title", bookmarks: "workspace:bookmarks.title", draw: "workspace:draw.title", intelligence: "workspace:intel.title", layers: "workspace:rail.layers", observations: "workspace:notes.title" });

/** A panel's name in the interface language. `id` may be the panel element's id, such as "draw-panel". */
export function panelName(id) {
  const name = String(id).replace(/-panel$/, "");
  return KEYS[name] ? t(KEYS[name], { defaultValue: DOCKABLE_PANELS[name] }) : name;
}

/** What Modes → Panels says for a panel that is shown or not. */
export const panelToggleText = (id, shown) => (shown
  ? t("shell:panel.hide", { defaultValue: "Hide {{panel}} panel", panel: panelName(id) })
  : t("shell:panel.add", { defaultValue: "Add {{panel}} panel", panel: panelName(id) }));
