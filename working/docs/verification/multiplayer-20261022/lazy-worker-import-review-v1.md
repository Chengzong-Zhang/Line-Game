# Isolated Worker import scheduling and deadline review

Status: **prepared candidate; VM contract checks passed; real Worker/browser not run here**.

`AIWorkerLazy.generated.mjs` preserves the three core static imports and their
exact URL queries. It defers five model/runtime imports into the already
existing strategy branches. No model, rule, inference budget, request-state
field, or branch body is changed. The production `AIWorker.js` and shared
dependencies were not edited by this experiment.

| Identity | SHA-256 |
| --- | --- |
| Original AIWorker.js | `06ea847818f03d1f06368000a7f4f63bdde9179d075977e519fcc72244356926` |
| AIWorkerLazy.generated.mjs | `5cbc08d6fbc9db8f0ac847f0ec31f05e7eb04730f5fb6775eea0df5977ffe9ca` |
| verify-lazy-worker-contract-v1.mjs | `a7cce0b314b7b1f6f3b9d43830e999ef6db0c66a24b297978661dee6bcc64d16` |
| lazy-worker-contract-v1.json | `e5798031c3df044e6b5a40c02cb2bad3a8fd7b5806dea2c31e52074b75d3d646` |

Preparation is exclusive-create and guarded by the original Worker hash:

```powershell
node web/tools/experiments/prepare-lazy-worker-v1.mjs
```

The completed correctness command was:

```powershell
node --experimental-vm-modules web/tools/experiments/verify-lazy-worker-contract-v1.mjs docs/verification/multiplayer-20261022/lazy-worker-contract-v1.json
```

The VM suite uses explicit stub providers. Across 32 cases it compares the
original and candidate constructor, state-restoration, model-loading and
inference calls, and exact READY/RESULT/ERROR payloads and ordering. It includes
all eight strategies, calculation and model-load exceptions, default fields,
unsupported shapes, model-identity rejection, malformed state, unknown strategy,
ignored messages, and constructor/restore exceptions.

Five additional cases establish the intended import-failure change: a failed
strategy module formerly prevented Worker bootstrap; now the selected request
gets its normal identity-bearing ERROR message. An unrelated greedy request
continues without importing the broken module. This is an explicit lifecycle
change, not a claim that import-exception timing is unchanged.

## Why GameEngine is loaded three times

ES module identity includes the complete resolved URL. The current Worker graph
contains these three URLs for the same physical source:

1. `GameEngine.js?v=20261021-boardshapes1`, directly from AIWorker.
2. `GameEngine.js?v=20261020-three1`, from AIEngine and ResearchAI.
3. `GameEngine.js`, from MultiplayerSearch, MultiplayerRollout,
   ThreePlayerSearchAI and HexFastSearchAI.

Each evaluation creates its own class/prototype, module-private native-reference
guards, and WeakMap caches. Identical source bytes do not establish object
identity. In particular, calling one module's canonical prototype on an engine
created by another module can fail native-reference guards and use conservative
fallback paths. This is a static causal explanation; its runtime cost has not
been isolated in this experiment.

A read-only walk of the current literal static import/export graph found 25
dependency URL identities beneath the original Worker. The lazy candidate needs
4 at bootstrap and 19 for the multiplayer route after its selected import,
excluding the Worker itself. Duplicate identities remain for GameEngine,
AIEngine, ThreePlayerAI and ThreePlayerSearchOptions on that route. These counts
describe literal imports in the inspected source, not network requests, cache
misses, downloaded bytes or timing. The VM test itself checks only direct import
counts (8 to 3 at bootstrap).

The minimal separate GameEngine-identity normalization would change only three
import sites to the exact same `./GameEngine.js` URL:

- AIWorker's GameEngine import.
- AIEngine's GameEngine/Player/PointState import.
- ResearchAI's GameEngine import.

The other GameEngine import sites in this Worker graph already use that URL.
This removes GameEngine duplication while leaving other module identities for a
separate change. It needs fresh rule/prototype-guard and actual Worker checks;
do not mix it into this import-scheduling candidate or copy its result claims.
Do not deduplicate by global class registries, `instanceof` workarounds, removing
native guards, or changing the rule implementation.

The local FastAPI middleware currently marks `.js` responses
`no-store, no-cache, must-revalidate, max-age=0` (`server.py`,
`add_no_cache_headers`). A deployment still needs verification of its effective
headers and a fresh Worker; changing only the entry query does not itself change
the identity of every transitive module already in a module map.

## Independent static review of root deadline scheduling

Reviewed `prepare-root-deadline-v1.mjs` and `verify-root-deadline-v1.mjs` without
editing them. No blocking implementation issue was found in the reviewed
scheduling change:

- The whole full-ranking list is checked against the original cheap contract:
  no PASS entry, finite score, and no duplicate point key.
- Every possible returned fallback is natively validated before checking the
  deadline. A deadline crossed during these checks does not leave a returned
  move unchecked.
- Remaining roots are natively validated only while budget remains, starting
  at the validated fallback prefix length. Search and publication cannot start
  before this loop completes; no unvalidated root is searched or published.
- Infinite topN validates the complete list. Empty-ranking PASS handling and
  non-full-ranking fallbacks retain their existing behavior.

The intentional boundary is broader than mere wall-clock exception timing:
if a corrupt unused root has both native illegality and cheap-contract damage,
the cheap error can now be reported first. Once expired, unused native faults
are deferred entirely. These cases do not constitute globally identical failure
ordering, and the candidate must not be described that way.

For the combined integration receipt, include `AIEngine.js` in source hashes in
addition to the files already in the deadline verifier, since the frozen
Rollout oracle is deliberately rebound to live state helpers. This is a
verification-coverage recommendation, not an identified production defect.

## Outstanding validation

Actual Worker execution, real model/asset loading, browser cold-start latency,
and the combined Rollout changes need their own current-source checks. The
RootContext timing script v2 was prepared here; the coordinator separately
ran it in its confirmed window. This document does not replace that receipt or
assert any universal one-second latency or playing-strength result.
