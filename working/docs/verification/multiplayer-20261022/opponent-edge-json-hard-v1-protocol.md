# Opponent edge JSON: finite current-Hard useful-work screen V1

Status: PREPARATION, NOT RUN. Run identity: `opponent-edge-json-hard-v1-r1`.
This protocol is frozen before any generated module is imported or any request is run. The manifest and independent static review bind its final bytes. There is one execution only; no warmup, retry, repeated completed request, parameter search, or product integration is authorized by a result alone.

## Question and scope

Does the already frozen `opponent-edge-json-v1` candidate increase **completed root comparisons** in the current v7 Hard runtime under its unchanged 650 ms request budget? The prior local enumeration screen is not a full-move speed result. This screen is not a strength evaluation, training run, browser qualification, release, or long-job recovery admission.

Use only the eight existing native V3 size15 snapshots: player counts 3,4,5,6, each at turns 96 and128, in that order. Bind their native-replay receipt, original frozen trajectory source, actual state/action digests and saved bytes. Do not regenerate or replay their completed games. Cache data absent from the saved snapshot is explicitly stale (`territoryCacheRevision=-1`), with the newly constructed native engine's cache object retained. The caller engine has native methods and `_isReplayingBatch=false`. Complete serialized rules, history, resignations, revision and edges must round-trip exactly.

## Source isolation

The manifest binds current source bytes for the ten-module HardRuntime closure plus AIStateProtocol: MultiplayerHardRuntime, MultiplayerHardRollout, MultiplayerHardFallback, MultiplayerHardValue, MultiplayerSearch, MultiplayerNativeGeometry, GameEngine, AIEngine, ThreePlayerSearchAI, ThreePlayerAI, and AIStateProtocol.

The frozen data-only patch generator derives baseline/candidate versions of its five inputs. The six additional modules come from the same current v7 source bytes on both sides. In both isolated directories, canonicalize every allowlisted static relative `.js`/`.mjs` import, including query strings, to `./basename.mjs`. Record every original specifier, replacement and generated hash. This matches the current public bundle builder's single module identity per physical basename, without invoking that builder or writing the application bundle. No import may resolve into the product or an old generated directory. Only Engine and Search algorithm bodies differ between sides. The other nine generated modules must be identical between sides. Fresh generated modules stay local.

Bind actual `three-player-policy-v1.json` for size15 p3 and `hex-player-policy-v1.json` for p4–6. Pass the actual spec and its id as the medium interface; do not train, invent weights, select the size5/7/9 three-player-v4 branch, or invoke resource loaders. Bind product bundle, OnlineApp, and public builder as protected/identity evidence; do not modify them.

The candidate's earlier custom `grid.get`/hash-order `cells` side-effect limitation remains. Current Hard makes private native Map/Set/cells copies and wraps only `_evaluateMove`/`_keyToIdx.get`; this screen grants no general custom-hook equivalence. Do not wrap `_computeStateHash` to collect traces: that would disable this candidate's native-identity guard.

## Fixed requests and measurements

- Exactly16 pairs /32 requests, two pairs per snapshot. Round0 traverses the eight snapshots in the order above; even index is baseline-first, odd index candidate-first. Round1 uses the same snapshot order with each side order reversed. Each snapshot thus has one AB and one BA pair; global8/8.
- Every request uses a fresh restored native source, factory instance and cloned actual policy. No external warmup, extra pilot, altered clock or extra diagnostic game. Normal in-process JIT/GC/order effects are not separated by this small experiment and must be disclosed.
- Call current `createHardRuntimeV2(source,medium).ai.getTopMoves(source,currentPlayer,5)`. Preserve650 ms, horizons[12,24], threshold.02, all roots (`candidateCap:null`), PASS, existing fallback, and v7 immediate-terminal-win protection. Do not add trace flags, candidates, scoring, pruning, artificial deadlines or early stopping.
- Measure wall time directly around the actual `getTopMoves` call. Record constructor/restore and independent validation time separately. Include all work in the suite wall limit; request time is not a browser end-to-end time.
- Persist each completed request (full moves, full lastSearch, complete fallback ranking when available, input identity, source and legality assertions) before the next request. Persist the pair after both requests. Use reversible JSON sentinels for allowed nonfinite auxiliary values such as PASS baseScore=-Infinity; move.score must be finite. Preserve partial journal on failure, with no automatic resume/retry of this short fixed screen.

## Correctness and interpretation

For every request, compare the caller source before/after by complete serialized rules state, saveState, deep own values, exact references and descriptors. Verify returned moves are unique, have valid integer coordinates or PASS, and finite score. Independently restore the **baseline native** source and validate placements by its native `_evaluateMove`, including Superko. Do not enumerate all legal moves a second time. PASS legality follows the frozen native skipTurn contract: its sole unsuccessful branch is gameOver; assert live source and pass representation. This does not claim an actual PASS was executed.

