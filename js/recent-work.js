// The dialogs that give work back: saved projects with their unsaved versions, recent
// sessions, and the files a map is missing. What is kept, and when, is in autosave.js.
// Failures keep their English: a translated error needs a person's review first (i18n/trust.js).
import { describeChanges } from "./autosave.js?v=0.131.0-discover-language";
import { formatLocale, t } from "./i18n/index.js?v=0.131.0-discover-language";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const when = (value) => new Date(value).toLocaleString(formatLocale());
const layerCount = (project) => t("saved:layers", { defaultValue: "{{count}} layers", defaultValue_one: "{{count}} layer", count: project?.layers?.length ?? 0 });

/** A name for a map nobody named: what is on it. */
export function sessionTitle({ name, project }) {
  if (name && name !== "Untitled project") return name;
  const titles = (project?.layers || []).map((layer) => layer.title || layer.fileName).filter(Boolean);
  if (titles.length) return titles.length > 2 ? t("saved:andMore", { defaultValue: "{{names}} and {{rest}} more", names: titles.slice(0, 2).join(", "), rest: titles.length - 2 }) : titles.length > 1 ? t("saved:twoNames", { defaultValue: "{{first}} and {{second}}", first: titles[0], second: titles[1] }) : titles[0];
  if (project?.drawings?.length) return t("saved:mapWithDrawings", { defaultValue: "Map with drawings" });
  if (project?.notes?.length || project?.mapNotes?.length) return t("saved:mapWithNotes", { defaultValue: "Map with notes" });
  return t("saved:untitledMap", { defaultValue: "Untitled map" });
}

export function originText(origin) {
  if (!origin?.name) return "";
  const { kind, name } = origin;
  if (kind === "qr") return t("saved:from.qr", { defaultValue: "Opened from the QR code in {{name}}", name });
  if (kind === "smart-image") return t("saved:from.smartImage", { defaultValue: "Opened from the Smart image {{name}}", name });
  if (kind === "package") return t("saved:from.package", { defaultValue: "Opened from the project package {{name}}", name });
  if (kind === "project") return t("saved:from.project", { defaultValue: "Opened from the project file {{name}}", name });
  return t("saved:from.file", { defaultValue: "Opened from the file {{name}}", name });
}

/** The local files, by what opening the map again takes. */
export function filesText(files = []) {
  const groups = [
    [(names) => t("saved:files.copied", { defaultValue: "kept in this browser: {{names}}", names }), files.filter((file) => file.copied)],
    [(names) => t("saved:files.linked", { defaultValue: "opened from your disk: {{names}}", names }), files.filter((file) => !file.copied && file.linked)],
    [(names) => t("saved:files.ask", { defaultValue: "you will be asked to choose: {{names}}", names }), files.filter((file) => !file.copied && !file.linked)],
  ].filter(([, group]) => group.length);
  const names = (group) => {
    const shown = group.slice(0, 4).map((file) => (file.original ? t("saved:files.original", { defaultValue: "{{name}} (from {{original}})", name: file.name, original: file.original }) : file.name)).join(", ");
    return group.length > 4 ? t("saved:andMore", { defaultValue: "{{names}} and {{rest}} more", names: shown, rest: group.length - 4 }) : shown;
  };
  return groups.length ? t("saved:files.list", { defaultValue: "Local files {{groups}}", groups: groups.map(([words, group]) => words(names(group))).join("; ") }) : "";
}

const details = (lines) => lines.filter(Boolean).map((line) => `<span>${escapeHtml(line)}</span>`).join("");

