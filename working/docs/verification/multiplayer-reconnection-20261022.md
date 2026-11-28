# Multiplayer cut/reconnection regression — 2026-10-22

Status: **PASS-CURRENT** for the local Node rule-engine checks below. Browser/device
acceptance and production deployment were not run as part of this change.

## Failure and correction

After an attack, `GameEngine._addNode` previously crawled connections only for the
acting player. `_handleBlockingAttack` restored other players' edges only from
the current move's edge snapshot. An edge cut on an earlier turn was absent from
that snapshot, even after its blocking enemy node was captured by a third player.

Every successful attack now crawls all players' surviving nodes before the next
move. The acting player retains the existing first priority; the other players
follow the existing active-player order. The scan restores both physical line
cells and logical edges, still respecting enemy nodes/lines. Captured nodes are
not resurrected. No extra crawl is added to ordinary non-attacking moves.

The change is ten added lines in `web/web前端/GameEngine.js`, on top of the existing
working-tree changes. Existing performance work and other uncommitted files were
preserved. Frozen research/release evidence was not revised.

## Legal reproducer

Four players, hexagon side length 5, `territory-v2`, custom starting nodes:
A/BLACK `(2,4)`, B/WHITE `(4,0)`, C/PURPLE `(8,2)`, D/GREEN `(6,6)`.

| Turn | Action | Expected effect |
| --- | --- | --- |
| 1 | A places `(6,4)` | Creates a1 from A's root to node a |
| 2–4 | B, C, D skip | A gets a second turn |
| 5 | A places `(2,8)` | Completes a triangle; a2 connects `(2,8)` to a |
| 6 | B places `(4,4)` | Cuts a1; a remains connected through a2 |
| 7 | C places `(4,2)` | Cuts b1, captures B's `(4,4)`, and immediately restores a1 |
| 8 | D places `(4,6)` | Cuts a2; a survives through restored a1 |

Before the correction, the regression failed at turn 7: `(4,4)` was EMPTY (`0`)
instead of BLACK_LINE (`2`). A direct execution of all eight actions also showed
node a being incorrectly removed at turn 8. After the correction both assertions
pass, including the restored logical edge and replay effects.

## Verification

Environment: Windows, Node v22.22.3. Commands were run from the repository root;
all final commands below exited with code 0.

```powershell
node --unhandled-rejections=strict "web/web前端/tests/verify-multiplayer-reconnection.mjs"
node --unhandled-rejections=strict "web/web前端/tests/verify-hexagon-engine.mjs"
node --unhandled-rejections=strict "web/web前端/tests/verify-territory-v2.mjs"
node --unhandled-rejections=strict "web/web前端/tests/verify-starting-points.mjs"
node --unhandled-rejections=strict "web/web前端/tests/verify-replay-codec.mjs"
node --unhandled-rejections=strict "web/web前端/tests/verify-ai-control-flow.mjs"
node --unhandled-rejections=strict "web/web前端/tests/verify-local-game-session.mjs"
git diff --check
```

The new test covers 87 legal reconnection scenarios: 3–6 players, all seat
assignments, triangle/hexagon boards, both territory versions, D6 rotations and
reflections, and subsequent cuts that unlock another edge. Additional assertions
cover persistent blockers, genuine captures, physical/logical consistency,
legality-probe rollback, Superko rejection, and exported/revalidated replay effects.

A separate bounded comparison against the saved pre-fix working copy also passed:
16 two-player games, 358 compared states, 130 attacks; identical legal moves and
full rule state across both board shapes and both territory versions. This is
finite regression evidence, not a proof of equivalence for every two-player game.

SHA-256 identities (whole working-copy files, including pre-existing changes):

- Pre-fix `GameEngine.js`: `75ed9fafa771fb648049e7afb74ec20b4dcb8e1169834dd4282b78dcb8789521`
- Corrected `GameEngine.js`: `cd2409dd18d29c81cc6cb092d9b1b65d5cdb1561eddef4e3018abfe79ed4d6bb`
- `verify-multiplayer-reconnection.mjs`: `be111ff84f72f37737dd04e6dc10a63b3f1871a3ed81598e848599f891d424ae`

Pre-fix source is retained only in the ignored local test scratch directory.
Existing matches/replays that relied on the old faulty outcome were not migrated.
