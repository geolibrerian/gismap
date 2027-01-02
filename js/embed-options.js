// What a page that embeds GISMap Online turns on or off, from the address alone:
//   ?news=0                 no "What's new" in the side panel, and no setting for it
//   ?modes=briefing,tours   offer only these modes (?modes=none offers only the map)
// Without them everything is offered. Nothing is saved, so the same browser sees
// the whole app again at an address without them. They hide ways in; they are not
// access control, and a link that opens a briefing, tour or task still opens it.
// The controls that belong to each mode are listed in css/fieldwork.css (data-modes-off).

export const EMBED_MODES = Object.freeze(["briefing", "tours", "cinematic", "notes", "field", "classic"]);
/** ?workflow= calls the field tasks in Notes & Tasks "tasks"; either name works. */
const modeName = (name) => (name === "tasks" ? "notes" : name);

// The address as the page opened: saving a map to GISMap SI rewrites it without its parameters.
const OPENED_WITH = globalThis.location?.search || "";

/** { news, modes, unknown }: `modes` lists the modes on offer, `unknown` the names that are not modes. */
export function readEmbedOptions(search = OPENED_WITH) {
  const params = new URLSearchParams(search);
  const news = params.get("news") !== "0";
  if (!params.has("modes")) return { news, modes: [...EMBED_MODES], unknown: [] };
  const named = params.getAll("modes").join(",").toLowerCase().split(",").map((name) => modeName(name.trim())).filter((name) => name && name !== "none");
  return { news, modes: EMBED_MODES.filter((mode) => named.includes(mode)), unknown: named.filter((name) => !EMBED_MODES.includes(name)) };
}

export const modeOffered = (mode, search) => readEmbedOptions(search).modes.includes(modeName(mode));

/** Marks the page with the modes that are off; the stylesheet hides their controls wherever they are drawn. */
export function applyEmbedOptions({ search, root = document.documentElement } = {}) {
  const { modes, unknown } = readEmbedOptions(search);
  const off = EMBED_MODES.filter((mode) => !modes.includes(mode));
  if (off.length) root.dataset.modesOff = off.join(" ");
  else delete root.dataset.modesOff;
  if (unknown.length) console.warn(`Unknown name in ?modes=: ${unknown.join(", ")}. Use ${EMBED_MODES.join(", ")} or none.`);
}
