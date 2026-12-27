// A "More" button and the short list of actions behind it. The list is a native
// popover, so it is never clipped by a scrolling panel, and the browser closes
// it on Escape or a click elsewhere and returns focus to the button.

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const ROW_HEIGHT = 40;
// A list lined up with the right of a button this close to the left edge would run off the screen.
const LEFT_EDGE = 240;
let nextId = 0;

/** `items` is markup: buttons and links, each with its own data attributes. */
export function actionMenuMarkup(label, items, { className = "" } = {}) {
  const id = `action-menu-${++nextId}`;
  return `<button type="button" class="action-menu__trigger${className ? ` ${className}` : ""}" popovertarget="${id}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button><div id="${id}" class="action-menu" popover role="group" aria-label="${escapeHtml(label)}">${items}</div>`;
}

/** Where the list goes: under its button, or above it when the space below is short. */
export function actionMenuPosition(trigger, viewport, rows) {
  const height = rows * ROW_HEIGHT + 12;
  const side = trigger.right < LEFT_EDGE
    ? { left: `${Math.max(8, trigger.left ?? 0)}px`, right: "auto" }
    : { left: "auto", right: `${Math.max(8, viewport.width - trigger.right)}px` };
  const above = trigger.bottom + 4 + height > viewport.height && trigger.top > viewport.height - trigger.bottom;
  return above
    ? { top: "auto", bottom: `${viewport.height - trigger.top + 4}px`, ...side, maxHeight: `${trigger.top - 12}px` }
    : { top: `${trigger.bottom + 4}px`, bottom: "auto", ...side, maxHeight: `${viewport.height - trigger.bottom - 12}px` };
}

/** Call after the markup is in the page. */
export function bindActionMenus(root) {
  root.querySelectorAll(".action-menu").forEach((menu) => {
    const trigger = root.querySelector(`[popovertarget="${menu.id}"]`);
    // The list belongs to its button; a scroll underneath would leave it behind.
    const closeOnScroll = (event) => {
      // A list redrawn while open leaves the page without a beforetoggle event.
      if (!menu.isConnected) window.removeEventListener("scroll", closeOnScroll, true);
      else if (!menu.contains(event.target)) menu.hidePopover();
    };
    menu.addEventListener("beforetoggle", (event) => {
      if (event.newState !== "open") { window.removeEventListener("scroll", closeOnScroll, true); return; }
      const rows = menu.querySelectorAll("button:not([hidden]), a:not([hidden])").length;
      Object.assign(menu.style, actionMenuPosition(trigger.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }, rows));
      window.addEventListener("scroll", closeOnScroll, true);
    });
    menu.addEventListener("click", (event) => { if (event.target.closest("button, a")) menu.hidePopover(); });
  });
}

/** A copy of `items` with the one at `from` moved to `to`; out-of-range moves change nothing. */
export function moveItem(items, from, to) {
  const next = [...items];
  if (from < 0 || to < 0 || from >= next.length || to >= next.length) return next;
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
