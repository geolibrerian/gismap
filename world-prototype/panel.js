// The side panel: one tool at a time, chosen from the rail, as on the map.
const COMPACT = "(max-width: 640px), (max-width: 880px) and (orientation: portrait)";
const { body } = document, tools = [...document.querySelectorAll("#body > .panel")], buttons = [...document.querySelectorAll("button[data-view]")];
const folded = () => body.classList.contains("sidebar-collapsed");
let shown = "explore";

function mark() { for (const button of buttons) { const on = button.dataset.view === shown && !folded(); button.setAttribute(button.closest("#rail") ? "aria-pressed" : "aria-expanded", String(on)); } }
/** Puts the panel away, or brings it back. */
export function fold(away) { body.classList.toggle("sidebar-collapsed", away); mark(); }
/** Turns the panel to a tool. It stays put away if it was, unless `unfold` asks for it. */
export function showTool(id, { unfold = false } = {}) {
  if (!tools.some((tool) => tool.id === id)) return;
  shown = id;
  for (const tool of tools) { tool.hidden = tool.id !== id; if (!tool.hidden) tool.open = true; }
  document.getElementById("body").scrollTop = 0;
  if (unfold) fold(false); else mark();
}

for (const button of buttons) button.addEventListener("click", () => { if (shown === button.dataset.view && !folded()) fold(true); else showTool(button.dataset.view, { unfold: true }); });
document.getElementById("fold").addEventListener("click", () => { fold(true); document.querySelector(`#rail [data-view="${shown}"]`)?.focus(); });
// The site's docked layout is for wide windows (css/fieldwork.css); phones get a sheet that starts put away.
const compact = matchMedia(COMPACT), arrange = () => { body.classList.toggle("fieldwork-desktop", !compact.matches); };
arrange(); compact.addEventListener("change", arrange);
if (compact.matches) fold(true);
showTool("explore");
