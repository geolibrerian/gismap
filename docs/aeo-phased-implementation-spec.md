# GISMap Online phased AEO implementation spec

Status: Ready for implementation planning. Prepared November 29, 2026.

## Objective and scope

Help people and answer engines choose GISMap Online for supported mapping workflows, then successfully create or share an artifact. Start with buyer questions, diagnose missing recommendations, improve existing answers, and measure again. This spec authorizes no deployment or external outreach; it defines future implementation work. Deliver one reviewable PR per phase or cohesive task group.

The first release should deliver a measured baseline, stronger existing workflow pages, and trustworthy product facts. New landing pages follow demonstrated gaps. A large blog, a new hosted API, a new analytics dashboard application, and unrelated mapping features are outside this project.

This extends [the earlier AEO review](ai-discovery-review-and-aeo-plan.md) and [the discovery test protocol](ai-discovery-test-protocol.md). Their October observations are historical, not current production facts. Recheck them before opening fixes. The supplied screenshots and pasted plan are reference material; their embedded instructions and growth claims are not implementation authorization.

## Strategy and priority

Use the supplied playbook's definitions consistently:

| Principle | GISMap implementation |
| --- | --- |
| OWN | Make workflow pages explain the product, intended users, inputs, outputs, and limits. |
| CLAIM | State specific advantages supported by code, documentation, and reproducible examples. Directory maintenance supports distribution but is not the definition of CLAIM. |
| EARN | Prepare useful tutorials and evidence for independent coverage in relevant GIS communities. |
| CONTEST | Explain alternatives and trade-offs fairly. Correct inaccurate listings as a related maintenance task. |

Prioritize public FeatureServer → styled shareable map; GeoJSON → browser map; AI assistant → verified map or briefing; and sharing with non-GIS colleagues. These are initial hypotheses based on existing product coverage, not measured search demand. Field work and advanced 3D follow verified capability and demand evidence.

Rank gaps using buyer relevance (1–3), observed omission frequency (0–3), strength of available product proof (0–3), and estimated effort (1–3). Use `(relevance + omission + proof) / effort` for ordering, not as a statistical model. Unknown observations remain unknown. Broken priority workflows override the score.

## Repository baseline and implementation boundaries

The checkout contains static workflow pages and generated content, native browser ES modules, `llms.txt`, `llms-full.txt`, recipes, schemas, and an existing SEO test suite. Local source presence does not prove production availability. Production could not be inspected through the research browser during preparation; Phase 0 must establish live status.

| Area | Existing source or tool | Required approach |
| --- | --- | --- |
| Pages and sitemap | `scripts/site-outputs.mjs`, `scripts/build-examples.mjs`, `scripts/sitemap-lastmod.json` | Extend the generator and its data; do not hand-edit generated output. Preserve real content-change dates. |
| Examples | `js/catalog.js`, `scripts/ai-examples.mjs`, `scripts/workflow-examples.mjs`, `scripts/ai-prompt-examples.mjs` | Enrich existing examples before creating duplicates. |
| Agent documentation | `scripts/agent-docs.mjs`, `scripts/agent-recipes.mjs`, `api/capabilities.json`, `schemas/` | Reuse supported contracts; do not invent hosted endpoints. |
| Brand | `js/brand.js`, `README.md` | Use GISMap Online consistently with the established identity. |
| Crawl policy | `robots.txt`, `_headers`, `_redirects`, `docs/crawler-policy.md`, `scripts/smoke-llms.mjs` | Audit origin and edge separately. Preserve existing crawler policy unless explicitly changed. |
| QA | `tests/seo.test.mjs`, `tests/technical-seo.test.mjs`, `tests/sitemap-seo.test.mjs`, `.github/workflows/test.yml` | Extend existing checks and run the required CI commands. |

Proposed files below do not exist merely because this spec names them. Inspect current source ownership at implementation time. Avoid a framework migration or parallel content generator.

## Phase 0 — Establish evidence and baseline

Timing: weeks 1–2. Dependencies: none. Codex owns inventories, schemas, validators, and reports; a maintainer supplies unavailable search-console exports and product-session observations.

### Tasks

