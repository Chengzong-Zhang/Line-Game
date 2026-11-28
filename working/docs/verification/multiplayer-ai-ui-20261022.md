# Multiplayer difficulty UI and session verification — 2026-10-22

Status: `PASS-CURRENT` for the scripted checks below. This receipt does not establish playing strength, training completion, browser interaction, device performance or deployment.

## Behavior

- Native 3-player triangular and 4–6-player hexagonal setups expose Human, Easy, Medium, Hard and Ultimate. Each AI choice maps to its own `strategy: multiplayer` and `multiplayer-{difficulty}-v1` identity. Historical `three-player` and `hex-player` profiles remain readable and visible when loaded.
- Non-native shapes expose Easy and Hard. Changing a trained-only Medium/Ultimate seat to a non-native shape selects Hard. Existing two-player choices remain unchanged.
- Ultimate availability is controlled by `MULTIPLAYER_ULTIMATE_AVAILABLE` in `LocalAIModes.js`; the initial integration leaves it disabled pending the parent task's training, runtime and playing-strength decision. This report does not claim model promotion.
- Multiplayer requests start without the former 400 ms all-AI delay. A 2-second watchdog stops an unresponsive Worker and preserves the game for an explicit retry. It is an error boundary, not evidence that responses take under one second.
- Worker results must match the selected strategy and model identity as well as the existing request, engine, revision, rules and current-player guards. Missing moves fail closed; a pass must be explicit. No random move replaces an unavailable model.
- Save/restore preserves independent difficulties. Optional public replay `extensions.actors` records each profile, validates strategy/model fields and is covered by the document hash. Existing replay documents without actor extensions remain unchanged.
- The reviewed contribution inbox does not yet support the new multiplayer actors. Such matches are blocked before enqueue, the local contribution control explains the limitation, and replay export remains available. The backend contribution contract is unchanged.

## Commands run successfully

Run from the repository root with Node:

```powershell
node web/web前端/tests/verify-multiplayer-ui-session.mjs
node web/web前端/tests/verify-local-player-setup.mjs
node web/web前端/tests/verify-hex-player-setup.mjs
node web/web前端/tests/verify-local-ai-session.mjs
node web/web前端/tests/verify-hex-ai-session.mjs
node web/web前端/tests/verify-local-game-session.mjs
node web/web前端/tests/verify-hex-replay-session.mjs
node web/web前端/tests/verify-replay-codec.mjs
node web/web前端/tests/verify-local-undo.mjs
node web/web前端/tests/verify-hint-worker.mjs
node web/web前端/tests/verify-training-contribution.mjs
node web/web前端/tests/verify-board-shapes.mjs
```

All commands exited 0. The new orchestration test covered 16 player-count/difficulty save/restore configurations, four mixed-difficulty replay round trips, all active AI seats, no artificial delay, foreign strategy/model rejection, empty-result rejection, timeout/retry, non-native shape choices, Chinese/English labels, and contribution isolation. The controlled Worker replies exercise the real controller and rule engine; they do not exercise the new model's decisions.

The board-shape regression separately covered 110 board openings, 80 custom/random save restores, 20 cut cases, 10 Worker shape/player-count combinations and six scoring symmetries. Existing local undo, old AI sessions, hash-validated replays and the legacy contribution workflow remained passing.

Native browser, actual new-model Worker latency and model promotion are separate parent-task gates. No server deployment was performed by this UI subtask.
