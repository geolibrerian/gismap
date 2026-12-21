import test from "node:test";
import assert from "node:assert/strict";
import { createWidgetRegistry } from "../js/dashboard/widgets.js";
import { parseDashboard, serializeDashboard, validateDashboard } from "../js/dashboard/schema.js";
import { DashboardSession } from "../js/dashboard/commands.js";
import { packDashboard, unpackDashboard } from "../js/dashboard/share.js";
import { contrast, FONTS, fontsHref, LOOKS, lookStyle, normalizeStyle, styleOutput, styleWarnings, textOn } from "../js/dashboard/theme.js";

const registry = createWidgetRegistry();
const fires = { uid: "layer-1", title: "Fire perimeters", url: "https://example.com/arcgis/rest/services/Fires/FeatureServer/0", queryable: true, fields: [{ name: "OBJECTID", type: "oid" }, { name: "GIS_ACRES", type: "double" }] };
const started = () => {
  const s = new DashboardSession({ registry, layers: () => [fires] });
  s.dispatch("dashboard.create", {});
  s.dispatch("dashboard.addWidget", { type: "metric", layer: "Fire perimeters" });
  return s;
};
const share = (doc) => {
  const packed = packDashboard(doc, [{ url: fires.url, title: fires.title, sourceType: "feature", visible: true }], registry);
  return { packed: packed.dashboard, opened: validateDashboard(unpackDashboard(packed.dashboard, [{ title: fires.title, url: fires.url }]), { registry }).dashboard };
};

test("a style keeps only listed fonts, #rrggbb colors and known effect values", () => {
  const style = normalizeStyle({
    fonts: { title: "share-tech-mono", body: "Comic Sans", numbers: "x;} body{display:none" },
    colors: { background: "#0A0804", text: "red", accent: "#f2a93b;background:url(https://evil.example)", line: "#abc" },
    effects: { texture: "dots", glow: "on", frame: "wavy", corners: "theme", __proto__: { polluted: "yes" } },
    look: "nope",
    extra: "dropped",
  });
  assert.deepEqual(style, { fonts: { title: "share-tech-mono" }, colors: { background: "#0a0804" }, effects: { texture: "dots", glow: "on" } });
  assert.equal(normalizeStyle({ fonts: { title: "constructor" } }).fonts.title, undefined, "inherited names are not fonts");
});

test("dashboard.setStyle applies a look, changes parts, undoes and resets", () => {
  const s = started();
  const look = s.dispatch("dashboard.setStyle", { look: "radar" });
  assert.equal(look.ok, true, look.error);
  assert.equal(s.dashboard.theme.mode, "dark");
  assert.equal(s.dashboard.theme.style.look, "radar");
  assert.equal(s.dashboard.theme.style.fonts.title, "share-tech-mono");
  assert.equal(s.dashboard.theme.style.effects.mapTint, "tint");

  assert.equal(s.dispatch("dashboard.setStyle", { colors: { accent: "#33CCFF" }, fonts: { body: "" }, effects: { glow: "off" } }).ok, true);
  const { style } = s.dashboard.theme;
  assert.equal(style.colors.accent, "#33ccff");
  assert.equal(style.fonts.body, undefined, "an empty string goes back to the theme's font");
  assert.equal(style.effects.glow, undefined, "the default value isn't stored");
  assert.equal(style.colors.background, LOOKS.radar.colors.background, "other parts are kept");

  s.undo();
  assert.equal(s.dashboard.theme.style.colors.accent, LOOKS.radar.colors.accent);
  assert.equal(s.dispatch("dashboard.setStyle", { reset: true }).ok, true);
  assert.deepEqual(s.dashboard.theme.style, { fonts: {}, colors: {}, effects: {} });
  assert.equal(s.dashboard.theme.mode, "dark", "reset clears the style, not the mode");
});

