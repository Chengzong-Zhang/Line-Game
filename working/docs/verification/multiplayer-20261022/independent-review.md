# Independent multiplayer AI review — 2026-10-22

The reviewed search/data engineering checks passed. This review does not promote a model, establish a strength ordering, or certify a universal one-second bound. Training completion, numerical parity, playing strength, browser results and release status remain separate evidence.

## Scope and immutable receipts

| Check | Result | Receipt |
| --- | --- | --- |
| Canonical search comparison | PASS: 122 positions, 22 exhaustive references, 122 bound checks, 66 interrupted searches | `../multiplayer-independent-audit-20261022-r4.json` |
| Deadline isolation | PASS: private coordinate index, native methods preserved, root/deeper timeout fallback, arbitrary exception cleanup | `terminal-deadline-isolation.json` |
| Frozen/live rules and actual terminal labels | PASS: all 110 episodes / 3,323 actions; 17 terminal score/winner/share comparisons | `frozen-live-replay-audit-v2.json` |
| Audit worker recovery | PASS: injected exit 86, resumed exit 0, committed episode unchanged | `frozen-live-replay-v2-recovery.json` |
| Earlier all-final-state scoring audit | INCOMPLETE, stopped after verified process identity; no PASS claimed | `frozen-live-replay-v1-incomplete.json` |
| UI/session integration | 12 engineering checks passed; browser acceptance performed separately by root | `../multiplayer-ai-ui-20261022.md` |

The final independent search review binds `MultiplayerSearch.js` SHA256 `56f70bc6996c67ff341114b1a204e0e8fa4ea719af0d536d824de0a825558cda`. Deadline isolation and dataset replay bind live `GameEngine.js` SHA256 `b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0`. Earlier r1–r3 receipts remain historical evidence for their respective hashes.

## Search correctness and interruption

The initial review found that voluntary PASS was missing from the advertised full-action search. The current runtime includes placements and PASS at every node. A canonical fixture verifies PASS is optimal even when placements remain legal. The frozen dataset retains its declared placement-only teacher contract; its labels were not silently regenerated after this fix.

Independent exhaustive comparisons use the canonical engine, including attacks, injected Superko history, resignations, custom homes, non-native shapes and opponent permutations. They check selected actions and exact/upper score bounds, including root prior bias. Medium AI retains its old scores, leaves, priors and ordering on the checked 5/7/9 positions.

Terminal evaluation obtains exact canonical territory before inserting a terminal-cache entry. The coordinate-index wrapper belongs to a newly constructed isolated engine. It preserves all native scorer method identities and is removed in `finally`, both for timeout and unrelated exceptions. Timeout before a complete depth-one pass returns explicitly marked heuristic incumbents at depth zero. Timeout during a deeper iteration returns the previous completed iteration. Tests verify the caller's full saved state and index remain unchanged, and a subsequent complete evaluation agrees with its baseline.

The scorer contains bounded integer-only regions between coordinate lookups; polling is not a hard real-time interrupt. Actual large terminal-threat latency is separately tested by `terminal-deadline.json` and the browser suite. These finite fixtures do not prove a bound on every board/device.

## Dataset replay and migration

Dataset identity: `9d614cd10d47e96ac4d99277cd288db1fc52b7fb4097cb91ff679f68ffb0b5ad`.

Manifest SHA256: `0df70ae3d09bb9378116600ce82a162719040370ac7b82214d8bca31cd72992b`.

V2 replay receipt SHA256: `05e80f6a59db9257d292dea28c5f96ec8c3c4db7dc1250056194e1d395ca1b72`.

Every recorded action was accepted by both frozen and live engines. Each transition compares settings, complete grid/edges, Superko history, current player, termination, consecutive skips, resignations and revisions. For the 17 genuine terminal episodes it also compares complete territory objects (area, display area, polygon), winner and recorded terminal shares. The 93 truncated episodes have null outcomes; their final territories are intentionally outside this gate because they are not training outcome labels. Frozen/live scorer bytes differ, so this evidence is not a global scorer-equivalence proof.

All 62 previously completed episodes (1,787 actions) and the 10 committed actions from the interrupted next episode were reused byte for byte. The independent audit persists one sealed receipt per completed episode, validates source/manifest identity, supports STOP/PAUSE and runs under bounded independent supervision. The recovery test completed before the full v2 audit; the full audit also recovered after the first committed episode without replaying it.

All 3,323 targets are one-hot: 77 teacher searches completed depth one and 3,246 completed depth two. Behavior comprises 466 uniform exploration, 1,445 legacy lightweight and 1,412 minimax actions. Upper bounds are not treated as exact softmax targets in the actual best-one-hot data configuration.

The split unit is a whole trajectory. There are **177 identical complete sample states shared across training and validation trajectories**, mostly shared starts/paths. Policy validation must not be described as performance on entirely unseen positions, and validation loss is not win rate.

## Training and evaluation pipeline review

The read-only training review covered `train-multiplayer-models.py` at SHA256 `d3ad0fc5f5117755f7244105f823882c4321c70d057e5fffa043b252f4b560ba`, its verifier/recovery scripts, the base data pipeline and the initial 300-update GNN configuration. It does not automatically cover later teacher overlays or different training programs.

Checkpoint state includes GNN parameters, linear-policy parameters, both Adam optimizers, the dedicated Python RNG, CPU and all CUDA RNG states, counters and validation baseline. No omitted active RNG was identified; NumPy randomness is not used. Source/config/data hashes are checked across recovery. Policy training freezes inherited value/pass heads, but changing the shared backbone can still change those predictions; the training receipt states this limitation.

The loader alone requires a COMPLETE manifest and source/data hashes, not the independent replay PASS. Root explicitly imposed the v2 report/hash as an additional orchestration gate before launch. Numerical checks recompute held-out losses and JavaScript/Python parity; these do not independently establish game strength.

Two evaluation issues identified during review were corrected before the runtime pilot was frozen: missing/malformed AI output can no longer become an implicit PASS, and nested temporary writes are recursively isolated. The older completed data-v2 generator only quarantines top-level temporary files. No such nested leftovers were observed in this run, and they cannot be mistaken for committed JSON, but future generator revisions should close that recovery coverage gap before a new long run.

## Reproduction

```text
node web/web前端/tests/verify-multiplayer-independent-audit.mjs <new-r4-report-path>
node web/web前端/tests/verify-multiplayer-deadline-isolation.mjs <new-isolation-report-path>
node web/tools/multiplayer-live-audit-launch.mjs local_artifacts/multiplayer-20261022/data-v2 <new-v2-report-path> <new-audit-run-root>
```

Use new evidence paths for re-verification. Existing evidence is append-only. Raw trajectories, per-episode audit receipts and supervisor execution logs remain local artifacts; only compact reports belong in version control.
