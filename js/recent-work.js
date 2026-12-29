// The dialogs that give work back: saved projects with their unsaved versions, recent
// sessions, and the files a map is missing. What is kept, and when, is in autosave.js.
import { describeChanges } from "./autosave.js?v=0.118.0-save-time";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const when = (value) => new Date(value).toLocaleString();
const layerCount = (project) => { const count = project?.layers?.length ?? 0; return `${count} layer${count === 1 ? "" : "s"}`; };

/** A name for a map nobody named: what is on it. */
export function sessionTitle({ name, project }) {
  if (name && name !== "Untitled project") return name;
  const titles = (project?.layers || []).map((layer) => layer.title || layer.fileName).filter(Boolean);
  if (titles.length) return titles.length > 2 ? `${titles.slice(0, 2).join(", ")} and ${titles.length - 2} more` : titles.join(" and ");
  if (project?.drawings?.length) return "Map with drawings";
  if (project?.notes?.length || project?.mapNotes?.length) return "Map with notes";
  return "Untitled map";
}

export function originText(origin) {
  if (!origin?.name) return "";
  const from = { qr: "the QR code in", "smart-image": "the Smart image", package: "the project package", project: "the project file" }[origin.kind] || "the file";
  return `Opened from ${from} ${origin.name}`;
}

/** The local files, by what opening the map again takes. */
export function filesText(files = []) {
  const groups = [
    ["kept in this browser", files.filter((file) => file.copied)],
    ["opened from your disk", files.filter((file) => !file.copied && file.linked)],
    ["you will be asked to choose", files.filter((file) => !file.copied && !file.linked)],
  ].filter(([, group]) => group.length);
  const names = (group) => `${group.slice(0, 4).map((file) => `${file.name}${file.original ? ` (from ${file.original})` : ""}`).join(", ")}${group.length > 4 ? ` and ${group.length - 4} more` : ""}`;
  return groups.length ? `Local files ${groups.map(([how, group]) => `${how}: ${names(group)}`).join("; ")}` : "";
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
      <button class="project-card project-card--unsaved" data-autosave-id="${escapeHtml(draft.id)}"><strong>${newer ? "Latest version" : "Older version"} <em>Not saved</em></strong>${details([`${when(draft.savedAt)} · ${layerCount(draft.project)}${draft.id === openId ? " · Open now" : ""}`, `Different from the saved version: ${describeChanges(project, draft.project).join("; ")}`, filesText(draft.files)])}</button>
      ${draft.id === openId ? "" : `<button type="button" class="project-version__delete" data-autosave-forget="${escapeHtml(draft.id)}" aria-label="Delete this unsaved version of ${escapeHtml(project.name)}">×</button>`}
    </div>`;
  }).join("");
  return `<section class="project-versions" aria-label="${escapeHtml(project.name)}"><h3>${escapeHtml(project.name)}</h3>
    ${rows}
    <button class="project-card" data-project-id="${id}"><strong>Saved version</strong>${details([facts, ...source])}</button>
  </section>`;
}

export function sessionMarkup(session, { openId = null } = {}) {
  const title = sessionTitle(session);
  return `<div class="project-version">
    <button class="project-card" data-autosave-id="${escapeHtml(session.id)}"><strong>${escapeHtml(title)}</strong>${details([`${when(session.savedAt)} · ${layerCount(session.project)}${session.id === openId ? " · Open now" : ""}`, filesText(session.files), originText(session.origin)])}</button>
    ${session.id === openId ? "" : `<button type="button" class="project-version__delete" data-autosave-forget="${escapeHtml(session.id)}" aria-label="Delete the session ${escapeHtml(title)}">×</button>`}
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
    eyebrow: "Local projects",
    title: "Select a project",
    content: `${problem ? `<p class="form-note" role="alert">${escapeHtml(problem)}</p>` : ""}
      ${saved.length ? `<div class="project-list">${saved.join("")}</div>` : '<div class="empty-state">No projects are saved in this browser yet.</div>'}
      ${autosave ? `<section class="recent-sessions" aria-labelledby="recent-sessions-title"><h3 id="recent-sessions-title">Recent sessions</h3>
        <p class="form-note">The last 5 maps you did not save as projects. Open one and choose Project → Save project to keep it.</p>
        ${recent.sessions.length ? `<div class="project-list">${recent.sessions.map((session) => sessionMarkup(session, { openId })).join("")}</div>` : '<div class="empty-state">No recent sessions.</div>'}
        <div class="recent-sessions__options"><label><input type="checkbox" data-autosave-enabled ${autosave.enabled ? "checked" : ""} /> <span>Keep unsaved work and copies of local files in this browser</span></label>
        ${unsaved ? '<button type="button" class="button--danger" data-autosave-forget-all>Delete all unsaved work…</button>' : ""}</div>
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
    confirmForget(ui, { title: record.kind === "draft" ? "Delete this unsaved version?" : "Delete this session?", detail: `${sessionTitle(record)}, ${when(record.savedAt)}`, forget: () => autosave.forget(record.id) });
  }));
  root.querySelector("[data-autosave-forget-all]")?.addEventListener("click", () => confirmForget(ui, {
    title: "Delete all unsaved work?", detail: `${recent.sessions.length} recent sessions and ${recent.drafts.length} unsaved project versions`, forget: () => autosave.forgetAll(),
  }));
}

