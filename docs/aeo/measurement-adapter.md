# Product-outcome measurement adapter

`js/aeo-measurement.js` is disabled by default. It creates no network request, stores no events and changes no map workflow unless a maintainer explicitly supplies an enabled configuration, a consent function and a sink in `installation-config.js`.

The adapter permits only these coarse event fields: event type, page path without query/hash, example ID, artifact type, result, referral category and observation time. It intentionally excludes map URLs and hashes, source URLs, coordinates, feature attributes, uploaded data, project names, user IDs, tokens and raw referrers. `ai` referral is a lower-bound category based only on a small allowlist of known AI origins; all others are `other` or `direct/unknown`.

The app subscribes to a layer-added event, waits for the renderer's readiness and two animation frames, then records a qualified-map-load candidate. A failed readiness wait is recorded as a failed candidate. It separately records completed project exports and share/embedding artifact creation. It never labels event counts as users or activation rates.

## Enablement

Do not enable this by copying a vendor snippet. A maintainer must select an approved collection service, document retention and consent behavior, and provide an allowlisted sink. The implementation should remain independently disableable by setting `enabled: false` or removing the configuration.

```js
// installation-config.js — illustrative only; no endpoint is supplied by GISMap Online.
globalThis.GISMAP_AEO_MEASUREMENT = Object.freeze({
  enabled: false,
  hasConsent: () => false,
  sink: { send(event) { /* approved, privacy-reviewed collector */ } },
});
```

Before enabling, validate consent handling, retention, applicable privacy requirements and collector failure behavior. A failed or slow sink must never interrupt map loading, sharing or exporting.
