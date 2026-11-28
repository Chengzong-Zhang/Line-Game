# Bilingual implementation guides — local verification

Scope: the Chinese and English mathematical rules and Code articles, plus native Mini Game reader navigation. The work began on 2026-10-22; final checks completed on 2026-10-23. Status: **PASS — local documentation, reader and package checks only**.

## Delivered

- Both articles contain the same 23 bilingual implementation chapters, maintained in `web/web前端/GuideImplementation.js` and exported to four Markdown files. The embedded Web text and fetched Markdown agree exactly.
- Chapters cover full state, connections, cuts, legality, Superko, contour/cycle/tightening/flood scoring, cache symmetry, passes, greedy evaluation, Minimax, MCTS, CNN/GNN, PUCT, DQN/PPO/SAC/GAIL/GAN, multiplayer policies/search, Workers, replay and model identity.
- The Mini Game Math and Code readers use the same chapters, with paginated clickable contents and a return-to-contents control. Existing Math illustrations remain available. The Code reader's missing section label was also corrected in both languages.
- Current scoring counts covered lattice points, including the boundary. Geometric `displayArea` and approximate AI reach are explained separately. Later Web AI candidates are identified as such, including the disabled ultimate availability switch.

## Verification

| Check | Command / method | Result |
| --- | --- | --- |
| Four generated articles | `node web/tools/sync-implementation-guides.mjs --check` in each checkout | PASS |
| Web embedded text, parsed contents, links and safe formatting | `node --unhandled-rejections=strict web/web前端/tests/verify-guide-content.mjs` in the primary checkout | PASS |
| Native reader, pagination, all directory targets, labels, safe areas and fresh package build | `node --test --test-timeout=180000 wechat/minigame/tests/guide-cabin.test.mjs` in the Mini Game checkout | 7/7 PASS, 68.600 seconds |
| Preview build | `node wechat/minigame/tools/preview.mjs --build-only` | PASS |
| Scoped whitespace checks | `git diff --check -- web/web前端/GuideContent.js "web/web前端/guide/rule/math rule.md" web/web前端/guide/interesting/why-code.zh.md web/web前端/guide/interesting/why-code.en.md` in each checkout; primary guide test also checked | PASS |

The reader tests cover Chinese and English at 320×568, 390×844 and 430×932. They retain every paragraph through pagination, verify every contents target and return action, check that buttons do not overlap and stay within safe areas, and build into a temporary directory to verify original image hashes and package budgets.

## Actual browser interaction

The local Canvas preview was operated through its visible controls at `http://127.0.0.1:8797/`:

- Chinese, logical 390×844: Guide → Math → Contents → chapter 8 (flood fill and score) → Contents.
- Chinese Code: the article and navigation opened; inspection found a missing category label, which was corrected before the final test run.
- English, logical 320×568: Board language setting → Guide → Code → Contents → chapter 2 (automatic connections) → Contents. The corrected category label, text and footer controls were visibly present.

Screenshots are unaltered browser captures. Chinese Math contains 63 pages and English Code at the smallest tested viewport contains 169 pages; the directory avoids sequentially paging through the entire article.

- `math-zh-contents.png`
- `math-zh-territory.png`
- `code-en-contents-small.png`
- `code-en-connections-small.png`

## Change boundary

This task did not edit rule or AI engine source, run training, commit, push, upload developer code, deploy a server, or publish a release. Existing unrelated changes in both checkouts were preserved.

`receipt.json` records current source hashes, cross-checkout guide equality and the pre-edit engine hash comparison. Eleven of twelve engine/AI hashes stayed identical. The Mini Game `GameEngine.js` changed during concurrent workspace work; its final hash equals the primary checkout's unchanged baseline and current engine. This task performed no write to that file, so the receipt deliberately does not claim that every engine file remained unchanged throughout the session.

The browser preview and local package tests are not WeChat Developer Tools, Android/iPhone device acceptance, an official upload, or a production release. The full unrelated application/research suites were not rerun.
