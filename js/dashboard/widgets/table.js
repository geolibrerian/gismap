// A virtualized attribute table: only the rows in view are in the DOM, so a
// table of 100,000 records scrolls as quickly as one of 100 (spec §6.5).
import { icon } from "../icons.js?v=0.4.0-styles";
import { createLoader, escapeHtml } from "./common.js?v=0.131.0-discover-language";

const ROW_HEIGHT = 30;
const OVERSCAN = 8;
const MAX_COLUMNS = 16;

const cellText = (value) => value == null ? "" : typeof value === "number" && Math.abs(value) > 1e11 && Math.abs(value) < 1e13 ? new Date(value).toISOString().slice(0, 10) : String(value);

export function mount(initial) {
  const load = createLoader();
  let current = initial;
  let dataset = null;
  let rows = [];
  let columns = [];
  let sort = null;
  let selectedId = null;
  const { body, frame } = initial;

  const toolbar = frame.querySelector(".dash-widget__tools");
  toolbar.innerHTML = `<button type="button" class="dash-icon-button" data-table-csv data-interactive title="Download these rows as CSV" aria-label="Download these rows as CSV">${icon("download")}</button>`;
  toolbar.querySelector("[data-table-csv]").addEventListener("click", () => downloadCsv(current, columns, rows));

  body.innerHTML = `<div class="dash-table" data-interactive><div class="dash-table__head" role="row"></div><div class="dash-table__scroll" tabindex="0" aria-label="Table rows"><div class="dash-table__spacer"><div class="dash-table__rows" role="rowgroup"></div></div></div></div>`;
  const head = body.querySelector(".dash-table__head");
  const scroll = body.querySelector(".dash-table__scroll");
  const spacer = body.querySelector(".dash-table__spacer");
  const list = body.querySelector(".dash-table__rows");

  const idOf = (row) => dataset?.objectIdField ? row[dataset.objectIdField] : null;
  const template = () => `repeat(${columns.length}, minmax(7rem, 1fr))`;

  function draw() {
    const start = Math.max(0, Math.floor(scroll.scrollTop / ROW_HEIGHT) - OVERSCAN);
    const end = Math.min(rows.length, start + Math.ceil(scroll.clientHeight / ROW_HEIGHT) + OVERSCAN * 2);
    list.style.transform = `translateY(${start * ROW_HEIGHT}px)`;
    list.innerHTML = rows.slice(start, end).map((row, offset) => {
      const id = idOf(row);
      return `<div class="dash-table__row${id != null && id === selectedId ? " is-selected" : ""}" role="row" data-row="${start + offset}" style="grid-template-columns:${template()}">${columns.map((column) => `<span role="cell" title="${escapeHtml(cellText(row[column]))}">${escapeHtml(cellText(row[column]))}</span>`).join("")}</div>`;
    }).join("");
  }

  function layout() {
    spacer.style.height = `${rows.length * ROW_HEIGHT}px`;
    spacer.style.minWidth = `${columns.length * 7}rem`;
    head.style.gridTemplateColumns = template();
    head.style.minWidth = spacer.style.minWidth;
    head.innerHTML = columns.map((column) => `<button type="button" role="columnheader" data-sort="${escapeHtml(column)}" aria-sort="${sort?.column === column ? (sort.descending ? "descending" : "ascending") : "none"}">${escapeHtml(column)}${sort?.column === column ? (sort.descending ? " ↓" : " ↑") : ""}</button>`).join("");
    draw();
  }

  scroll.addEventListener("scroll", () => { head.scrollLeft = scroll.scrollLeft; draw(); }, { passive: true });
  head.addEventListener("click", (event) => {
    const button = event.target.closest("[data-sort]");
    if (!button) return;
    const column = button.dataset.sort;
    sort = sort?.column === column ? { column, descending: !sort.descending } : { column, descending: false };
    applySort();
    layout();
  });
  list.addEventListener("click", (event) => {
    const element = event.target.closest("[data-row]");
    const row = element && rows[Number(element.dataset.row)];
    if (!row) return;
    selectedId = idOf(row);
    draw();
    const { widget, source } = current;
    current.bus.publish("table.record.selected", { source: widget.id, payload: { sourceId: source.id, objectIdField: dataset.objectIdField, id: selectedId, attributes: row } });
  });

  function applySort() {
    if (!sort) return;
    const { column, descending } = sort;
    rows = [...rows].sort((a, b) => {
      const left = a[column], right = b[column];
      if (left == null) return 1;
      if (right == null) return -1;
      const result = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right), undefined, { numeric: true });
      return descending ? -result : result;
    });
  }

  const unsubscribe = initial.bus.subscribe("map.feature.selected", ({ payload }) => {
    if (!dataset || payload.layerUid !== dataset.layer?.uid || !dataset.objectIdField) return;
    const id = payload.attributes?.[dataset.objectIdField];
    const index = rows.findIndex((row) => idOf(row) === id);
    if (index < 0) return;
    selectedId = id;
    scroll.scrollTop = Math.max(0, index * ROW_HEIGHT - scroll.clientHeight / 2);
    draw();
  });
  const resize = typeof ResizeObserver === "function" ? new ResizeObserver(() => draw()) : null;
  resize?.observe(scroll);

  return {
    async update(context) {
      current = context;
      const loaded = await load(context);
      if (!loaded || current !== context) return;
      dataset = loaded;
      const chosen = String(context.widget.config.fields || "").split(",").map((name) => name.trim()).filter(Boolean);
      const available = Object.keys(dataset.rows[0] || {});
      columns = (chosen.length ? chosen.filter((name) => available.includes(name)) : available.filter((name) => !/^(shape|geometry|__)/i.test(name))).slice(0, MAX_COLUMNS);
      rows = dataset.rows;
      applySort();
      if (!rows.length) { spacer.style.height = "0px"; head.innerHTML = ""; list.innerHTML = `<p class="dash-table__empty">No records match the filters.</p>`; list.style.transform = ""; return; }
      layout();
    },
    destroy() { unsubscribe(); resize?.disconnect(); },
  };
}

function downloadCsv(context, columns, rows) {
  if (!rows.length) return;
  const quote = (value) => { const text = cellText(value); return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; };
  const filters = context.filters.map((filter) => `${filter.field} = ${filter.label}`).join("; ");
  const header = [`# ${context.source?.title || "Data"} · exported ${new Date().toISOString()}${filters ? ` · filtered by ${filters}` : ""}`];
  const text = [...header, columns.map(quote).join(","), ...rows.map((row) => columns.map((column) => quote(row[column])).join(","))].join("\n");
  const link = context.frame.ownerDocument.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  link.download = `${(context.widget.config.title || "records").replace(/[^\w-]+/g, "-").toLowerCase()}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
