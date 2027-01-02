// "How to make a tour", shown in the Tour panel: the steps for a person, and a
// prompt that lets any AI assistant write the tour as a link. Pure text and
// markup, so tests can check the control names and the example link.

import { t } from "./i18n/index.js?v=0.131.0-discover-language";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

/** Steps for a person; each translation is in locales/<language>/shell.json, as guide.step1 and so on. **Bold** marks the name of a control in the app. */
export const TOUR_STEPS = Object.freeze([
  "Move the map to your first place and choose **Add chapter**. It saves the view you see.",
  "Give the chapter a **Title**. Under **More chapter options**, add a **Description** or image, turn or tilt the view, and pick the layers to show. Then choose **Save chapter**.",
  "Do the same for each stop. The ⋯ menu beside a chapter moves or deletes it.",
  "In the ⋯ menu beside the tour’s name, **Tour settings** sets the look, and whether the tour can play by itself or only moves with Back and Next.",
  "Choose **Present** to see it as your viewers will. Then ⋯ and **Share & export** gives you a link, a QR card or a file.",
]);

/** The tour in the prompt's example. */
export const TOUR_EXAMPLE = Object.freeze({
  title: "San Francisco landmarks",
  autoplay: true,
  stops: [
    { name: "Coit Tower", caption: "Art Deco tower on Telegraph Hill, opened 1933", lat: 37.80238, lon: -122.40583, zoom: 17, tilt: 55, heading: 200, seconds: 6 },
    { name: "Ferry Building", caption: "1898 terminal and marketplace on the Embarcadero", lat: 37.79555, lon: -122.39347, zoom: 17, tilt: 55, heading: 300, seconds: 6 },
  ],
});

// Without ?tourOnly=1, so whoever opens the link can leave the tour and edit it.
export const TOUR_LINK_START = "https://gismap.online/#tour=json:";
export const TOUR_REQUEST_PLACEHOLDER = "[Describe your places, trip or story here]";

/** Everything an assistant with no other knowledge of GISMap Online needs to return a working tour link. */
export function tourPrompt(request = "") {
  return `Make a guided map tour for GISMap Online and give it to me as one link.

The tour: ${String(request).trim() || TOUR_REQUEST_PLACEHOLDER}

1. Write the tour as JSON, with 1 to 50 stops in the order they are visited:
${JSON.stringify(TOUR_EXAMPLE)}

2. URI-encode the JSON (encodeURIComponent) and put it straight after this address:
${TOUR_LINK_START}

Rules:
- Every stop needs name, lat and lon, as numbers in decimal degrees. Longitude is negative west of Greenwich.
- Look the coordinates up if you can. If they come from memory, say so and ask me to check them. If a place name could mean several places, ask me which.
- Keep my order if I gave one.
- caption: one true, checkable fact, at most 80 characters. Leave it out rather than guess.
- zoom: about 12 for a city, 15 for a neighborhood, 17 for a building. tilt: 0 looks straight down, 45 to 60 looks 3D, 80 is the most. heading: the direction the camera faces, 0 to 360. seconds: 1 to 120 at each stop.
- autoplay: true gives viewers a Play button. false leaves only Back and Next.
- basemap is optional: "usgs-imagery" shows aerial photos, in the United States only. Leave it out anywhere else.
- Keep the whole link under 8,192 characters. If it is longer, shorten captions or split the tour.
- The link carries places, captions and camera views. It cannot carry data layers or images.

Reply with the link, then list the stops with their coordinates. Say you have not tested the link, unless you opened it.

More detail: https://gismap.online/agent-recipes/geographic-tour/ and https://gismap.online/llms.txt`;
}

/** What the Map assistant is asked; it has its own tour tool, so it needs no link format. */
export const assistantTourRequest = (request = "") => `Make a guided tour: ${String(request).trim()}`;

const stepMarkup = (step) => escapeHtml(step).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

export function tourGuideMarkup({ open = false, request = "" } = {}) {
  return `<details class="tour-guide" data-tour-guide${open ? " open" : ""}><summary data-i18n="shell:guide.title">How to make a tour</summary>
    <section><h3 data-i18n="shell:guide.yourself">Make it yourself</h3><ol>${TOUR_STEPS.map((step, index) => `<li>${stepMarkup(t(`shell:guide.step${index + 1}`, { defaultValue: step }))}</li>`).join("")}</ol><p class="form-note" data-i18n="shell:guide.linkNote">A link keeps each stop’s title, view and the first 80 characters of its description. Download .gisatlas to keep everything, with images and layers.</p><a href="./guides/tours/" target="_blank" rel="noopener" data-i18n="shell:guide.full">Full tutorial</a></section>
    <section><h3 data-i18n="shell:guide.ai">Ask an AI to make it</h3><label class="field"><span data-i18n="shell:guide.what">What should the tour show?</span><textarea data-tour-guide-request rows="3" placeholder="Our three days in Kyoto: Fushimi Inari, Kiyomizu-dera, then Kinkaku-ji" data-i18n-placeholder="shell:guide.whatHint">${escapeHtml(request)}</textarea></label><div class="tour-guide__actions"><button type="button" data-tour-guide-assistant data-i18n="shell:guide.askAssistant">Ask the Map assistant</button><button type="button" data-tour-guide-copy data-i18n="shell:guide.copy">Copy AI prompt</button></div><p class="form-note" data-i18n="shell:guide.aiNote">The Map assistant uses the AI model you connect, adds the stops here and can use the layers on your map. The prompt works in any other AI chat: paste it there, then open the link it gives you. Check that each stop is in the right place.</p><details class="tour-guide__prompt"><summary data-i18n="shell:guide.readPrompt">Read the AI prompt</summary><pre data-tour-guide-prompt tabindex="0">${escapeHtml(tourPrompt(request))}</pre></details><a href="./agent-recipes/geographic-tour/" target="_blank" rel="noopener" data-i18n="shell:guide.recipe">Recipe for AI agents</a></section>
  </details>`;
}

/** `onOpen(open)` and `onRequest(text)` let the panel keep both when it is redrawn. */
export function bindTourGuide(root, { onOpen, onRequest, onAssistant, onCopy }) {
  const guide = root.querySelector("[data-tour-guide]");
  if (!guide) return;
  const input = guide.querySelector("[data-tour-guide-request]");
  // The click, not "toggle": that also fires when the guide is drawn already open.
  guide.querySelector("summary").addEventListener("click", () => onOpen(!guide.open));
  input.addEventListener("input", () => {
    onRequest(input.value);
    guide.querySelector("[data-tour-guide-prompt]").textContent = tourPrompt(input.value);
  });
  guide.querySelector("[data-tour-guide-assistant]").addEventListener("click", () => onAssistant(assistantTourRequest(input.value)));
  guide.querySelector("[data-tour-guide-copy]").addEventListener("click", () => void onCopy(tourPrompt(input.value)));
}
