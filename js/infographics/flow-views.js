// Non-map views of one resolved flow table, drawn with D3 into the box the
// map would use: a Sankey (d3-sankey and d3-shape links), a directed chord
// diagram (d3-chord with arrow ribbons) and an origin–destination matrix
// (d3-scale with a d3-scale-chromatic ramp). Each returns SVG markup only, so
// preview, SVG, PNG and PDF exports draw the same thing. Marks carry
// data-flow-key, so selection and notes work as they do on the map.

import { escapeXml, flowLabel, formatValue } from "./flow-map-svg.js";

export const VIEW_LABELS = Object.freeze({ map: "Map", sankey: "Sankey", chord: "Chord diagram", matrix: "Matrix" });
export const CHORD_MAX_PLACES = 30;
export const MATRIX_MAX = 25;

const round = (value) => Math.round(value * 10) / 10;
const clip = (value, max) => (String(value).length > max ? `${String(value).slice(0, max - 1)}…` : String(value));
const message = (box, text, tokens) => `<text x="${box.x + box.width / 2}" y="${box.y + box.height / 2}" font-size="15" fill="${tokens.muted}" text-anchor="middle">${escapeXml(text)}</text>`;

/** Every place in the drawn flows with its outgoing and incoming totals, busiest first. */
export function placeTotals(flows) {
  const places = new Map();
  const touch = (point) => places.get(point.id) || places.set(point.id, { id: point.id, name: point.name, out: 0, in: 0 }).get(point.id);
  for (const flow of flows) { touch(flow.origin).out += flow.weight; touch(flow.destination).in += flow.weight; }
  return [...places.values()].sort((a, b) => b.out + b.in - (a.out + a.in) || (a.id < b.id ? -1 : 1));
}

/** Weight between each ordered pair, summed across categories, and the key of the pair's largest flow. */
export function pairTotals(flows) {
  const pairs = new Map();
  for (const flow of flows) {
    const id = `${flow.origin.id}>${flow.destination.id}`;
    const pair = pairs.get(id) || { id, origin: flow.origin, destination: flow.destination, weight: 0, key: flow.key, largest: 0, categories: [] };
    pair.weight += flow.weight;
    if (flow.weight > pair.largest) { pair.largest = flow.weight; pair.key = flow.key; }
    if (flow.category) pair.categories.push(flow.category);
    pairs.set(id, pair);
  }
  return pairs;
}

/** Does the origin→destination graph have a cycle? A Sankey with shared nodes cannot draw one. */
export function hasCycle(flows) {
  const next = new Map();
  for (const flow of flows) (next.get(flow.origin.id) || next.set(flow.origin.id, new Set()).get(flow.origin.id)).add(flow.destination.id);
  const state = new Map();
  const visit = (node) => {
    if (state.get(node) === 1) return true;
    if (state.get(node) === 2) return false;
    state.set(node, 1);
    for (const target of next.get(node) || []) if (visit(target)) return true;
    state.set(node, 2);
    return false;
  };
  return [...next.keys()].some((node) => visit(node));
}

/**
 * The Sankey's node arrangement. "network" shares one node per place, so a
 * multi-stage table (source → carrier → use) reads left to right; it needs a
 * graph without cycles. "bipartite" puts every origin on the left and every
 * destination on the right, which suits trade with reciprocal pairs. "auto"
 * picks network for acyclic tables where some node is both a start and an end.
 */
export function sankeyArrangement(flows, requested = "auto") {
  const cyclic = hasCycle(flows);
  if (requested === "bipartite") return { layout: "bipartite", cyclic };
  if (requested === "network") return cyclic ? { layout: "bipartite", cyclic, fellBack: true } : { layout: "network", cyclic };
  const origins = new Set(flows.map((flow) => flow.origin.id));
  const staged = flows.some((flow) => origins.has(flow.destination.id));
  return { layout: staged && !cyclic ? "network" : "bipartite", cyclic };
}

// ---------------------------------------------------------------- Sankey

