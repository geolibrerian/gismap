// Tools › Search STAC catalogs, and Add data from a link › a STAC API: search a
// server's scenes by area, date and cloud cover, then add their footprints as a
// GeoJSON layer that loads the search itself. Catalog text is untrusted: it only ever reaches the page as text.
import { t } from "./i18n/index.js?v=0.131.0-discover-language";
import { PLAIN_SCENE_LIMIT, SCENE_LIMITS, STAC_SERVERS, bboxFromExtent, listStacCollections, openStacApi, parseStacLink, searchStac, validateBbox } from "./stac-client.js?v=0.116.0-autosave";

const LISTED_SCENES = 100;
/** Enough collections that finding one by eye is slow. */
const MANY_COLLECTIONS = 20;
// Footprints of repeat passes lie on top of each other, so the fill is nearly clear.
const FOOTPRINT_STYLE = { type: "simple", color: "#1b7f6a05", outline: "#1b7f6a" };
const CORNERS = ["west", "south", "east", "north"];

const isKnown = (root) => STAC_SERVERS.some(({ url }) => url === root);
const count = (value, noun) => `${value.toLocaleString("en-US")} ${noun}${value === 1 ? "" : "s"}`;

/** What a finished search found, in a sentence or two. */
export function describeSearch({ scenes, total, more, overCloud, reduced }, { cloud = null, sorted = true } = {}) {
  if (!scenes.length) return `No scenes found. Try a larger area or more dates${cloud == null ? "" : ", or clear the cloud limit: some collections don't record cloud cover"}.`;
  const parts = [more
    ? `Showing ${sorted ? "the newest " : ""}${count(scenes.length, "scene")}${total ? ` of ${total.toLocaleString("en-US")}` : "; there are more"}. Narrow the search${reduced || scenes.length >= SCENE_LIMITS.at(-1) ? "" : " or allow more scenes"} to see the rest.`
    : `${count(scenes.length, "scene")} found.`];
  if (reduced) parts.push(`The server could not send more than ${PLAIN_SCENE_LIMIT} at once.`);
  if (overCloud) parts.push(`The server did not apply the cloud limit to ${count(overCloud, "scene")}.`);
  return parts.join(" ");
}

