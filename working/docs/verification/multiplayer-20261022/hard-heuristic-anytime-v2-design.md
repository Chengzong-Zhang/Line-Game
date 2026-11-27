# Hard v2 shared-deadline fallback candidate

Status: `STATIC_PREPARED_NOT_RUN`. This revision preserves the frozen v1 files and all production routes. It has no execution, latency, strength, qualification or integration PASS.

## Why v2 exists

The v1 candidate still synchronously invokes the existing three-player v4 fallback on boards 5/7/9. That fallback has no deadline and calls native territory scoring at every search leaf. A 650 ms check after it returns cannot interrupt it. The prepared v1 tests inspect the real adapter but never run this fallback, so they do not cover this defect.

V2 gives the candidate a new isolated `HardDeadlineFallbackV2` implementation. Its complete v4 path keeps the original weights, complete linear ordering, root width, two original opponent responses, 12 rollout plies, canonical `positionUtilityV4`, complete-root score/margin averages, minimum-improvement threshold, tie ordering and softmax normalization. Full completion must match the actual optimized Medium v4 runtime's complete returned objects. The baseline-Hard route remains the frozen v1 oracle.

## Shared budget and publication

The candidate adapter records one absolute deadline at the start of `getTopMoves`: `performance.now() + 650`. The fallback and subsequent heuristic rollout receive this same number. No second 650 ms budget is created. Model loading happens before a request and is not included in this thinking-time measurement.

The fallback owns an isolated engine. It checks the deadline before/after native candidate probes, before feature candidates, after complete feature scoring, before/after transitions and before/after canonical scoring. During canonical scoring, a private `_keyToIdx.get` wrapper checks every 64 native lookups. All installed own-property descriptors are removed/restored in `finally`; real exceptions propagate. The caller's board, history, caches, geometry and object references are not edited.

All returnable fallback actions receive separate native legality validation. Deadline PASS is checked by actually applying the native PASS rule on another private copy. These atomic operations, initial cloning and native work between probes can overshoot the requested deadline. Therefore the contract is a cooperative absolute deadline, not a mathematical upper bound of 650 ms or a proved universal one-second response guarantee.

Publication states are explicit:

| State | Returnable decisions | Diagnostics |
|---|---|---|
| Complete linear enumeration | Original complete linear ranking or the original v4 shortlist | `baselineComplete=true` |
| Complete original v4 search | Original point/score/margin/leaves/visits/prior/order | `completed=true`, `fallbackChanged=false` |
| Interrupted v4 after baseline completion | Original linear shortlist until the baseline root finishes; then only roots with every original opponent response complete, compared with that complete baseline using the original threshold | `partial=true`, `fallbackChanged=true`, interrupted root discarded |
| Interrupted linear enumeration | Best of fully evaluated legal placements already observed | `baselineComplete=false`, `decisionSource=partial-linear` |
| No complete placement before deadline | Native-legal PASS | `baselineComplete=false`, `decisionSource=deadline-pass`; never labelled `no-legal-placement` |

Only an entirely enumerated linear policy may expose the complete-root-ranking reuse contract. An interrupted ranking and a v4 shortlist cannot claim it. Once time remains after fallback, the unchanged v1 heuristic/terminal rollout candidate uses that decision as its incumbent and shares the same absolute deadline. The generated v2 rollout differs from the frozen v1 candidate in exactly the deadline assignment.

The last two publication paths were explicitly authorized by the parent as timeout degradation. They are a behavior change. Likewise, a subset of complete v4 comparisons can choose differently from full v4. This revision makes no equivalent-pruning or strength-preservation claim. The full legal root set of the subsequent heuristic search is unchanged.

## Prepared checks

`web/tools/experiments/verify-hard-heuristic-anytime-v2.mjs` is a worker-isolated, 45-second bounded correctness suite. It creates a fresh receipt before starting and verifies source hashes before/after. It is prepared but unexecuted.

- Real original v4 payload parity on size-5 opening and a six-move state, comparing all returned fields.
- Complete original linear ranking parity for 3–6 players.
- Immediate-deadline native PASS and bounded fake-clock partial-linear scoring/legality.
- Native canonical interruption after zero, one or two fully completed v4 roots; exact completed leaf values, all-response comparability and baseline threshold; cleanup and caller identity.
- Real adapter canonical errors and candidate errors must propagate; native candidate timeout and exception are injected after `_addNode` has actually changed the private board, requiring native/outer finally restoration of the full private snapshot and all probes.
- Real adapter canonical cutoff at the one shared deadline, with no post-fallback budget refund.
- Real adapter six-move states for 3–6 players, bounded fake clocks, legal top five and all caller references/nested values unchanged.
- Real adapter terminal-threat PASS, plus native winner-share parity in the generated rollout.
- Native-board/rules validation.

The 22 planned records are small correctness fixtures. They are not the separate latency corpus, not an arena and not strength evidence. A fixture failing before all records are emitted is a failure, not a partial PASS. V1's existing 15 prepared checks remain a separate regression suite and have not been run by this revision.

After the parent grants a CPU window, the exact command is:

```powershell
node web/tools/experiments/verify-hard-heuristic-anytime-v2.mjs docs/verification/multiplayer-20261022/hard-heuristic-anytime-v2-correctness-v1.json
```

Static preparation only:

```powershell
node --check web/tools/experiments/HardDeadlineFallbackV2.mjs
node --check web/tools/experiments/MultiplayerHardHeuristicRuntimeV2.generated.mjs
node --check web/tools/experiments/verify-hard-heuristic-anytime-v2.mjs
node web/tools/experiments/prepare-hard-heuristic-anytime-v2.mjs
```

The generator does filesystem hash checks and writes immutable experiment files; it imports no engine/model and performs no search. Once sealed, corrections require a new revision. The parent owns the independent size-15 and three-player 7/9 latency harness and the computation schedule. Existing teacher-qualification and subsequent paired-strength gates remain necessary before any production integration.
