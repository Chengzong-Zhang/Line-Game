# Candidate v2 complete Worker measurement

Status: static preparation plan only. No browser, host, build or model execution has started. No application or training-bound source is changed.

Prerequisites are the real candidate numerical receipt, its matching runtime composition receipt, and the original 32-game development screen with independent native audit. Browser results remain separate from each prerequisite; a development or browser pass does not promote Ultimate.

## Reuse and isolation

Reuse the existing `hard-v2-browser.mjs` fixed-case construction and `audit-hard-v2-browser-v1.mjs` independent native replay pattern in new candidate-specific files. Freeze the accepted arena runtime import closure and exact candidate package into a new local output tree. Preserve every old Hard source, bundle, preparation and browser receipt.

Serve the unchanged `AIWorker.js` bytes at the isolated Worker URL. At its existing relative `MultiplayerRuntime.js` URL, a new shim accepts only `multiplayer-ultimate-heuristic-unqualified-v2-experiment`, re-exports `createMediumRuntime` from the frozen ordinary runtime at `MultiplayerRuntime.oracle.js`, and delegates to `loadHeuristicCandidateRuntime`. The shim loads the real package spec and weight bytes once, checks the weight SHA256, and passes the exact candidate identity and frozen arena experiment identity. The candidate runtime's import back to `MultiplayerRuntime.js` resolves the same shim export without granting ordinary Ultimate admission.

Freeze and validate the URL import graph before serving. In particular, a shim at `/isolated/web/web前端/MultiplayerRuntime.js` reaches the experiment entry through `../tools/experiments/`, not `../../tools/experiments/`. Query versions must resolve to the same frozen bytes. The server admits only explicitly frozen paths, binds loopback, checks Host/Origin and never serves arbitrary repository files.

No bundle or app factory substitution is proposed in this round. This measures a complete actual Worker message path with an experiment-only runtime adapter. Product routing and lifecycle acceptance would be a later, separately authorized integration.

## Fixed workload and interpretation

Retain the original 40 requests: 28 resident and 12 new-Worker cases, topN 5. They cover 3–6 players, size 5/9/15 openings, the existing size-15 late states, and native terminal-threat continuations. Use the existing source fixtures; do not create or select a new data pool after timing results.

Start each timer before Worker construction when construction occurs; otherwise start before COMPUTE. End only on receipt of the complete RESULT array. Retain READY latency, result latency, model identity, candidate identity, experiment identity, full moves, search statistics, legality checks, visibility changes and Worker creation information. Model fetch, decoding, state reconstruction and message transport therefore remain included in complete-request latency. Source hashing warms caches; a new Worker is not a cleared browser cache.

Keep the candidate's shared 650 ms decision budget and horizons 12/24/36 exactly as verified. Do not raise the budget, synthesize PASS, silently switch models or retry a slow request. Record every first attempt. Report both complete latency and search progress: exact fallback completion, inference duration, completed root comparisons, selected evaluation, and fallback-only cases. A low latency with no completed comparisons must remain visible.

The unchanged AIWorker currently forwards the text of all errors but only forwards codes beginning `ULTIMATE_`. Thus a candidate inference deadline reaches the page as an ERROR with its original explanatory message, without the typed code tested under Node. Preserve it as a failed request; do not alter Worker bytes or rename the error to hide this boundary.

## Bound, durability and cleanup

Proposed single browser allocation: 300 seconds, including setup checks, all batches, final hashes and Worker/host cleanup. Freeze one absolute start/deadline in the run directory; a host restart or page reload must not create a new allowance. Require an explicit resource handoff before preparation that executes code or any browser activity.

Use an independent deadline guard for the host, a page deadline stopping new requests sufficiently early for final hashing/saving, and per-request timeout at most 3000 ms and at most the remaining original allowance. Stop and preserve incomplete evidence on timeout, hidden/frozen page failure, module failure or candidate inference failure. No replacement attempt can erase or satisfy the original first-attempt slot.

Persist each completed request incrementally to a unique server-side record before scheduling the next; preserve failed request metadata separately. Final batch receipts reference those immutable units. A crash leaves completed units intact and an explicitly incomplete batch, rather than a false complete result. Any later follow-up must reuse the original absolute budget or be a newly identified experiment, never an extension disguised as restart.

Terminate every observed Worker before final receipt acceptance. Write the explicit STOP marker, confirm the host and guard exit codes, and confirm their PIDs are absent before returning the compute slot. If the original deadline is exceeded, record the operational failure even if prior result rows are valid.

## Independent audit

The auditor imports only the frozen native engine/state restoration dependencies, not the candidate policy, browser harness or shim. It checks all frozen hashes and package identities, the exact 28+12 schedule and first-attempt uniqueness, each full candidate list by native replay, READY/RESULT/request identity, request timing arithmetic, source preservation, all Worker terminations and the original absolute deadline.

The compact result reports legality and measured latency separately, including p50/p95/max, count at or above 1000 ms, deadline errors, zero-comparison decisions and large-board progress. It makes no universal hardware/state latency, preserved-strength, mature-Ultimate, product-admission or deployment claim.
