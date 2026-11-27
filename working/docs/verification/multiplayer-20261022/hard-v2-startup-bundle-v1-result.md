# Hard V2 single-file startup result

The first complete fixed pool passed the measured one-second gate: 40 requests,
167 native-legal unique candidates, zero requests at or above 1000 ms. This is an
isolated desktop-browser result; the application still uses its previous Hard
route. Large-board search quality remains unresolved.

| Mode | Requests | p50 ms | p95 ms | Maximum ms | At least 1000 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Resident Worker | 28 | 655.8 | 668.4 | 699.9 | 0 |
| Newly created Worker | 12 | 692.9 | 695.7 | 698.8 | 0 |
| Combined | 40 | 657.7 | 695.7 | 699.9 | 0 |

Preparation identity: `33e4461e23e05a014858c5ea9a08ae5260a1b9db2845a66b9edc902bc069d67b`.
Preparation file SHA256: `10c7add022d1ed70980e2fe7536871ef1a044c5004b733632a0cc5d474eac188`.
The preserved local snapshot is
`local_artifacts/multiplayer-20261023/hard-v2-startup-bundle-v1`.
Its 53 served-source hashes matched before and after each batch. Build inputs,
19 source-map contents, canonical resolutions and compiler package/lock/binary
hashes are recorded in that preparation; no frozen snapshot was overwritten.

The actual emitted bundle passed eight Node check groups across 20 native
contexts. Each policy specification and model ID equals the frozen Medium
oracle, each computation constructs a new AI/fallback, failed resource loading
can retry, and the 650 ms / depths 12 and 24 parameters remain unchanged. The
controlled Worker surface injected early WARMUP and COMPUTE before handler
installation; each was dispatched once and only one READY/RESULT pair appeared.
This Node check performs only topN-zero/terminal decisions, not a search benchmark.

Chrome 155 on Windows then passed all nine real-Worker lifecycle checks with a
129-entry history. In this bundle run, real WARMUP and COMPUTE delivery occurred
after handler installation (`queuedBeforeHandler=false`). Thus the real browser
proves correct immediate-post delivery and exactly-once dispatch, while the
forced early-queue branch is covered separately by Node. The lifecycle used its
own receipt directory and is not included among the 40 timed requests.

The original pool was executed once as resident batches 24 + 4 and one cold batch
12. The timer starts before Worker creation and ends upon receipt of the entire
RESULT array. topN stays 5, search budget stays 650 ms, depths stay 12/24, and the
cold batch performs no resource prewarm. A cold request means a fresh Worker;
browser/network caches were not flushed. No failed/slow attempts were excluded,
and no measured batch was repeated. Native legality is independently replayed
after the timed interval using the frozen full engine.

Search limitation: 21 of the 24 four-to-six-player size-15 requests completed no
root comparison; those 24 requests completed only three comparisons in total.
Across all 40 requests there were 137 comparisons and 21 zero-comparison results.
The startup improvement does not establish preserved playing strength, a harder
opponent, full-game performance or a universal hardware/state latency bound.

Verification commands:

```text
node web/tools/experiments/verify-hard-v2-startup-bundle-v1.mjs local_artifacts/multiplayer-20261023/hard-v2-startup-bundle-v1 docs/verification/multiplayer-20261022/hard-v2-startup-bundle-node-v1.json
node local_artifacts/multiplayer-20261023/hard-v2-startup-bundle-v1/hard-v2-startup-bundle-server.mjs serve --root local_artifacts/multiplayer-20261023/hard-v2-startup-bundle-v1 --port 8784 --lifetime-seconds 900
node web/tools/experiments/audit-hard-v2-startup-bundle-browser-v1.generated.mjs local_artifacts/multiplayer-20261023/hard-v2-startup-bundle-v1 docs/verification/multiplayer-20261022/hard-v2-startup-bundle-browser-independent-v1.json docs/verification/multiplayer-20261022/hard-v2-startup-bundle-node-v1.json
```

The browser was operated through its native controls at
`http://127.0.0.1:8784/?run=startup-bundle-v1`, in lifecycle → resident 1 → resident 2
→ cold order. Each original receipt is hash-referenced by the independent audit.

| Compact receipt | SHA256 |
| --- | --- |
| `hard-v2-startup-bundle-node-v1.json` | `25c70b959bcbccf21f33c54227a740ed26f9a71d467947f6b7d5b3b2a4f04c8f` |
| `hard-v2-startup-bundle-browser-independent-v1.json` | `ceceeea12f58c14284ad141bd757aaea51ec65366893426f4981a2229837c86c` |

Both verification processes exited zero. Every browser receipt reports its
Workers terminated. Server PID 91748 was stopped using the snapshot's STOP marker,
its execution session exited zero, and CIM confirmed the PID no longer existed.
The CPU/I/O window was then explicitly returned to the data worker.
