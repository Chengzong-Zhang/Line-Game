# Experimental complete-candidate publication

This is an isolated experiment. The application `MultiplayerRuntime.js`, `MultiplayerRollout.js`, and Ultimate availability were not changed.

## Rule

For each rollout horizon and opponent-response prefix, keep the action selected on entry as a fixed comparison anchor. Fully evaluate that anchor using every response in the prefix. Visit every other legal root in the existing GNN-prior order, with no root cap. A candidate enters the ranking only after every required continuation and canonical leaf finishes. Preserve the original score, margin, prior, base-score, coordinate tie order.

After each complete candidate, select the best completed candidate only if its score exceeds the fixed entry anchor by at least 0.02; otherwise retain the entry anchor. The anchor stays fixed for this phase. Thus an improvement of 0.03 can subsequently be replaced by a candidate improving 0.04, even though the second increment is only 0.01. A new horizon or response prefix starts a new anchor comparison. Scores from different phases are never mixed in one publication.

Complete responses may be reused within one horizon. An interrupted response is never cached. The deadline is checked after each leaf as well as during native scoring; a leaf finishing after the deadline cannot publish. If a new phase cannot finish its anchor, preserve the preceding publication. Once its anchor finishes, partial results contain only fully scored roots under the current objective.

This preserves complete-sweep behavior when time permits. Under a deadline it changes behavior by retaining completed improvements. It guarantees improvement only for the fixed deterministic rollout objective, not the true game value or win rate.

## Source identity

- Experimental module: `web/tools/experiments/MultiplayerAnytimeRollout.mjs`, SHA-256 `8528c840430fb34c4a2f92c3fec97bd86b5860cc26442ffa11ddcd25cfb5593f`.
- Live Rollout remains `95afdcabfe421e1ca372d2e4dfa35546b9d2e1583692d09c5fb9d0adf721b329`.
- Live Runtime remains `6e8c5ed0ca8bf182ffef50af6a9e901c61d78b0669dfe41d1d2420d405e1bff3`.
- Engine is `469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238`.

## Correctness evidence

`anytime-experiment-correctness-v1.json` passed 33 configurations and 132 phases, spanning 3–6 players, multiple board prefixes, two response policies, two horizons, and three improvement thresholds. Every complete output score, rank, selected action, and phase anchor matched the original full-sweep implementation exactly. The caller state remained unchanged.

When the first canonical leaf completed after an injected deadline, the original supplied fallback was preserved. When the third leaf completed after the deadline, the preceding complete improved candidate `[2,0]` remained selected and the interrupted leaf was absent. Exceptions propagated, the private coordinate lookup was restored, and a subsequent complete evaluation matched the initial result.

The verifier was subsequently extended to target new-response-prefix and new-horizon boundaries. Its first attempt targeted native scoring, but the canonical cache bypassed that call, so that attempt failed to reach the intended test boundary; this was a test-target error, not a runtime pass. The revised test explicitly targets the first deadline check at the phase/evaluated-root boundary. It requires its own new passing receipt and independent review. The original v1 evidence remains unchanged.

## Bounded large-board measurement

`anytime-experiment-large-v1.json` records eight fixed size-15 states at turns 96 and 128, with 3–6 players. Both methods perform the actual trained GNN inference and subtract its cost from the same 650 ms search target. Each state has one warm-up pair followed by three alternating measured pairs. The parent paused other local CPU probes for this window; machine background load was not controlled.

| Metric | Original complete sweep | Experimental candidate publication |
|---|---:|---:|
| Measured decisions | 24 | 24 |
| Completed whole phase | 0 | 0 |
| At least one complete candidate comparison | not applicable | 6 |
| Changed from fallback | 0 | 3 |
| Retained improvement from an incomplete phase | 0 | 3 |
| Median elapsed ms | 650.83 | 650.96 |
| Maximum elapsed ms | 655.84 | 820.08 |
| Observed decisions at or above 1000 ms | 0 | 0 |

All six decisions with a complete comparison were three-player states. The three accepted improvements were repetitions of the turn-96 state, with the fixed rollout objective improving from 0.9512010521 to 0.9891095476. These are three timing repetitions of one state, not three independent strength observations.

For every four-, five-, and six-player measured state, even the first 12-ply anchor evaluation failed to finish. At five/six-player turn 96, GNN inference cost roughly 160–203 ms and completed root preparation roughly 427–442 ms; some repetitions expired before preparation completed. Candidate publication alone therefore does not solve the large multiplayer bottleneck. The 820 ms worst observation also shows that synchronous fallback/preparation and scheduling can exceed the nominal 650 ms search target.

## Decision boundary

The candidate is suitable for a new development screen after independent review, because it retains exactly scored partial work and leaves full-sweep outcomes unchanged on the tested configurations. It is insufficient evidence to enable Ultimate, claim a win-rate improvement, guarantee difficulty ordering, or claim a universal sub-second response. Further work must address continuation candidate cost or explicitly test a different progressive horizon policy; reducing horizon would be an algorithm change requiring fresh strength evidence.

Commands and complete source/asset hashes are stored in the JSON receipts. Raw trajectories and training outputs remain local.