function confirmForget(ui, { title, detail, forget }) {
  ui.openDialog({
    eyebrow: "Local projects",
    title,
    content: `<p>${escapeHtml(detail)}</p><p><strong>This can't be undone.</strong> Saved projects and files on your disk are not affected, and the map that is open stays open.</p>`,
    actions: [
      { label: "Cancel", handler: () => openProjectsDialog(ui) },
      { label: "Delete", danger: true, handler: async () => {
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
    ? "Opened the latest version. The saved version stays as it was until you choose Project → Save project."
    : "Opened your recent session. Choose Project → Save project to keep it.", { duration: 8000 });
}

/** When the app starts: says that there is unsaved work, and opens it only when asked. */
export async function offerRecentWork(ui) {
  let record = null;
  try { record = await ui.autosave.offer(); } catch { return; }
  if (!record) return;
  const toast = document.createElement("div");
  toast.className = "toast toast--offer";
  toast.setAttribute("role", "status");
  toast.innerHTML = `<p>${record.kind === "draft" ? "Unsaved changes to" : "Your last map was kept:"} <strong>${escapeHtml(sessionTitle(record))}</strong><small>${escapeHtml(when(record.savedAt))}</small></p>
    <div><button type="button" data-offer-open>Open it</button><button type="button" data-offer-all>See all</button><button type="button" data-offer-close>Not now</button></div>`;
  const act = (selector, action) => toast.querySelector(selector).addEventListener("click", async () => {
    toast.remove();
    try { await action?.(); } catch (error) { ui.error(error.message); }
  });
  act("[data-offer-open]", () => openAutosaved(ui, record.id));
  act("[data-offer-all]", () => openProjectsDialog(ui));
  act("[data-offer-close]");
  document.querySelector("#toast-region").append(toast);
  // Once the person has something else on the map, the offer is out of date.
  const { remove } = ui.events.subscribe("layer:added", () => { toast.remove(); remove(); });
}

/** Files the browser cannot open by itself: the person chooses them, and the layers come back with their styles. */
export function openMissingFilesDialog(ui, names) {
  const one = names.length === 1;
  ui.openDialog({
    eyebrow: "Local files",
    title: one ? "Find a file for this map" : `Find ${names.length} files for this map`,
    content: `<p>The browser can't open ${one ? "this file" : "these files"} by itself. Choose ${one ? "it" : "them"} on your device, and the ${one ? "layer comes" : "layers come"} back with ${one ? "its style" : "their styles"}.</p>
      <ul class="project-delete-names">${names.map((name) => `<li>${escapeHtml(name)}</li>`).join("")}</ul>
      <input type="file" multiple hidden data-missing-files />`,
    actions: [
      { label: "Not now", handler: () => ui.dialog.close() },
      { label: one ? "Choose the file…" : "Choose files…", primary: true, handler: async () => {
        const picked = await pickFiles(ui, ui.dialog.querySelector("[data-missing-files]"));
        if (!picked.length) return;
        const found = await ui.autosave.reattach(picked);
        const left = ui.projectManager.missingFiles();
        if (!found.length) { ui.error(`Choose the file${one ? "" : "s"} named ${names.join(", ")}.`); return; }
        ui.toast(`${found.join(", ")} added back to the map.`);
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
