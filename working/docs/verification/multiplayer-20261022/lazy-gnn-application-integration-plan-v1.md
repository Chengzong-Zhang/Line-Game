# Lazy GNN application integration plan

Status: static plan only. No application source, accepted experiment, model,
bundle, admission list or saved evidence was changed by this plan. Training owns
the shared execution window. The new training candidate has not been promoted.

## Accepted components and current boundary

The isolated argmax helper and optional root-prior resolver have separate
correctness receipts. The root resolver receipt covers 29 cases and 136 complete
root comparisons; its 12 large-board cases establish complete root collection,
not completed large-board rollout phases. A separate PASS case covers the empty
placement set. The paired inference timing receipt contains 84/84 faster pairs
on 12 fixed late positions, with original/candidate median ratios 1.4349–3.1721.
These times cover model selection only, not Worker startup or full rollout.

Accepted source identities:

- `MultiplayerLazyGnnArgmaxV1.mjs`:
  `da39cd8292f964ce8c1f2a491e424e7b606fa6c80e1ca0e7a4498e7a819379c6`
- `MultiplayerLazyRootPriorsV1.mjs`:
  `a64c22f40eac12cce08cc2e8d6bcf449ac7cb40beb0f667a9e78745eee4f9972`
- `MultiplayerLazyRolloutV1.generated.mjs`:
  `f1077d85cce5776523e181fffa91203ac6e6b730485edf0b36d7c9bd390f0056`
- Original `MultiplayerRollout.js`:
  `645356436f1900c69837e867e702ee63c5ff04a8494d3069faa9508b4202d805`

The old correctness receipt pinned `MultiplayerSearch.js` at
`90f10d80fac4a8210d063eeecd0b48335bd9e80cf29df5f0c8ce1e91717195c5`.
Live search is now `e6b9b85a74436ecb04978c88c6a7081f9677e50d0d39187c1054963dc1331891`
after accepted native edge geometry was installed in `isolatedSearchEngine`.
Thus old helper receipts cannot establish correctness of the new composition.

## Minimal candidate change

1. Add application copies of the two helper modules, changing relative imports
   only. Prove a reversible mapping to the accepted source hashes.
2. Add the existing optional `rootPriorResolver` hook to the canonical rollout:
   store it, keep a per-call prior map, and invoke it only after all legal roots
   have been collected, immediately before root sorting. Reconstruct the accepted
   generated rollout after normalizing imports, rather than reimplementing it.
3. Change only the future Ultimate branch of `MultiplayerRuntime.js` to prepare
   the exact lazy argmax, supply its move and resolver, and retain all existing
   rollout depths, response policies, score thresholds and publication rules.
   Keep admission checks before inference. The admission list remains empty
   until the separately required candidate qualification passes.
4. Add an isolated runtime adapter for verification with an explicit test-only
   admitted candidate. Do not admit an unqualified real model just to exercise
   the code path. Bind the eventual accepted model spec and weight hashes.

The model feature encoder, forward arithmetic, float32 boundaries and trained
weights need no changes. The helper deliberately discards the empty-mask prior
array; before full roots exist, the move score is a policy logit, never a claimed
normalized legal prior. A near tie takes the original full evaluator. Exhausting
the deadline before a legal placement is found must not manufacture PASS.

## Edge geometry and Hard bundle intersection

Both the lazy selector and rollout call `isolatedSearchEngine`; their private
engines will therefore receive the current geometry cache. No occupancy,
connectivity, legality or history result is cached by that optimization. Preserve
its receiver and engine-method guards. The lazy model's read-only feature view
does not enumerate legal moves; native legality probes still run on the owned
engine. This composition requires new equality checks.

Native Hard uses `MultiplayerHardRollout.js` and its medium/linear fallback, not
the canonical GNN rollout. The current Hard bundle explicitly excludes
`MultiplayerRuntime.js`, `MultiplayerModel.js` and `ResearchAI.js`; it delegates
other IDs to an external general runtime. Consequently these core candidate
changes should not alter emitted Hard search code. However, actual mixed-Worker
behavior and the bundle's external dependency receipt still change when the
general runtime changes. Do not present its old integration receipt as current.

On actual application activation, update general-runtime import versions
consistently in `AIWorker.js`, `MultiplayerAIWarmup.js` and
`MultiplayerHardWorkerRuntime.js`. Those importers are bundled, so activation
requires a new immutable build directory, a new bundle hash and normal worker
factory/session checks. Keep the accepted v2 bundle/snapshots and browser results
unchanged. No such activation is performed by this plan.

## Required acceptance before integration

- Compare the new helper composition against the native legal oracle and
  original model: every logit/value/pass output, exact original prior argmax,
  coordinate ties, near ties, underflow, injected Superko history, custom homes,
  resignations, no-placement PASS, and original source object references/state.
- For complete roots, compare every normalized prior in native action-index
  summation order, full legal root set, ordering, fallback payload and all
  meaningful rollout statistics/traces under equal fixed work. Retain original
  incomplete-root behavior and full history/model-identity rejection.
- Test immediately before/after root collection and after complete/incomplete
  rollout phases. Only complete evaluations may replace the incumbent. Preserve
  `selectedEvaluation`, `decisionSource`, and the distinction between retained
  GNN fallback and a fully evaluated incumbent.
- Repeat the admitted-runtime comparison on the actual newly trained candidate
  weights, after their numeric verification. Old-weight equivalence is not a
  new-weight verification receipt.
- Keep timing separate: declare a fresh paired protocol and fixed cases before
  execution, record every first attempt and concurrency, include original and
  candidate costs, and avoid turning a shorter inference stage into a universal
  one-second or strength-preservation claim.
- Revalidate emitted-worker routing, native/mixed/generic/ordinary-two behavior,
  cancellation and restore controls if application activation occurs. Ultimate
  remains unavailable until its independent qualification succeeds.

References: `lazy-gnn-paired-timing-v1.json`,
`lazy-gnn-paired-timing-independent-v1.json`, `lazy-rollout-v1.json`,
`lazy-rollout-independent-v1.json`, and the separate lazy rollout PASS receipt.
