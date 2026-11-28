# Hard heuristic + anytime candidate prepared

Status: `STATIC_PREPARED_NOT_RUN`. The isolated source and correctness verifier exist and passed syntax checks. No engine, model inference, search, arena, recovery or browser test was executed during preparation. Production files are unchanged.

## Prepared files

All source files below are under `web/tools/experiments/`:

| File | Role | SHA-256 |
| --- | --- | --- |
| MultiplayerHardHeuristicOracle.generated.mjs | Current Rollout oracle; only import paths rebased | 0ee626bea6ec4cbc9177c43608ab623c5610f2a2ae35ab4234e4208fedb84764 |
| MultiplayerHardHeuristicRollout.generated.mjs | New nonterminal heuristic leaf; canonical natural terminals | 9c4b625fc8ea13ffb3f287af451a8006e1cae5f84f14e4fa3fd1ae881515f901 |
| MultiplayerHardHeuristicValue.generated.mjs | Verbatim frozen pure teacher-v2 helper | 53f1f6f6d515538d73e31393e814b7b2e02c0fde8093d30142c1aaa1222247fb |
| MultiplayerHardHeuristicRuntime.generated.mjs | Explicit baseline/candidate factories, native 3–6 players | a34e96206ea77281a0c763096b7133b0353026568d25e1e784fb7ebd2ec85363 |
| verify-hard-heuristic-anytime-v1.mjs | Unexecuted correctness suite in a bounded child Worker | 0a1f0d406822133b08d580b324d81f717f26445d3ee8e31c313f1ac971b10d93 |
| prepare-hard-heuristic-anytime-v1.mjs | Static source generator and drift refusal | 5102778691de1c56f9a7f97766f1799d0daa2b21925561a4eb4f59cbdaa5fb10 |
| hard-heuristic-anytime-v1.manifest.json | Frozen preparation/source identity record | e509c359ce3ca93a93cbbcfc332b440eb4d27c18c7f867fa38ca0081557d2009 |

The generator verifies the original core source hashes, keeps the canonical scorer body byte-identical, and requires everything from fallback/root preparation through traversal/publication to remain byte-identical between oracle and candidate. The pure helper is frozen with its original source hash. The manifest also binds dependencies, real policy assets, adapter, generator and verifier.

## Algorithm and unchanged budget

The candidate factory uses the same Medium policy specification, response policy and actual fallback as current Hard, with 650 ms and horizons `[12,24]`, all legal root placements plus PASS, no candidate cap, unchanged root sort and 0.02 improvement threshold. Only nonterminal leaf evaluation and enabling the existing completed-comparison publication mode change. The existing anytime mode evaluates the entry incumbent first, then follows the original root order; this schedule is disclosed rather than called equivalent pruning.

The adapter rejects 2-player, territory-v1 and nonnative board configurations. Baseline and candidate have distinct experiment model identities. No production difficulty route or availability flag is modified.

## Ready but not executed

After teacher-v2 qualification/prerequisite review and an explicit CPU window, the prepared bounded correctness command is:

```text
node web/tools/experiments/verify-hard-heuristic-anytime-v1.mjs docs/verification/multiplayer-20261022/hard-heuristic-anytime-v1-correctness.json
```

It is designed for 15 checks: 3–6 player full legal root coverage and direct pure-helper score parity; same-evaluator full-sweep/anytime parity; node-budget interruption publishing only complete comparisons; natural terminal/native-oracle parity including tied winners and resignation; terminal timeout/exception cleanup and source preservation; and real-resource factory option/identity checks. Small leaf fixtures deliberately use horizon 0 and fixed work to isolate correctness; the actual candidate factory is separately checked to retain 650 ms / `[12,24]`. This is not a timing or strength test.

The outer process terminates the test Worker after 45 seconds and preserves a fresh immutable PASS/FAIL receipt. The source hash check runs before/after. Preparation does not claim that this unexecuted suite will pass; corrections must preserve this manifest and use a new revision if needed.

The larger paired arena/recovery plan remains in `hard-heuristic-anytime-v1-design.md`. No arena runner or automatic product promotion has been launched.
