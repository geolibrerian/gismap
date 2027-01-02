import { setLabel, t } from './i18n/index.js?v=0.131.0-discover-language';
import { optionName } from './map-option-names.js?v=0.131.0-discover-language';
import { panelName, panelToggleText } from './panel-names.js?v=0.131.0-discover-language';
import { basemapsForEngine, basemapEntry } from './basemap-catalog.js?v=0.121.0-skin-name';
import { modeOffered } from './embed-options.js?v=0.131.0-discover-language';
import { createWorkspacePreferences } from './workspace-preferences.js?v=2';

// One icon family for the shell; all icon-only buttons also have accessible names.
const paths = {
  explore: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  notes: '<path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/>',
  draw: '<path d="m14 5 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 14Z"/>',
  briefs: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-4 0h8M7 8h10M7 12h6"/>',
  tours: '<circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M9 6h6a4 4 0 0 1 0 8H9a4 4 0 0 0-4 4h10"/>',
  cinematic: '<path d="M3 8h18v12H3zM3 8l3-5h3l-3 5m3 0 3-5h3l-3 5m3 0 3-5h3l-3 5M9 12l5 3-5 3z"/>',
  print: '<path d="M7 8V3h10v5M7 17H4v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7h-3M7 14h10v7H7z"/>',
  ai: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z"/>',
  welcome: '<path d="m3 10 9-7 9 7v10H3zM9 20v-6h6v6"/>',
  settings: '<path d="M4 7h16M4 17h16"/><circle cx="8" cy="7" r="3"/><circle cx="16" cy="17" r="3"/>',
  moon: '<path d="M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10Z"/>',
  north: '<path d="m12 3 6 17-6-4-6 4Z"/>',
};
export const workspaceIcon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.explore}</svg>`;
const read = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const save = (key, value) => { try { localStorage.setItem(key, value); } catch { /* Private browsing still works. */ } };
const workspacePanels = { layers: ['layers-panel'], explore: ['places-panel', 'bookmarks-panel', 'intelligence-panel'], notes: ['observations-panel'], draw: ['draw-panel'] };

/** Reuses live controls rather than cloning forms, listeners or map canvases. */
export function initializeFieldworkWorkspace({ ui, action, showSidebar, theme, setPanelVisibility = () => {}, classic = () => false }) {
  const app = document.querySelector('#app');
  const sidebar = document.querySelector('#sidebar');
  const brand = sidebar.querySelector('.brand');
  const menu = sidebar.querySelector('.menu-bar');
  const discover = menu.querySelector('.menu-bar__discover');
  const discoverHome = discover ? (() => {
    const marker = document.createComment('discover control home');
    discover.before(marker);
    return { node: discover, marker };
  })() : null;
  const search = document.querySelector('.place-search-combobox');
  const homes = [brand, menu, search].map(node => { const marker = document.createComment('fieldwork control home'); node.before(marker); return { node, marker }; });
  const header = document.createElement('header');
  header.className = 'studio-header';
  setLabel("shell:panel.workspace", { defaultValue: "GISMap Online workspace" }, header, "aria-label");
  header.innerHTML = '<div class="studio-header__search"></div><button type="button" class="studio-header__project" title="Project details and export" data-i18n-title="workspace:project.details"></button><button type="button" class="studio-theme" title="Switch to Observatory" aria-label="Switch to Observatory">' + workspaceIcon('moon') + '</button><button type="button" class="studio-share button--primary" data-i18n="workspace:header.share">Share</button>';
  const rail = document.createElement('nav');
  rail.className = 'workspace-rail';
  rail.setAttribute('aria-label', 'Workspaces');
  rail.dataset.i18nAriaLabel = 'workspace:rail.label';
  // [id, translation key, English]; tests/i18n-locales.test.mjs matches each pair to locales/en.
  const railItems = [['explore', 'workspace:rail.explore', 'Explore'], ['layers', 'workspace:rail.layers', 'Layers'], ['notes', 'workspace:rail.notes', 'Notes & tasks'], ['draw', 'workspace:rail.draw', 'Draw'], ['briefs', 'workspace:rail.briefs', 'Briefings'], ['tours', 'workspace:rail.tours', 'Tours'], ['cinematic', 'workspace:rail.cinematic', 'Cinematic mode'], ['print', 'workspace:rail.print', 'Print Editor'], ['ai', 'workspace:rail.ai', 'Ask GISMap Online']];
  rail.innerHTML = railItems.map(([id, key, label]) => `<button type="button" data-workspace="${id}" aria-label="${label}" title="${label}" data-i18n-aria-label="${key}" data-i18n-title="${key}" aria-pressed="false">${workspaceIcon(id)}<span data-i18n="${key}">${label}</span></button>`).join('') + `<button type="button" class="workspace-rail__welcome" aria-label="Open welcome panel" title="Open welcome panel" data-i18n-aria-label="workspace:rail.welcome" data-i18n-title="workspace:rail.welcome" aria-controls="welcome-panel" aria-expanded="false">${workspaceIcon('welcome')}<span data-i18n="workspace:rail.welcomeShort">Welcome · open anytime</span></button><button type="button" class="workspace-rail__settings" aria-label="Display settings" title="Display settings" data-i18n-aria-label="settings:display.title" data-i18n-title="settings:display.title">${workspaceIcon('settings')}<span data-i18n="workspace:rail.settings">Settings</span></button>`;
  // Every workspace can be put away from the same place; the rail brings it back.
  const collapse = document.createElement('button');
  collapse.type = 'button'; collapse.className = 'workspace-collapse'; collapse.title = 'Collapse workspace';
  collapse.setAttribute('aria-label', 'Collapse workspace');
  collapse.dataset.i18nAriaLabel = collapse.dataset.i18nTitle = 'workspace:tabs.collapse';
  collapse.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m14 6-6 6 6 6"/></svg>';
  collapse.addEventListener('click', () => { showSidebar(false); rail.querySelector('[data-workspace][aria-pressed="true"]')?.focus(); });
  sidebar.querySelector('.sidebar__footer').append(collapse);
  const resizer = document.createElement('div');
  resizer.className = 'workspace-resizer';
  resizer.tabIndex = 0; resizer.setAttribute('role', 'separator'); resizer.setAttribute('aria-label', 'Resize workspace'); resizer.dataset.i18nAriaLabel = 'workspace:tabs.resize'; resizer.setAttribute('aria-orientation', 'vertical');
  sidebar.append(resizer);
  const basemaps = document.createElement('section');
  basemaps.className = 'workspace-basemaps';
  basemaps.innerHTML = '<label class="field"><span data-i18n="workspace:layers.basemap">Basemap</span><select aria-label="Basemap" data-i18n-aria-label="workspace:layers.basemap"></select></label>';
  document.querySelector('#layers-panel > .panel__body').append(basemaps);
  const basemapSelect = basemaps.querySelector('select');
  basemapSelect.addEventListener('change', () => Promise.resolve(ui.mapController.setBasemap(basemapSelect.value)).catch(error => ui.error(error.message)));
  // The engine can change under the open page; the list is always the drawing engine's own.
  let basemapEngine = null;
  const syncBasemap = () => { const engine = ui.mapController.getEngineId(); if (engine !== basemapEngine) { basemapEngine = engine; basemapSelect.replaceChildren(...basemapsForEngine(engine).map(item => { const option = new Option(optionName(item.label), item.id); if (item.id === 'skin') option.dataset.i18n = 'menu:map.matchSkin'; return option; })); } const id = ui.mapController.getBasemapId(); const entry = basemapEntry(id); basemapSelect.value = [...basemapSelect.options].some(option => option.value === id) ? id : entry?.[ui.mapController.getEngineId()] || ''; };
  syncBasemap();
  ['map:ready','map:basemap-changed'].forEach(event => ui.events.subscribe(event, syncBasemap));
  header.querySelector('.studio-share').addEventListener('click', () => action('share-export'));
  header.querySelector('.studio-header__project').addEventListener('click', () => action('project-details'));
  header.querySelector('.studio-theme').addEventListener('click', theme);
  rail.querySelector('.workspace-rail__settings').addEventListener('click', () => action('tools-display'));
  const welcomeButton = rail.querySelector('.workspace-rail__welcome');
  let welcomeWasOpen = false;
  let welcomeIntroduced = false;
  let welcomeCueTimer;
  const syncWelcome = () => {
    const open = document.querySelector('#welcome-panel')?.hidden === false;
    welcomeButton.setAttribute('aria-expanded', String(open));
    // The first time the panel is put away, show where it went.
    if (welcomeWasOpen && !open && !welcomeIntroduced) {
      welcomeIntroduced = true;
      welcomeButton.classList.add('is-introduced');
      clearTimeout(welcomeCueTimer);
      welcomeCueTimer = setTimeout(() => welcomeButton.classList.remove('is-introduced'), 5000);
    }
    welcomeWasOpen = open;
  };
  welcomeButton.addEventListener('click', () => { welcomeButton.classList.remove('is-introduced'); action('welcome-toggle'); });
  ui.events.subscribe('welcome:visibility-changed', syncWelcome);
  document.body.append(header, rail);
  let storage = null;
  try { storage = globalThis.localStorage; } catch { /* Session-only layout. */ }
  const preferences = createWorkspacePreferences(storage, read('gismap:workspace', 'layers'));
  // A workspace this address does not offer (?modes=) gives way to Layers; the saved choice stays.
  const offered = id => (id === 'notes' && !modeOffered('notes') ? 'layers' : id);
  let selected = offered(preferences.snapshot().selected);
  const layoutControls = document.createElement('details');
  layoutControls.className = 'workspace-layout-controls';
  layoutControls.innerHTML = '<summary data-i18n="workspace:layout.title">Workspace layout</summary><p data-i18n="workspace:layout.help">Pin panels to keep them visible as you switch workspaces.</p><button type="button" data-layout-restore data-i18n="workspace:layout.previous">Previous workspace</button><button type="button" data-layout-reset data-i18n="workspace:layout.reset">Reset workspace</button>';
  sidebar.querySelector('.sidebar__footer').before(layoutControls);
  const pinButtons = new Map();
  sidebar.querySelectorAll('.sidebar__scroll > .panel').forEach(panel => {
    const summary = panel.querySelector(':scope > summary');
    if (!summary || !Object.values(workspacePanels).flat().includes(panel.id)) return;
    const pin = document.createElement('button');
    pin.type = 'button'; pin.className = 'workspace-pin';
    pin.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="workspace-pin__head" d="M16 3 21 8l-3 1-3 5v3l-2 2-8-8 2-2h3l5-3z"/><path d="m9 15-5 5"/></svg>';
    pin.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      const pinned = preferences.snapshot().pinned.includes(panel.id);
      preferences.pin(panel.id, !pinned);
      if (!pinned) panel.open = true;
      syncPanels();
    });
    summary.append(pin); pinButtons.set(panel.id, pin);
  });
  layoutControls.querySelector('[data-layout-restore]').addEventListener('click', () => {
    if (preferences.restore()) { selected = offered(preferences.snapshot().selected); showSidebar(true); syncPanels(); }
  });
  layoutControls.querySelector('[data-layout-reset]').addEventListener('click', () => {
    preferences.reset(); selected = offered(preferences.snapshot().selected); showSidebar(true); syncPanels();
  });
  const select = id => {
    // Choosing a workspace replaces the introduction, including one reopened from the rail.
    if (document.querySelector('#welcome-panel')?.hidden === false) action('welcome-dismiss');
    if (id === 'ai') { action('tools-assistant'); return; }
    if (id === 'print') { action('export-pdf-editor'); return; }
    if (id === 'briefs' || id === 'tours') {
      showSidebar(true);
      if (id === currentWorkspace()) return;
      document.querySelector(`.desktop-workflows-menu [data-mobile-workflow="${id === 'briefs' ? 'briefing' : 'tours'}"]`)?.click();
      return;
    }
    if (id === 'cinematic') {
      if (app.dataset.presentation === 'cinematic') {
        showSidebar(true);
        document.querySelector('[data-cinematic-play]')?.focus();
      } else action('mode-cinematic');
      return;
    }
    if (!workspacePanels[id]) return;
    // Return from a narrative workspace through its existing router.
    if (app.dataset.presentation && app.dataset.presentation !== 'standard') document.querySelector('.desktop-workflows-menu [data-mobile-workflow="map"]')?.click();
    preferences.select(id); selected = preferences.snapshot().selected; save('gismap:workspace', selected);
    for (const panelId of workspacePanels[id]) if (document.getElementById(panelId)?.classList.contains('is-sidebar-optional-hidden')) setPanelVisibility(panelId, true, false);
    showSidebar(true);
    syncPanels();
    if (id === 'explore') document.querySelector('#place-query')?.focus();
  };
  const sidebarShown = () => !document.body.classList.contains('sidebar-collapsed');
  const currentWorkspace = () => {
    const mode = app.dataset.presentation;
    return !mode || mode === 'standard' ? selected : { briefing: 'briefs', atlas: 'tours', cinematic: 'cinematic' }[mode] || '';
  };
  rail.querySelectorAll('[data-workspace]').forEach(button => button.addEventListener('click', () => {
    // The open workspace's own button puts it away. The welcome panel covers it, so that goes first.
    const welcomeOpen = document.querySelector('#welcome-panel')?.hidden === false;
    if (button.dataset.workspace === currentWorkspace() && sidebarShown() && !welcomeOpen) showSidebar(false);
    else select(button.dataset.workspace);
  }));
  const syncRail = () => rail.querySelectorAll('[data-workspace]').forEach(button => {
    const current = button.dataset.workspace === currentWorkspace();
    button.setAttribute('aria-pressed', String(current));
    if (current) button.setAttribute('aria-expanded', String(sidebarShown()));
    else button.removeAttribute('aria-expanded');
  });
  let shown = sidebarShown();
  new MutationObserver(() => { if (shown !== sidebarShown()) { shown = sidebarShown(); syncRail(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  function syncPanels() {
    const active = document.body.classList.contains('fieldwork-desktop');
    if (active) document.body.dataset.navigationLayout = 'studio';
    const standard = !app.dataset.presentation || app.dataset.presentation === 'standard';
    const layout = preferences.snapshot();
    sidebar.dataset.workspace = selected;
    const own = workspacePanels[selected].map(id => document.getElementById(id)).filter(Boolean);
    const emptied = own.every(panel => panel.classList.contains('is-sidebar-optional-hidden'));
    sidebar.querySelectorAll('.sidebar__scroll > .panel').forEach(panel => {
      const pinned = layout.pinned.includes(panel.id);
      const visible = workspacePanels[selected].includes(panel.id) || pinned;
      panel.classList.toggle('workspace-hidden', active && standard && !visible);
      if (active && standard && visible && (pinned || emptied)) panel.classList.remove('is-sidebar-optional-hidden');
      if (active && standard && visible && !panel.classList.contains('is-sidebar-optional-hidden')) panel.open = true;
    });
    if (active) syncPanelMenu();
    pinButtons.forEach((button, id) => {
      const pinned = layout.pinned.includes(id);
      button.setAttribute('aria-pressed', String(pinned));
      button.title = button.ariaLabel = pinned
        ? t("shell:panel.unpin", { defaultValue: "Unpin {{panel}}", panel: panelName(id) })
        : t("shell:panel.pin", { defaultValue: "Pin {{panel}}", panel: panelName(id) });
    });
    layoutControls.querySelector('[data-layout-restore]').disabled = !layout.previous;
    ui.events.publish('context:workspace-changed', { workspace: selected, pinnedPanels: layout.pinned });
    syncRail();
  }
  const sync = () => {
    // Classic mode keeps the pre-Fieldwork desktop layout: sidebar brand, menu bar and search.
    const active = !ui.mobileMedia.matches && app.dataset.applicationLayout !== 'globe' && !classic();
    document.body.classList.toggle('fieldwork-desktop', active);
    header.hidden = rail.hidden = collapse.hidden = resizer.hidden = !active;
    if (active) {
      header.prepend(brand, menu);
      header.querySelector('.studio-header__search').append(search);
      if (discoverHome) header.querySelector('.studio-share').before(discoverHome.node);
    } else {
      if (discoverHome) discoverHome.marker.after(discoverHome.node);
      homes.forEach(({node,marker}) => marker.after(node));
    }
    syncPanels();
    if (!active) syncPanelMenu(false);
    document.documentElement.classList.remove('layout-pending');
    requestAnimationFrame(() => ui.mapController.resize());
  };
  ui.mobileMedia.addEventListener('change', sync);
  new MutationObserver(sync).observe(app, { attributes: true, attributeFilter: ['data-application-layout','data-presentation'] });
  const syncProject = () => { header.querySelector('.studio-header__project').textContent = document.querySelector('#project-name').textContent; };
  new MutationObserver(syncProject).observe(document.querySelector('#project-name'), { childList: true, subtree: true, characterData: true });
  const syncTheme = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    const button = header.querySelector('.studio-theme');
    const house = (document.documentElement.dataset.skin || 'gismap') === 'gismap';
    button.title = button.ariaLabel = house ? t("shell:theme.house", { defaultValue: "Switch to {{theme}}", theme: dark ? 'Fieldwork' : 'Observatory' })
      : dark ? t("shell:theme.light", { defaultValue: "Switch to light mode" }) : t("shell:theme.dark", { defaultValue: "Switch to dark mode" });
    button.setAttribute('aria-pressed', String(dark));
  };
  new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme','data-skin'] });
  const setWidth = (value, keep = true) => {
    const width = Math.max(320, Math.min(480, window.innerWidth * .4, value));
    document.body.style.setProperty('--workspace-width', `${width}px`);
    resizer.setAttribute('aria-valuenow', String(Math.round(width)));
    resizer.setAttribute('aria-valuemin','320'); resizer.setAttribute('aria-valuemax',String(Math.min(480, Math.floor(window.innerWidth * .4))));
    if (keep) save('gismap:workspace-width', String(width));
    ui.mapController.resize();
  };
  // A 52 px rail and a 304 px panel leave the map 60% of a 1024 × 768 window.
  // Earlier versions stored their 372 px default on every visit, so that value was not a choice.
  const savedWidth = Number(read('gismap:workspace-width', '356'));
  setWidth(savedWidth && savedWidth !== 372 ? savedWidth : 356, false);
  resizer.addEventListener('pointerdown', event => { resizer.setPointerCapture(event.pointerId); });
  resizer.addEventListener('pointermove', event => { if (resizer.hasPointerCapture(event.pointerId)) setWidth(event.clientX); });
  resizer.addEventListener('pointerup', event => { if (resizer.hasPointerCapture(event.pointerId)) resizer.releasePointerCapture(event.pointerId); });
  resizer.addEventListener('keydown', event => { if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return; event.preventDefault(); const width = sidebar.getBoundingClientRect().width; setWidth(event.key === 'Home' ? 320 : event.key === 'End' ? 480 : width + (event.key === 'ArrowRight' ? 16 : -16)); });
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && document.body.classList.contains('fieldwork-desktop')) { event.preventDefault(); document.querySelector('#place-query').focus(); }
    if (event.key === 'Escape') document.querySelectorAll('.map-camera-menu[open]').forEach(menu => { menu.open = false; menu.querySelector('summary').focus(); });
  });
  const dimension = document.querySelector('[data-camera-dimension]');
  const syncDimension = () => { const is3d = (ui.mapController.getViewState()?.tilt || 0) > 5; dimension.textContent = is3d ? '2D' : '3D'; dimension.title = dimension.ariaLabel = is3d ? t("shell:nav.to2d", { defaultValue: "Switch to 2D view" }) : t("shell:nav.to3d", { defaultValue: "Switch to 3D view" }); dimension.setAttribute('aria-pressed', String(is3d)); };
  dimension.addEventListener('click', () => ui.mapController.setView({ tilt: (ui.mapController.getViewState()?.tilt || 0) > 5 ? 0 : 55 }, { animate: !matchMedia('(prefers-reduced-motion: reduce)').matches }).catch(error => ui.error(error.message)));
  ['view:stationary','map:ready'].forEach(event => ui.events.subscribe(event, syncDimension));
  syncProject(); syncTheme(); syncWelcome(); sync();
  // These names are built from the panel, the skin or the view, so they are written again in a new language.
  globalThis.addEventListener('gismap:interface-language', () => { basemapEngine = null; syncBasemap(); syncTheme(); syncDimension(); syncPanels(); if (!document.body.classList.contains('fieldwork-desktop')) syncPanelMenu(false); });
  // The Modes → Panels controls act on what the side panel shows: a panel from
  // another workspace is pinned here; one from this workspace is hidden in place.
  function panelShown(id) {
    const panel = document.getElementById(id);
    return Boolean(panel && !panel.hidden && !panel.classList.contains('workspace-hidden') && !panel.classList.contains('is-sidebar-optional-hidden'));
  }
  // On desktop, place search lives in the header; the Places panel only holds recent places.
  function syncPanelMenu(active = true) {
    document.querySelectorAll('[data-sidebar-panel-toggle]').forEach(button => {
      const id = button.dataset.sidebarPanelToggle;
      if (id === 'places-panel' && active) {
        button.textContent = t("shell:panel.searchPlaces", { defaultValue: "Search places" });
        button.removeAttribute('aria-pressed');
        return;
      }
      // Phones use the optional-panel model, so labels follow that flag there.
      const shown = active ? panelShown(id) && !document.body.classList.contains('sidebar-collapsed') : !document.getElementById(id)?.classList.contains('is-sidebar-optional-hidden');
      button.textContent = panelToggleText(id, shown);
      button.setAttribute('aria-pressed', String(shown));
    });
  }
  function togglePanel(id) {
    const panel = document.getElementById(id);
    if (!panel) return;
    if (id === 'places-panel') { showSidebar(true); document.querySelector('#place-query')?.focus(); return; }
    const pinned = preferences.snapshot().pinned.includes(id);
    if (panelShown(id) && !document.body.classList.contains('sidebar-collapsed')) {
      const others = [...sidebar.querySelectorAll('.sidebar__scroll > .panel')].filter(other => other.id !== id && other.id !== 'places-panel' && panelShown(other.id));
      if (pinned) preferences.pin(id, false);
      // Hiding the last visible panel would leave an empty dock; collapse it instead.
      if (!others.length && !pinned) { showSidebar(false); syncPanelMenu(); return; }
      if (workspacePanels[selected].includes(id) || !pinned) setPanelVisibility(id, false);
      syncPanels();
      return;
    }
    if (app.dataset.presentation && app.dataset.presentation !== 'standard') document.querySelector('.desktop-workflows-menu [data-mobile-workflow="map"]')?.click();
    if (!workspacePanels[selected].includes(id)) preferences.pin(id, true);
    setPanelVisibility(id, true);
    showSidebar(true);
    syncPanels();
    panel.open = true;
    requestAnimationFrame(() => panel.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  }
  menu.querySelector('.desktop-workflows-menu > .menu__trigger')?.addEventListener('click', () => syncPanelMenu(document.body.classList.contains('fieldwork-desktop')));
  return { select, syncPanels, togglePanel, refresh: sync, layout: () => preferences.snapshot() };
}