/** Opens the panel on the server a link names, or without a link on the first of the known servers. */
export function openStacSearch(ui, link = "", { fetchImpl = globalThis.fetch } = {}) {
  let start = parseStacLink(link || STAC_SERVERS[0].url);
  ui.openDialog({
    eyebrow: link ? "Add data" : "Tools",
    title: "Search STAC scenes",
    content: `<div class="stac-search" data-stac-search>
      <label class="field"><span>Server</span><select data-stac-server></select></label>
      <div class="stac-search__other" data-stac-other hidden><label class="field"><span>STAC address</span><input type="url" data-stac-address placeholder="https://…" autocomplete="off" spellcheck="false"></label><div class="connection-actions"><button type="button" data-stac-connect>Connect</button></div></div>
      <label class="field" data-stac-find-field hidden><span>Find a collection</span><input type="search" data-stac-find autocomplete="off"></label>
      <label class="field"><span>Collection</span><select data-stac-collection disabled><option value="">Loading…</option></select></label>
      <p class="form-note" data-stac-extent></p>
      <p class="form-note" data-stac-unlisted></p>
      <label class="field"><span>Area</span><select data-stac-area><option value="view">Current map view</option><option value="box">Bounding box</option><option value="any">Anywhere</option></select></label>
      <fieldset class="stac-search__box" data-stac-box hidden><legend>Bounding box, in degrees</legend>
        ${CORNERS.map((corner) => `<label class="field"><span>${corner[0].toUpperCase()}${corner.slice(1)}</span><input type="number" step="any" data-stac-corner="${corner}"></label>`).join("")}
      </fieldset>
      <div class="field-grid">
        <label class="field"><span>From <small>optional</small></span><input type="date" data-stac-from></label>
        <label class="field"><span>To <small>optional</small></span><input type="date" data-stac-to></label>
        <label class="field"><span>Most cloud cover, % <small data-stac-cloud-note>optional</small></span><input type="number" min="0" max="100" step="1" data-stac-cloud></label>
        <label class="field"><span>Most scenes</span><select data-stac-limit></select></label>
      </div>
      <p class="form-note" role="status" data-stac-status>Reading the server…</p>
      <div class="stac-search__results" data-stac-results tabindex="0" role="region" aria-label="Scenes found" hidden></div>
      <div class="connection-actions"><button type="button" class="button--primary" data-stac-go disabled>Search</button><button type="button" data-stac-add hidden>Add footprints</button></div>
    </div>`,
  });
  const root = ui.dialog.querySelector("[data-stac-search]");
  const $ = (name) => root.querySelector(`[data-stac-${name}]`);
  const session = ui.dialogSession;
  const alive = () => ui.dialog.open && root.isConnected && (session === undefined || ui.dialogSession === session);
  const closing = new AbortController();
  ui.dialog.addEventListener("close", () => closing.abort(), { once: true });
  let connection = null;
  let api = null;
  let collections = [];
  let searching = null;
  let found = null;

  const status = (message, isError = false) => {
    $("status").textContent = message;
    $("status").classList.toggle("is-error", isError);
  };

  // Results belong to the terms that found them; changed terms put them away.
  function forget() {
    searching?.abort();
    searching = null;
    found = null;
    $("results").hidden = true;
    $("add").hidden = true;
    $("go").disabled = !api;
  }

  function showCollections() {
    const select = $("collection");
    const wanted = select.value || start.collection;
    const words = $("find").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const shown = collections.filter(({ id, title }) => id === wanted || words.every((word) => `${title} ${id}`.toLowerCase().includes(word)))
      .sort((a, b) => a.title.localeCompare(b.title));
    select.replaceChildren(new Option("Choose a collection…", ""), ...shown.map(({ id, title }) => new Option(title === id ? id : `${title} (${id})`, id)));
    // The link's collection stays available even when the server's list leaves it out.
    if (wanted && !shown.some(({ id }) => id === wanted)) select.add(new Option(wanted, wanted));
    select.value = wanted;
    select.disabled = false;
    $("find-field").hidden = collections.length <= MANY_COLLECTIONS;
    showExtent();
  }

  function showExtent() {
    const chosen = collections.find(({ id }) => id === $("collection").value);
    $("extent").textContent = chosen?.start ? `Scenes from ${chosen.start} to ${chosen.end || "now"}.` : "";
  }

  function criteria() {
    const area = $("area").value;
    const cloud = $("cloud").value.trim();
    if (!$("cloud").checkValidity()) throw new Error("Cloud cover is a percentage from 0 to 100.");
    if (!$("from").checkValidity() || !$("to").checkValidity()) throw new Error("Enter each date in full, or leave it blank.");
    return {
      collection: $("collection").value,
      bbox: area === "view" ? bboxFromExtent(ui.mapController.getViewExtent()) : area === "box" ? validateBbox(CORNERS.map((corner) => root.querySelector(`[data-stac-corner="${corner}"]`).value)) : null,
      from: $("from").value,
      to: $("to").value,
      cloud: cloud && !$("cloud").disabled ? Number(cloud) : null,
      limit: Number($("limit").value),
    };
  }

  function showScenes(scenes) {
    const table = document.createElement("table");
    const row = (cells, tag) => {
      const line = document.createElement("tr");
      for (const value of cells) { const cell = document.createElement(tag); cell.textContent = value; line.append(cell); }
      return line;
    };
    const head = document.createElement("thead");
    head.append(row(["Date (UTC)", "Cloud", "Scene"], "th"));
    head.querySelectorAll("th").forEach((cell) => { cell.scope = "col"; });
    const body = document.createElement("tbody");
    body.append(...scenes.slice(0, LISTED_SCENES).map(({ id, date, cloud }) => row([date.slice(0, 16).replace("T", " ") || "–", cloud == null ? "–" : `${Math.round(cloud)}%`, id], "td")));
    table.append(head, body);
    $("results").replaceChildren(table);
    if (scenes.length > LISTED_SCENES) {
      const rest = document.createElement("p");
      rest.className = "form-note";
      rest.textContent = `The first ${LISTED_SCENES} are listed. All ${scenes.length} are added to the map.`;
      $("results").append(rest);
    }
    $("results").hidden = false;
    $("results").scrollTop = 0;
  }

  async function search() {
    if (!api) return;
    forget();
    let terms;
    try {
      terms = criteria();
      if (!terms.collection) throw new Error("Choose a collection.");
    } catch (error) { status(error.message, true); return; }
    const mine = searching = new AbortController();
    $("go").disabled = true;
    status("Searching…");
    try {
      const result = await searchStac(api, terms, { fetchImpl, signal: AbortSignal.any([mine.signal, connection.signal, closing.signal]) });
      if (mine !== searching || !alive()) return;
      status(describeSearch(result, { cloud: terms.cloud, sorted: api.sort }), result.overCloud > 0);
      if (!result.scenes.length) return;
      const chosen = collections.find(({ id }) => id === terms.collection);
      found = { url: result.url, title: `${chosen?.title || terms.collection} footprints` };
      showScenes(result.scenes);
      $("add").textContent = `Add ${count(result.scenes.length, "footprint")}`;
      $("add").hidden = false;
      $("add").scrollIntoView({ block: "nearest" });
    } catch (error) {
      if (mine === searching && alive()) status(error.message || "The search failed.", true);
    } finally {
      if (mine === searching) { searching = null; $("go").disabled = false; }
    }
  }

  async function add() {
    if (!found) return;
    const { url, title } = found;
    $("add").disabled = true;
    $("go").disabled = true;
    status("Adding footprints…");
    try {
      // Shown once it has its style. Styled after it was shown, the default fill sometimes stayed on phone-size maps.
      const layer = await ui.mapController.addService({ url, title, serviceType: "geojson", visible: false });
      // Without this style the footprints still show, only heavier.
      await Promise.resolve(ui.mapController.applyRendererSpec(layer.uid, FOOTPRINT_STYLE)).catch(() => {});
      ui.mapController.setVisibility(layer.uid, true);
      if (alive()) ui.dialog.close();
      ui.toast(t("shell:layer.added", { defaultValue: "{{name}} added.", name: title }));
      await ui.mapController.goToLayerOnInitialLoad(layer).catch(() => {});
    } catch (error) {
      if (alive()) status(error.message || "The footprints could not be added.", true);
      else ui.error(error.message || "The footprints could not be added.");
    } finally {
      $("add").disabled = false;
      $("go").disabled = false;
    }
  }

  const changed = () => { if (searching || found) { forget(); status("The search changed. Search again to see its scenes."); } };
  root.addEventListener("input", (event) => { if (!event.target.matches("[data-stac-find], [data-stac-server], [data-stac-address]")) changed(); });
  $("find").addEventListener("input", showCollections);
  $("collection").addEventListener("change", showExtent);
  $("area").addEventListener("change", () => { $("box").hidden = $("area").value !== "box"; });
  $("go").addEventListener("click", () => void search());
  // The app dialog is a method="dialog" form: Enter would close it, so Enter searches instead.
  root.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !event.target.matches("input")) return;
    event.preventDefault();
    if (event.target.matches("[data-stac-address]")) connectAddress();
    else if (!$("go").disabled && !event.target.matches("[data-stac-find]")) void search();
  });
  $("add").addEventListener("click", () => void add());

  /** The server menu: the known servers, one that a link named, and a way to type another. */
  function showServers() {
    $("server").replaceChildren(
      ...(isKnown(start.root) ? [] : [new Option(new URL(start.root).hostname, start.root)]),
      ...STAC_SERVERS.map(({ title, url }) => new Option(title, url)),
      new Option("Another server…", "other"),
    );
    $("server").value = start.root;
    $("other").hidden = true;
  }

  /** Puts the link's own search terms in the form. Terms it leaves out keep what the person entered. */
  function useTerms() {
    if (start.from || start.to) { $("from").value = start.from; $("to").value = start.to; }
    if (start.cloud != null) $("cloud").value = String(start.cloud);
    if (!start.bbox) return;
    $("area").value = "box";
    $("box").hidden = false;
    CORNERS.forEach((corner, index) => { root.querySelector(`[data-stac-corner="${corner}"]`).value = String(start.bbox[index]); });
  }

  /** Leaves the server in use: its answers still on the way no longer count. */
  function disconnect() {
    connection?.abort();
    connection = null;
    api = null;
    collections = [];
    forget();
    $("find").value = "";
    $("find-field").hidden = true;
    $("collection").replaceChildren(new Option("Loading…", ""));
    $("collection").disabled = true;
    $("extent").textContent = "";
    $("unlisted").textContent = "";
  }

  async function connect(target) {
    disconnect();
    start = target;
    const mine = connection = new AbortController();
    const current = () => mine === connection && alive();
    showServers();
    useTerms();
    status("Reading the server…");
    try {
      const options = { fetchImpl, signal: AbortSignal.any([mine.signal, closing.signal]) };
      const opened = await openStacApi(start.root, options);
      if (!current()) return;
      const limit = $("limit").value || String(PLAIN_SCENE_LIMIT);
      $("limit").replaceChildren(...SCENE_LIMITS.filter((size) => opened.fields || size <= PLAIN_SCENE_LIMIT).map((size) => new Option(String(size), String(size))));
      $("limit").value = limit;
      if (!$("limit").value) $("limit").value = String(PLAIN_SCENE_LIMIT);
      $("cloud").disabled = !opened.cloud;
      if (!opened.cloud) $("cloud").value = "";
      $("cloud-note").textContent = opened.cloud ? "optional" : "not offered by this server";
      const ready = () => { if (!api) { api = opened; $("go").disabled = false; status("Choose what to look for, then search."); } };
      // A link that names its collection can be searched before the list arrives.
      if (start.collection) { showCollections(); ready(); }
      const listed = await listStacCollections(opened, { ...options, onPage: (soFar) => { if (current()) { collections = soFar; showCollections(); ready(); } } });
      if (current() && !listed.complete) $("unlisted").textContent = `Only ${count(listed.collections.length, "collection")} could be listed; this server has more. To search another, choose Another server and paste that collection's link.`;
    } catch (error) {
      if (!current()) return;
      // Without the list, a collection named by the link can still be searched.
      if (api) $("unlisted").textContent = `The list of collections could not be read. ${error.message}`;
      else {
        $("collection").replaceChildren(new Option("Not available", ""));
        status(error.message || "The server could not be read.", true);
        // An address that was typed or pasted stays in reach, to be corrected.
        if (!isKnown(start.root)) {
          $("address").value ||= start.root;
          $("server").value = "other";
          $("other").hidden = false;
        }
      }
    }
  }

  function connectAddress() {
    const target = parseStacLink($("address").value.trim());
    if (!target || !/^https?:/.test(target.root)) { status("Enter the address of a STAC server, starting with https://.", true); return; }
    void connect(target);
  }

  $("connect").addEventListener("click", connectAddress);
  $("server").addEventListener("change", () => {
    const { value } = $("server");
    if (value !== "other") { void connect(parseStacLink(value)); return; }
    disconnect();
    $("collection").replaceChildren(new Option("Connect to a server first", ""));
    $("other").hidden = false;
    $("address").focus();
    status("Paste the address of a STAC server, or of one of its collections.");
  });

  return connect(start);
}