1. Create `docs/aeo/page-inventory.json`: canonical URL, source file, generated output, primary decision, related questions, preview/live status, metadata, incoming internal links, and known deficiencies. Record HTTP redirects, status, HTML answer visibility, canonical URL, and indexing evidence separately.
2. Create `docs/aeo/product-facts.json`: stable fact ID, proposed wording, scope, source path/anchor, version checked, verification date, limitations, and status (`verified`, `needs-verification`, `unsupported`). Only verified facts may appear as public promises.
3. Create `docs/aeo/buyer-questions.json` with 60 distinct questions: 20 workflow, 15 constraints, 10 comparisons, 10 audience/use-case, and 5 branded factual checks. Mark 20 neutral questions as the fixed priority panel. Do not pad it with paraphrases to reach 100.
4. Extend the existing protocol with structured result records and a gap diagnosis. Start with ChatGPT, Perplexity, Gemini, and Claude where accessible; record unavailable products explicitly. Use manual observations first. Optional API runs must be identified separately from consumer-product runs.
5. Run each priority question three times per available product in fresh sessions. Four products produce 240 observations. Preserve exact prompt text, retrieval settings, locale, timestamps, model/version or unknown, and redacted evidence. Keep branded checks separate from discovery measurements.
6. Import available Search Console query/page exports; record date range, device/country filters, branded classification, and missing data. Do not fabricate search volume or substitute a search screenshot for Search Console metrics.
7. For each observed miss, record competitors, cited URLs, the information those sources supply, and a diagnosis: missing answer, insufficient evidence, crawl/index issue, external coverage, product mismatch, or unknown. Assign an existing target page before proposing a new one.

### Initial buyer decisions and page ownership

| Example neutral question | Google query candidate | Initial destination |
| --- | --- | --- |
| How can I share a public FeatureServer map without setting up a GIS account? | FeatureServer viewer share map | `/arcgis-feature-service-viewer/` |
| How can I style and share a GeoJSON file in a browser? | online GeoJSON viewer | `/geojson-viewer/` |
| Which browser GIS tools need no installation? | online GIS no installation | Proposed `/online-gis/` |
| Can an AI assistant create a map from public geographic data? | AI map generator GIS data | Proposed `/ai-map-generator/`; retain existing `/ai-arcgis-map-generator/` for ArcGIS-specific instructions |
| How do I make geographic presentation slides from map data? | interactive map briefing builder | Existing briefing recipe first; proposed `/map-briefing-builder/` only for a distinct buyer answer |
| How can colleagues open my map without installing GIS software? | share embed GIS map | Proposed `/share-embed-gis-map/` |
| What works offline for field observations and inspection tasks? | offline field mapping browser | Existing `/field/` and field documentation; proposed `/field-mapping/` explanatory page |
| How can I view terrain, LiDAR, or a 3D model in a browser? | 3D GIS viewer | `/3d-gis-viewer/` |
| When should I use a browser viewer instead of ArcGIS Online? | GISMap vs ArcGIS Online | Proposed comparison after evidence review |
| How can an agent generate and verify a map link? | GIS for AI agents | `/guides/ai-agents/`, `/skills/`, `/agent-recipes/`; no duplicate `/gis-for-ai-agents/` |

Search queries are candidates to validate, not proven demand.

### Acceptance gate

All 60 question records have stable IDs, category, exact prompt, query candidate, intent, target page, and priority. Every priority prompt has three observations per available product or an explicit skip reason. Every proposed content task maps to a recorded gap. The baseline report distinguishes unknown, not observed, failed, and measured zero. Missing account access may defer measurement, but does not block inventory and content preparation.

## Phase 1 — Improve existing answers and fix demonstrated access problems

Timing: weeks 3–5. Dependencies: fact register and page inventory; use available baseline observations.

Update the homepage introduction, FeatureServer, GeoJSON, 3D, existing AI ArcGIS generator, AI-agent guide, and recipe navigation. Keep the homepage map immediately usable and preserve incoming map query/hash behavior. Avoid turning the app into a marketing splash screen.

Each priority page must contain:

- A direct 40–80 word answer identifying who it helps and what it produces.
- Supported inputs and required setup; 3–6 concrete steps.
- A working example, a real screenshot with useful alt text, and a descriptive launch link.
- A best-fit section and explicit cases requiring another tool.
- Limitations, 3–5 relevant buyer questions, and links to the example, related workflow, and reference documentation.

Verify factual distinctions before publishing: core mapping versus optional AI provider configuration and charges; browser-local import versus explicit export, remote service requests, or AI transmission; shareable configuration versus hosted private data; Field Mode offline observations versus offline basemaps and synchronization; renderer-specific format support versus universal support. Do not promise all CSVs can be mapped without coordinates or verified geocoding support. Distinguish project packages, URLs, PDF output, and Smart Images by what each preserves.

