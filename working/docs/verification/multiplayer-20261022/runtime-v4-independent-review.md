# Independent v4 runtime integration review

Reviewed on 2026-10-23 after the integration source freeze:

- `MultiplayerRollout.js`: `5b949da8c06fe4791a07c06c68004c604b072291597931c000626b2979d5ee67`
- `MultiplayerRuntime.js`: `f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914`
- `GameEngine.js`: `469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238`
- Application manifest: `d7560db53483ab9ee2a7c423509142924545f1679ec35201b369e3b91fe161a0`

No integration correctness issue was found. This review does not promote the candidate on strength or establish a universal one-second bound.

## Runtime contract

Ultimate now evaluates the trained placement head first. Its fallback is the maximum prior over the actual engine's legal placement mask, with row-major coordinate order for exact ties. Empty placement masks produce PASS. The separate untrained PASS/value heads do not choose this fallback. The supplied placement is revalidated by rollout against the copied engine state.

The rollout base and opponent policy remain the medium linear specification. Every legal root and PASS remain eligible. The new option publishes only complete comparisons under a fixed horizon/response-prefix objective, and defaults off. Hard therefore retains complete-phase publication. Ultimate passes the GNN fallback directly; it does not execute the medium fallback policy. Root enumeration is still necessary, so this is not evidence of eliminating its cost.

The prior also orders roots and breaks otherwise tied scores as before. It is not added as a value bonus. The 0.02 phase-entry threshold is a deterministic proxy-score rule, not a statistical confidence guarantee. Using a GNN fallback intentionally changes limited-budget behavior and can weaken play outside the trained state distribution.

## Executed independent checks

1. `node web/web前端/tests/verify-multiplayer-anytime-isolation.mjs docs/verification/multiplayer-20261022/anytime-live-isolation-independent-v1.json --live`

   PASS for 12 cases: 3–6 players, each with private-index deadline polling, canonical exceptions and policy exceptions. Caller property references and nested state/geometry/cache values are preserved. The private index getter is restored, exceptions propagate, and subsequent clean evaluations match.

2. `node web/web前端/tests/verify-multiplayer-rollout-independent.mjs docs/verification/multiplayer-20261022/anytime-live-default-independent-v1.json`

   PASS for the unchanged default mode: 23 independently enumerated zero-ply root states, four actor-relative continuation cases, four terminal-share cases, native scorer identities, canonical memo reuse, terminal deadlines, ordinary exception cleanup and complete-phase fallback after interruption.

3. `node web/web前端/tests/verify-multiplayer-phase-incumbent.mjs docs/verification/multiplayer-20261022/anytime-live-phase-incumbent-v1.json`

   PASS: a later phase retains the previously published decision when another move improves only over the original fallback but fails to improve sufficiently over the phase entry.

The independently reviewed integration script and `anytime-live-integration-v1.json` additionally contain 48 scheduler comparisons against the frozen original and reviewed experimental implementations, plus 12 real-runtime fallback routing checks. These were executed by the integration author. They include genuine model priors/legal masks, explicitly synthetic no-placement edge states, and injected uniform-softmax ties. They are routing evidence rather than natural-game strength evidence.

## Decision trace interpretation

`decisionSource: fallback` means the returned action is the original supplied fallback action. It may have been fully evaluated and retained. `selectedEvaluation: fallback-only` is the narrower condition that no complete publication has replaced the unscored fallback rows. A pure GNN fallback count should therefore use `selectedEvaluation`, together with `fallbackKind: gnn-placement-argmax`.

`decisionSource: completed-comparison` indicates the chosen action differs from the original fallback and was published after a complete comparison. `partialPhasePublished` identifies an accepted improvement in an unfinished phase. `completedPhases` remains restricted to complete all-root sweeps. These distinctions should be retained in v4 arena evidence rather than treating every answered request as completed search.

No long training job, model-weight change, commit, push or deployment was performed in this audit. New paired-seat natural-terminal games on both small and size-15 boards remain necessary before any strength claim.
