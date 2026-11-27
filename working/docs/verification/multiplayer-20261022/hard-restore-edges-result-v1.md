# Native restoration: correctness passed, throughput rejected

Status: **REJECTED_BY_PREDECLARED_THROUGHPUT_GATE**. The first correctness run passed all 57 cases in 4,900.841 ms. The single paired throughput run completed normally in 5,469.731 ms and failed its original gate. Both reports record unchanged source hashes, terminated workers and no execution error; this is a measured gate failure, not a timeout.

The comparison used accepted EdgeGeometry as the baseline and the existing four size-15/ply-128 positions. Each implementation performed one initial enumeration and seven alternating measured pairs. Every measured enumeration retained the complete candidate list and all 16 features, with unchanged state. Geometry-cache population during enumeration was included; engine construction was excluded for both implementations.

| Players | Candidates | Baseline median ms | Restore median ms | Median paired baseline/Restore | Faster pairs | Required gate |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 3 | 11 | 11.522 | 7.721 | 1.2038 | 7/7 | PASS: no median regression above 5% |
| 4 | 29 | 39.617 | 33.948 | 1.2202 | 7/7 | PASS |
| 5 | 109 | 84.778 | 86.294 | 1.0132 | 4/7 | FAIL: ratio < 1.10 and wins < 6/7 |
| 6 | 91 | 85.959 | 79.973 | 1.0893 | 5/7 | FAIL: ratio < 1.10 and wins < 6/7 |

The ratio is the median of seven individual paired ratios, not the ratio of the two marginal medians. All four positions passed the no-more-than-5% median regression gate. Each 4/5/6-player position also had to achieve a paired ratio of at least 1.10 and at least six faster pairs; five and six players failed both requirements. The three-player position was only required to be non-regressing.

Read-only review independently recomputed the marginal medians, paired medians, win counts and overall gate from all raw pairs. They match the recorded values. The two receipts have identical recorded source maps, and the throughput receipt references the exact correctness bytes.

| Receipt | SHA256 |
| --- | --- |
| `hard-restore-edges-correctness-r1.json` | `2e6196dcabbe29a7284d73e3862e66a03e34f68237ed6272683646388e7118f5` |
| `hard-restore-edges-throughput-r1.json` | `7a8091235d87da89c968bc3adfa5de0c7b10497b2857b9014182be668efe19b5` |

The throughput harness SHA256 is `92a74b3320d30e27fe870a211441fd005e31a5a5394ed2cf4e195b76a42eee6f`. Commands executed by the parent agent:

```text
node web/tools/experiments/verify-hard-restore-edges-v1.mjs docs/verification/multiplayer-20261022/hard-restore-edges-correctness-r1.json
node web/tools/experiments/benchmark-hard-restore-edges-v1.mjs docs/verification/multiplayer-20261022/hard-restore-edges-correctness-r1.json docs/verification/multiplayer-20261022/hard-restore-edges-throughput-r1.json
```

The isolated Restore candidate will not be integrated, rerun to replace this result, or selectively enabled for the favorable player counts. The application integration proceeds with the previously accepted EdgeGeometry implementation, without Restore. These diagnostic results establish neither full-game strength nor a universal one-second response bound. The reviewer only read the two receipts, hashed those metadata and recomputed their recorded statistics; it did not execute candidate code or tests or modify the candidate/harness.
