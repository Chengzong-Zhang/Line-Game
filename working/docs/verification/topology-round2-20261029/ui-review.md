# Topology round 2: UI integration review

Date: 2026-10-29. Scope: source checkout and Node/mock-Vue verification; no browser or device acceptance.

## Implemented

- Board shape group presents triangle, hexagon and topology, using `custom` internally. Selecting topology creates a valid cylinder if a matching selection is unavailable; the settings panel is shown only for topology.
- Grid size 5–15 is passed to presets, random generation and the drawing lattice. On size change, drawn drafts are retained separately by size, the selected surface preset is rebuilt with its default starts (or a random map is regenerated), and its identity is recomputed. Even-size tetrahedron uses the next smaller odd lattice point count because its folded net requires an even number of segments; the guide states this.
- Starting setup selects canonical vertices and colors every atlas copy. It supports default, one-shot random and manual 1–6 roots per player; duplicate ownership is rejected and the compiled definition carries all roots. The local AI selector uses the existing topology-generic strategy and reports its strength is unassessed.
- Multi-contour editing events are wired to the draft editor; the interface explains when the last valid board remains selected while a new contour is incomplete. Topology onboarding has an actual setup entry and step controls, and selecting relevant steps loads the indicated preset.
- The ordinary terminal result card renders the final snapshot with Renderer and explains the difference between illustration and discrete score. The topology result keeps its surface preview. Both remain presentations of the engine snapshot.
- Bilingual guide covers contours versus genus, poles, sizes, starting points, atlas copies and scoring boundaries.

## Checks

- `node web/web前端/tests/verify-topology-round2-app.mjs` — PASS: actual application setup handlers, resizing and hash change, multi-root update and default restoration, returning from a different shape at a changed size.
- `node web/web前端/tests/verify-topology-round2-ui.mjs` — PASS: size samples, multi-root ownership, seam copies, seat isolation, and setup/settlement wiring.
- `node web/web前端/tests/verify-topology-online-app-entry-v1.mjs` — PASS.
- `node web/web前端/tests/verify-topology-guide-v1.mjs` — PASS.
- `node web/web前端/tests/verify-topology-tutorial-v1.mjs` — PASS.
- `node web/web前端/tests/verify-local-player-setup.mjs` — PASS.
- `node web/web前端/tests/verify-topology-app-lifecycle-v1.mjs` — PASS.
- `node web/web前端/tests/verify-topology-app-persistence-v1.mjs` — emitted PASS; mock process retained an open handle afterward and was stopped.
- `node web/web前端/tests/verify-topology-online-v1.mjs`, `verify-topology-graphic-editor-v1.mjs`, `verify-guide-content.mjs`, and `verify-tutorial.mjs` — PASS.
- `node --check web/web前端/OnlineApp.js` and targeted `git diff --check` — PASS.
- Random-generation samples for sizes 5, 9 and 15 with 2 and 6 players succeeded with a fixed seed per case; this is not exhaustive random generation evidence.

No browser, touch/device, rendered Canvas, or real two-client network acceptance was run in this task. Tests do not establish a topology AI strength ranking. The source checkout remains dirty with pre-existing and parallel work; no commit, deployment, upload or push was performed.

## Cross-review follow-up

- `node web/web前端/tests/verify-topology-round2-app.mjs` — PASS for actual editor pointer events closing two contours, deleting the inner contour, then adding a seam; contour changes are rejected while a seam exists and become available after seam undo. The UI now rebuilds boundary occurrence IDs after deletion; the editor implementation also added this invariant.
- `node web/web前端/tests/verify-topology-round2-ui.mjs` — PASS for sizes 5–15 across all five presets and one deterministic random six-seat sample per size, tetrahedron canonical copies and seam geometry, equal-scale triangular projection, and restoring original preset starts from a persisted custom layout.
- The existing mock-Vue persistence regression now also verifies changing shape and size leaves the actual active engine and its encoded state intact. The test emitted PASS but retained an open handle and was stopped afterward.
- The starting-point map now uses the triangular lattice projection, draws actual edges and boundaries, and marks paired seams with colored dashed arrows. This has not been visually checked in a browser.

## Browser-feedback follow-up

A Chrome report showed that a draft change incorrectly blocked the active match and replaced a selected tetrahedron with a cylinder. The setup now separates an unstarted match from a changed next-match draft, keeps active controls tied to the existing settings, and preserves the selected preset when rebuilding its size. New preset starts are explicitly reset to defaults; random maps regenerate. Hand-drawn drafts remain cached by size.

`node web/web前端/tests/verify-topology-app-persistence-v1.mjs` — PASS, including localMatchStarted, skip availability, action label and unchanged active engine state while editing a tetrahedron draft. `verify-topology-round2-app.mjs` — PASS for multi-root tetrahedron resized to 15 while retaining the tetrahedron and resetting starts; `verify-local-ai-session.mjs` — PASS with active AI identities preserved until Start. Chrome revalidation remains with the main task.

The existing AI ladder was inspected read-only in the Mini Game worktree (`wechat/minigame/src/ladder.js`, `web/web后端/wechat_ladder.py`), where it is distinct from the current Web topology practice. Web now presents an AI-ladder scope entry beside the topology AI selector, links to the topology guide, and explicitly states that topology practice does not enter the existing triangle/hexagon ladder. This work does not connect or change the remote leaderboard. A future adapter must add server-authoritative topology challenge execution and validated results, bind board hash, rules, seat count and full roots to eligibility, define independent compatible rating pools, calibrate strength, and add cross-client/server tests before ranking or production rollout.

## Terminal and persistence follow-up

The initially reported unresponsive shape/size controls were not reproducible on a later Chrome click. A separate Vue-reactive Node probe also preserved the newly selected shape and size after a terminal state; no speculative control change was made. The Chrome warning came from an old `LocalGameSession.js?v=20261027-board-topology3` URL, while the current source depends on the new multi-root codec. The main task owns correcting the full asset-version dependency chain and repeating browser acceptance.

`node web/web前端/tests/verify-topology-app-persistence-v1.mjs` — PASS with a real tetrahedron game containing two roots per player: start, a legal move, two terminal passes, persist through the application state handler, load and restore, and compare full roots, board state, terminal flag and hash. A rejected candidate setup is also injected to verify that active roles, engine and saved topology session survive failure. `startLocalMatch` now commits its new active metadata and clears the old session only after the candidate controller configuration succeeds; failed construction resumes scheduling for the prior match. The controller itself must also construct candidates atomically, which is handled by the main task.

Related `verify-local-ai-session.mjs`, `verify-starting-point-session.mjs`, `verify-topology-app-lifecycle-v1.mjs`, `verify-topology-round2-app.mjs`, `node --check web/web前端/OnlineApp.js` and targeted `git diff --check` — PASS. Mock-Vue and Node checks do not replace the pending fresh-cache browser acceptance.
