# AEO baseline records

This directory holds the stable inputs for GISMap Online's AEO baseline. It is intentionally evidence-first: question records and product facts are checked into the repository, while raw answer transcripts and screenshots stay in a private research location. Do not place account data, prompts containing private map data, full share URLs, credentials, personal information or unredacted transcripts here.

`buyer-questions.json` is the fixed 60-question panel. It has 20 workflow questions, 15 constraint questions, 10 comparisons, 10 audience questions and 5 branded factual checks. The 20-question priority panel contains only neutral discovery prompts; branded checks are outside it.

`product-facts.json` is the claim register. Public copy can use only `verified` facts. A fact marked `needs-verification` or `unsupported` is a research cue, not approved product wording.

`page-inventory.json` maps existing pages to buyer decisions. `unknown` means no evidence has yet been recorded; it never means the condition passed.

## Recording an observation

Start from `baseline-observations.example.json`, store the completed file outside the deployed site tree or in a private research location, then validate it:

```sh
node scripts/aeo/validate.mjs path/to/observations.json
node scripts/aeo/report.mjs path/to/observations.json
```

Run each priority question three times per available product in comparable fresh sessions. `skipped` requires `skipReason`; `completed` requires an evidence reference. Use `null` when a fact was not observed. Do not convert unknown into `false`.

The report separates branded checks, skips, failures, and eligible completed observations. It reports counts and percentage points only; it makes no claims about rank, causation, or unmeasured AI influence.

## Aggregate measurement inputs

`search-console.example.json` and `product-outcomes.example.json` are empty templates, not baseline results. Keep their completed versions outside the deployed site tree. The Search Console input accepts sanitized page/query-cluster aggregates, never raw queries or user data. Product outcomes are aggregate event counts only; do not label them users, sessions or activation rates.

```sh
node scripts/aeo/report.mjs path/to/observations.json \
  --search-console path/to/search-console.json \
  --product-outcomes path/to/product-outcomes.json
```

The report keeps Google, AI observations and product outcomes separate. AI referral category is an intentionally incomplete lower bound, not proof that an AI assistant caused an outcome.

## External-coverage preparation

`external-coverage.csv` is a review queue, not a record of earned coverage. Its candidates have not been asserted as AI citations: the `citation_evidence` field says when baseline evidence is still pending. The three files in `contribution-drafts/` are factual, disclosure-ready starting points for a maintainer to adapt only where a community's rules and a relevant discussion permit it. Nothing in this directory authorizes posting, outreach, reviews, or remote edits.
