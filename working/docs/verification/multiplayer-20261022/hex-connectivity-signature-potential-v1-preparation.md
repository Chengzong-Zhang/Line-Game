# Connectivity-signature potential: prepared, not run

This is a single bounded observation of the existing 4/5/6-player hexagonal,
size-15, turn-128 fixture states. The fixture bytes are pinned to SHA256
`9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e`.
No search variant or connectivity-result cache is implemented.

The diagnostic uses the currently accepted application `MultiplayerSearch`
and `MultiplayerNativeGeometry` helper. It performs one complete reference
enumeration and one observed enumeration on separately restored engines per
state. The observer always calls the original installed connectivity helper
in full and returns its exact result. After each helper call it records the
opponent, actual root coordinate/presence, full cleaned ordered edge sequence,
and ordered alive array. Identical signatures must have identical alive arrays
element by element. Missing roots retain the early-empty path and unchanged
edges; those calls are excluded from possible BFS reuse.

The complete ordered candidate list, all 16 finite features, native legality
and hash-probe diagnostics, serialized rule state, source state, and restored
helper identity must match the reference. Each row's raw observations and both
candidate lists are written locally as completed rows arrive. Only aggregate
counts, timings, source hashes and raw-file hashes enter the compact receipt.

Timing reports native-helper inclusive cost, which contains mandatory cleanup,
adjacency construction, BFS and alive expansion. Repeated-call inclusive cost
is a generous potential indicator, not removable work or a speedup. Recorded
observer overhead and shares after subtracting that overhead are also supplied;
they remain instrumented estimates. The first reference/second observation
ordering is fixed and is not a paired throughput experiment.

The harness stops its worker before the 30-second outer budget, reserves two
seconds for final evidence, awaits worker termination, rehashes source/fixture
bytes, and rejects incomplete rows or a boundary overrun. It creates new output
paths exclusively. It launches no supervisor, training, new game generation,
browser job or background process. No execution is authorized until the parent
releases the exclusive arena window.

Reserved command:

```text
node web/tools/experiments/diagnose-hex-connectivity-signatures-v1.mjs --output docs/verification/multiplayer-20261022/hex-connectivity-signature-potential-v1-r1.json --raw-dir local_artifacts/multiplayer-20261023/hex-connectivity-signature-potential-v1-r1
```

If no useful repeated signature or only a small inclusive bottleneck appears,
stop this direction. This diagnostic never authorizes a cache implementation,
strength claim, one-second guarantee, production integration or model promotion.
The earlier rejected DeltaEdge and Restore results remain unchanged.
