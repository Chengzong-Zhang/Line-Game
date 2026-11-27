# Metrics loop V2: independent binding to the V3-capable baseline

Status at creation: **STATIC PREPARATION ONLY / NOT RUN**. The experiment
version is V2; it covers both `territory-v2` and `territory-v3`. No training,
arena, latency measurement or gameplay computation is authorized by writing
this protocol. Actual runs follow the parent task's resource handoff.

## Frozen evidence and scope

Keep all V1 sources, manifest and evidence unchanged. V1 r1 failed to parse
before loading a game; r2 rejected source drift before starting its worker.
Neither failure ran a correctness case or measured throughput. V2 is a new
source binding, not a replacement V1 result or an algorithm retry.

The implementation remains the narrow local metrics-loop rewrite: native
`_getState`, Map key semantics, complete candidate enumeration and all 16
feature formulas are unchanged. No scratch pool, cross-state cache, learned
ordering, candidate cap or new pruning is introduced. Search changes only
the metrics body/imports; derived Hard modules change imports only.

Wait for the rule and metadata sources to stabilize, then generate the new
manifest once. Bind exact original/derived/helper/generator bytes and a
complete relative-import closure, including this protocol, all four V2
verification scripts, GameEngine, AIEngine, AIStateProtocol and three frozen
policy JSON assets (three-player linear, three-player v4, hex linear). Exclude
the manifest itself from its internal closure to avoid a hash cycle; each
run additionally hashes the complete manifest. A later drift stops execution;
do not silently regenerate this baseline. Runtime closure collection must not
parse quoted source-rewrite strings as real imports.

## Native V3 fixture preparation

Input: `local_artifacts/multiplayer-20261022/latency/fixtures.json`, SHA-256
`9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e`.
Its 12 V2 rows contain actions and full serialized states: 3–6 players,
size 15, turns 32/96/128. Preserve this input for the independent V2 regression.

The V3 builder constructs four fresh native V3 engines and replays each
player-count group's 128-action sequence once, capturing the 32/96/128
prefixes. Verify each shorter action list is the exact prefix of the longest.
This makes **512 native actions total**, not 1,024 duplicated prefixes. Check
every placement with the native rule evaluator, every action's success,
absence of premature termination, and exact serialized physical/history/
turn/skip/resignation/terminal fields against the old row (the explicit rule
version is the only expected difference). Any mismatch is a failed attempt;
never replace the resulting native state with the old snapshot.

Native batch mode suppresses display snapshots and territory updates only;
legality, history, auto-skips and game-over logic remain native. Every output
row records its action/state input SHA and provenance
`native-v3-replay-of-frozen-v2-actions`. This is a new legal V3 replay of old
actions, not a V3 model-generated trajectory, cross-rule strength comparison,
or proof that the two scoring rules are equivalent.

Use one worker, internal 55 seconds/external 60 seconds. Persist each completed
player-count unit to a new local raw directory and bind its SHA in a compact
receipt. There is no automatic retry or overwrite. Partial or failed receipts
remain evidence; no training job is launched. The worker is terminated and
reaped on success/failure/timeout. A preflight failure still receives a receipt.

## Correctness: exact equivalence under both rules

One bounded worker, internal 110 seconds/external 120 seconds:

- Reuse rule-independent, hand-computable unknown-state/frontier/occupied/
  resigned-player cases, including exact native state-read order.
- Compare all 12 original V2 and all 12 native-replayed V3 late states: exact
  metrics, complete ordered legal candidates, all 16 finite features, legality
  diagnostics and complete before/after state preservation.
- At each rule's four turn-128 states, exercise full-history Superko rejection,
  native resignation, and exceptions during feature reading, candidate entry
  and visits. Restore board, histories, revisions and the hash method exactly.
- Run ten real nonzero-topN Hard comparisons on fresh native size-5 states
  after two legal moves: both rules × 3–6 players, plus a second three-player
  v4 lineage for each rule. Preserve horizons 12/24 and a fixed 2,000-unit work
  budget with no wall deadline. Compare every completed root comparison,
  full returned ranking and all non-time statistics. Compare linear or v4
  fallback rankings and supply the v4 fallback to the corresponding Hard run.
  Require completed comparisons and nonempty decisions; terminal/topN-zero
  shell checks alone do not count.
- Run eight small native terminal cases: both rules × 3–6 players. Make one
  open move and native passes up to the final pass. In a zero-continuation
  search, the actual PASS root must enter the canonical terminal scoring path.
  Compare its score/margin against native area and winners, assert terminal
  leaves were evaluated, and compare all returned rankings and search stats.
  The open move gives a V3 winner while V2 remains a zero-area draw, exposing
  accidental V2 terminal dispatch. Separately check native resignation to one
  remaining player and serialized terminal restoration.

Serialized states do not include territory caches. Their restore helper must
mark the cache invalid (`territoryCacheRevision: -1`) instead of treating a
fresh V3 constructor's initial area 1 as a late/terminal score. Terminal
comparisons force native recomputation and compare scores and winner.

The application factory and rebuilt Worker/bundle V2/V3 integration are a
separate UI-owned verification scope. They must exercise actual nonzero-topN
decisions but are not replaced by this isolated helper equivalence result.

## One paired complete-enumeration performance attempt

Require a successful correctness receipt with the exact same closure and V3
fixture receipt first. Use the four native V3 size-15/turn-128 snapshots.
Create separate engines outside timing. Run one initial full enumeration per
implementation, retaining its time, then exactly seven alternating ordered
pairs per player count. Lazy geometry work inside enumeration is included.
Compare complete outputs and restored source/engine states outside timing.

Unchanged gates:

- Median of all 21 `baselineMs / candidateMs` ratios for 4–6 players ≥ 1.05.
- Each of 3/4/5/6 players has median paired ratio ≥ 1/1.05 (at most 5% candidate
  time regression in this paired-ratio sense).
- All 28 pairs, all four player counts, correctness and source identities
  must pass. No selective adoption, repeats replacing failure, changed
  benchmark seeds or revised threshold after seeing the result.

Use internal 50 seconds/external 60 seconds. This measures this complete
enumeration path on these fixed states; it is not a browser/device end-to-end
one-second guarantee, a model-strength result or permission to promote a model.

## Commands after resource handoff

Use fresh output names for the first independent V2 attempt:

```text
node web/tools/experiments/prepare-metrics-loop-v2-fixtures.mjs docs/verification/multiplayer-20261022/metrics-loop-v3-fixtures-v2-r1.json local_artifacts/multiplayer-20261023/metrics-loop-v3-fixtures-v2-r1
node web/tools/experiments/verify-metrics-loop-v2.mjs docs/verification/multiplayer-20261022/metrics-loop-v3-fixtures-v2-r1.json docs/verification/multiplayer-20261022/metrics-loop-correctness-v2-r1.json local_artifacts/multiplayer-20261023/metrics-loop-correctness-v2-r1
node web/tools/experiments/benchmark-metrics-loop-v2.mjs docs/verification/multiplayer-20261022/metrics-loop-correctness-v2-r1.json docs/verification/multiplayer-20261022/metrics-loop-throughput-v2-r1.json local_artifacts/multiplayer-20261023/metrics-loop-throughput-v2-r1
```

Before running the next command, verify the previous receipt, source identity,
exit code and worker reap. A failed stage stops this sequence. Preserve original
failed bytes and use new evidence paths for any explicitly documented repair.
