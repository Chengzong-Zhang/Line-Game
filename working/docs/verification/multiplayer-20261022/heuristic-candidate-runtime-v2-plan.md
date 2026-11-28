# Isolated heuristic candidate runtime v2

Status: implementation written; verification has not run. Training currently owns the compute slot.

The experiment entry is `web/tools/experiments/MultiplayerHeuristicCandidateRuntimeV2.mjs`, runtime ID `multiplayer-ultimate-heuristic-unqualified-v2-experiment`, algorithm `heuristic-v2-lazy-gnn-anytime-v1`. It preserves the original candidate model spec and requires the exact numerical-package identity. Explicit isolated research admission never authorizes a product choice.

Each decision shares one 650 ms deadline beginning before lazy GNN inference. The exact normalized-policy argmax is established by native legality probes; uncertain near ties use the original complete evaluator. If that proof misses the deadline, `CANDIDATE_INFERENCE_DEADLINE` is thrown and no PASS is fabricated. Once an exact fallback has completed, root enumeration and rollout use the same original deadline. A partial root set retains explicitly labelled logits. Only a complete root set resolves the original normalized priors and fallback payload.

The derived rollout changes only import paths, an optional complete-root resolver, and its per-call prior map. It retains the current Hard nonterminal heuristic and native territory terminal scoring, one Medium response policy, horizons 12/24/36, and publication of completed response comparisons. This heuristic evaluator is a new algorithm, not equivalence to the earlier canonical-area evaluator. Canonical-lazy appears only as a same-weight fixed-work correctness control.

After explicit compute handoff, the bounded synthetic command is:

```powershell
node web/tools/experiments/verify-multiplayer-heuristic-candidate-runtime-v2.mjs --fixture --output docs/verification/multiplayer-20261022/heuristic-runtime-v2-synthetic-r1.json --max-ms 120000
```

After the real candidate passes numerical verification, replace `--fixture` with `--candidate-output <numerical-output-directory>` and use a fresh receipt path. The real mode reuses that directory's `parity-probes.json`; the synthetic mode reuses existing latency fixtures. Both pin source/input bytes, persist completed checks incrementally, stop their isolated Worker at the original outer deadline, and rehash after stopping. A PASS after the total verification budget is rejected. This bounded check is not a long-running training/evaluation job.

The sealed receipt contains `runtimeSourceHashes` from the arena's own closure collector. Only `fixture:false`, matching `candidateIdentity`, unchanged source hashes, and `PASS_HEURISTIC_CANDIDATE_RUNTIME_V2` can satisfy the existing arena composition gate. All four flags remain `teacherQualified:false`, `strengthVerified:false`, `productionPromoted:false`, `candidateOnly:true`.

Coverage includes 3–6 player openings, existing late/probe states, exact priors and root order, original Hard fixed-work moves and work counters, partial-root fallback, near ties, underflow, complete-superko PASS, natural terminal scoring, stale history/model rejection, real-runtime board binding, and controlled inference/root deadline boundaries. None of these checks establishes playing strength, universal subsecond latency, browser acceptance, or production promotion.