function sankeyView(model, box, { d3, tokens, colorOf, selectedKey, unit }) {
  const flows = model.ranking.displayed;
  const arrangement = sankeyArrangement(flows, model.recipe.design.sankeyLayout);
  const nodeId = (point, side) => (arrangement.layout === "network" ? `n:${point.id}` : `${side}:${point.id}`);
  const nodes = new Map();
  for (const flow of flows) {
    for (const [point, side] of [[flow.origin, "o"], [flow.destination, "d"]]) {
      const id = nodeId(point, side);
      if (!nodes.has(id)) nodes.set(id, { id, name: point.name, side });
    }
  }
  const labelSpace = Math.min(170, box.width * 0.2);
  const count = nodes.size;
  const padding = Math.max(2, Math.min(14, (box.height * 0.35) / Math.max(1, count / (arrangement.layout === "network" ? 3 : 2))));
  const layout = d3.sankey().nodeId((node) => node.id).nodeWidth(12).nodePadding(padding).nodeAlign(d3.sankeyJustify)
    .extent([[box.x + labelSpace, box.y + 8], [box.x + box.width - labelSpace, box.y + box.height - 8]]);
  const graph = layout({
    nodes: [...nodes.values()].map((node) => ({ ...node })),
    links: flows.map((flow) => ({ source: nodeId(flow.origin, "o"), target: nodeId(flow.destination, "d"), value: flow.weight, flow })),
  });
  const path = d3.sankeyLinkHorizontal();
  // Without categories, a band takes its source node's colour, so each stream can be followed.
  const sources = [...new Set(flows.map((flow) => flow.origin.id))];
  const bandColor = (flow) => (flow.category ? colorOf(flow) : tokens.palette[sources.indexOf(flow.origin.id) % tokens.palette.length]);
  const ordered = [...graph.links].sort((a, b) => b.value - a.value || (a.flow.key < b.flow.key ? -1 : 1));
  if (selectedKey) ordered.sort((a, b) => (a.flow.key === selectedKey) - (b.flow.key === selectedKey));
  const anchors = new Map();
  const links = ordered.map((link) => {
    const { flow } = link;
    anchors.set(flow.key, [(link.source.x1 + link.target.x0) / 2, (link.y0 + link.y1) / 2]);
    const label = `${flowLabel(flow)}: ${formatValue(flow.weight, unit)}${flow.category ? `, ${flow.category}` : ""}`;
    return `<g class="flow${flow.key === selectedKey ? " is-selected" : ""}" data-flow-key="${escapeXml(flow.key)}" data-category="${escapeXml(flow.category)}" style="--flow-order:${flow.rank}"><title>${escapeXml(label)}</title><path d="${path(link)}" fill="none" stroke="${bandColor(flow)}" stroke-opacity="0.55" stroke-width="${round(Math.max(1, link.width))}"/></g>`;
  });
  const selected = flows.find((flow) => flow.key === selectedKey);
  const isSelectedNode = (node) => selected && (node.id === nodeId(selected.origin, "o") || node.id === nodeId(selected.destination, "d"));
  const firstColumn = Math.min(...graph.nodes.map((node) => node.x0));
  const nodeMarks = graph.nodes.map((node) => {
    const value = formatValue(node.value, unit);
    // The first column labels outward to the left; every other column labels to its right, over a halo.
    const left = node.x0 <= firstColumn + 0.5;
    const tx = left ? node.x0 - 6 : node.x1 + 6;
    const textY = (node.y0 + node.y1) / 2;
    const tall = node.y1 - node.y0 >= 9;
    return `<g class="sankey-node${isSelectedNode(node) ? " is-selected" : ""}"><rect x="${round(node.x0)}" y="${round(node.y0)}" width="${round(node.x1 - node.x0)}" height="${round(Math.max(1, node.y1 - node.y0))}" fill="${tokens.text}"><title>${escapeXml(`${node.name}: ${value}`)}</title></rect>${tall || graph.nodes.length <= 30 ? `<text x="${round(tx)}" y="${round(textY + 4)}" font-size="11.5" font-weight="${isSelectedNode(node) ? 700 : 500}" fill="${tokens.text}" stroke="${tokens.halo}" stroke-width="3" paint-order="stroke" stroke-linejoin="round" text-anchor="${left ? "end" : "start"}">${escapeXml(clip(node.name, 22))} <tspan fill="${tokens.muted}" font-weight="400">${escapeXml(value)}</tspan></text>` : ""}</g>`;
  });
  return { marks: `<g class="flow-map__flows">${links.join("")}</g>${nodeMarks.join("")}`, anchors, arrangement };
}

