// Suggest how to animate a layer, with the reason for each suggestion.
// Rules only (no AI): geometry, field names/types and the layer's title. A
// Timeline is offered only when a real date field exists; without one the
// suggestions are Ambient loops or a Scenario sweep, never an invented date.
import { t } from "../i18n/index.js?v=0.131.0-discover-language";
import { listed } from "../listed-text.js?v=0.131.0-discover-language";
import { CINEMATIC_EFFECTS, effectFields, suggestEffect, valueField } from "./cinematic-effects.js?v=0.131.0-discover-language";
import { numericFieldCandidates, temporalFieldCandidates } from "./temporal-adapter.js?v=0.4.0-sequence";

const geometryOf = (layer) => (/point/i.test(layer?.geometryType || "") ? "point" : /line/i.test(layer?.geometryType || "") ? "line" : /polygon/i.test(layer?.geometryType || "") ? "polygon" : "");
const thingsFor = (geometry) => (geometry === "point" ? t("style:animate.points", { defaultValue: "points" }) : geometry === "line" ? t("style:animate.lines", { defaultValue: "lines" }) : geometry === "polygon" ? t("style:animate.areas", { defaultValue: "areas" }) : t("style:animate.features", { defaultValue: "features" }));
/** An effect's name inside a sentence. */
const nameOf = (type) => (listed("style", CINEMATIC_EFFECTS[type]?.label) || type).toLowerCase();

/**
 * Ranked suggestions for `layer` ({ title, geometryType, fields }), best first:
 * [{ id, kind: "time" | "number" | "none", order?, effect, field, timeMode, label, reason, provenance }].
 * `label` is the kind in English, a colon, and the suggestion in the interface language.
 * `order` ("listed") marks a Sequence: the field's values played in the layer's 3D chart order.
 */
