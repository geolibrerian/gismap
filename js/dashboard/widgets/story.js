// Bookmarks, Tour and Briefing widgets. They show the places saved in the
// widget (a copy of the GISMap project's bookmarks, tour chapters or briefing
// slides) and move the dashboard's map when a viewer chooses one. Moving the
// map, saving a bookmark and reading a slide's feature go through
// context.story, which the studio provides.
import { icon } from "../icons.js?v=0.4.0-styles";
import { renderMarkdown } from "../../markdown.js?v=0.18.2";
import { aggregateMetric } from "../aggregate.js?v=0.4.0-styles";
import { escapeHtml, formatNumber } from "./common.js?v=0.131.0-discover-language";

const LABELS = {
  bookmarks: { one: "Bookmark", empty: "No bookmarks yet. Move the map to a place, then save the view." },
  tour: { one: "Chapter" },
  briefing: { one: "Slide" },
};
const STAT_TO_AGGREGATION = { count: "count", sum: "sum", average: "avg", min: "min", max: "max" };
const reducedMotion = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
const paragraphs = (value) => String(value || "").split(/\n{2,}/).map((part) => `<p>${escapeHtml(part).replaceAll("\n", "<br>")}</p>`).join("");
/** A fact as text. Small whole numbers (years, codes) aren't given thousands separators. */
const factText = (value) => value == null || value === "" ? "—" : typeof value === "number" ? (Number.isInteger(value) && Math.abs(value) < 10000 ? String(value) : formatNumber(value, Number.isInteger(value) ? 0 : 2)) : String(value);
const dateText = (value) => { const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : ""; };