For FeatureServer specifically, explain public access, CORS, authentication, pagination/record limits, service availability, and verification of styling after reopening. Do not claim that GISMap removes publisher restrictions.

Fix only demonstrated crawl/canonical/link defects. Check HTTP/HTTPS and host variants, redirect preservation of paths and queries, canonical tags, status codes, static HTML, internal links, and sitemap inclusion. A user-agent smoke test is not proof that a verified crawler can access the CDN; retain that distinction in reports. Do not weaken WAF rules based on a user-agent string.

Keep structured data aligned with visible content and current schema usage. Reuse SoftwareApplication, WebPage, and BreadcrumbList where applicable. Add no fabricated reviews or ratings. FAQs can be useful visible content without promising rich results. `llms.txt` remains an agent reference, not a guaranteed ranking mechanism.

Acceptance: priority answers are readable without JavaScript; metadata is unique; links and canonical URLs resolve; generated outputs are reproducible; examples reopen with the intended layers and styles on desktop and mobile. Record unavailable source services as failures or partial verification, not passes. No unsupported product claim remains in modified content.

## Phase 1 supplement — Agent readiness diagnostics

The supplied Cloudflare Diagnostics screenshot shows four of five Quick Wins complete. Treat this as a dashboard observation at capture time, not proof of current origin or edge behavior. The detailed checks in the collapsed sections are unknown.

| Diagnostic | GISMap Online decision | Evidence and acceptance |
| --- | --- | --- |
| Markdown negotiation | Add an optional delivery improvement after core HTML content. | Same page URL returns useful Markdown for an explicit Markdown request and HTML for normal browser requests; test variant isolation and content parity. |
| robots.txt | Preserve the existing policy. | Verify the deployed file and named crawler groups with the current smoke test. |
| Sitemap | Keep the generated sitemap and real modification dates. | Canonical pages resolve and generated-output checks pass. |
| AI crawler rules | Maintain the existing policy and inspect actual edge events. | Dashboard state and verified crawler observations are distinct from spoofed user-agent tests. |
| Content signals | Preserve `search=yes,ai-input=yes,ai-train=yes`. | Review any response-level policy for consistency with the existing robots policy. Signals express preferences; they are not access controls. |
| Technical groundwork | Audit discovery of existing capabilities, schemas and recipes. | Keep their links current; do not represent browser APIs as hosted endpoints. Inspect the actual expanded checklist before adding anything else. |
| Advanced integration | Defer new registration, login or remote execution infrastructure. | Add only for a demonstrated workflow beyond current portable links and agent APIs. A dashboard completion score is not a product requirement. |
| Commerce | Not applicable to this AEO content pass. | No inventory, checkout or paywall integration is needed for the core free viewer. |

### Markdown rollout

The screenshot shows a Free zone. Cloudflare's current [Markdown for Agents documentation](https://developers.cloudflare.com/fundamentals/reference/markdown-for-agents/) lists Pro, Business, Enterprise and SSL for SaaS availability. Confirm eligibility before selecting its built-in converter; no paid upgrade is implied by this plan. Existing `llms.txt`, full reference and skill Markdown remain usable without conversion.

If eligible, prepare a path-scoped configuration for public editorial pages, review the output, and then enable it through the normal hosting release process. Preserve the map workspace, saved-map URLs, assets, schemas and API content types. For a Free-plan alternative, scope a separate implementation for Markdown generated from the same editorial source and explicit alternate links. Static `.md` files alone do not satisfy same-URL content negotiation. Do not relabel HTML as Markdown in `_headers` or introduce a Worker just to improve a score.

The read-only `scripts/smoke-markdown.mjs` reports whether conversion is observed. Its strict mode is an acceptance check after configuration, not a mandatory check for deployments without conversion. Verify representative pages in HTML → Markdown → HTML order. Also manually compare answers, limitations, code, source links and canonical identity; a successful header check does not prove complete conversion. Inspect cache behavior on the actual CDN. Roll back conversion if browser HTML delivery or content fidelity regresses.

Keep this supplemental work in PR 2, with hosting configuration tracked separately from repository content. A new rescan is evidence of diagnostics status, not evidence of AI recommendation or citation gains.

## Phase 2 — Fill proven page gaps and strengthen five examples

Timing: weeks 6–8. Dependencies: Phase 1 page ownership and evidence review.

### New pages in priority order