/** The project's card: one button, or with unsaved versions a button for each version. */
export function projectMarkup(project, { drafts = [], files = null, openId = null } = {}) {
  const id = escapeHtml(project.id);
  const source = files ? [filesText(files.files), originText(files.origin)] : [];
  const facts = `${when(project.updatedAt)} · ${layerCount(project)}`;
  if (!drafts.length) return `<button class="project-card" data-project-id="${id}"><strong>${escapeHtml(project.name)}</strong>${details([facts, ...source])}</button>`;
  const rows = drafts.map((draft, index) => {
    const newer = index === 0 && draft.savedAt > project.updatedAt;
    return `<div class="project-version">
      <button class="project-card project-card--unsaved" data-autosave-id="${escapeHtml(draft.id)}"><strong>${newer ? t("saved:latestVersion", { defaultValue: "Latest version" }) : t("saved:olderVersion", { defaultValue: "Older version" })} <em>${t("saved:notSaved", { defaultValue: "Not saved" })}</em></strong>${details([`${when(draft.savedAt)} · ${layerCount(draft.project)}${draft.id === openId ? ` · ${t("saved:openNow", { defaultValue: "Open now" })}` : ""}`, t("saved:different", { defaultValue: "Different from the saved version: {{changes}}", changes: describeChanges(project, draft.project).join("; ") }), filesText(draft.files)])}</button>
      ${draft.id === openId ? "" : `<button type="button" class="project-version__delete" data-autosave-forget="${escapeHtml(draft.id)}" aria-label="${escapeHtml(t("saved:deleteVersionOf", { defaultValue: "Delete this unsaved version of {{name}}", name: project.name }))}">×</button>`}
    </div>`;
  }).join("");
  return `<section class="project-versions" aria-label="${escapeHtml(project.name)}"><h3>${escapeHtml(project.name)}</h3>
    ${rows}
    <button class="project-card" data-project-id="${id}"><strong data-i18n="saved:savedVersion">Saved version</strong>${details([facts, ...source])}</button>
  </section>`;
}

export function sessionMarkup(session, { openId = null } = {}) {
  const title = sessionTitle(session);
  return `<div class="project-version">
    <button class="project-card" data-autosave-id="${escapeHtml(session.id)}"><strong>${escapeHtml(title)}</strong>${details([`${when(session.savedAt)} · ${layerCount(session.project)}${session.id === openId ? ` · ${t("saved:openNow", { defaultValue: "Open now" })}` : ""}`, filesText(session.files), originText(session.origin)])}</button>
    ${session.id === openId ? "" : `<button type="button" class="project-version__delete" data-autosave-forget="${escapeHtml(session.id)}" aria-label="${escapeHtml(t("saved:deleteSessionNamed", { defaultValue: "Delete the session {{name}}", name: title }))}">×</button>`}
  </div>`;
}

/** Project → Select project: saved projects, with their unsaved versions, and recent sessions. */
export async function openProjectsDialog(ui) {
  const { projectManager, autosave } = ui;
  let recent = { sessions: [], drafts: [], files: [] };
  let problem = "";
  try { if (autosave) recent = await autosave.recent(); } catch (error) { problem = `Recent sessions could not be read: ${error.message}`; }
  if (!problem && autosave?.lastError) problem = `Your latest changes could not be kept in this browser: ${autosave.lastError.message} Save the project or download it.`;
  const openId = autosave?.openRecordId ?? null;
  const projects = projectManager.list();
  const saved = projects.map((project) => projectMarkup(project, { openId, drafts: recent.drafts.filter((draft) => draft.projectId === project.id), files: recent.files.find((item) => item.projectId === project.id) }));
  const unsaved = recent.sessions.length + recent.drafts.length;
  ui.openDialog({
    eyebrow: t("saved:localProjects", { defaultValue: "Local projects" }),
    title: t("saved:selectProject", { defaultValue: "Select a project" }),
    content: `${problem ? `<p class="form-note" role="alert">${escapeHtml(problem)}</p>` : ""}
      ${saved.length ? `<div class="project-list">${saved.join("")}</div>` : '<div data-i18n="saved:noProjects" class="empty-state">No projects are saved in this browser yet.</div>'}
      ${autosave ? `<section class="recent-sessions" aria-labelledby="recent-sessions-title"><h3 data-i18n="saved:recentSessions" id="recent-sessions-title">Recent sessions</h3>
        <p data-i18n="saved:recentHelp" class="form-note">The last 5 maps you did not save as projects. Open one and choose Project → Save project to keep it.</p>
        ${recent.sessions.length ? `<div class="project-list">${recent.sessions.map((session) => sessionMarkup(session, { openId })).join("")}</div>` : '<div data-i18n="saved:noSessions" class="empty-state">No recent sessions.</div>'}
        <div class="recent-sessions__options"><label><input type="checkbox" data-autosave-enabled ${autosave.enabled ? "checked" : ""} /> <span data-i18n="saved:keepWork">Keep unsaved work and copies of local files in this browser</span></label>
        ${unsaved ? '<button data-i18n="saved:deleteAll" type="button" class="button--danger" data-autosave-forget-all>Delete all unsaved work…</button>' : ""}</div>
      </section>` : ""}`,
  });
  const root = ui.dialog.querySelector("#dialog-content");
  const opens = (attribute, open) => root.querySelectorAll(`[${attribute}]`).forEach((button) => button.addEventListener("click", async () => {
    ui.dialog.close();
    try { await open(button.getAttribute(attribute)); } catch (error) { ui.error(error.message); }
  }));
  opens("data-project-id", (id) => projectManager.loadSaved(id));
  opens("data-autosave-id", (id) => openAutosaved(ui, id));
  root.querySelector("[data-autosave-enabled]")?.addEventListener("change", (event) => autosave.setEnabled(event.target.checked));
  root.querySelectorAll("[data-autosave-forget]").forEach((button) => button.addEventListener("click", () => {
    const record = [...recent.sessions, ...recent.drafts].find((item) => item.id === button.dataset.autosaveForget);
    confirmForget(ui, { title: record.kind === "draft" ? t("saved:confirmVersion", { defaultValue: "Delete this unsaved version?" }) : t("saved:confirmSession", { defaultValue: "Delete this session?" }), detail: `${sessionTitle(record)}, ${when(record.savedAt)}`, forget: () => autosave.forget(record.id) });
  }));
  root.querySelector("[data-autosave-forget-all]")?.addEventListener("click", () => confirmForget(ui, {
    title: t("saved:confirmAll", { defaultValue: "Delete all unsaved work?" }), detail: t("saved:confirmAllDetail", { defaultValue: "Recent sessions: {{sessions}}. Unsaved project versions: {{versions}}.", sessions: recent.sessions.length, versions: recent.drafts.length }), forget: () => autosave.forgetAll(),
  }));
}