test("dashboard.setStyle refuses what it can't use and changes nothing", () => {
  const s = started();
  const before = structuredClone(s.dashboard.theme);
  for (const args of [
    { look: "disco" },
    { fonts: { title: "Papyrus" } },
    { fonts: { heading: "inter" } },
    { colors: { accent: "orange" } },
    { colors: { accent: "#fff" } },
    { effects: { glow: "bright" } },
    { effects: { blur: "on" } },
    { effects: { constructor: "on" } },
    { fonts: ["inter"] },
  ]) {
    const result = s.dispatch("dashboard.setStyle", args);
    assert.equal(result.ok, false, JSON.stringify(args));
    assert.ok(result.error);
  }
  assert.deepEqual(s.dashboard.theme, before);
  const described = s.dispatch("dashboard.describe").result;
  assert.ok(described.styles.looks.radar);
  assert.ok(described.styles.fonts.includes("vt323"));
  assert.deepEqual(described.styles.effects.texture, ["none", "dots", "grid", "scanlines"]);
});

test("styles travel in files and share links; an unchanged look travels as its name", () => {
  const s = started();
  s.dispatch("dashboard.setStyle", { look: "blueprint" });
  const plain = share(s.dashboard);
  assert.deepEqual(plain.packed.y, { l: "blueprint" });
  assert.equal(plain.opened.theme.mode, "dark");
  assert.deepEqual(plain.opened.theme.style, s.dashboard.theme.style);

  s.dispatch("dashboard.setStyle", { colors: { accent: "#ff5500" }, fonts: { numbers: "vt323" } });
  const changed = share(s.dashboard);
  assert.equal(changed.packed.y.c.accent, "#ff5500");
  assert.deepEqual(changed.opened.theme.style, s.dashboard.theme.style);

  const file = parseDashboard(serializeDashboard(s.dashboard), { registry });
  assert.deepEqual(file.dashboard.theme, s.dashboard.theme);

  const none = started();
  assert.equal(share(none.dashboard).packed.y, undefined, "no style, nothing in the link");
});

test("bad styles in a file or link are cleaned, and the early accent is kept", () => {
  const s = started();
  const doc = JSON.parse(serializeDashboard(s.dashboard));
  doc.theme = { mode: "dark", accent: "#123456", style: { fonts: { title: "url(x)" }, colors: { text: "javascript:alert(1)" }, effects: { texture: "<script>" } } };
  const opened = validateDashboard(doc, { registry });
  assert.equal(opened.ok, true);
  assert.deepEqual(opened.dashboard.theme, { mode: "dark", style: { fonts: {}, colors: { accent: "#123456" }, effects: {} } });

  const packed = share(s.dashboard).packed;
  packed.y = { l: "radar", c: { text: "expression(alert(1))", accent: "#00ff00" }, f: { title: "'; }" } };
  const unpacked = validateDashboard(unpackDashboard(packed, [{ title: fires.title, url: fires.url }]), { registry }).dashboard;
  assert.deepEqual(unpacked.theme.style.colors, { accent: "#00ff00" });
  assert.deepEqual(unpacked.theme.style.fonts, {});
});

test("style output: custom properties, effects, readable text on the accent and allowed fonts only", () => {
  const { vars, attributes, families } = styleOutput(lookStyle("radar").style);
  assert.equal(vars["--dash-bg"], LOOKS.radar.colors.background);
  assert.equal(vars["--dash-font-title"], FONTS["share-tech-mono"].stack);
  assert.equal(vars["--dash-on-accent"], "#000000", "dark text on amber");
  assert.equal(attributes.texture, "dots");
  assert.equal(attributes.mapTint, "tint");
  assert.ok(families.includes("Share+Tech+Mono"));
  assert.equal(styleOutput({}).attributes.texture, "none");
  assert.equal(textOn("#123a66"), "#ffffff");
  assert.ok(contrast("#000000", "#ffffff") > 20);
  assert.equal(fontsHref(["Share+Tech+Mono", "Evil:wght@400&family=x", "VT323"]), "https://fonts.googleapis.com/css2?family=Share+Tech+Mono&family=VT323&display=swap");
  assert.equal(fontsHref([]), null);
  assert.deepEqual(styleWarnings({ colors: { text: "#222222", surface: "#111111" } }), ["Text is hard to read on the widget color."]);
  for (const [id, look] of Object.entries(LOOKS)) {
    assert.deepEqual(styleWarnings(look), [], `${id} is readable`);
    for (const key of Object.values(look.fonts)) assert.ok(FONTS[key], `${id} uses a listed font`);
  }
});