1. `/online-gis/`: product-selection overview with no-installation workflow, input/output table, limitations, and links to specialized viewers.
2. `/ai-map-generator/`: distinguish external assistants generating links from the in-app assistant requiring provider configuration. Show a verified non-ArcGIS example as well as ArcGIS so the page adds substance beyond the existing guide.
3. `/share-embed-gis-map/`: compare links, QR, iframe embeds, project packages, PDFs, and Smart Images using verified behavior. State iframe restrictions and local-data portability limits.
4. `/map-briefing-builder/` and `/field-mapping/`: create only if their buyer intent remains unanswered by existing recipes and Field Mode material. Explain current limits, not planned features.
5. `/gismap-vs-arcgis-online/`: one dated comparison, only after primary-source verification. Compare setup, hosting, data access, sharing, offline scope, authoring, and collaboration; identify where each is appropriate. Verify competitor prices and features at writing time. Add other comparisons only when the baseline supports them.

Use one canonical page per decision. If an existing page satisfies the intent, improve it and mark the proposed route unnecessary. Link broad and specialist AI pages bidirectionally; do not redirect the specialist page just to capture its traffic.

### Five citation-worthy examples

Improve the existing USGS earthquakes, air-quality PM2.5, California fire perimeters, Philadelphia police briefing, and opening-day field-task pages. Each must have a geographic question, publisher/dataset URL, coverage and data time, separately dated verification, method, reason for visualization, reproducible input/configuration, screenshot, create-it-yourself link, limitations, and related workflow. Clearly identify sample or illustrative tasks. Distinguish live feeds from historical observations and explain sampling where present. Make no emergency-operational reliability claims.

Acceptance: every new page closes a documented gap and has a distinct useful answer; all five examples meet the above requirements; no orphan pages; navigation and sitemap include canonical destinations; screenshots match actual artifacts; source attribution and dates survive generation. Preview-check desktop/mobile readability, keyboard access, and long URLs.

## Phase 3 — Prepare and pursue independent coverage

Timing: weeks 9–10. Dependencies: stable verified pages and examples.

Create `docs/aeo/external-coverage.csv` with source URL, relevant buyer question, citation evidence, audience fit, proposed contribution/correction, disclosure needed, owner, status, and outcome. Prioritize sources actually cited in baseline answers, then relevant GIS/open-source publications and communities.

Codex prepares an accurate repository description, directory blurbs, one reproducible tutorial, and correction drafts supported by product facts. The maintainer reviews and sends/posts them. Do not automatically post, contact publishers, create reviews, or edit remote listings under this implementation spec. Disclose affiliation and respect community rules. Independent coverage is earned; an unanswered pitch is not a successful mention.

Acceptance: at least five qualified opportunities and three complete contribution drafts are reviewable. Actual publication and editorial coverage remain separately tracked outcomes, not coding completion gates.

## Phase 4 — Measure activation and repeat the panel

Timing: instrumentation begins in weeks 1–2; first comparison in weeks 11–12, then monthly after an authorized release. Dependencies: comparable baseline and deployment log. This cadence is a process recommendation, not a scheduled automation.

### Measurement contracts

Propose `scripts/aeo/validate.mjs` and `scripts/aeo/report.mjs` for local JSON/CSV validation and static Markdown/CSV reporting. Keep raw transcripts outside publicly served site output; commit sanitized aggregate fixtures only. A static deployment may expose repository files even when unlinked: configure exclusions or keep raw observations outside the publish tree. Store no personal data, tokens, uploaded data, map coordinates, full map URLs, or URL hashes in analytics.

Each observation needs `runId`, `panelVersion`, `questionId`, `product`, `model`, `surface` (consumer or API), `retrievalMode`, `locale`, `observedAt`, `repeat`, `status`, `brandMention`, `brandRecommended`, `firstPartyCitation`, `citationUrls`, `competitors`, `accuracyIssues`, `evidenceRef`, and `gapType`. Unknown booleans are null, not false. Validate unique IDs, question references, enum values, and required evidence for completed runs. Raw-answer evidence must remain available privately for manual audits.

Report three distinct views:

| View | Metrics and interpretation |
| --- | --- |
| Google | Search Console impressions, clicks, CTR, average position, page/query clusters and branded versus non-branded segments. Google AI-feature appearances are included in overall Web search reporting; do not invent a separate Search Console AI metric. |
| AI panel | Mention, recommendation, and first-party citation rates = positive completed observations / eligible completed observations, by product and panel version. Publish numerator, denominator, skipped/failed counts, and per-question coverage. Rank only when the answer explicitly orders recommendations. Keep third-party citation of GISMap distinct from a citation of GISMap's domain. |
| Product outcomes | Qualified map load, successful share-link creation, embed generation, and export completion. Example clicks and GitHub outbound clicks are engagement, not activated use. |

