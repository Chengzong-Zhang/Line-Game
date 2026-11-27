# Hard application V2/V3 compatibility

Current status: the unchanged Node contracts passed in r3 against build-v5-rules. The separate five-request browser smoke and saved-evidence audit also passed. No playing-strength or latency pass is claimed here. The failed r1/r2 attempts are retained below.

## Reason for the rebuild

The application default and current source guards accept `territory-v3`. The previous `hardbundle2` generated Worker still embeds an engine with only V1/V2. A native Hard V3 request therefore enters a Worker that rejects its rule version during engine construction. Updating a route alone does not fix that embedded dependency graph.

The existing V2 contract and 40-request browser receipts remain V2 evidence. They must not be relabeled as V3 acceptance. V3 changes scoring: owned points outside closed regions also count. Existing V2-trained weights remain V2-trained weights when reused with V3.

## Source responsibility and narrow change

| Area | Responsibility | Required action |
| --- | --- | --- |
| Rule engine and general AI semantics | Coordinated rule/weight tasks | Finish their intended changes and supply stable source bytes. Do not revert V3 to fit the older bundle. |
| Hard/source compatibility guards | Existing shared changes | Preserve current V2/V3 acceptance and source rule propagation. |
| Hard metadata | UI subagent, completed | HardRuntime and HardRollout terminal evaluation now names the requested rule; HardResources and MultiplayerRuntime compatibility now names the requested rule. |
| Worker build and two cache queries | Parent task | Rebuild with the existing exact-replacement-hash builder, in a fresh evidence directory; minimally update factory Hard URL and OnlineApp factory import. |
| Node and browser verification entries | UI subagent, prepared | Use the new files below, keeping earlier verification scripts/receipts unchanged. |
| Browser frozen host and independent 180-second lifetime | Parent task | Freeze prepared sources, verify hashes before/after, serve on loopback, retain report and support STOP. |

Only four metadata expressions were changed by this subagent. The Hard 650 ms budget, 12/24 horizons, fallback, comparison threshold, complete root set, tie order, algorithm names and model payloads are unchanged. Ultimate remains unqualified.

The legacy `native-territory-v2` and `compatibility` strings were metadata, not scoring selectors. Static production search found no comparisons that choose a rule from those fields. Hard terminal scoring and the v4 fallback call `GameEngine.prototype._updateTerritories` explicitly; isolated engines copy `source.rulesVersion`. The current engine dispatches V3 scoring using that property. By contrast, model payload checks of `rules_version === "territory-v2"` validate existing trained-asset provenance and must remain intact. The `heuristic-v2` part of algorithm names is an algorithm version, not a territory-rule selector.

## New bounded verification entries

1. `web/web前端/tests/verify-multiplayer-hard-rules-bundle-v1.mjs <fresh-build-dir> <fresh-receipt.json>`
   - Verifies source hashes, exact emitted bundle/source-map identity and intended external runtime routing.
   - Queues early V2 and V3 WARMUP/COMPUTE messages and checks one READY and RESULT per request.
   - Checks 40 contexts: two rules × four player counts × five sizes, policy identity, retry after asset failure, fresh AI state and fixed Hard budget.
   - Performs 18 nonzero-topN requests through one actual installed bundle listener: both rules, three-player size5 v4 and size11 linear, and four/five/six-player hex; Easy/Medium are interleaved for triangle and hex.
   - Replays returned actions through the native engine, checks rule/state/model identity, and retains Ultimate denial and generic routing.
   - This controlled Node Worker is not a browser or playing-strength benchmark. Estimated runtime 10–20 seconds; an external total deadline is still required.

2. `web/web前端/tests/verify-multiplayer-hard-rules-scoring-v1.mjs <fresh-receipt.json>`
   - Eight size5 cases: each rule and 3–6 players, one legal opening followed by genuine passes to a terminal threat.
   - Compares canonical native terminal areas and utilities against v4 fallback scoring and the actual Hard rollout terminal path.
   - Zero continuation isolates the root PASS terminal; it is a scoring contract, not the application 12/24 search or a strength test.
   - Checks source state/cache restoration and V2/V3 metadata. Estimated runtime below 5 seconds.

3. `web/web前端/tests/multiplayer-hard-rules-v3-smoke.html` and `.mjs`
   - A single manual run sends exactly five requests: V3 3/4/5/6-player size5, then a 6-player V2 switch.
   - Uses the actual application factory and generated Worker. A fresh Worker per context reflects application route-identity changes.
   - Checks READY/RESULT ordering, exact request identity, one formal dispatch, source-state preservation and native move legality.
   - GET `/__hard_rules/catalogue` before/after returns `{identity,bundleSha256}`. POST `/__hard_rules/report` sends schema `lifeline-hard-rules-browser-v1`, `preparationIdentity`, `bundleSha256`, `status` and `rows`.
   - Successful status is `PASS_HARD_DUAL_RULES_BROWSER_SMOKE`; failure status is `FAIL_HARD_DUAL_RULES_BROWSER_SMOKE`. Partial failure rows are retained. No automatic rerun or request retry.
   - Per-request failure timeout is five seconds. The host separately enforces its 180-second absolute lifetime. Recorded wall times are diagnostic, with `timingClaim:false`.