function confirmForget(ui, { title, detail, forget }) {
  ui.openDialog({
    eyebrow: t("saved:localProjects", { defaultValue: "Local projects" }),
    title,
    content: `<p>${escapeHtml(detail)}</p><p><strong data-i18n="saved:cannotUndo">This cannot be undone.</strong> <span data-i18n="saved:notAffected">Saved projects and files on your disk are not affected, and the map that is open stays open.</span></p>`,
    actions: [
      { label: t("saved:cancel", { defaultValue: "Cancel" }), handler: () => openProjectsDialog(ui) },
      { label: t("saved:delete", { defaultValue: "Delete" }), danger: true, handler: async () => {
        try { await forget(); } catch (error) { ui.error(`It could not be deleted: ${error.message}`); }
        await openProjectsDialog(ui);
      } },
    ],
  });
  ui.dialog.querySelector("#dialog-actions button")?.focus();
}

async function openAutosaved(ui, id) {
  const opened = await ui.autosave.open(id);
  if (!opened) return; // Kept the current map.
  ui.toast(ui.projectManager.isSaved()
    ? t("saved:openedLatest", { defaultValue: "Opened the latest version. The saved version stays as it was until you choose Project → Save project." })
    : t("saved:openedSession", { defaultValue: "Opened your recent session. Choose Project → Save project to keep it." }), { duration: 8000 });
}

/** When the app starts: says that there is unsaved work, and opens it only when asked. */
export async function offerRecentWork(ui) {
  let record = null;
  try { record = await ui.autosave.offer(); } catch { return; }
  if (!record) return;
  const toast = document.createElement("div");
  toast.className = "toast toast--offer";
  toast.setAttribute("role", "status");
  toast.innerHTML = `<p>${record.kind === "draft" ? '<span data-i18n="saved:offer.draft">Unsaved changes to</span>' : '<span data-i18n="saved:offer.session">Your last map was kept:</span>'} <strong></strong><small></small></p>
    <div><button data-i18n="saved:offer.open" type="button" data-offer-open>Open it</button><button data-i18n="saved:offer.all" type="button" data-offer-all>See all</button><button data-i18n="saved:notNow" type="button" data-offer-close>Not now</button></div>`;
  const fill = () => {
    toast.querySelector("strong").textContent = sessionTitle(record);
    toast.querySelector("small").textContent = when(record.savedAt);
  };
  fill();
  // The language may arrive after this does, or be changed while it shows.
  const shown = new AbortController();
  globalThis.addEventListener("gismap:interface-language", fill, { signal: shown.signal });
  const act = (selector, action) => toast.querySelector(selector).addEventListener("click", async () => {
    toast.remove();
    shown.abort();
    try { await action?.(); } catch (error) { ui.error(error.message); }
  });
  act("[data-offer-open]", () => openAutosaved(ui, record.id));
  act("[data-offer-all]", () => openProjectsDialog(ui));
  act("[data-offer-close]");
  document.querySelector("#toast-region").append(toast);
  // Once the person has something else on the map, the offer is out of date.
  const { remove } = ui.events.subscribe("layer:added", () => { toast.remove(); shown.abort(); remove(); });
}

