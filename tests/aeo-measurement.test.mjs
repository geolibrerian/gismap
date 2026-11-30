import assert from "node:assert/strict";
import test from "node:test";
import { EventBus } from "../js/events.js";
import { createAeoMeasurement, createMockSink, referralCategory } from "../js/aeo-measurement.js";

test("AEO measurement is inert by default and strips query/hash from paths", () => {
  const measurement = createAeoMeasurement({ documentRef: { referrer: "https://chatgpt.com/share/secret" } });
  assert.equal(measurement.enabled(), false);
  assert.equal(measurement.trackQualifiedMapLoad({ pageId: "/?layer=private#map=secret" }), false);
});

test("AEO measurement sends only consented, coarse outcome fields", () => {
  const sink = createMockSink();
  const measurement = createAeoMeasurement({ config: { enabled: true, hasConsent: () => true, sink }, documentRef: { referrer: "https://chatgpt.com/c/secret" }, clock: () => "2026-11-30T00:00:00.000Z" });
  assert.equal(measurement.trackQualifiedMapLoad({ pageId: "/examples/usgs-earthquakes/?layer=private#secret", exampleId: "usgs-earthquakes" }), true);
  assert.deepEqual(sink.events, [{ type: "qualified_map_load", pageId: "/examples/usgs-earthquakes/", exampleId: "usgs-earthquakes", result: "success", referralCategory: "ai", observedAt: "2026-11-30T00:00:00.000Z" }]);
  assert.equal(referralCategory("not a url"), "direct/unknown");
});

test("AEO measurement records an artifact only after a completed app event", () => {
  const sink = createMockSink(); const events = new EventBus();
  const measurement = createAeoMeasurement({ config: { enabled: true, hasConsent: () => true, sink }, documentRef: { referrer: "" } });
  measurement.bind(events, { locationRef: { pathname: "/share-embed-gis-map/" } });
  events.publish("artifact:created", { artifactType: "share-link" });
  assert.equal(sink.events.length, 1);
  assert.deepEqual(sink.events[0].type, "artifact_created");
  assert.equal(sink.events[0].pageId, "/share-embed-gis-map/");
  assert.equal(sink.events[0].referralCategory, "direct/unknown");
});
