# Next phase: bounded spatial selection from large services

Status: implemented, except the representative-mobile part of the completion gate. See [the validation report](browser-gis-select-validation.md).
This is the specification as written for an older base; the report says how the current app differs.
Baseline: commit `5561287`, following [the workspace implementation plan](browser-gis-workspace-plan.md).

## Outcome

A user can select 12 poles, create an independent working layer, buffer them by
100 metres, and find intersecting parcels in a service containing 75,000 or more
features. The operation retrieves authoritative candidates independently of the
map preview. It does not first download the entire parcel layer or retain all
candidate geometry. The resulting parcel layer can be inspected, saved, reopened
and used in another operation after the original layers are removed.

This phase implements that workflow for `analysis.run("select", ...)`, with
existing intersection semantics. The same execution path serves the panel and
API. Both map engines use the source provider for remote retrieval.

## Existing foundation and gaps

The baseline owns analysis jobs before retrieval, reserves a conservative memory
allowance, forwards cancellation to source reads, and runs browser calculations
in disposable workers. Selection IDs persist independently of table pages;
temporary outputs have independent file assets. Local GeoJSON IDs survive via
`__gismap_source_id`, and short table responses no longer skip rows.

The current analysis path still resolves input and overlay into full collections
before calculation. Its 20,000-feature input limit prevents the large-service
workflow even when only a few parcels intersect the buffers. Worker messaging
copies those collections. Admission checks use serialized sizes rather than
accounting for decoded coordinates, attributes and intermediate allocations.

The existing 96 MiB analysis reservation is an allowance, not a measured heap
ceiling. This phase must preserve that distinction in documentation and UI.

## Scope

Deliver:

- Spatial candidate retrieval for a remote input and a bounded local or remote
  overlay, using captured filters and authoritative geometry.
- Incremental exact intersection in a worker, with one candidate page in flight.
- Incremental temporary-output writing, bounded identifiers and explicit decoded
  geometry accounting.
- Cancellation and cleanup across planning, requests, worker processing, writing
  and attachment, including project replacement.
- Progress, actionable limits, bounded lineage and end-to-end validation.

Defer disk-backed datasets, OPFS/IndexedDB, streaming large local imports,
large non-paginating service partitions, general joins and overlays, durable
selection sets, preview eviction, a scheduler shared with exports/previews, and
historical snapshot support. Do not increase existing output limits to make the
acceptance fixture pass.

## Query semantics and planning

1. Acquire the existing WorkingStore job before loading sources. Freeze input
   scope, explicit IDs, user filter, overlay reference and options synchronously.
   Reject incomplete working inputs before reading their geometry.
2. Resolve the overlay within its feature and decoded-memory budgets. It must
   contain geometry supported by the existing select operation. An empty overlay
   produces an empty result without scanning the input service.
3. For a remote input, construct one conservative WGS84 envelope containing the
   complete overlay. Use it only to reduce candidates. Preserve all publisher
   and query-URL constraints and the scope captured at submission.
4. Count candidates using the same spatial and attribute constraints as the
   subsequent page requests. The total source-layer count is not the admission
   criterion. Reject an oversized candidate set before fetching its geometry.
5. Retrieve full candidate geometry and attributes in bounded pages, ordered by
   stable source ID. Use the existing source provider's completeness checks.
6. Test each candidate against the original overlay geometry in the worker.
   Envelope overlap alone is never sufficient to include a result. Preserve the
   existing Turf intersection semantics, including boundary contact and holes.
7. Write each batch of matches, then acknowledge the page. Fetch the next page
   only after acknowledgement. Attach the output only after retrieval checks and
   writing finish successfully.

The first implementation uses one envelope and one ordered candidate stream.
Multiple envelopes, tiling and unions are deferred; they add duplicate handling
and consistency requirements. A broad envelope may exceed the candidate budget
although the true result is small. Report this limitation and suggest narrowing
the input filter or splitting the overlay; do not fall back to a whole-layer scan.

For `scope: "selected"`, preserve the frozen explicit IDs and retrieve only those
IDs; use the existing bounded selected-source path and exact local predicate.
An empty selection remains empty and cannot become an unrestricted query.
For extent-scoped inputs, preserve both constraints: the captured extent and the
overlay predicate. Do not overwrite one geometry constraint with another. Until
that combination has a tested implementation, retain the existing bounded path
or reject it explicitly.

