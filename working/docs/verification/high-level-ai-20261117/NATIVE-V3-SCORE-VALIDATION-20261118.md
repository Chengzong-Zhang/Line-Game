# Native v3 score: bounded validation, 2026-11-18

**Disposition: isolated candidate, not admitted to product.** The small-board regression and four selected g11 positions passed the area and stated state-preservation assertions. The derived exact solver completed none of the four searches; the unpruned reference completed none. There are no root values to compare and no demonstrated search completion, performance or strength gain. Worker routing, product integration and phone behavior were not tested.

## Run and results

The following ran serially after the data pilot ended, each with an external 120-second limit. The recorded UTC time of the calibration is 2026-11-17 21:08:54 (2026-11-18 05:08:54 China time).

| Command | Exit | Timed out | Process seconds |
| --- | ---: | --- | ---: |
| `node web/web前端/tests/verify-native-v3-score-20261118.mjs` | 0 | no | 0.451 |
| `node web/tools/calibrate-native-v3-score-20261118.mjs` | 0 | no | 2.750 |

The test's success output is `native v3 score regression passed`. The g11 samples came from the previously replayed checkpoint via the hash-bound selected-states artifact, and the test exercised the distinct no-query loader module instance. For each sample the calibration compared the helper's two direct areas with the official full territory update:

| Game, ply | Actor | BLACK area | WHITE area | Candidate nodes | Candidate | Reference nodes | Reference |
| --- | --- | ---: | ---: | ---: | --- | ---: | --- |
| opening-b-black-0-white-5, 16 | BLACK | 9 | 21 | 13 | incomplete: time | 151 | unknown |
| opening-b-black-1-white-5, 18 | BLACK | 3 | 26 | 23 | incomplete: time | 130 | unknown |
| opening-a-black-5-white-2, 7 | WHITE | 48 | 2 | 26 | incomplete: time | 217 | unknown |
| opening-a-black-5-white-4, 15 | WHITE | 48 | 5 | 32 | incomplete: time | 208 | unknown |

Candidate budget was 100 ms and 5,000 nodes; measured candidate times were 100.969–104.355 ms, since synchronous native calls may exceed the soft deadline. The reference used 500 ms, 15,000 nodes and a 256-ply stop; it uses an independent unpruned search algorithm but the same native rules engine. Both return empty root lists when incomplete. The earlier diagnostic widening only the eligibility gate also produced 4/4 incomplete and 4/4 unknown; its separate run and node counts are not a controlled timing benchmark. The current observations establish neither a higher completion rate nor a speedup.

## Assertion scope and limits

The regression checks a legal 5-grid prefix at each step, all legal moves and PASS at the selected prefix, the resulting terminal winner after passes, selected unsupported domains, and the four restored g11 states. Around each direct helper call it compares `_captureReplayState()` plus `_bfsEpoch` and all four flood-fill buffers. The replay snapshot covers grid, edges, history hashes, roots/actions remaining, actor, terminal/pass/resignation status, turn/revision fields and cached territories. It is not a deep comparison of every engine property or a proof against arbitrary monkey-patched, invalid or concurrently mutated objects. The calibration separately checks the replay snapshot around each helper and derived solver call; it does not separately compare scratch arrays there. Root equality is asserted only if both searches finish, which did not happen here.

Full territory update also produces display geometry and mutates scratch/cache state. Equal `area` on these samples does not assert equality of display output, error behavior, or performance. Source-based reasoning and pending larger coverage are described in [the candidate design](NATIVE-V3-SCORE-DESIGN-20261118.md).

## Evidence and hashes

Compact machine-readable record: [NATIVE-V3-SCORE-VALIDATION-20261118.json](NATIVE-V3-SCORE-VALIDATION-20261118.json). Raw receipts/stdout/stderr are local under `working/tmp/high-level-ai-20261117/native-score-checks-72be0bb8261041e7a3da4547056b6039/`; full calibration result is `working/tmp/high-level-ai-20261117/endgame-g11/native-score-L9TOg7/result.json`. Prior gate-only results are `working/tmp/high-level-ai-20261117/endgame-g11/eligibility-U4pmlv/result.json`. Raw game and execution artifacts remain local.

Current source hashes match the calibration record; the regression source hash was separately checked. Evidence file SHA-256: calibration result `377d11bd0d568a4a95705cd3557f8978e5fc25e1741b5c639960036522b9339d`, regression receipt `b59a098a7716d77f060541d1e25e614e175bbd5c74b93afad723356c633843c8`, calibration receipt `fc543fcbc7f710abe5d45549abac9ac0f304fc0c8de3ae1b61d7de579b82be07`. Receipt hashes bind their contents; the 120-second external limit and serial scheduling are execution context reported by the runner, not fields independently encoded in the receipt.
