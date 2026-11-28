# Browser topN5 harness v2

Status: **PREPARED_NOT_RUN**. Only a syntax check and static review were performed. No browser request, AI search, or performance batch was run while preparing these files. The original browser harness and server are unchanged.

- Page: `web/web前端/tests/multiplayer-browser-v2.html`
- Page SHA-256: `3e9b931cf8d7d9d9223df8660fe093fb608fdf64712c6fb71516efd3e7418723`
- Script: `web/web前端/tests/multiplayer-browser-v2.mjs`
- Script SHA-256: `077abef03c9e3041b7d30a0ed48e6c08c8b382c54a7159db94ac71d319da644e`
- Original HTML retained: `d96c5190d1d75060f08c94a18142f920b294b318202f622c4acfadbef4e27742`
- Original script retained: `ac6ac727661eefb4786b5ac5b0798b988fea481a6eebe82930bbe42df45f8370`

Open `http://127.0.0.1:8782/tests/multiplayer-browser-v2.html` only after reserving the browser/CPU window. The two buttons run the next resident or cold batch, at most 24 requests per click. Both modes use all four model IDs. Resident preserves the original 28 positions (112 requests, 5 batches); cold preserves the original 12 positions (48 requests, 2 batches). URL options `?residentBatch=2&coldBatch=1` select zero-based starting batches. A failed or incomplete batch does not advance the corresponding button. Every attempt creates a distinct server receipt.

The production AIWorker receives `topN:5`. Each RESULT must have a validated preceding READY, the exact request ID, requested model/strategy, current player, position revision and rules version. Every returned candidate is checked for native legality and duplicates. Native PASS validation uses an isolated real engine. The full result array, its actual length, first move, identity fields and search statistics are retained. A model can legitimately return fewer than five candidates, including the current Ultimate fallback; this is recorded without invented padding.

Timing starts before Worker creation when one is required and ends when the full RESULT array is delivered. A resident batch reuses one Worker, including its first request's creation time; a cold batch constructs a fresh Worker for every request. Candidate-validation time is separate. “Cold” does not claim a flushed network/browser cache. All Workers are terminated after a batch or failure. Visibility and main-thread long tasks are recorded.

The receipt retains server-compatible `schema: "lifeline-multiplayer-browser-v1"` and adds `harnessVersion:2` and `requestedTopN:5`. `legalityStatus` and `latencyStatus` are separate. Completed legal batches with slow requests use `PASS_LEGALITY_LATENCY_OVER_1000MS`; only complete legal batches whose every request is strictly below 1000 ms use `PASS_LEGALITY_AND_UNDER_1000MS`. Failed or incomplete batches cannot pass the latency condition. Legacy summarizers expecting exactly `status:"PASS"` need v2-aware handling.

Start/end hashes cover the runtime dependency sources, selected model assets, fixture bytes, this script and its HTML. Subsequent batches reject a source change since the page first loaded native classes, requiring a page reload. Source identity failure has its own status and invalidates acceptance. Raw failed candidate output is retained if native validation fails. The server's `saved:true` response is required before advancing; a failed save preserves the full report in the page and `window.multiplayerBrowserV2LastReceipt`.

The normal request stage stops admitting new work before its 45-second deadline, each Worker request has a 3-second watchdog, end-source checks have a 6-second timeout, and saving has a 4-second timeout. These bounds aim to keep a click below 60 seconds without changing AI budgets. Browser event-loop blocking can delay timers; the actual duration is reported rather than asserted as a universal real-time bound. A deadline stop is incomplete, with completed rows and failure details saved.

Each receipt covers one named batch only. All batches must be checked before claiming full-pool coverage. This tests the real Worker protocol and full topN5 output, but does not itself verify interactive gameplay, playing strength, Ultimate availability, or a universal one-second bound.