Do not use the intersecting-candidate plan for disjoint/inverted selection, joins,
nearest-neighbour searches or other operations whose answers can lie outside the
envelope. Local inputs continue through the bounded local analysis path.

Dateline-crossing, polar or unsupported CRS cases require a proven conservative
candidate envelope. Initially reject cases the planner cannot represent safely;
do not simplify, wrap, project or discard geometry silently. Existing failures
for unsupported measures, curves and unsafe numeric IDs remain in force.

Confirm service query capabilities against the supported service versions during
implementation. Unsupported spatial filtering must fail clearly, without using a
truncated preview as a fallback.

## Streaming architecture

Add a planner that returns either the existing bounded execution plan or a
`remote-spatial-select` plan. Keep transport in `source-provider.js` and geometry
semantics in the analysis modules; avoid SDK calls in the planner.

Extend WorkingStore with an internal producer interface so analysis can write
matched batches within the already-owned job. Do not call `fromCollection` with
an accumulated collection for the streaming path. The store remains responsible
for metadata, output limits, attachment, rollback and reservation release.

Extend the analysis worker protocol with:

| Message | Responsibility |
| --- | --- |
| `initialize` | Accept job ID, bounded overlay, operation and limits; build a bounded overlay index |
| `page` | Accept sequence number and one candidate batch |
| `matches` | Return sequence number, matching features and aggregate accounting |
| `finish` | Confirm all accepted pages were processed |
| `error` | Return a bounded diagnostic and terminate the job |

Every response carries the job ID. Ignore stale responses, reject repeated or
out-of-order sequences, and allow at most one unacknowledged page. Account for
structured-clone copies on both sides of the worker boundary. Release candidate
arrays after acknowledgement, and terminate the worker on every terminal path.

Use an overlay bounding-box index to reduce predicate calls, then apply the
exact predicate to potential matches. Index entries refer to overlay features;
they must not duplicate coordinate arrays. Include index memory in accounting.

Keep `addToMap: false` compatible: collect only matched features within existing
result limits and return them to the caller. Document that returned collections
become caller-owned; do not claim their lifetime is controlled by WorkingStore.

## Memory contract

Proposed initial limits, centralized in configuration rather than scattered
through the planner, worker and writer:

| Resource | Initial limit or rule |
| --- | --- |
| Candidates | 100,000 per job, independent of total source size |
| Overlay features | 20,000, subject to the smaller memory limits below |
| Network page | At most 200 rows and 8 MiB encoded response |
| Pages in flight | One page across fetch, worker and writer |
| Overlay decoded estimate, including index and both copies | 16 MiB |
| Per-job decoded working estimate | 64 MiB, including overlay, page copies, IDs and scratch allowance |
| Retained candidate IDs | At most 100,000; also charged by string length and entry overhead |
| Temporary output | Existing 20,000-feature and 32 MiB encoded limits |
| Admission allowance | Existing 96 MiB analysis reservation plus retained working files must fit within 128 MiB |

The 64 MiB decoded allowance and 32 MiB encoded output allowance partition the
96 MiB reservation; do not add independent budgets that exceed it. Retain the
existing combined serialized input guard for the old collection-based path.

Implement a non-serializing estimator that traverses geometry and attributes,
counts coordinate ordinates, string storage and container overhead, and includes
explicit clone and scratch multipliers. Use an iterative traversal with limits
on nesting and visited values; fail safely on malformed or cyclic direct input.
Stop as soon as a limit is exceeded. Count geometry collections, multipart
features and large attribute strings, not just feature count.

Check each page before posting it to the worker, check worker index growth, and
check output before retaining another writer chunk. Reject a single oversized
feature with a useful message. Do not split, truncate or simplify it implicitly.
The existing encoded transport guard remains essential because JSON parsing
allocates before decoded accounting can inspect the response.

Decoded estimates still do not impose a hard browser heap bound. Runtime object
overhead, parsing, SDK rendering and geometry-library scratch space require
measurement. Record calibrated multipliers and observed peaks in the validation
report; lower defaults if the target devices cannot run safely.

## Completeness, ownership and cancellation

Retain count-before/count-after, stable-ID, missing-row, repeated-row, short-page,
transfer-limit and observable source-revision checks. The ID verification set is
bounded by candidate count and decoded accounting; no geometry is retained in it.
Non-paginating sources use the existing bounded ID fallback only when it fits;
otherwise fail before requesting an unbounded ID array.

