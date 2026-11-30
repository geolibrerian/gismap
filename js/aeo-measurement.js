// Privacy-bounded product-outcome measurement. This module is inert until a
// maintainer explicitly enables it in installation-config.js with a consent
// check and a sink. It never reads map URLs, hashes, source URLs, coordinates,
// feature attributes, uploaded files, project names, or identifiers.

const EVENT_TYPES = new Set(["qualified_map_load", "artifact_created"]);
const ARTIFACT_TYPES = new Set(["share-link", "embed", "export", "project-package", "smart-image", "pdf", "atlas"]);
const AI_REFERRERS = new Set(["chatgpt.com", "chat.openai.com", "perplexity.ai", "gemini.google.com", "claude.ai", "copilot.microsoft.com"]);

const cleanPageId = (value) => {
  const path = String(value || "/").split(/[?#]/, 1)[0];
  return path.startsWith("/") ? path.slice(0, 160) : "/";
};

export function referralCategory(referrer = "") {
  if (!referrer) return "direct/unknown";
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    return AI_REFERRERS.has(host) || [...AI_REFERRERS].some(domain => host.endsWith(`.${domain}`)) ? "ai" : "other";
  } catch { return "direct/unknown"; }
}

export function createMockSink() {
  const events = [];
  return Object.freeze({ events, send: (event) => { events.push(event); } });
}

export function createAeoMeasurement({ config = globalThis.GISMAP_AEO_MEASUREMENT, documentRef = globalThis.document, clock = () => new Date().toISOString() } = {}) {
  const enabled = config?.enabled === true;
  const sink = config?.sink && typeof config.sink.send === "function" ? config.sink : createMockSink();
  const consent = typeof config?.hasConsent === "function" ? config.hasConsent : () => false;
  const emit = (event) => {
    if (!enabled || !consent()) return false;
    if (!EVENT_TYPES.has(event.type)) return false;
    sink.send(Object.freeze({ ...event, pageId: cleanPageId(event.pageId), referralCategory: referralCategory(documentRef?.referrer), observedAt: clock() }));
    return true;
  };
  return Object.freeze({
    enabled: () => enabled,
    trackQualifiedMapLoad: ({ pageId, exampleId = null, result = "success" } = {}) => emit({ type: "qualified_map_load", pageId, exampleId: exampleId ? String(exampleId).slice(0, 120) : null, result: result === "success" ? "success" : "failure" }),
    trackArtifact: ({ pageId, artifactType, result = "success" } = {}) => emit({ type: "artifact_created", pageId, artifactType: ARTIFACT_TYPES.has(artifactType) ? artifactType : "export", result: result === "success" ? "success" : "failure" }),
    bind(events, { mapController, locationRef = globalThis.location } = {}) {
      if (!events?.subscribe) return [];
      const pageId = cleanPageId(locationRef?.pathname);
      const afterPaint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return [
        events.subscribe("layer:added", async ({ config } = {}) => {
          try {
            await mapController?.whenReady?.();
            await afterPaint();
            this.trackQualifiedMapLoad({ pageId, exampleId: config?.catalogSlug || null });
          } catch { this.trackQualifiedMapLoad({ pageId, exampleId: config?.catalogSlug || null, result: "failure" }); }
        }),
        events.subscribe("project:exported", ({ kind } = {}) => this.trackArtifact({ pageId, artifactType: kind === "package" ? "project-package" : kind })),
        events.subscribe("artifact:created", ({ artifactType } = {}) => this.trackArtifact({ pageId, artifactType })),
      ];
    },
  });
}