// ---------------------------------------------------------------- chord

function chordView(model, box, { d3, tokens, selectedKey, unit }) {
  const all = placeTotals(model.ranking.displayed);
  const places = all.slice(0, CHORD_MAX_PLACES);
  const index = new Map(places.map((place, i) => [place.id, i]));
  const pairs = [...pairTotals(model.ranking.displayed).values()].filter((pair) => index.has(pair.origin.id) && index.has(pair.destination.id));
  const n = places.length;
  const matrix = Array.from({ length: n }, () => new Array(n).fill(0));
  const keys = Array.from({ length: n }, () => new Array(n).fill(null));
  const byCell = new Map();
  for (const pair of pairs) {
    const i = index.get(pair.origin.id), j = index.get(pair.destination.id);
    matrix[i][j] = pair.weight;
    keys[i][j] = pair.key;
    byCell.set(`${i},${j}`, pair);
  }
  const outer = Math.min(box.width, box.height) / 2 - 64;
  const inner = Math.max(40, outer - 12);
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const chords = d3.chordDirected().padAngle(Math.min(0.06, 8 / inner)).sortSubgroups(d3.descending).sortChords(d3.descending)(matrix);
  const arc = d3.arc().innerRadius(inner).outerRadius(outer);
  const ribbon = d3.ribbonArrow().radius(inner - 1).padAngle(1 / inner);
  const palette = tokens.palette;
  const colorOfPlace = (i) => palette[i % palette.length];
  const anchors = new Map();
  const selected = pairs.find((pair) => pair.key === selectedKey);
  const ordered = [...chords].sort((a, b) => (keys[a.source.index][a.target.index] === selectedKey) - (keys[b.source.index][b.target.index] === selectedKey));
  const ribbons = ordered.map((chord) => {
    const pair = byCell.get(`${chord.source.index},${chord.target.index}`);
    const angle = ((chord.source.startAngle + chord.source.endAngle) / 2 + (chord.target.startAngle + chord.target.endAngle) / 2) / 2;
    const reach = inner * 0.45;
    anchors.set(pair.key, [cx + Math.sin(angle) * reach, cy - Math.cos(angle) * reach]);
    const label = `${pair.origin.name} → ${pair.destination.name}: ${formatValue(pair.weight, unit)}${pair.categories.length > 1 ? ` (${pair.categories.length} categories)` : ""}`;
    return `<g class="flow${pair.key === selectedKey ? " is-selected" : ""}" data-flow-key="${escapeXml(pair.key)}"><title>${escapeXml(label)}</title><path d="${ribbon(chord)}" transform="translate(${round(cx)},${round(cy)})" fill="${colorOfPlace(chord.source.index)}" fill-opacity="0.72" stroke="${tokens.background}" stroke-width="0.5"/></g>`;
  });
  const groups = chords.groups.map((group) => {
    const place = places[group.index];
    const mid = (group.startAngle + group.endAngle) / 2;
    const x = Math.sin(mid) * (outer + 8), y = -Math.cos(mid) * (outer + 8);
    const right = mid < Math.PI;
    const isEnd = selected && (selected.origin.id === place.id || selected.destination.id === place.id);
    const showLabel = group.endAngle - group.startAngle > 0.035 || isEnd;
    return `<g class="chord-group${isEnd ? " is-selected" : ""}" transform="translate(${round(cx)},${round(cy)})"><path d="${arc(group)}" fill="${colorOfPlace(group.index)}"><title>${escapeXml(`${place.name}: ${formatValue(place.out, unit)} out, ${formatValue(place.in, unit)} in`)}</title></path>${showLabel ? `<text transform="translate(${round(x)},${round(y)}) rotate(${round((mid * 180) / Math.PI - 90 + (right ? 0 : 180))})" font-size="11" font-weight="${isEnd ? 700 : 500}" fill="${tokens.text}" text-anchor="${right ? "start" : "end"}" dominant-baseline="middle">${escapeXml(clip(place.name, 18))}</text>` : ""}</g>`;
  });
  return { marks: `<g class="flow-map__flows">${ribbons.join("")}</g>${groups.join("")}`, anchors };
}

