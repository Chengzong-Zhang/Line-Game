# Hard anchor with GNN root ordering: minimal new experiment

Status: static proposal only. No source change or execution. The completed 32-game heuristic-candidate screen remains failed and immutable. The prior 133-check composition receipt proves its intended mechanics, not strength. The browser implementation remains unexecuted and cannot pass its preparation gate with that failed screen.

## Confirmed semantic differences

| Component | Current Hard | Failed heuristic GNN candidate |
| --- | --- | --- |
| First fallback | `HardDeadlineFallbackV2`; 3-player v4 or original linear, with explicit deadline/partial diagnostics | Exact legal GNN policy argmax |
| First phase entry | Hard fallback point | GNN argmax point |
| Phase anchor | Fixed entry for the phase; next phase enters with the last published choice | Same rule, but its initial anchor is different |
| Root visit order | Linear base score, then coordinate order | GNN prior, then linear base score and coordinates |
| Equal evaluated score/margin | Base score and coordinates; root prior is zero | GNN prior precedes base score and coordinates |
| Horizons | 12/24 | 12/24/36 |
| 4–6-player complete linear ranking | Reused from fallback | Not computed/reused; GNN fallback is followed by root enumeration |
| Upfront budget | Native v4/linear fallback | GNN inference plus exact legality proof |

The initial GNN choice is both the no-comparison fallback and the first minimum-improvement anchor. A challenger must clear the same 0.02 score threshold relative to that anchor. A learned preference can therefore survive equal or small heuristic improvements without having beaten the Hard choice in a complete comparison. Even after complete scoring, the GNN prior can decide score/margin ties. For three players the candidate also bypasses the original v4 fallback stage; it only retains the v4 linear policy for continuation. These are genuine policy changes, not speed-only changes.

Horizon 36 is reached only after the preceding complete phases. It can alter decisions where enough work completes but cannot explain every failure. Root order changes which challengers complete before the deadline, and inference consumes some of the same 650 ms. The screen's last-seat failure alone does not identify which difference caused it.

Relevant source points: `MultiplayerHardRuntime.js` lines 24–40; `MultiplayerHardFallback.js` lines 93–123; `MultiplayerHardRollout.js` lines 198, 222–226, 260–280; candidate runtime lines 76–78. These sources remain unchanged.

## Single proposed candidate

Proposed algorithm identity: `hard-anchor-gnn-order-v1`. Keep the same real update-325 weights and numerical package. Use a new isolated experiment entry and derived rollout; do not rewrite the failed candidate or accepted Hard sources.

1. Start the same one 650 ms deadline, then execute the exact current `HardDeadlineFallbackV2`. Preserve its original v4-versus-linear selection, complete ranking contract, output payload, partial/deadline diagnostics and legal validation. If its deadline is exhausted, return exactly that result without GNN work.
2. When time remains, compute the same model's unmasked per-point logits using the existing read-only inference helper. Ordering alone needs neither a legal GNN argmax proof nor legal softmax normalization. Keep all native legal roots. No learned value or PASS head selects anything.
3. Supply only an optional `rootOrderScores` map to a new minimal derivative of the original Hard rollout. The map affects the root visitation sort alone. Keep PASS in its original final ordering position. Equal logits use the original base-score/coordinate order. Leave `rootPriors` null so learned scores do not enter published move scores or evaluated tie-breaking.
4. Supply the exact already-computed Hard fallback through the same ready-fallback/full-ranking contract. The initial incumbent is that Hard fallback; it is evaluated first. Retain the original later-phase entry behavior, horizons 12/24, Medium response, heuristic/native-terminal leaf evaluation, 0.02 threshold, and complete-response publication.
5. Include fallback, inference, root collection and rollout inside the same original deadline. If inference reaches that deadline, return the already valid Hard fallback with an explicit ordering-inference-timeout diagnostic. Identity or nonfinite-model errors remain fatal. Never substitute a GNN argmax or fabricate a new no-legal-placement PASS.

This separates learned visit ordering from fallback choice and evaluated tie-breaking. It does not use the existing `MultiplayerLazyRootPriorsV1` resolver: that resolver intentionally requires the GNN argmax fallback and would be the wrong contract for a Hard anchor.

## Exact guarantee boundary

The candidate introduces no new learned, un-compared fallback: before any completed improvement it returns the same native Hard fallback stage. Existing Hard partial-linear/deadline-PASS outcomes remain explicitly labelled, not silently upgraded to complete baseline evidence.

This does **not** guarantee the candidate matches or beats the final move of a full 650 ms Hard search. Neural inference uses time Hard could have spent comparing roots; reordered partial prefixes can also omit a useful Hard challenger. Guaranteeing the full original Hard result first and then adding GNN-guided work generally requires more time, reusable continuation state or an additional proved optimization. The proposal makes no such unsupported guarantee.

## Minimal predeclared checks

- With ordering disabled, the new adapter/rollout must match current Hard fallback, returned moves, non-timing work and deadline publications under fixed work.
- With identical complete roots and enough fixed work to finish both 12/24 phases, GNN order may permute trace order but must preserve every per-root outcome and final Hard selection, including score/margin ties and the 0.02 rule. This is the key test that learning affects visitation only.
- Under bounded prefixes, every replacement must have the full existing response comparison; compare the entry anchor, candidate value and publication record. Incomplete leaves cannot replace it.
- Test inference expiry after the Hard fallback, partial root collection, complete phases, native PASS/terminal cases, source/history/model binding and the exact trained package. No candidate cap or legal-root pruning is introduced.
- If composition passes, evaluate this one predeclared variant with the unchanged 32-game development gate, recording first/last-seat outcomes and inference/comparison progress. Preserve every failure and do not retune the gate or choose a best repeat. No retraining, new data pool, browser timing or large-board run is part of this static proposal.
