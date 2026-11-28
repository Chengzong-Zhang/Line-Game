# Four-tier runtime development screen

This protocol was configured before the 32-game run. Its evidence tier is
**PILOT-ONLY**. The frozen run manifest records the exact source, configuration
and model asset hashes. Passing this screen can support an application
candidate decision; it does not establish a statistically reliable four-tier
ordering, a mature champion, or universal sub-second response.

There are four matchups: easy against medium, hard against medium, ultimate
against medium, and ultimate against hard. Each matchup contains eight games:
3/4/5/6 players, one challenger in the first or last seat, all other seats
using the opponent. Every game uses size 5 and canonical `territory-v2` rules.
The production runtime budgets and model choices are unchanged. A game ends
at its natural terminal or after 200 actions. Truncation is explicitly recorded
and never assigned a winner or included in strength denominators.

Every action must be an explicit legal placement or explicit PASS. The worker
checks the loaded runtime model ID, records the acting tier and model ID, and
checks that inference preserves the caller's complete rule state. The auditor
independently replays every action, verifies canonical final areas and winning
shares, and checks the acting seat's expected model identity.

The score is one point divided equally among canonical tied winners. Reports
include each game's outcome, matchup summaries, player-count and first/last
seat breakdowns, sole/shared wins, losses, terminal rates, and per-tier timing.
Each game's reference chance share is `1 / playerCount`; the equal eight-game
schedule therefore has a mean reference share of 0.2375, or 1.9 total points.

The application development gate requires all of the following:

- All 32 scheduled games finish naturally, with every action legal and every
  runtime identity matching its selected tier.
- Ultimate's mean share against medium exceeds 0.2375 and is at least hard's
  mean share against medium under the same schedule.
- Ultimate's mean share against hard is at least 0.2375.

Audit correctness and gate outcome are separate statuses. A valid replay may
have a failed development gate. Failure does not authorize automatic opening
of the candidate or retroactive alteration of this protocol.

Actions are committed incrementally through sealed atomic writes. Recovery
reuses committed steps and games; source/configuration drift and corrupted
evidence stop the run. The detached supervisor has a 30-minute total wall cap,
10-minute worker segments, bounded restart and no-progress limits, duplicate
exclusion, and `PAUSE` / `STOP` controls. The updated identity-recording worker
passed the seven recovery checks in `runtime-pilot-recovery.json`; recovered
fixture games also passed the new auditor.

```powershell
node web/tools/multiplayer-data-evaluate-verify.mjs
node web/tools/multiplayer-data-evaluate-launch.mjs
node web/tools/multiplayer-data-evaluate-audit.mjs
```

The run root is `local_artifacts/multiplayer-20261022/runtime-pilot`. Raw games,
steps, snapshots, checkpoints and logs remain local. The compact audited report
is `docs/verification/multiplayer-20261022/runtime-pilot.json`.