// ---------------------------------------------------------------- matrix

function matrixRamp(d3, theme) {
  const interpolate = theme === "editorial-dark" ? d3.interpolateMagma : d3.interpolateYlOrBr;
  // Start a little above the ramp's end so the smallest flow stays visible against the page.
  return (t) => interpolate(theme === "editorial-dark" ? 0.15 + 0.82 * t : 0.08 + 0.92 * t);
}

function matrixView(model, box, { d3, tokens, selectedKey, unit }) {
  const flows = model.ranking.displayed;
  const pairs = pairTotals(flows);
  const totalsBy = (role) => {
    const totals = new Map();
    for (const pair of pairs.values()) totals.set(pair[role].id, { id: pair[role].id, name: pair[role].name, total: (totals.get(pair[role].id)?.total || 0) + pair.weight });
    return [...totals.values()].sort((a, b) => b.total - a.total || (a.id < b.id ? -1 : 1));
  };
  const allRows = totalsBy("origin"), allCols = totalsBy("destination");
  const rows = allRows.slice(0, MATRIX_MAX), cols = allCols.slice(0, MATRIX_MAX);
  const rowLabel = Math.min(150, box.width * 0.22), colLabel = Math.min(110, box.height * 0.25);
  const cell = Math.max(6, Math.min(44, (box.width - rowLabel - 8) / Math.max(1, cols.length), (box.height - colLabel - 8) / Math.max(1, rows.length)));
  const gridWidth = cell * cols.length, gridHeight = cell * rows.length;
  const x0 = box.x + (box.width - rowLabel - gridWidth) / 2 + rowLabel;
  const y0 = box.y + (box.height - colLabel - gridHeight) / 2 + colLabel;
  const visible = [...pairs.values()].filter((pair) => rows.some((row) => row.id === pair.origin.id) && cols.some((col) => col.id === pair.destination.id));
  const max = Math.max(...visible.map((pair) => pair.weight), 0) || 1;
  const ramp = matrixRamp(d3, model.recipe.design.theme);
  const color = d3.scaleSequential(ramp).domain([0, max]);
  const selected = flows.find((flow) => flow.key === selectedKey);
  const anchors = new Map();
  const grid = [];
  rows.forEach((row, r) => {
    cols.forEach((col, c) => {
      const x = x0 + c * cell, y = y0 + r * cell;
      grid.push(`<rect x="${round(x)}" y="${round(y)}" width="${round(cell)}" height="${round(cell)}" fill="none" stroke="${tokens.rule}" stroke-width="0.5"/>`);
    });
  });
  const cells = visible.map((pair) => {
    const r = rows.findIndex((row) => row.id === pair.origin.id), c = cols.findIndex((col) => col.id === pair.destination.id);
    const x = x0 + c * cell, y = y0 + r * cell;
    anchors.set(pair.key, [x + cell / 2, y + cell / 2]);
    const fill = color(pair.weight);
    const light = d3.hsl(fill).l > 0.55;
    const value = cell >= 34 ? `<text x="${round(x + cell / 2)}" y="${round(y + cell / 2 + 4)}" font-size="${cell >= 40 ? 10.5 : 9}" fill="${light ? "#23211d" : "#ffffff"}" text-anchor="middle">${escapeXml(formatValue(pair.weight))}</text>` : "";
    return `<g class="flow${pair.key === selectedKey ? " is-selected" : ""}" data-flow-key="${escapeXml(pair.key)}"><title>${escapeXml(`${pair.origin.name} → ${pair.destination.name}: ${formatValue(pair.weight, unit)}`)}</title><rect x="${round(x + 0.5)}" y="${round(y + 0.5)}" width="${round(cell - 1)}" height="${round(cell - 1)}" fill="${fill}"${pair.key === selectedKey ? ` stroke="${tokens.focus}" stroke-width="2"` : ""}/>${value}</g>`;
  });
  const size = Math.min(12, Math.max(8.5, cell * 0.42));
  const rowMarks = rows.map((row, r) => `<text x="${round(x0 - 6)}" y="${round(y0 + r * cell + cell / 2 + size / 3)}" font-size="${size}" font-weight="${selected?.origin.id === row.id ? 700 : 500}" fill="${tokens.text}" text-anchor="end">${escapeXml(clip(row.name, 20))}</text>`);
  const colMarks = cols.map((col, c) => {
    const x = x0 + c * cell + cell / 2;
    return `<text transform="translate(${round(x)},${round(y0 - 6)}) rotate(-50)" font-size="${size}" font-weight="${selected?.destination.id === col.id ? 700 : 500}" fill="${tokens.text}">${escapeXml(clip(col.name, 18))}</text>`;
  });
  const axis = `<text x="${round(x0 - rowLabel + 4)}" y="${round(y0 - 8)}" font-size="10" font-weight="700" fill="${tokens.muted}" letter-spacing="0.06em">FROM ↓  TO →</text>`;
  const stops = d3.range(0, 1.0001, 0.125).map((t) => `<stop offset="${round(t * 100)}%" stop-color="${ramp(t)}"/>`).join("");
  return {
    marks: `${grid.join("")}<g class="flow-map__flows">${cells.join("")}</g>${rowMarks.join("")}${colMarks.join("")}${axis}`,
    defs: `<linearGradient id="flow-matrix-ramp" x1="0" x2="1" y1="0" y2="0">${stops}</linearGradient>`,
    anchors, rampMax: max,
  };
}

