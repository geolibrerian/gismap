# Draft: a verifiable AI-to-map workflow

Status: review draft only. Do not post automatically.

An AI assistant can prepare a map configuration from a public data URL, but a valid configuration is not proof that the data loaded or that the intended fields and styling are correct. A responsible workflow is:

1. Identify the publisher URL and source metadata.
2. Ask the assistant to produce a map link or supported map specification, with attribution.
3. Open it in a browser and inspect the layer, fields, filter, legend and extent.
4. Reopen the shared link, then state which checks were actually completed.

GISMap Online documents its portable map and agent workflows at https://gismap.online/guides/ai-agents/. It does not remove publisher restrictions or verify the underlying data automatically.

Disclosure to retain: “I contribute to GISMap Online.”