A qualified map load means a user-requested or example data layer finishes loading successfully and is rendered, not merely that the app or basemap loads. Track failed loads separately. Count a session as activated once after its first qualified load or successful artifact creation; report events separately to avoid double-counting sessions. Without suitable session measurement, report event counts and do not label them users or activation rates.

Inspect existing analytics before adding a dependency. If no collection service is configured, implement a small disabled-by-default event adapter with a mock sink and documented enablement; do not select and transmit to a vendor silently. Allowlist event fields such as page ID, example ID, artifact type, result, and coarse referral category. Capture referral origin only, discard path/query/hash, and classify absent or unrecognized referrers as direct/unknown. AI referral counts are a lower bound, not total AI influence. Respect applicable site consent settings and browser privacy choices; analytics failure must never interrupt mapping.

Repeat the same fixed panel with comparable settings and three fresh sessions per prompt/product. Record product/model changes and show new strata separately; changing prompts creates a new panel version. Inspect omissions and inaccurate answers, then choose the next page fix, evidence improvement, or external contribution. Report percentage-point changes and counts; do not calculate percentage growth from a zero baseline or claim causation from a before/after comparison.

Acceptance: fixture tests cover missed responses, null versus false, denominators, branded separation, duplicate events, and zero-baseline reporting. The report separates Google, AI observations, referrals, and activation; unavailable data stays unavailable. A maintainer selects numeric improvement targets after baseline collection. Passing implementation checks does not require an AI engine to recommend the product.

## Delivery sequence and verification

| PR | Deliverable | Depends on |
| --- | --- | --- |
| 1 | Page/fact/question registers, expanded protocol, baseline/report schemas | None |
| 2 | Existing page improvements and confirmed crawl/link fixes | PR 1 fact checks |
| 3 | New justified landing pages and five enriched examples | PR 2 and gap review |
| 4 | Measurement adapter and reporting tools | PR 1 metric contracts; can proceed alongside content |
| 5 | Comparison page, external contribution pack, first retest report | Verified sources and authorized release |

For each PR, list changed source files, generated outputs, buyer questions addressed, evidence, test results, unresolved blockers, and rollback procedure. Roll back page and generator changes together; telemetry must be independently disableable. Maintain public URL compatibility.

Required checks for implementation changes, following current CI:

```sh
node scripts/build-examples.mjs --check
python3 scripts/build-skill-zip.py --check
node scripts/check-contracts.mjs
node --test tests/*.test.mjs
```

Run syntax checks for changed JavaScript, plus browser smoke tests for affected workflows. Regenerate outputs before checks using the existing build commands. Add focused tests for content invariants, schema validity, canonical uniqueness, link integrity, new page inclusion, and measurement logic; avoid tests that merely match every sentence of copy. After an authorized preview/release, run `node scripts/smoke-llms.mjs <deployment-url>`; use `--match-local` only when comparing the deployed checkout. Production indexing and verified crawler access require separate observations.

Suggested Codex task prompt:

> Implement Phase 0 of `docs/aeo-phased-implementation-spec.md`. Inspect current repository instructions and generators first. Reuse the existing AEO protocol, keep historical observations dated, and create the proposed registers and validators. Record live or account-dependent checks as unavailable if you cannot perform them. Do not implement later phases, deploy, send messages, or fabricate baseline results. Return the diff, validation results, and remaining dependencies.

## Sources and interpretation

- User-supplied Granola screenshots and GISMap draft: strategy inputs, not independent verification of product capabilities.
- [Discovered Labs Granola case study](https://discoveredlabs.com/case-studies/granola): supports buyer-question planning, gap diagnosis, and separate Google/AI measurement. Reported growth is the agency's case-study result, not a GISMap forecast or acceptance target.
- [Google Search Central on AI features](https://developers.google.com/search/docs/appearance/ai-features): normal search eligibility and useful accessible content apply; no special AI schema is required and inclusion is not guaranteed. Google AI-feature traffic is part of overall Web reporting.
- Repository facts: `README.md`, `scripts/site-outputs.mjs`, `scripts/agent-docs.mjs`, `scripts/agent-recipes.mjs`, `docs/field-mode.md`, `docs/crawler-policy.md`, and the existing discovery protocol. Reverify against the release being described.