/** Files the browser cannot open by itself: the person chooses them, and the layers come back with their styles. */
export function openMissingFilesDialog(ui, names) {
  const one = names.length === 1;
  ui.openDialog({
    eyebrow: t("saved:localFiles", { defaultValue: "Local files" }),
    title: t("saved:findFiles", { defaultValue: "Find {{count}} files for this map", defaultValue_one: "Find a file for this map", count: names.length }),
    content: `<p>${escapeHtml(t("saved:findFilesHelp", { defaultValue: "The browser can't open these files by itself. Choose them on your device, and the layers come back with their styles.", defaultValue_one: "The browser can't open this file by itself. Choose it on your device, and the layer comes back with its style.", count: names.length }))}</p>
      <ul class="project-delete-names">${names.map((name) => `<li>${escapeHtml(name)}</li>`).join("")}</ul>
      <input type="file" multiple hidden data-missing-files />`,
    actions: [
      { label: t("saved:notNow", { defaultValue: "Not now" }), handler: () => ui.dialog.close() },
      { label: one ? t("saved:chooseFile", { defaultValue: "Choose the file…" }) : t("saved:chooseFiles", { defaultValue: "Choose files…" }), primary: true, handler: async () => {
        const picked = await pickFiles(ui, ui.dialog.querySelector("[data-missing-files]"));
        if (!picked.length) return;
        const found = await ui.autosave.reattach(picked);
        const left = ui.projectManager.missingFiles();
        if (!found.length) { ui.error(`Choose the file${one ? "" : "s"} named ${names.join(", ")}.`); return; }
        ui.toast(t("saved:addedBack", { defaultValue: "Added back to the map: {{names}}", names: found.join(", ") }));
        if (left.length) openMissingFilesDialog(ui, left); else ui.dialog.close();
      } },
    ],
  });
}

/**
 * Lets the person choose files. Where the browser can, each comes with a link that opens
 * the same file again later; elsewhere this is the ordinary file input.
 */
export async function pickFiles(ui, input) {
  if (typeof globalThis.showOpenFilePicker === "function") {
    const extensions = String(input.accept || "").split(",").map((item) => item.trim()).filter((item) => /^\.[a-z0-9]{1,15}$/i.test(item));
    try {
      const handles = await globalThis.showOpenFilePicker({ multiple: input.multiple, ...(extensions.length ? { types: [{ description: "Map data", accept: { "application/octet-stream": extensions } }] } : {}) });
      return await Promise.all(handles.map(async (handle) => { const file = await handle.getFile(); ui.autosave?.rememberSource(file, { handle }); return file; }));
    } catch (error) {
      if (error.name === "AbortError") return [];
      // Not allowed here (a frame, or no recent click): the ordinary input still works.
    }
  }
  return new Promise((resolve) => {
    const done = () => { const files = [...input.files]; input.value = ""; resolve(files); };
    input.addEventListener("change", done, { once: true });
    input.addEventListener("cancel", () => { input.removeEventListener("change", done); resolve([]); }, { once: true });
    input.click();
  });
}

/** Dropped files. Their links can only be asked for during the drop itself, so call this before anything else waits. */
export function droppedFiles(ui, transfer) {
  const files = [...transfer?.files || []];
  const links = [...transfer?.items || []].filter((item) => item.kind === "file").map((item) => ({ file: item.getAsFile?.(), handle: item.getAsFileSystemHandle?.() }));
  const remembered = Promise.all(links.map(async ({ file, handle }) => {
    const found = await Promise.resolve(handle).catch(() => null);
    const match = file && files.find((item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified);
    if (match && found?.kind === "file") ui.autosave?.rememberSource(match, { handle: found });
  }));
  return remembered.then(() => files, () => files);
}
