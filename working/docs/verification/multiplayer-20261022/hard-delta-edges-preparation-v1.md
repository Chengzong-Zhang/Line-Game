# Delta edge cleanup candidate

Status: prepared, not executed or integrated. This is a separate optimization
from the rejected probe-crawl and settled-crawl experiments.

The existing profile attributes a substantial part of late-game candidate
enumeration to native attack cleanup. EdgeGeometry already eliminates repeated
coordinate parsing; this candidate additionally shares the baseline validity of
explicit edges within one complete native policy enumeration. For each cleanup,
the original move-probe undo map identifies points whose membership in that
player's occupied cells changed. Only affected baseline edges, new edges, and
edges already invalid at enumeration start need a full occupancy recheck. Edge
iteration/deletion order and the native connectivity/restore/crawl logic remain
unchanged. Every probe still runs the full original Superko check.

The baseline is discarded after this enumeration, including on exceptions.
No cross-position legality, connectivity, score, history or board cache exists.
The supported caller is the current native `visitPolicyCandidates` flow with
observational callbacks on its private search engine. Arbitrary callback board
mutation, custom rule methods and nested probes are outside the contract.
Revision/turn/grid identity and native-method guards reject ordinary contract
changes; they do not claim to detect arbitrary direct `grid.set` edits.

Training agent performed a static read and found no blocking equivalence issue
within that narrow contract. Its suggested revision/turn and repeated native
method checks were added. This is not executed correctness verification.

Prepared command, to run only after the current real data/CPU window is released:

```text
node web/tools/experiments/verify-hard-delta-edges-v1.mjs docs/verification/multiplayer-20261022/hard-delta-edges-correctness-r1.json
```

The 45-second bounded check compares complete ordered candidates/features and
state restoration at 32/64/128 plies for all four player counts, full-history
Superko, feature-reader exceptions and preexisting broken edges. It records
source hashes before and after and terminates its worker. No receipt exists yet.
The subsequent throughput script is also prepared but has not run. It compares
against the accepted EdgeGeometry parent on all four size-15/ply128 positions,
one equal warmup and seven alternating pairs. Each 4/5/6-player position must
win at least six pairs with a median paired ratio at least 1.10; all player
counts must have no more than 5% median regression. Complete ordered candidate
features and saved state are checked in every measurement. Its 45-second worker
requires a successful unchanged-source correctness receipt before starting.

```text
node web/tools/experiments/benchmark-hard-delta-edges-v1.mjs docs/verification/multiplayer-20261022/hard-delta-edges-correctness-r1.json docs/verification/multiplayer-20261022/hard-delta-edges-throughput-r1.json
```

No performance, runtime, playing strength or release conclusion is available
from this preparation. A failure is retained and is not rerun to select a faster
measurement or silently narrowed to favorable player counts.