export function recommendAnimations(layer = {}, { sample = {} } = {}) {
  const geometry = geometryOf(layer);
  const fields = layer.fields || [];
  const title = String(layer.title || "");
  const dates = temporalFieldCandidates(layer);
  const numbers = numericFieldCandidates(layer);
  const found = effectFields(fields, sample);
  const themed = suggestEffect({ title, geometryType: layer.geometryType, fields, sample });
  const value = valueField(fields, sample);
  const things = thingsFor(geometry);
  // Rise and Grow are whole-layer effects, so timelines and sweeps fall back to glow.
  const stepped = themed === "extrude" || themed === "grow" ? "glow" : themed;
  const out = [];
  const add = (item) => { if (!out.some((existing) => existing.id === item.id)) out.push(item); };

  if (dates.length) {
    const date = dates[0];
    const effect = stepped;
    add({ id: `timeline-${effect}`, kind: "time", field: date.name, effect, timeMode: geometry === "point" ? "cumulative" : "instant",
      label: `Timeline: ${t("style:animate.playBy", { defaultValue: "play {{things}} by {{field}}", things, field: date.label })}`, provenance: "observed",
      reason: geometry === "point" ? t("style:animate.buildUpWhy", { defaultValue: "{{field}} holds real dates, so playback can step through the recorded observations and build them up.", field: date.label }) : t("style:animate.playByWhy", { defaultValue: "{{field}} holds real dates, so playback can step through the recorded observations.", field: date.label }) });
  }
  // A stacked 3D chart already says what order its groups go in: play them in it, bottom slab first.
  const chart = layer.spatialChart;
  if (chart?.groupBy && chart.groups?.length > 1 && chart.mode !== "attribute-extrusion") {
    const field = fields.find((item) => item.name === chart.groupBy);
    const name = field?.alias || chart.groupBy;
    add({ id: "sequence-strata", kind: "number", order: "listed", field: chart.groupBy, effect: "strata", timeMode: "cumulative",
      label: `Strata: ${t("style:animate.strata", { defaultValue: "build up by {{field}}, in stacked order", field: name })}`, provenance: "observed",
      reason: t("style:animate.strataWhy", { defaultValue: "The layer is stacked by {{field}}, so playback can drop each of its {{total}} groups onto the stack in the chart's order, bottom first. The order is the chart's; the steps are not dates.", field: name, total: chart.groups.length }) });
  }
  if (geometry === "line" && themed === "trains") {
    add({ id: "ambient-trains", kind: "none", effect: "trains", label: `Ambient: ${t("style:animate.trains", { defaultValue: "trains along the lines" })}`, provenance: "illustrative",
      reason: t("style:animate.trainsWhy", { defaultValue: "A rail or transit network suits trains running both ways along each line. They are not real vehicle positions or timetables." }) });
  }
  if (geometry === "line" && themed === "electricity") {
    add({ id: "ambient-electricity", kind: "none", effect: "electricity", label: `Ambient: ${t("style:animate.electric", { defaultValue: "electric flow along the lines" })}`, provenance: "illustrative",
      reason: t("style:animate.electricWhy", { defaultValue: "Utility lines suit decorative energy pulses. They do not show measured voltage, load, direction, or outages." }) });
  }
  if (geometry === "line" && ["sailboats", "ships"].includes(themed)) {
    add({ id: `ambient-${themed}`, kind: "none", effect: themed, label: `Ambient: ${t("style:animate.routes", { defaultValue: "{{effect}} along the routes", effect: nameOf(themed) })}`, provenance: "illustrative",
      reason: t("style:animate.vesselsWhy", { defaultValue: "The named water routes suit symbolic {{effect}}; they are not observed vessel positions, AIS tracks, or schedules.", effect: nameOf(themed) }) });
  }
  if (geometry === "line" && ["birds", "drones", "airplanes", "helicopters"].includes(themed)) {
    add({ id: `ambient-${themed}`, kind: "none", effect: themed, label: `Ambient: ${t("style:animate.routes", { defaultValue: "{{effect}} along the routes", effect: nameOf(themed) })}`, provenance: "illustrative",
      reason: t("style:animate.routesWhy", { defaultValue: "The line geometry can host symbolic {{effect}}; their movement is decorative unless the layer is an observed track dataset.", effect: nameOf(themed) }) });
  }
  if (geometry === "line" && themed === "traffic") {
    add({ id: "ambient-traffic", kind: "none", effect: "traffic", label: `Ambient: ${t("style:animate.traffic", { defaultValue: "traffic along the roads" })}`, provenance: "illustrative",
      reason: t("style:animate.trafficWhy", { defaultValue: "A road network suits car lights moving both ways along each road. Their speed and spacing are styling, not measured traffic." }) });
  }
  if (geometry === "line") {
    add({ id: "ambient-flow", kind: "none", effect: "flow", label: `Ambient: ${t("style:animate.flow", { defaultValue: "flow along the lines" })}`, provenance: "illustrative",
      reason: found.direction || found.speed ? t("style:animate.flowFieldsWhy", { defaultValue: "Line data with {{fields}} suits light moving along each line. The speed is styling, not a measured flow.", fields: [found.direction, found.speed].filter(Boolean).join(` ${t("style:animate.and", { defaultValue: "and" })} `) }) : t("style:animate.flowWhy", { defaultValue: "Line data suits light moving along each line. The speed is styling, not a measured flow." }) });
  }
  if (geometry === "polygon" && themed === "grow") {
    add({ id: "ambient-grow", kind: "none", effect: "grow", label: `Ambient: ${t("style:animate.grow", { defaultValue: "hexagons grow out of the ground" })}`, provenance: "observed",
      reason: t("style:animate.growWhy", { defaultValue: "The cells were made by hexagon binning, so each can grow from the ground to its own height and colour, lowest first. The growth is the animation; the heights are the data." }) });
  }
  if (geometry === "polygon" && value) {
    add({ id: "ambient-extrude", kind: "none", effect: "extrude", field: value, label: `Ambient: ${t("style:animate.rise", { defaultValue: "areas rise to {{field}}", field: value })}`, provenance: "observed",
      reason: t("style:animate.riseWhy", { defaultValue: "{{field}} is a number on every area, so heights can show it; the rise is the animation, the heights are the data.", field: value }) });
  }
  if (geometry === "point") {
    const effect = ["glow", "extrude", "grow"].includes(themed) ? "pulse" : themed;
    const label = effect === "wind" ? t("style:animate.wind", { defaultValue: "wind streaks" }) : effect === "quake" ? t("style:animate.quake", { defaultValue: "glowing epicentres" }) : ["snow", "rain", "fog", "lightning", "tornado", "hurricane", "storm"].includes(effect) ? listed("style", CINEMATIC_EFFECTS[effect]?.label) || effect : t("style:animate.pulse", { defaultValue: "pulsing points" });
    add({ id: `ambient-${effect}`, kind: "none", effect, label: `Ambient: ${label}`, provenance: "illustrative",
      reason: found.magnitude ? t("style:animate.pointsSizedWhy", { defaultValue: "Points without a timeline can animate in place sized by {{field}}, with a clear illustrative label.", field: found.magnitude }) : t("style:animate.pointsWhy", { defaultValue: "Points without a timeline can animate in place, with a clear illustrative label." }) });
  }
  if (numbers.length && !dates.length) {
    const sweep = numbers.find((field) => field.name === value) || numbers[0];
    add({ id: "scenario-sweep", kind: "number", field: sweep.name, effect: stepped, timeMode: "cumulative",
      label: `Scenario: ${t("style:animate.sweep", { defaultValue: "sweep {{field}} from low to high", field: sweep.label })}`, provenance: "illustrative",
      reason: t("style:animate.sweepWhy", { defaultValue: "{{field}} is a number, so playback can step through its values (up to each value at a time); it is a sweep, not time.", field: sweep.label }) });
  }
  if (!["extrude", "grow"].includes(themed) && !out.some((item) => item.kind === "none" && item.effect === themed)) {
    add({ id: `ambient-${themed}`, kind: "none", effect: themed, label: `Ambient: ${t("style:animate.every", { defaultValue: "{{effect}} on every feature", effect: nameOf(themed) })}`, provenance: "illustrative",
      reason: t("style:animate.everyWhy", { defaultValue: "The layer's name and shape suggest {{effect}}; every feature shows at once with the effect looping.", effect: nameOf(themed) }) });
  }
  add({ id: "ambient-reveal", kind: "none", effect: "reveal", field: value || null, label: `Ambient: ${value ? t("style:animate.reveal", { defaultValue: "reveal in order of {{field}}", field: value }) : t("style:animate.revealAny", { defaultValue: "reveal one after another" })}`, provenance: "illustrative",
    reason: value ? t("style:animate.revealWhy", { defaultValue: "Features appear in order of {{field}}, lowest first. The order is the data's; the pacing is styling.", field: value }) : t("style:animate.revealAnyWhy", { defaultValue: "Features appear in their stored order. That order is not a date and is labelled illustrative." }) });
  return out;
}