The older browser host has a 900-second lifetime and must not be described as a 180/300-second supervised service. The parent's new frozen host owns that independent cutoff.

## First execution, preserved

`local_artifacts/multiplayer-20261023/hard-rules-compat-r1/execution.json` records a 60-second total allocation. All three new JavaScript syntax checks exited 0. The bundle contract then exited 1 before importing the emitted bundle because `AIEngine.js` changed after build-v3-rules:

- Build reference: `88f931f2decc5e2fa38a253f190000b2741723bae82667960ed63b36c505b906`.
- Current source at the failure: `fb77385d1676d1e32da704aa1cd81858986d1f34e2d1c74d08d42b32109b7359`.

The scoring test did not start. No model/game computation or browser run occurred. The build-v3 and failed r1 evidence remain unchanged. A new build after source coordination is required; changing the expected hash or silently retrying against the old build is not an acceptable repair.

## Second execution, preserved

After the other task confirmed `AIEngine.js` stable, the parent produced `hard-application-build-v4-rules`, bundle SHA `cc9f5b7c7f412c27dcac56ee968219394eed5a85392007b5c749aba020093b38`. The fresh `hard-rules-compat-r2/execution.json` retains the next bounded attempt.

Source integrity and early V2/V3 zero-topN Worker messages passed. The contract then exited 1 on the V3 application route assertion. Current `LocalAIWorkerFactory.js` contains an explicit temporary `context.rulesVersion === "territory-v2"` condition with a comment saying V3 should use the ordinary Worker until the bundle is rebuilt and verified. The bundle accepts V3, while that transition guard still prevents actual V3 Hard routing through it.

This is an integration mismatch, not a reason to weaken the test. The parent owns the factory/cache changes and must coordinate removal of that temporary guard with fresh build evidence. No nonzero-topN request or scoring contract ran in r2, and no automatic retry was performed.

## Third execution: Node contracts passed

The parent removed the temporary V2-only route condition and created fresh `hard-application-build-v5-rules` evidence. Its emitted bundle remains `cc9f5b7c7f412c27dcac56ee968219394eed5a85392007b5c749aba020093b38`; the new build receipt binds the corrected factory source.

The unchanged test scripts passed in fresh `hard-rules-compat-r3`:

- Bundle contract: exit 0, 40 native contexts, 18 nonzero-topN requests through one installed controlled Worker, plus both early queued rule versions. Process duration 4.84 seconds.
- Scoring contract: exit 0, all eight V2/V3 terminal area/utility cases. Process duration 0.48 seconds.
- All recorded source hashes match before and after. The total execution stayed inside its 60-second allocation. No worker remained active.

Compact, version-control-friendly evidence: `docs/verification/multiplayer-20261022/hard-dual-rules-node-r3.json`. It binds commands, verifier hashes, original source hashes, build identity and full local receipt hashes. Earlier failed evidence remains unchanged.

This establishes the tested Node compatibility, action legality and small terminal scoring contracts. Browser loading is a separate next step; no V3 playing-strength, broad latency or universal subsecond claim follows from these results.

## Browser smoke and independent saved-evidence audit

The parent ran the frozen `hard-rules-browser-v1-r3` browser entry once. Its saved report contains exactly the intended five size5 requests: V3 with 3/4/5/6 players, then six-player V2. All use the real application factory and generated bundle, return one READY followed by RESULT, record exactly one formal dispatch, preserve the requested rule metadata, and pass the harness's native-engine move application check. All five also report complete phases with nonzero root comparisons; none is a fallback-only response.

`web/tools/audit-hard-rules-browser-v1.mjs` independently audited the saved records without importing an engine/model, replaying a game, rerunning the browser or recomputing latency. Its compact result is `docs/verification/multiplayer-20261022/hard-dual-rules-browser-r3.json`, status `PASS_SAVED_BROWSER_CONTRACT_AUDIT`:

- The five row identities and rules match the frozen cases; V3-to-V2 changes both the route identity and serialized state hash.
- All 68 frozen source hashes match their copies and the current application sources. The browser and passed Node contract bind the same build-v5 receipt and bundle.
- Model/search terminal metadata matches each row's rule, the application 650 ms budget remains declared, and fallback/search retain one shared deadline.
- Lock, READY and STOP records retain the same original 180-second host deadline. STOP occurred before it. The recorded page visibility is visible throughout.
- `timingClaim:false` remains explicit. Stored per-request observations were copied as diagnostics, with no broad speed inference.

Native legality was executed by the frozen browser harness during the original run. The new audit binds that validator's source and the five saved true results; it is not a second independent native replay. The saved STOP marker has no exit-code field. The parent separately observed process exit 0, so that fact is not fabricated as a marker field by the static audit.

Static host review found no blocker for this completed bounded smoke. It listens only on loopback, requires the exact Host/Origin, serves only hash-checked allowlisted files, prevents duplicate run-directory workers with an exclusive lock, bounds report size, writes a single report exclusively, and closes sockets on STOP or the original deadline. The host only validates the report envelope and source identity; the separate audit is responsible for its exact five-case content checks. This host is a short compatibility harness, not a resumable training or strength-evaluation supervisor.
