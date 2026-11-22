# Native policy/value search: one-position CPU sample

2026-11-22. This is one isolated development-position sample, not a strength evaluation or a throughput comparison. No training data or production policy was created.

## Provenance and completion

- Model SHA-256: `8a20937fc2ef0a916e6d17e57af55eb5040aa8e4a5d2155baea8a0cc3c992567`.
- State SHA-256: `f3ce37556cdab2520e0dc2ae050037bfb930a9a908141fadf0130e9ad27b6549`; BLACK before zero-based post-opening action 12 of completed dev game `opening-g1-dev-6-black-0-white-1`.
- Plan SHA-256: `dec4878fd5196e70423b083130ea299bd5537c7b97b0fd3217d5cdbf1ce4ddff`.
- Raw CPU profile SHA-256: `843fd4b91c3e14a9fe2f68979ffaaaf1f655f3f047c27a370985223723aa9926`; raw profile and complete execution artifacts remain local at `working/tmp/high-level-ai-20261117/native-pv-cpu-profile-8a-20261122-v2/`.
- Receipt reports `COMPLETE_ONE_PROFILE`, exit 0; summary reports `PROFILED_ONE_SEARCH`. The plan and raw profile hashes were independently rechecked against the receipt/summary.
- One fresh process, one request, hard external limit 10,000 ms. Budget: search 7,500 ms, at most 1,024 simulations, 2,048 nodes, depth 16, proof 75 ms, cPuct 1.4, priorMix 0.05, root coverage and leaf PASS proof enabled. Model cold load is included in request time but excluded from CPU sampling.
- Request duration 8,257 ms; search wall time 7,503.6844 ms; 357 simulations, internal timed-out flag true. Chosen move `[4, 3]` is the outcome of this single probe, not an independent action or strength recommendation.

## Sample attribution

The following are exclusive stack-derived estimates out of 7,543.218 sampled ms, not instrumented wall-clock breakdowns:

| Category | Sampled ms | Share |
| --- | ---: | ---: |
| Inference | 2,773.648 | 36.77% |
| Native rules / territory | 2,832.848 | 37.55% |
| Clone / history / hash | 1,390.240 | 18.43% |
| Root terminal proof | 56.640 | 0.75% |
| Garbage collection | 265.281 | 3.52% |
| Other | 224.561 | 2.98% |

Top reported self samples include `forward` 1,837.591 ms and `linear` 231.025 ms. The categories use priority GC > root proof > inference > clone/history > native > other. Leaf PASS checking inlined into search cannot be isolated as root proof. JIT inlining, builtins, stack attribution and sampling introduce uncertainty. Profiler overhead can affect the number of simulations in a time-limited search; this sample does not establish speedup or comparative playing strength. The older 2026-11-18 teacher profile concerns a different implementation and cannot substitute for this result.

## Isolated optimization and remaining checks

`web/tools/native-policy-value-trained-inference-v3.mjs` is a separate candidate; existing V2 and active workers are untouched. It reuses private Float64 workspaces, preserves the accumulation order and returns fresh output arrays. The synthetic check `node web/tools/verify-native-policy-value-trained-inference-v3.mjs` checks exact V2/V3 outputs, input rejection, mutation and output lifetime for sizes 5 and 11. It does not execute real model inference or search. Real-model parity, a controlled benchmark, fixed-work search comparison and strength/product admission remain separate and unverified here; no reduction in search depth, candidates, or budget is treated as a speedup.

## Follow-up: measured rejection and revised implementation

The paragraph above is the initial implementation snapshot, SHA `dd197bed54cd8af21f918455d59d9b0941ba4b2876f8622c4466f5fcfa0372fe`. Its 1403 real observations were bit-identical to V2, but four balanced timing rounds showed V2/V3 = 0.500005: the prototype was twice as slow. The negative result is retained in INFERENCE-V3-INITIAL-REAL-20261122.json and commit aef398af; it was not installed in the running experiment.

Revised V3 SHA `4474916f11161a13fb0ff05462fb413f3ae0b07e8d035be916805267a9b5925d` uses ordinary JS double arrays and skips empty-neighbor matrix multiplies while preserving each `+= 0`. Real G1 parity again passed all 1403 observations; four balanced rounds gave V2/V3 = 1.44118, a 30.6% reduction in inference time on this corpus. A fixed-128-simulation search on the same state produced identical complete semantic hashes, 129 nodes and the same selected move; its sequential wall times are not an order-balanced whole-search speedup estimate. G2 parity independently passed all 2343 observations. Reports are INFERENCE-V3-R2-REAL, INFERENCE-V3-FIXED-SEARCH and G2-INFERENCE-PARITY.

The active training and final arena retain frozen V2. The new inference is used only in a separately packaged human-play candidate; browser, device and strength evidence remain separate. The unused profiler V1 draft was never run and its bytes were archived locally under the original draft directory; only the V2 profiler is a current source entry.
