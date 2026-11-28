# Resource warmup: actual local game verification

The resource-only warmup is integrated in the local application. It starts only during an eligible human turn of an already started 3–6-player local match. The COMPUTE branch, search budgets, horizons, legal candidate sets and model weights are unchanged. The independent agent checked all three integrated files against the tested candidate bytes.

## Actual browser interaction

Chrome 155 on this Windows machine used `http://127.0.0.1:8782/tests/multiplayer-warmup-game.html`, which imports the actual `main.js` and observes application-created Workers. After leaving the tutorial, the prior six-player test match was restored at its human turn. Changing settings terminated that first prewarmed Worker without issuing a search.

A new six-player standard hexagon, size 15, used human BLACK, Easy WHITE, Medium PURPLE, Hard GREEN, and human ORANGE/CYAN. After the human skipped, all three AIs moved and the UI returned to player 5. A second match used a three-player standard triangle, size 15, with human BLACK, Medium WHITE and Hard PURPLE. After the human skipped, both AIs moved and the UI returned to player 1. Ultimate remained disabled in the selector.

| Players | AI | READY received | Full result received | Earlier matching prewarm |
| --- | --- | ---: | ---: | ---: |
| 6 | Easy | 7.3 ms | 75.1 ms | 29.189 s |
| 6 | Medium | 161.6 ms | 359.3 ms | 29.341 s |
| 6 | Hard | 25.5 ms | 672.1 ms | 29.789 s |
| 3 | Medium | 4.5 ms | 22.3 ms | 7.757 s |
| 3 | Hard | 1.4 ms | 653.5 ms | 7.794 s |

All five requests asked for topN 5 and returned five unique legal candidates. Each used the same Worker that had received its earlier model/geometry-only warmup. Source hashes were unchanged from page initialization to report save. The recorded prewarm intervals are not a recommended waiting time and do not prove loading finished at any specific instant.

The three-player UI replay showed three actual steps: human PASS, red `(0, 2)`, purple `(2, 0)`. Screenshots are local at `local_artifacts/multiplayer-20261023/warmup-six15-result.png` and `warmup-three15-replay-final.png`. The earlier `warmup-three15-replay.png` was captured during the replay transition and shows step 2; it is not evidence of the final step.

## Independent verification

```text
node web/tools/summarize-multiplayer-warmup-game.mjs local_artifacts/multiplayer-20261022/browser/report-1792697071860.json docs/verification/multiplayer-20261022/multiplayer-warmup-game-v1.json
node web/web前端/tests/verify-multiplayer-ui-session.mjs
node web/web前端/tests/verify-multiplayer-worker-ready.mjs docs/verification/multiplayer-20261022/multiplayer-warmup-ready-v1.json
```

All exited 0. The first script independently restores all five full request states, replays all 25 candidates and checks three transitions between consecutive real application requests against the previous AI's first returned move. The compact receipt binds the raw report and source hashes. UI orchestration passed 16 sessions and four replays. The six Worker READY checks include intentional 2.3-second loading delays; those delays verify timeout/handshake behavior and are not speed measurements.

## Boundaries

The measured interval begins when the application sends COMPUTE and ends on RESULT reception. It excludes the application's turn scheduling, applying the move and drawing/animation. Diagnostic source hashing populates the HTTP cache. The observations cover five opening requests after 7.8–29.8 seconds of human/setup time, not immediate human moves, arbitrary complex states, other devices or an empty network cache.

The earlier complete resident topN5 pool had 112 legal requests, 487 candidates, median 199.8 ms and maximum 678.6 ms. Its Worker hash is the prewarm predecessor, so it remains historical evidence for that exact version. Its cold pool had four of 48 requests over one second; those failures remain recorded. No universal one-second guarantee, strength gain, Ultimate promotion, commit, push or deployment is claimed here.