/** Draw a non-map view into `box`. Returns { marks, defs, anchors, footnote, legend }. */
export function renderFlowView(view, model, box, context) {
  if (!model.ranking.displayed.length) return { marks: message(box, model.resolved.blocking?.message || "No flows to draw in this scope.", context.tokens), anchors: new Map() };
  if (!context.d3) return { marks: message(box, "Loading D3…", context.tokens), anchors: new Map() };
  if (view === "sankey") return sankeyView(model, box, context);
  if (view === "chord") return chordView(model, box, context);
  if (view === "matrix") return matrixView(model, box, context);
  throw new Error(`Unknown flow view “${view}”.`);
}

/** What the footer says about how a view encodes the data. Pure: it does not need the layout. */
export function flowViewFootnote(view, model) {
  const flows = model.ranking.displayed;
  if (view === "sankey") {
    const arrangement = sankeyArrangement(flows, model.recipe.design.sankeyLayout);
    return `Sankey: band width is proportional to weight; a node's height is the larger of what flows in and out.${arrangement.layout === "bipartite" ? " Origins are on the left and destinations on the right." : " Shared nodes read as stages, left to right."}${arrangement.fellBack ? " The data has a cycle, so places are shown as separate origins and destinations." : ""}`;
  }
  if (view === "chord") {
    const places = placeTotals(flows).length;
    return `Chord diagram: each place's arc is its outgoing plus incoming weight; ribbons run from origin to destination with the arrow at the destination, coloured by origin, categories combined.${places > CHORD_MAX_PLACES ? ` The ${CHORD_MAX_PLACES} busiest of ${places} places are shown.` : ""}`;
  }
  if (view === "matrix") {
    const pairs = [...pairTotals(flows).values()];
    const origins = new Set(pairs.map((pair) => pair.origin.id)).size, destinations = new Set(pairs.map((pair) => pair.destination.id)).size;
    return `Matrix: rows are origins and columns destinations; cell colour is weight on a linear scale from zero, categories combined; blank cells have no flow.${origins > MATRIX_MAX || destinations > MATRIX_MAX ? ` The ${MATRIX_MAX} largest origins and destinations are shown.` : ""}`;
  }
  return "";
}
