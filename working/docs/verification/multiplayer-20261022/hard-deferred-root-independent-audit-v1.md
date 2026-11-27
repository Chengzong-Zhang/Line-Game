# Deferred-root V1 independent receipt audit

Status: `PASS_FILE_HASH_COVERAGE_AND_ARITHMETIC_AUDIT`.

This review read the implementation and independently recomputed file hashes,
coverage and aggregate arithmetic. It did not execute a game engine, rerun AI
search, replay native moves, or repeat timing measurements. Existing correctness
and timing receipts remain the evidence for those executions.

Reproduce the file-only audit with a fresh output path:

```powershell
node web/tools/experiments/audit-hard-deferred-root-receipts-v1.mjs docs/verification/multiplayer-20261022/hard-deferred-root-independent-audit-v1.json
```

The audit checks all 34 current manifest sources, the predecessor manifest,
correctness verifier, timing harness and diagnostic fixture hashes. It also
reconstructs the exact generated source delta without executing the generator.
The only search change defers duplicate native validation of unreturned roots
from the same call's complete linear ranking. Returned fallback moves and roots
actually evaluated retain native validation, including Superko.

The correctness receipt contains all 12 expected cases: four fixed-work size5
comparisons, occupied and Superko native rejection, two adapter eligibility
checks, and four shared-deadline/source-isolation checks. The four fixed-work
cases completed 8, 11, 12 and 11 comparisons respectively. This supports the
recorded cases; it is not a proof over arbitrary states.

The timing receipt contains the complete alternating pairs for 12 size15
positions: players 3, 4, 5 and 6 at turns 32, 96 and 128. All 24 decisions report
native legality, unchanged callers and terminated workers. The baseline here is
the frozen Hard V2 experiment, not the old canonical Hard implementation.

| Variant | Decisions | Maximum ms | Completed root comparisons | Fallback-only decisions |
| --- | ---: | ---: | ---: | ---: |
| Frozen Hard V2 | 12 | 653.4434 | 8 | 9 |
| Deferred-root V1 | 12 | 654.8932 | 10 | 9 |

All nine 4–6-player size15 positions completed zero root comparisons in both
variants. The extra two comparisons occurred in 3-player positions; one timing
pair per position cannot establish statistical or causal performance gains.

All size15 positions, including 3-player positions, report
`interruptible-original-linear` and `baselineComplete=true`; 3-player lineage is
`three-player-policy-v1`. They are eligible for the deferred-root path. The
size5 three-player adapter fixture uses the v4 runtime; its disabled flag must
not be extrapolated to size15.

The measured call excludes model loading, browser and UI scheduling, and device
variation. This evidence establishes neither a universal one-second response
guarantee nor preservation of playing strength. It does not qualify models,
integrate production code, or justify promoting an AI tier.
