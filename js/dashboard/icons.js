// Dashboard Studio's line icons: one 24-pixel grid, one stroke weight, drawn in
// the current text colour so they follow every skin and theme. Decorative: the
// button or heading that holds one carries the words.

const PATHS = {
  // Widgets
  map: '<path d="M9 4.5 3.5 6.5v13L9 17.5l6 2 5.5-2v-13L15 6.5z"/><path d="M9 4.5v13M15 6.5v13"/>',
  metric: '<path d="M4.5 19a8.5 8.5 0 1 1 15 0"/><path d="m12 14.5 3.6-4.6"/><circle cx="12" cy="14.5" r="1.4"/>',
  "bar-chart": '<path d="M4 4v16h16"/><path d="M8 7.5h8M8 12h11M8 16h5" stroke-width="2.6"/>',
  "line-chart": '<path d="M4 4v16h16"/><path d="m7.5 15 3.5-4.5 3 2.5 5-6.5"/>',
  table: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10"/>',
  text: '<path d="M5 6h14M5 10.5h14M5 15h14M5 19.5h8"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="8.8" cy="9.5" r="1.5"/><path d="m4 17 5-4.5 3.5 3 3-2.5 4.5 4"/>',
  filter: '<path d="M4 5.5h16l-6.2 7.2v5.8l-3.6-2v-3.8z"/>',
  bookmarks: '<path d="M6.5 4h11v16L12 16l-5.5 4z"/>',
  tour: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8"/>',
  briefing: '<rect x="3.5" y="4.5" width="17" height="11.5" rx="2"/><path d="M12 16v3M8.5 20.5 12 19l3.5 1.5M7.5 8.5h6M7.5 12h9"/>',
  // Toolbar
  undo: '<path d="M8.5 5 4.5 9l4 4"/><path d="M5 9h9a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="m15.5 5 4 4-4 4"/><path d="M19 9h-9a5 5 0 0 0 0 10h3"/>',
  desktop: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/>',
  mobile: '<rect x="7" y="3" width="10" height="18" rx="2.2"/><path d="M11 18h2"/>',
  library: '<rect x="3.5" y="4" width="7" height="9" rx="1.5"/><rect x="13.5" y="4" width="7" height="5" rx="1.5"/><rect x="13.5" y="12" width="7" height="8" rx="1.5"/><rect x="3.5" y="16" width="7" height="4" rx="1.5"/>',
  import: '<path d="M12 4v10.5M8 11l4 4 4-4M4.5 16v2.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V16"/>',
  export: '<path d="M12 15V4.5M8 8l4-4 4 4M4.5 16v2.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V16"/>',
  share: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM20 14v.5M14 20v-.5"/>',
  preview: '<path d="M2.8 12S6 5.8 12 5.8 21.2 12 21.2 12 18 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.8"/>',
  edit: '<path d="m4.5 19.5 1-4.2L16 4.8a1.7 1.7 0 0 1 2.4 0l.8.8a1.7 1.7 0 0 1 0 2.4L8.7 18.5z"/><path d="m14 6.8 3.2 3.2"/>',
  "panel-left": '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 4.5v15"/>',
  "panel-right": '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M14.5 4.5v15"/>',
  // Actions
  duplicate: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>',
  remove: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.9 12.5h9.2L17.5 7M10.2 10.5v5.5M13.8 10.5v5.5"/>',
  download: '<path d="M12 4.5V15M8 11.5l4 4 4-4M5 19.5h14"/>',
  previous: '<path d="m14.5 6-6 6 6 6"/>',
  next: '<path d="m9.5 6 6 6-6 6"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/>',
  blank: '<rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 2.6"/><path d="M12 9v6M9 12h6"/>',
  sparkle: '<path d="M11 4.5 12.7 10l5.3 1.8-5.3 1.7L11 19l-1.7-5.5L4 11.8 9.3 10zM18.5 4v4M16.5 6h4"/>',
  dashboard: '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M3.5 9.5h17M10.5 9.5V20"/>',
};

export const hasIcon = (name) => Object.hasOwn(PATHS, name);

/** Inline SVG for a named icon, or an empty string when there is none. */
export function icon(name) {
  return hasIcon(name) ? `<svg class="dash-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${PATHS[name]}</svg>` : "";
}
