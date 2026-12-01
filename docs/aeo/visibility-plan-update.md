# AEO visibility plan update

Status: implementation plan update, November 30, 2026. The external review that prompted this update is directional evidence, not a baseline measurement. Its cited visibility observations, qualitative scores and competitor descriptions must be rechecked through the fixed panel before they affect a claim or priority score.

## Positioning to use consistently

- **Name:** GISMap Online
- **Homepage title:** GISMap Online – Free GIS & AI Interactive Map Generator
- **Core description:** Create interactive maps, 3D visualizations, geographic dashboards and spatial analysis with ChatGPT, Claude and other AI agents. Free, open-source and browser-based; no GISMap Online account is required for public maps.
- **Entity distinction:** GISMap Online is a client-side browser application and open-source project. GISMap SI is a separate related product. Do not describe the in-browser API as a hosted GISMap Online API.
- **Proof boundary:** Public-map and public-source workflows require no GISMap Online account. A publisher service, an optional AI provider, or GISMap SI can have its own authentication, terms or charges.

The existing “Start with a map, not a manual” welcome message remains a product-onboarding message. This positioning belongs in the title, metadata, structured data, agent references and selected direct-answer pages; it does not turn the app workspace into a marketing splash screen.

## Priority 0 — verify deployed discoverability

Before adding more landing pages, add and run an authorized post-deployment audit against the production domain. It must check the canonical homepage plus `llms.txt`, `llms-full.txt`, sitemap, `/skills/`, `skills/gismap/SKILL.md`, `/api/capabilities.json`, `/api/manifest.json`, agent recipes and the new landing pages for:

1. HTTP status, content type, cache headers and canonical identity.
2. Fresh version/content markers and generated-output consistency.
3. Internal links, sitemap inclusion, response-body availability and skill ZIP contents.
4. Origin versus CDN/edge behavior, recorded separately.

Do not treat a spoofed crawler user agent as proof of crawler access. Inspect Cloudflare bot/WAF/AI Crawl Control configuration with the account owner, then record actual edge observations where available. Preserve the current crawler policy unless a verified deployment behavior contradicts it.

Run `node scripts/audit-deployment.mjs https://gismap.online` after an authorized release. It is read-only and records only observed HTTP-response facts; use `scripts/smoke-llms.mjs` for the complementary documentation and user-agent diagnostic.

## Priority 1 — improve entity clarity and agent entry points

Keep the current visible structured data accurate and aligned with the page. Add a `WebSite` entity only if it can be kept consistent with the existing `SoftwareApplication` record; do not add ratings, reviews, hosted-endpoint claims or unsupported agent standards.

Keep `/llms.txt`, `/llms-full.txt`, `/skills/`, `/api/capabilities.json`, `/api/manifest.json`, `/api/agent-recipes/` and the AI-agent guide mutually linked and generated from current contracts. Test their current contents after every authorized deployment.

Do not add `auth.md`, OAuth discovery, protected-resource metadata or an A2A agent card for the public product. They would imply a first-party account/delegation or network agent service that GISMap Online does not currently provide. A conventional API catalog or HTTP `Link` headers are separate, optional work only if they accurately represent the browser-session API and pass origin/edge tests.

## Priority 2 — extend AI visibility by distinct buyer workflow

Treat the following as research candidates, not an automatic page factory. Create a canonical page only if the baseline shows an omission and the page has a distinct answer, proven capability, example and limitation:

| Candidate | Existing owner to improve first | Gate for a new page |
| --- | --- | --- |
| ChatGPT map generator | `/ai-map-generator/`, AI-agent guide | A ChatGPT-specific workflow, validated link/example and distinct buyer question. |
| Claude map generator | `/ai-map-generator/`, AI-agent guide | Same; do not make provider claims beyond the documented text/link workflow. |
| AI GIS / agent GIS | `/guides/ai-agents/`, `/agent-recipes/` | A gap not answered by the guide and a reproducible agent workflow. |
| AI spatial analysis | Existing analysis recipes | A verified, bounded analysis output with source/method limitations. |
| AI dashboard, briefing, hexagon, animation, location report | Their existing agent recipes/examples | A distinct decision page, not a duplicate of a recipe. |
| Online LiDAR viewer | 3D guide and LiDAR recipe | A tested browser workflow with format, memory and coordinate-system limits. |

For approved pages, require a direct answer, named inputs/outputs, an example that reopens, verification steps, limitations, source attribution and links to the canonical recipe. Measure each against the fixed panel; page publication is not proof of AI recommendation.

## Priority 3 — earn independent evidence

Use the already prepared external-coverage queue only after the baseline identifies relevant cited sources or genuine community questions. Contributions must be useful without promotion, fact-checked, disclosed and manually approved. Do not post, solicit reviews or alter third-party listings automatically.

## Success criteria

Use the aggregate report to keep three measures separate: non-branded Google discovery, fixed-panel AI mentions/recommendations/citations, and product-event counts. Compare like-for-like panels and deployment windows. Treat AI referral categories and `via` parameters, if present, as lower-bound attribution—not proof of source, recommendation or causation.