A complete result means all candidates admitted by the captured query were read
and tested. It does not assert a historical snapshot of a live service. Preserve
that warning and any observed revision. Same-count edits remain a documented
limitation. A failed consistency check discards the pending output.

Cancel and project reset abort transport, terminate the worker, clear pending
batches and writer chunks, and release the reservation. A late attachment is
removed. No cancelled or failed job publishes a successful layer or download.
Network errors, worker errors, memory limits and output limits have the same
cleanup guarantees. No partial-result publication in this phase.

## User experience and API

Preserve the existing `analysis.run("select", { input, overlay, output, signal })`
shape. Choose the plan internally. Do not ask users to choose paging, workers or
service transport settings.

Show phases: Preparing overlay, Finding candidates, Checking candidates,
Writing result, Adding layer. During processing show candidates checked, total
candidates and matches found. Progress events contain counts and bounded labels,
never geometry, large ID lists or credential-bearing URLs. Cancel remains usable
throughout. A zero-match result says no layer was created.

Limit errors distinguish candidate count, geometry memory, response size and
output size. Explain the action that can help: narrow a filter, use a smaller
overlay, or save and remove an unused working layer. Never report a partial
result as complete.

## Lineage

Extend bounded working metadata with a versioned operation descriptor containing
`select`, the exact predicate, captured scopes, input dataset IDs where available,
source revision, timestamps, candidate and match counts, and completeness warning.
Record captured filters only within a declared metadata size limit. Preserve
original source identifiers without numeric coercion.

Use stable dataset IDs for working inputs and sanitized source references for
remote inputs. Do not persist access tokens, URL credentials or transient layer
UIDs as the sole lineage identifier. Do not embed overlay geometry or full
selected-ID lists in metadata. Mark omitted lineage details explicitly rather
than presenting the record as a replayable recipe.

## Acceptance tests

1. A 75,000-feature remote parcel fixture and 12 local pole buffers produce the
   same matching IDs and geometry as a trusted full-fixture intersection. The
   preview is pending or truncated. All candidate page queries include the
   spatial constraint; no full-layer geometry or unbounded ID request occurs.
2. Candidate responses include envelope false positives, holes, multipart
   polygons and boundary contacts. Exact predicates remove false positives and
   match current select semantics. Unsupported dateline/CRS cases fail clearly.
3. Captured filters survive edits while the job runs. Hidden selected IDs retain
   selected-scope semantics; empty selections do not widen the query.
4. Services returning 10 rows for a requested 200 are read without gaps.
   Repeated IDs, missing rows, empty premature pages, inconsistent counts,
   revision changes and remaining transfer-limit flags discard the result.
5. A slow worker or writer prevents the next network page. Instrumented queues
   never exceed one page; geometry retention does not grow with candidate count.
6. Cancel during each phase, remove/reset the project during attachment, and
   inject worker/transport errors. Assert no output, no remaining worker, no
   retained batches or Blob URLs, and a released reservation. A new job succeeds.
7. Dense coordinates, long attributes, long string IDs and a single oversized
   geometry trigger the appropriate budget before another clone or retained
   output allocation. Repeated add/remove cycles show no accumulating ownership.
8. Matching outputs exceeding 20,000 rows or 32 MiB fail without publishing a
   partial layer. `addToMap: false` is bounded too.
9. Remove both parents, save and reopen the output, and round-trip an actual
   compressed `.gisx`. Verify IDs, attributes, geometry, lineage and unique assets.
10. Exercise MapLibre and the actual ArcGIS SDK in desktop browsers, plus a
    representative mobile browser. Verify cancellation responsiveness, record
    latency and peak-memory evidence, and distinguish browser tests from mocks.

## Delivery order and completion gate

1. Add planner and source-query fixtures, including scope preservation and unsafe
   spatial cases. Keep existing operations unchanged.
2. Add streamed worker intersection, overlay index, decoded accounting and the
   WorkingStore producer path. Prove backpressure and failure cleanup.
3. Wire API, panel progress and bounded lineage; add workflow regressions.
4. Run repository checks, real-browser/device measurements and actual archive
   round trips. Record environments, fixtures, results and unresolved limitations.

Completion requires the large-service workflow, bounded ownership/backpressure,
all failure-path regressions, and browser evidence for both engines. Passing
mock-based unit tests alone does not satisfy the release gate. Streaming local
storage and shared preview/export budgeting become the following phase, informed
by the measurements gathered here.
