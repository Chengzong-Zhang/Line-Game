# Minimal startup candidate v1: first-attempt result

Status: **latency gate failed; no live Runtime or difficulty registration changed**.

The experiment snapshot is `local_artifacts/multiplayer-20261023/hard-v2-startup-v1-r2`, preparation identity `69dfc6663a62cef96411c77cf2d4ec08c6d1e8499944795c930d2fb786da088f`, preparation file SHA-256 `cf91e4ede45aadd7cd7f7e90f4f200ca97d7f5f34465c66476ad009b8a859e05`. It pins 48 sources. The earlier `hard-v2-startup-v1` snapshot was prepared without the native lifecycle page and never executed; it is preserved.

The candidate loads the reverse-derived Hard factory directly, starts its resource import alongside the original Worker graph, shares context-keyed immutable parameters, and explicitly queues early messages before the original handler is installed. The original AIWorker bytes, 650 ms search budget, 12/24 horizons, topN 5, 28 resident plus 12 fresh Worker cases, and creation-to-full-RESULT timing contract remain unchanged. A new bootstrap is the actual entry point.

`hard-v2-startup-resources-v1.json` records 20 actual native contexts with identical policy specs/IDs to frozen Medium, fresh AI/fallback instances, and 14 resource/controlled-message checks. The browser's separate lifecycle receipt records nine checks, including actual early WARMUP and COMPUTE both queued before handler registration and dispatched exactly once, resource reuse, a wrong-model ERROR without READY/RESULT, and a legal result from a state with 129 history hashes. Legacy WARMUP with the experiment model is deliberately ignored by the original helper; successful experimental prewarming uses PREPARE_HARD_RESOURCES. No prewarming was sent before any cold gate request.

The three original batches completed once each. `hard-v2-startup-browser-independent-v1.json` verifies all 40 requests and 169 returned candidates against the native rules, source identities and request metadata.

| Mode | Requests | p50 ms | p95 ms | Maximum ms | At least 1 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Resident | 28 | 653.8 | 665.1 | 786.8 | 0 |
| New Worker | 12 | 773.8 | 1450.6 | 1590.0 | 2 |

The two slow cases were `complex-3-128` (1450.6 ms, READY at 797.3 ms) and `terminal-threat-5-15` (1590.0 ms, READY at 937.9 ms). Worker runtime-module completion occurred at 739.5 and 899.0 ms; original-handler registration at 209.4 and 248.4 ms; the combined state-restore/import intervals were 530.7 and 651.4 ms. Factory construction was only 0.3 and 0.2 ms. Individual recorded resource responses were at most 13.0 and 14.5 ms. The long gaps therefore precede/lie between module completion and dispatch stages; these observations do not isolate parsing, execution, scheduling or garbage collection. They do not support attributing the delay to a long resource download.

The 24 four-to-six-player size15 requests still contain 18 with zero completed root comparisons, and only 11 completed comparisons in total. Neither successful legality nor reduced ordinary startup cost establishes preserved or improved strength. The large-board search limitation remains open.

The server was stopped by its dedicated STOP marker; process 80764 and session 79881 exited with code 0, and a subsequent CIM lookup found no process with that PID. No failed case was retried, no timing origin moved, no budget shortened, and no live source registered.

Commands:

```text
node web/tools/experiments/verify-hard-v2-startup-resources-v1.mjs local_artifacts/multiplayer-20261023/hard-v2-startup-v1-r2 docs/verification/multiplayer-20261022/hard-v2-startup-resources-v1.json
node local_artifacts/multiplayer-20261023/hard-v2-startup-v1-r2/hard-v2-startup-server.mjs serve --root local_artifacts/multiplayer-20261023/hard-v2-startup-v1-r2 --port 8784 --lifetime-seconds 900
node web/tools/experiments/audit-hard-v2-startup-browser-v1.generated.mjs local_artifacts/multiplayer-20261023/hard-v2-startup-v1-r2 docs/verification/multiplayer-20261022/hard-v2-startup-browser-independent-v1.json
```

Browser actions were performed in Chrome through CUA: lifecycle once, resident batch 0 once, resident batch 1 once, cold batch 0 once. A possible next isolated change is canonical module identities or a single bundle, preserving numerical source and the unchanged cold gate. It has not been implemented or tested here.