When both pair members complete their fallback linear enumeration, their full fallback rankings must match exactly. Compare complete returned moves when their progress fingerprints match: fallback completion and candidate count, legalRoots, and every phase's horizon, response-policy count, evaluatedRoots, completed and anchor-complete flags. Do not condition matching on selected point, score, or other outputs. Different wall-clock progress can legitimately produce different moves; report the mismatch in progress without claiming cross-budget output equivalence.

For each request, `C=completedRootComparisons` must equal `sum(max(0,phase.evaluatedRoots-1))` over anytime phases. A phase entry anchor is not a comparison. Report anchors, completed phases, latest active/published horizon and evaluated roots, baseline completion, fallback-only, anchor-only, legalRoots, zero-comparison requests, simulated actions and policy candidates separately. Completing the24-ply entry can replace the12-ply publication with a single anchor; cumulative C does not prove greater coverage of the currently published decision or better play.

## Predeclared finite gate

All32 requests and16 pairs must complete with all identity, isolation, source-preservation, legality, accounting and applicable parity checks passing. Otherwise FAIL, with the failed/incomplete stage retained.

Useful-work gate, using total C over all requests per side:

1. Baseline total C must be positive; candidate total must be strictly larger and at least1.05 times baseline total. Zero/zero is NO_GAIN, not a passing ratio.
2. For each player count, candidate total C must be at least baseline total C.
3. Candidate zero-comparison request count must not exceed baseline, overall and for each player count.
4. Each measured request must be at most1000 ms. Overall and per-player candidate request-time median must be at most1.05 times `max(650 ms, corresponding baseline median)`. This is a response-envelope gate, not strict speed non-regression for early-completing requests.

Publish all eight cells, all16 pair deltas, order strata, and every baseline-positive/candidate-zero transition, even if pooled gates pass. No cell may be dropped, pooled differently, rerun, or replaced after observing outcomes. PASS_FINITE_USEFUL_WORK_SCREEN allows only consideration of a separate integration decision; FAIL/NO_GAIN means this attempt closes and does not enter the product. Neither result establishes chess-like strength, win rate, general latency, or a resolution of the historical18/24 large-board zero-comparison requests.

## Lifecycle and execution boundary

The new finite suite has its own fixed limits: inner45,000 ms; independent retained-process outer execution cutoff48,000 ms; held-exit cleanup by49,500 ms; complete outer receipt before50,000 ms. These do not change any historical supervisor, teacher, or prior screen budget. They include source validation, generation/import, fixture validation, restoring,32 requests, independent checks, source recheck and reporting. Every request still uses the original650 ms.

The parent creates a unique run directory/STARTED marker and rejects existing output, source drift, active conflicting compute and a duplicate mutex owner. It retains the exact Node process handle, pid and creation FILETIME; a deadline or STOP/PAUSE file closes this nonresumable short screen and kills/reaps only that exact child. Do not kill the existing server41680 or unrelated processes. Persist exit status, cutoff/kill times and final source hashes. The child checks suite/STOP/PAUSE boundaries between requests; the independent parent handles a blocked child. No child subprocess is permitted. A failed request ends the run; the journal is evidence, not authorization to resume it.

The parent stopwatch starts at script entry, before manifest checks; interpreter launch time is outside that stopwatch. Only the exact PID/creation FILETIME/command of the known static server is exempted from conflicting computation; there is no blanket `--eval` exclusion. The outer receipt records its preparation time; a separate CreateNew write-observation binds that receipt's hash and observes its durable write/flush/close completion on the same parent stopwatch. That observation is not a second independent logger. Final parent acceptance uses the time after both writes, and also rejects a held-exit observation later than49,500 ms. A child report's work-gate PASS is provisional until its exit0 and all independent outer closure gates pass; after-report child elapsed time is separately recorded in stdout. None of these observations are substituted for one another.

This is a short fixed synchronous verification, not an unattended long training/evaluation framework. It does not relax or satisfy the owner's durable checkpoint, tested recovery and independent supervision requirements for future long jobs. True V3 teacher cost, continuation and training remain unadmitted.

## Preparation and command

The current preparation turn only writes and statically reviews this protocol, source manifest, checker and parent. It must not run a game, import generated game modules, execute a pilot, or create the run tree. After final authors stop writing, the independent review records exact final hashes; the parent pins the reviewed manifest, which pins checker/protocol/all inputs. Any further change invalidates that review.

The future unique command, from the repository root after a fresh process/source and compute-window handoff, uses the exact existing interpreter: `& 'C:/Users/zcz/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe' -NoProfile -File web/tools/experiments/run-opponent-edge-json-hard-v1.ps1`. Node's parser-only `--check` and PowerShell's ParseFile may be used in preparation; neither executes the script body or a request. Raw generated modules, logs and journal remain local; compact protocol/manifest/review/result/receipts are versioned. No push or deployment.
