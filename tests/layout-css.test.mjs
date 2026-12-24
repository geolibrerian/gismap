import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../css/app.css", import.meta.url), "utf8");

assert.match(css, /grid-template-rows:\s*auto auto minmax\(0, 1fr\) auto/);
assert.match(css, /\.sidebar__scroll\s*\{[^}]*overflow-y:\s*auto/s);
assert.match(css, /\.sidebar__scroll::-webkit-scrollbar-thumb/);
assert.match(css, /:root\[data-skin="gismap"\]\[data-theme="dark"\][\s\S]*--scrollbar-thumb:/);
assert.match(css, /\.utility-content \.esri-elevation-profile/);
// The welcome panel is centred over the map, beside the open side panel.
assert.match(css, /body:not\(\.sidebar-collapsed\) \.welcome-panel\s*\{[^}]*left:\s*calc\(var\(--sidebar\) \+ \(100% - var\(--sidebar\)\) \/ 2\)/s);
assert.match(css, /@media \(max-width: 640px\)[\s\S]*body:not\(\.sidebar-collapsed\) \.welcome-panel\s*\{\s*display:\s*none;/);
assert.match(css, /@media \(max-width: 880px\)[\s\S]*body\.sidebar-collapsed \.app-shell\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/);
assert.match(css, /@media \(min-width: 641px\) and \(max-width: 880px\)[\s\S]*body\.utility-panel-open:not\(\.sidebar-collapsed\) \.sidebar/);
assert.match(css, /body\.sidebar-collapsed\.utility-panel-open \.utility-panel\s*\{[^}]*inset:\s*auto 0 0/s);
assert.match(css, /body\.mobile-map-tools-open \.map-nav\s*\{[^}]*display:grid/s);
assert.match(css, /\.mobile-panel-nav\s*\{[^}]*overflow-x:\s*auto/s);
assert.match(css, /grid-template-areas:\s*"mobile-content"/);
assert.match(css, /body\.insights-open\[data-insights-position="dock-top"\] (?:#app )?\.map-workspace/);
assert.match(css, /body\.table-open\[data-table-position="dock-top"\] \.table-dialog/);
assert.match(css, /body\.table-open\[data-table-position="dock-top"\] \.table-dialog\s*\{\s*inset:\s*var\(--mobile-brand-height\) 0 auto/, "On phones the attribute table opens below the app header.");
// On desktop the docked attribute table opens below the app header, which reserves the same space for the page.
const fieldwork = await readFile(new URL("../css/fieldwork.css", import.meta.url), "utf8");
assert.match(css, /\[data-table-position="dock-left"\] \.table-dialog\s*\{\s*inset:\s*var\(--studio-header-height, 0px\) auto 0 /);
assert.match(css, /\[data-table-position="dock-right"\] \.table-dialog\s*\{\s*inset:\s*var\(--studio-header-height, 0px\) 0 0 auto/);
assert.match(css, /\[data-table-position="dock-top"\] \.table-dialog\s*\{\s*inset:\s*var\(--studio-header-height, 0px\) 0 auto /);
assert.match(fieldwork, /body\.fieldwork-desktop \{ --studio-header-height: 56px; padding-top: var\(--studio-header-height\); \}/);
assert.match(fieldwork, /:is\(\.briefing-presenting,\.shared-tour-only,\.shared-embed\) \{ --studio-header-height: 0px; padding-top: 0; \}/, "Modes without the header leave no gap above the table.");
// Both files read the saved position, so a position missing from one is lost when the table is resized.
const positions = await Promise.all(["../js/ui.js", "../js/attribute-table.js"].map(async (path) => (await readFile(new URL(path, import.meta.url), "utf8")).match(/const TABLE_POSITIONS = new Set\((\[[^\]]*\])\)/)?.[1]));
assert.ok(positions[0]?.includes("dock-top"));
assert.equal(positions[1], positions[0]);
assert.match(css, /body\[data-insights-position\] \.insights-overlay\s*\{[^}]*inset:\s*0 auto [^;]*0;[^}]*width:\s*var\(--insights-overlay-width, 33\.333%\)/s, "Mobile Map Insight is a left side panel, one third of the map wide.");
assert.match(css, /body\.insights-expanded\[data-insights-position\] \.insights-overlay\s*\{[^}]*width:\s*100%/s, "Mobile Map Insight expands to full screen.");
assert.match(css, /@media \(max-width: 640px\)[\s\S]*\.map-workspace,\s*#viewDiv\s*\{[^}]*touch-action:\s*none;/);
assert.match(css, /\.insight-tabs\s*\{[^}]*order:\s*2/s);
assert.match(css, /\.app-dialog--docked \.dialog__content\s*\{[^}]*overflow-y:auto/s, "Docked chapter authoring must keep its form scrollable.");
assert.match(css, /body\.sidebar-collapsed #app\[data-presentation="atlas"\] \.atlas-chapter-overlay\s*\{[^}]*left:70px/s, "The Atlas title must clear the reopen-sidebar control.");
assert.match(css, /body\.mobile-presentation-panel-open \.utility-panel\s*\{[^}]*height:60dvh[^}]*grid-template-rows:auto minmax\(0,1fr\)/s, "Mobile presentation editing must use a scrollable sixty-percent sheet.");
assert.match(css, /body\.mobile-presentation-panel-open :is\(\.atlas-chapter-description,\.mobile-presentation-controls\)/, "Mobile editing must hide lower tour overlays behind it while preserving the chapter heading.");
assert.match(css, /body\.mobile-atlas-presenting :is\([^}]*\.mobile-panel-nav[^}]*\.mobile-menu-drawer/s, "Mobile Atlas presentation must hide general workspace navigation.");
assert.match(css, /\.sidebar__open\[hidden\]\s*\{[^}]*display:none!important/s, "The desktop panel opener must remain hidden in the restored mobile workspace.");
assert.match(css, /body\.shared-tour-only :is\([^}]*\.sidebar[^}]*\.mobile-panel-nav[^}]*\.map-nav/s, "Tour-only links must hide the GIS authoring and navigation interface.");
assert.match(css, /body\.shared-tour-only \.mobile-presentation-controls\s*\{[^}]*bottom:calc\(10px \+ env\(safe-area-inset-bottom\)\)/s, "Tour-only mobile playback controls must sit at the bottom safe area.");
assert.match(css, /\.app-dialog:has\(\.application-builder\)\s*\{[^}]*980px/s, "Dashboard settings should use a usable modal width.");
assert.match(css, /\.application-builder\s*\{[^}]*container-type:inline-size/s, "Docked dashboard settings must respond to their panel width.");
assert.match(css, /#app\[data-application-preset\]\s*\{[^}]*color:var\(--ink\)/s, "Application skins must explicitly apply readable foreground colors.");