export function mount(initial) {
  let context = initial;
  let index = 0;
  let activeId = null;
  let playing = false;
  let timer = null;
  let generation = 0;
  let message = "";
  let saved = false;

  const stops = () => context.widget.config.stops || [];
  const type = () => context.widget.type;
  const stopTimer = () => { clearTimeout(timer); timer = null; };

  /** Moves the map to stop `i`, then selects its feature in linked widgets. */
  async function show(i, { move = true } = {}) {
    const list = stops();
    if (!list.length) return;
    index = Math.max(0, Math.min(list.length - 1, i));
    activeId = list[index].id;
    const mine = ++generation;
    draw();
    if (!move || !context.story) return;
    context.bus.publish("story.stop.selected", { source: context.widget.id, payload: { widgetType: type(), stopId: activeId, index } });
    try {
      const { feature } = await context.story.showStop(context.widget, list[index], { reducedMotion: reducedMotion() });
      if (mine !== generation) return;
      if (feature) context.bus.publish("map.feature.selected", { source: context.widget.id, payload: { layerUid: feature.layerUid, attributes: feature.attributes } });
    } catch (error) {
      context.setStatus("error", `Couldn't show that place: ${error.message}`);
    }
  }

  function play() {
    stopTimer();
    playing = true;
    const step = async () => {
      if (!playing) return;
      // A map move that never settles (an interrupted 3D flight) mustn't stop the tour.
      await Promise.race([show(index), new Promise((resolve) => setTimeout(resolve, 10000))]);
      if (!playing) return;
      const list = stops();
      if (index >= list.length - 1) { playing = false; draw(); return; }
      timer = setTimeout(() => { index += 1; step(); }, (list[index]?.lingerSeconds || 4) * 1000);
    };
    step();
  }

  function stopPlaying() { playing = false; stopTimer(); draw(); }

  // --- drawing ---------------------------------------------------------------

  function noteFor(list) {
    const parts = [];
    if (!context.hasMap) parts.push("Add a Map widget to see each place.");
    if (type() !== "bookmarks" && list.length) parts.push(`${list.length} ${LABELS[type()].one.toLowerCase()}${list.length === 1 ? "" : "s"}`);
    if (context.widget.config.follow !== false) parts.push(`from this map's ${type() === "bookmarks" ? "bookmarks" : type()}`);
    return parts.join(" · ");
  }

  function draw() {
    // Redrawing replaces the buttons; keep keyboard focus on the same control.
    const focused = context.body.contains(context.body.ownerDocument.activeElement) ? context.body.ownerDocument.activeElement : null;
    const focusKey = focused && ["data-prev", "data-next", "data-play", "data-stop", "data-name"].find((name) => focused.hasAttribute(name));
    const focusValue = focusKey ? focused.getAttribute(focusKey) : null;
    const typed = context.body.querySelector("[data-name]")?.value || "";
    paint();
    const name = context.body.querySelector("[data-name]");
    if (name && typed && !saved) name.value = typed;
    saved = false;
    if (focusKey) context.body.querySelector(focusValue ? `[${focusKey}="${CSS.escape(focusValue)}"]` : `[${focusKey}]`)?.focus();
  }

  function paint() {
    const list = stops();
    // Keep the same place selected when the list changes.
    if (activeId) { const at = list.findIndex((stop) => stop.id === activeId); if (at >= 0) index = at; }
    index = Math.max(0, Math.min(index, list.length - 1));
    context.setStatus("current", noteFor(list));
    if (type() === "bookmarks") return drawBookmarks(list);
    return drawSequence(list);
  }

  function drawBookmarks(list) {
    const canSave = context.widget.config.allowSave !== false && typeof context.story?.saveBookmark === "function";
    context.body.innerHTML = `<div class="dash-story dash-story--list">
      ${list.length ? `<ol class="dash-story__places">${list.map((stop, i) => `<li><button type="button" class="dash-story__place${stop.id === activeId ? " is-active" : ""}" data-stop="${i}" aria-current="${stop.id === activeId ? "true" : "false"}"><strong>${escapeHtml(stop.title || `${LABELS.bookmarks.one} ${i + 1}`)}</strong>${stop.subtitle || stop.body ? `<small>${escapeHtml(stop.body || stop.subtitle)}</small>` : ""}</button></li>`).join("")}</ol>` : `<p class="dash-muted">${LABELS.bookmarks.empty}</p>`}
      ${canSave ? `<form class="dash-story__save" data-save><label class="dash-sr-only" for="${context.widget.id}-name">Bookmark name</label><input id="${context.widget.id}-name" type="text" maxlength="200" placeholder="Name this view" data-name /><button type="submit" class="dash-button">Save view</button></form>` : ""}
      ${message ? `<p class="dash-story__message" role="status">${escapeHtml(message)}</p>` : ""}
    </div>`;
  }

  function drawSequence(list) {
    const stop = list[index];
    const label = LABELS[type()].one;
    const controls = `<div class="dash-story__nav">
      <button type="button" class="dash-icon-button" data-prev aria-label="Previous ${label.toLowerCase()}"${index <= 0 ? " disabled" : ""}>${icon("previous")}</button>
      <span class="dash-story__position">${label} ${index + 1} of ${list.length}</span>
      ${type() === "tour" && list.length > 1 ? `<button type="button" class="dash-button" data-play aria-pressed="${playing}">${playing ? `${icon("stop")}Stop` : `${icon("play")}Play`}</button>` : ""}
      <button type="button" class="dash-icon-button" data-next aria-label="Next ${label.toLowerCase()}"${index >= list.length - 1 ? " disabled" : ""}>${icon("next")}</button>
    </div>`;
    const dots = list.length > 1 && list.length <= 30 ? `<div class="dash-story__dots" role="group" aria-label="${label}s">${list.map((item, i) => `<button type="button" data-stop="${i}" aria-label="${escapeHtml(item.title || `${label} ${i + 1}`)}" aria-current="${i === index ? "step" : "false"}"></button>`).join("")}</div>` : "";
    const image = type() === "tour" && context.widget.config.showImages !== false && stop.image ? `<img class="dash-story__image" src="${escapeHtml(stop.image)}" alt="${escapeHtml(stop.title)}" loading="lazy" referrerpolicy="no-referrer" />` : "";
    context.body.innerHTML = `<article class="dash-story dash-story--${type()}">
      ${controls}
      <div class="dash-story__slide" data-slide>
        <h4 class="dash-story__title">${escapeHtml(stop.title || `${label} ${index + 1}`)}</h4>
        ${stop.subtitle ? `<p class="dash-story__subtitle">${escapeHtml(stop.subtitle)}</p>` : ""}
        ${image}
        ${stop.body ? `<div class="dash-story__body">${paragraphs(stop.body)}</div>` : ""}
        ${stop.unsupported === "cinematic" ? `<p class="dash-muted">This slide plays a cinematic clip in Briefing mode.</p>` : ""}
        ${type() === "briefing" ? `<div class="dash-story__blocks" data-blocks>${stop.blocks.map((block, i) => blockHtml(block, i)).join("")}</div>` : ""}
      </div>
      ${dots}
    </article>`;
    context.body.querySelectorAll(".dash-story__body a, [data-blocks] a").forEach((link) => { link.target = "_blank"; link.rel = "noopener noreferrer"; });
    context.body.querySelector(".dash-story__image")?.addEventListener("error", (event) => { event.target.hidden = true; });
    if (type() === "briefing") fillData(stop);
  }

  function blockHtml(block, i) {
    if (block.type === "text") return block.markdown ? `<div class="dash-text">${renderMarkdown(block.markdown)}</div>` : "";
    if (block.type === "facts") return block.fields.length ? `<dl class="dash-story__facts" data-facts="${i}">${block.fields.map((field) => `<div><dt>${escapeHtml(field)}</dt><dd data-fact="${escapeHtml(field)}">…</dd></div>`).join("")}</dl>` : "";
    if (block.type === "stat") {
      const pinned = block.pinned;
      const value = pinned ? `${formatNumber(pinned.value, Number.isInteger(pinned.value) ? 0 : 2)}` : block.query ? "—" : "…";
      const note = pinned ? (dateText(pinned.computedAt) ? `as of ${dateText(pinned.computedAt)}` : "pinned") : block.query ? "worked out in Briefing mode" : "";
      return `<div class="dash-story__stat"${!pinned && !block.query ? ` data-stat="${i}"` : ""}><span class="dash-story__stat-value">${value}</span><span>${escapeHtml(block.label || block.stat)}</span>${note ? `<small>${escapeHtml(note)}</small>` : ""}</div>`;
    }
    if (block.type === "list") return block.items.length ? `<ul class="dash-story__items">${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : "";
    if (block.type === "links") return block.links.length ? `<ul class="dash-story__links">${block.links.map((link) => `<li><a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label || link.url)}</a></li>`).join("")}</ul>` : "";
    if (block.type === "images") return block.images.map((image) => `<figure class="dash-story__figure"><img src="${escapeHtml(image.url)}" alt="${escapeHtml(image.alt)}" loading="lazy" referrerpolicy="no-referrer" />${image.caption ? `<figcaption>${escapeHtml(image.caption)}</figcaption>` : ""}</figure>`).join("");
    if (block.type === "place") return `<button type="button" class="dash-link" data-place>${escapeHtml(block.label || "Show on the map")}</button>`;
    return `<p class="dash-muted dash-small">This part of the slide shows in Briefing mode.</p>`;
  }

  /** Facts about the slide's feature and figures over the briefing's layer, from the widget's data. */
  async function fillData(stop) {
    const needsFacts = stop.featureId && stop.blocks.some((block) => block.type === "facts" && block.fields.length);
    const stats = stop.blocks.map((block, i) => [block, i]).filter(([block]) => block.type === "stat" && !block.pinned && !block.query);
    if (!needsFacts && !stats.length) return;
    const mine = generation;
    const fail = (text) => context.body.querySelectorAll("[data-fact], [data-stat] .dash-story__stat-value").forEach((element) => { element.textContent = "—"; element.title = text; });
    if (!context.source) return fail("Connect this briefing's layer to show facts and figures.");
    let dataset;
    try { dataset = await context.data.records(context.source, null); } catch (error) { return fail(error.message); }
    if (mine !== generation || !context.body.isConnected) return;
    if (needsFacts) {
      const row = dataset.objectIdField ? dataset.rows.find((item) => String(item[dataset.objectIdField]) === stop.featureId) : null;
      context.body.querySelectorAll("[data-fact]").forEach((element) => {
        const value = row?.[element.dataset.fact];
        element.textContent = row ? factText(value) : "Not in the loaded data";
      });
    }
    for (const [block, i] of stats) {
      const element = context.body.querySelector(`[data-stat="${i}"] .dash-story__stat-value`);
      if (!element) continue;
      const result = aggregateMetric(dataset.rows, { aggregation: STAT_TO_AGGREGATION[block.stat] || "count", field: block.field });
      element.textContent = formatNumber(result.value, Number.isInteger(result.value) ? 0 : 2);
      element.title = `${block.stat} over ${dataset.rows.length.toLocaleString()} records`;
    }
  }

  // --- events -----------------------------------------------------------------

  initial.body.addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (!target || !context.body.contains(target)) return;
    if (target.matches("[data-stop]")) { stopPlaying(); show(Number(target.dataset.stop)); }
    else if (target.matches("[data-prev]")) { stopPlaying(); show(index - 1); }
    else if (target.matches("[data-next]")) { stopPlaying(); show(index + 1); }
    else if (target.matches("[data-play]")) { if (playing) stopPlaying(); else play(); }
    else if (target.matches("[data-place]")) show(index);
  });
  initial.body.addEventListener("submit", async (event) => {
    if (!event.target.matches("[data-save]")) return;
    event.preventDefault();
    const name = event.target.querySelector("[data-name]").value;
    const result = await context.story.saveBookmark(name);
    message = result?.ok === false ? result.error : `Saved “${result?.name || name}” to this map's bookmarks.`;
    saved = result?.ok !== false;
    activeId = result?.id || activeId;
    draw();
  });
  // dashboard.goToStop (studio.js) asks the widget to show a place.
  initial.body.addEventListener("dash-story-show", (event) => { event.preventDefault(); stopPlaying(); show(event.detail.index); });
  initial.body.addEventListener("keydown", (event) => {
    if (type() === "bookmarks" || event.target.closest("input, textarea, select")) return;
    if (event.key === "ArrowLeft") { event.preventDefault(); stopPlaying(); show(index - 1); }
    if (event.key === "ArrowRight") { event.preventDefault(); stopPlaying(); show(index + 1); }
  });

  return {
    update(next) {
      context = next;
      if (playing && !stops().length) stopPlaying();
      draw();
    },
    destroy() { playing = false; stopTimer(); generation += 1; },
  };
}
