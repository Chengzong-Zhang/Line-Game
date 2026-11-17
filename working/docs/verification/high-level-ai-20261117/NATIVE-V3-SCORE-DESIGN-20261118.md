# Native v3 score candidate, 2026-11-18

Status: static candidate only. No test, calibration, product integration, strength or device result is claimed. Run only after the concurrent teacher-data pilot has stopped, serially with other CPU/GPU work.

## Contract and scope

For a valid native `GameEngine` state with two active non-resigned players, a triangle board of at most 66 points, territory-v3 and classic/root-v1, `_computeTerritory(player)` first constructs and sorts canonical v2 candidates, then computes `ownedPoints` as the player's nodes followed by lines and `enemyPoints` from the opponent's nodes and lines. Its v3 return object overwrites `area` with `_computeOwnedWallTerritory(ownedPoints, enemyPoints).area`. `_computeOwnedWallArea` returns that very property from that very method. Thus, provided the preceding canonical computation completes normally and does not alter those inputs, the direct native score has the same area; this is not an equivalence of polygon, displayArea, renderPoints, exceptions or execution cost. Canonical computation also changes transient scratch buffers. No general runtime equivalence is established until tested.

The helper mirrors those inputs, rejecting other domains rather than approximating, and explicitly calls the official prototype's owned-wall implementation. It shadows all four native flood-fill buffers and the epoch on an object inheriting the source engine. This matters because `_getCoveredPoints` mutates the epoch and typed arrays. It does not change history, actor, geometry, caches, roots or gameplay. Normal native engine instances loaded with and without a module URL query have distinct constructor identities, so the helper does not use `instanceof` as an identity test. The contract assumes a normal, internally consistent engine instance and native methods, not forged state, monkey patches or concurrent mutation; the domain guard is not an adversarial identity check. It does not reconstruct history or determine legal actions. It returns scores only, not a replacement territory object.

The in-memory diagnostic changes only the 55-to-66 eligibility gate and the terminal area query in a copy of `ExactEndgame.js`. It leaves native legal actions including PASS, application, full state snapshot/history, actual actor and alpha-beta search untouched. Its unpruned reference uses the same native rules engine and full official area, and compares all roots only when both searches complete. Unknown/incomplete returns no root values. In particular, no root is omitted to obtain a result. The search clone uses `_isReplayingBatch`, so action snapshots do not normally force the UI scoring path; this fact is specific to that clone and does not imply elimination of geometry in normal gameplay.

## Frozen inputs and provenance

- GameEngine.js SHA-256 `ef2cba5ab7abad06d895ef0b243249cb1ecfb41c670c27dd0baa914f1707aeb4`.
- ExactEndgame.js SHA-256 `aec4f7444bed85d3b0612adbf158416ed044df4b50aba27febf56acff5507463`.
- AIStateProtocol.js SHA-256 `d97e0a65adb28649e0bffd8765d18ea00605a24707f3b1c44cfd24178e3a8efe`.
- defensive-training-data-v1.mjs SHA-256 `97a7c8f5ed82002135e32ee152c48459d6a401be8ba707e8d8eb638431b33e4b`.
- NativeV3Score.js SHA-256 `384b673e0536be9496528fbb975689b859b0cbf622dff5420e96fafb3c2c4ad1`.
- verify-native-v3-score-20261118.mjs SHA-256 `86412e46ad37103ba81590ca946a3841e0cad16a8eb43ef4bd22d567fe8a0bfd`.
- calibrate-native-v3-score-20261118.mjs SHA-256 `8a467c593bbef2bca9b4438d4524c55d836676942872ae58b69e16fee84da201`.
- Prior pilot's four selected states SHA-256 `b9b3c7f678060d949db7b6c6409e88e843815bcbaf635210286bb4f1089f79af`; original game checkpoint SHA-256 `4515c01a39662ff84378fba1df526bd5d7ac51e2c4e66c792815a1275cce9e2e`. The selection is a pre-existing independently replayed artifact, not a fresh replay by this script. Its presence and exact hash are mandatory.

## Pending verification

From the worktree root, execute each command separately with an external 120-second wall-clock limit; terminate and report timeout if exceeded. The internal candidate budget is 100 ms / 5000 nodes per state and reference budget is 500 ms / 15000 nodes, but synchronous native calls can overrun these soft limits. The 120-second limit covers startup and all states; it is not a performance target.

```powershell
node web/web前端/tests/verify-native-v3-score-20261118.mjs
node web/tools/calibrate-native-v3-score-20261118.mjs
```

The regression checks official versus direct area on a legal small-board prefix and all legal moves/PASS from its final state, terminal winner, rejection of unsupported configurations and preservation of replay state plus native scratch buffers. It also recovers the four actual g11 states through the training loader's no-query module instance and compares both paths. It is bounded coverage, not an exhaustive proof. The diagnostic writes a fresh `working/tmp/high-level-ai-20261117/endgame-g11/native-score-*` result with source hashes and per-state statuses. Compare both completion status and root values against the independent search; an unknown reference is not agreement. Fixed budgets do not by themselves establish speedup or game strength, and these scripts do not test Worker routing, UI, or mobile devices.
