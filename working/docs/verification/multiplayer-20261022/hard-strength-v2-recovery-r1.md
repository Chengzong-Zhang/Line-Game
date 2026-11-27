# Hard V2 recovery and launch preflight

The bounded recovery run passed on Node `v22.22.3`: 21 checks, four synthetic
five-action games, 20 actions, and two expected abnormal exits. Internal elapsed
time was 28.215 seconds; the outer wrapper reported 28.426 seconds, exit code 0,
and no timeout. The bounds were 180 seconds overall, 45 seconds per child, and
210 seconds in the outer wrapper. Clean/recovered steps, games and manifest
were byte-identical, with a separate native replay audit.

Receipt: `hard-strength-recovery-v2-r1.json`.
SHA-256: `edba513d91898272a3c343c263732539c0385076e91b2660b06f7d54ba438b4f`.
The nine implementation hashes and the frozen Hard manifest remained unchanged.
The main fixture and supervisor-restart fixture report COMPLETE; lost-ack reports
STOPPED. All three have no worker PID or active attempt. No real arena has been
prepared or launched by this recovery test.

## PASS and termination semantics

Unlike the teacher qualification continuation, this arena does not reject PASS
when legal placements exist. `requireExplicitMove` accepts an explicit
`{type: 'pass', point: null}`; the runner then uses native `skipTurn`. Both Hard
implementations include PASS as a root action (`allowPass=true`).

The other seats retain the original Medium: size5 three-player v4 searches
placement candidates, and four-to-six-player Medium uses the linear placement
policy. Thus voluntary PASS by one Hard player does not guarantee a terminal
game while Medium still finds placements. The 200-action cap can still produce
truncation. This is a risk to measure, not evidence that all sixteen games will
truncate. Both frozen development gates continue to require their original
natural-terminal coverage; truncated games retain null outcomes.

The shortest next test is the existing sixteen-game paired arena with its
unchanged 200-action cap and 1,800-second original budget. Do not invent terminal
scores, silently extend these games, or switch opponents to make its gate pass.
If it truncates, report the failed gate plus actual completion/latency/comparison
counts. A later comparison against a separately frozen minimax opponent that
can voluntarily PASS would be a distinct opponent protocol, not a replacement
for this Medium comparison or the original 32-game four-tier gate. A fixed-node
tactical test can establish decision parity or tactical correctness, not a win
rate.

## Real-arena cost estimate

The cap is 3,200 committed actions across 16 games. With ordinary turn rotation
and no automatic skips, the first/last-seat schedule gives about 760 Hard calls;
at the nominal 650 ms decision budget that is about 494 seconds (8.2 minutes),
plus Medium decisions, I/O, model loading and scoring. This is an arithmetic
planning estimate, not a measured completion time. Earlier native decision
diagnostics observed maximum 654.1014 ms for the old Hard on the six-position v4
pool and 806.3205 ms on the separate large-board pool.

Automatic skips can increase the Hard share of turns, and cooperative budgets
are not strict per-call limits. Therefore completion inside the fixed 30-minute
budget is not guaranteed. The detached guard and supervisor enforce the same
original deadline through interruption/resume; an incomplete run remains
incomplete. No new cost-probe framework is needed before the real comparison.

Prepared real commands, pending the coordinator's real-arena CPU window:

```powershell
node web/tools/experiments/hard-strength-v2.mjs prepare --root local_artifacts/multiplayer-20261023/hard-strength-v2 --config web/tools/configs/hard-strength-v2.json --recovery-verification docs/verification/multiplayer-20261022/hard-strength-recovery-v2-r1.json
node web/tools/experiments/hard-strength-launch-v2.mjs --root local_artifacts/multiplayer-20261023/hard-strength-v2
node web/tools/experiments/verify-hard-strength-v2.mjs local_artifacts/multiplayer-20261023/hard-strength-v2 docs/verification/multiplayer-20261022/hard-strength-v2-native-audit-r1.json
```

Create `PAUSE` or `STOP` in that run directory for explicit control. Resume only
with the same launcher and `--resume`; it never refreshes the original budget.
Recovery proves persistence and process control for the fixture, not Hard
playing strength, browser responsiveness, or production readiness.
