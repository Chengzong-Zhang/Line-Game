# Independent SAC refinement and assembly review — 2026-10-22

The SAC target overlay, verified-parent warm start, recovery dependency identity and final stage assembly passed the checks described below. The final simple policy is unchanged from the first 300-update stage. The final GNN contains the selected first-stage 300 updates followed by the selected 100-update refinement. These findings establish data/model provenance and numerical validity; playing strength, availability, browser behavior and deployment are separate decisions.

This is an append-only supplement to [the original independent review](independent-review.md). The original review covered the minimax/lightweight dataset and first training stage, not this later SAC overlay. The frozen source, datasets, first-stage outputs and earlier receipts were not rewritten.

## Evidence

| Check | Result | Receipt and SHA256 |
| --- | --- | --- |
| Independent overlay replay on current Web engine | PASS: all 592 SAC distributions and target mixtures; 88 multiplayer episode files unchanged | `sac-overlay-independent.json` — `2f688d78f6d02f62a51d25c816ee42da891ff8b2615abcdb91075b88e301f85d` |
| Refiner interruption/recovery | PASS: 8 CUDA recovery cases, including actual worker/supervisor death and exact full-state recovery | Local `refinement-recovery-v1/refinement-recovery-report.json` — `9ee102ca521a4be7c496f9b8ab1e18a01db86f2d4c671bca848d2741b23b9442` |
| Selected refinement numerical checks | PASS: 88 Web/Python probes; 25 updated tensors; frozen head tensors unchanged | Local `training-sac-v2/numerical-verification.json` — `f378ff8293373b8627869aa59d6196f9910852df8a67aae75255078d9ef7fd94` |
| Independent final assembly and runtime receipt identity | PASS: model identity, 111 bound dataset files, training/recovery dependencies and verification evidence | `assembly-independent-r2.json` — `5ad62c687f5c2406b496960018f7036afb7dc1ea1ff26af53937de7ef5beba61` |

`assembly-independent.json` is the earlier assembly-only receipt. The r2 receipt additionally binds `numerical-runtime-sources.json`, its unchanged source hashes, the numerical report and the separate JavaScript parity report. Neither receipt reruns training or numerical inference; it independently verifies the completed outputs and their bound dependencies using standard-library code that does not import the trainer or assembly implementation.

## Teacher overlay

The chosen two-player teacher is `sac-all-sizes-e2000`, asset SHA256 `63a1b80b456427a2545a31ff9af209fdde1f9cf8d41ae6984f36c09c116932bd`. Its selection comes from the bounded two-player comparison; this review does not claim that it is a globally strongest model.

The overlay changes only the policy targets of 592 two-player observations. Each new target is 0.65 times the original minimax target plus 0.35 times the SAC distribution conditioned on legal placements. The original simple-policy target remains unchanged. All 88 multiplayer episodes are byte-identical to the original dataset; the 22 two-player episodes retain their original states, legal masks, actions, simple targets and trajectory split assignments. The GNN receives the SAC information through supervised labels; incompatible SAC MLP tensors are not copied into it.

The original overlay protocol recorded an older `GameEngine.js` hash. Its initial 44-probe parity report alone therefore did not establish that the full overlay matched the current runtime. The independent supplementary checker recomputed every one of the 592 SAC distributions on current engine SHA256 `b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0`. Maximum probability error was `2.3548153937902327e-7`; maximum mixture error was `4.440892098500626e-16`. The historical protocol was preserved and the supplementary PASS/hash was required by the refinement launch gate.

The placement-only teacher contract remains explicit: these distributions exclude voluntary PASS. The runtime search includes PASS independently. This supplement does not retroactively change the frozen data's action contract.

## Warm start and recovery

The refinement is a distinct experiment initialized from the verified first-stage GNN weights. It intentionally creates new optimizer and RNG state. It is not described as resuming the original 300-update optimizer state. Once started, recovery uses transactional checkpoints containing both models, both optimizers, Python/CPU/CUDA RNG state and progress counters.

The tested recovery fixture and actual `training-sac-v2` run bind the same seven parent/source dependencies. The independent assembly audit rehashed them and compared the complete dependency maps, not only the adapter filename. The eight recovery cases include real interruption, incomplete-write isolation, no repeated committed updates, PAUSE/STOP/budget handling, duplicate-worker exclusion, corruption/config rejection, supervisor worker recovery and supervisor-death cleanup. The fixture is synthetic and establishes recovery behavior, not model strength.

The real refinement completed 100 updates, with candidates at 25, 50, 75 and 100. The selected candidate is step 100. Its validation policy cross entropy is `1.949391985011388` versus the same overlay task's baseline `1.990002685390323`. Original first-stage loss `1.924388379361256` uses different two-player targets and must not be directly compared to the overlay loss as a gain or regression. The three-player component slightly increases from approximately `1.604945` to `1.609110`; aggregate loss improvement does not imply that each player count improved.

## Final artifact identity

Final local manifest SHA256: `82b2ad48fb8e0f0074225558e87cbf5d97041a83679bebe103dc9d7f9092e7c5`.

Final GNN asset SHA256: `5bddac4bc411a01d263bb7deda410946c99bf24faa635578ec0db6bbcfc49508` (252,684 bytes).

The final `multiplayer-easy-v1` object exactly equals the first-stage simple object, including all 16 weights and its 300-update provenance. The refiner's incidental linear-policy output is excluded. The final `multiplayer-ultimate-v1` object exactly equals the verified refinement object, and its F32 file is byte-identical. The assembly records executed updates and selected updates separately; here both refinement values happen to be 100. The first-stage manifest, F32 and numerical report still match their original recorded hashes.

The runtime-bound numerical receipt records unchanged `GameEngine`, `AIEngine`, `AIStateProtocol`, `MultiplayerModel`, `MultiplayerSearch` and verification-script hashes before/after the verifier. Its standalone parity JSON exactly equals the parity result embedded in the sealed numerical report. The maximum refined Web/Python policy probability discrepancy was `2.4490698979917624e-7` across 88 probes covering 3–6 players and sizes 5–15.

## Remaining evidence boundaries

The underlying trajectory split still contains 177 identical serialized states across train/validation. The inherited value and PASS head tensors were frozen, but shared-backbone updates may change their predictions; multiplayer value calibration is not established. The encoder pools opponent identity. Numerical parity and policy loss do not establish a four-level strength ordering. Finite latency probes do not establish a one-second guarantee for all positions/devices. Promotion, browser acceptance and release results must cite their own evidence.

## Reproduction

```text
node web/web前端/tests/verify-multiplayer-sac-overlay-independent.mjs local_artifacts/multiplayer-20261022/data-v2 local_artifacts/multiplayer-20261022/data-sac-overlay-v1 <new-overlay-report-path>
python -B web/tools/verify-multiplayer-assembly-independent.py --root local_artifacts/multiplayer-20261022 --report <new-assembly-report-path>
```

Use new output paths. Raw data, checkpoints, numerical probes and execution logs remain local; the compact independent receipts and this review are suitable for version control.
