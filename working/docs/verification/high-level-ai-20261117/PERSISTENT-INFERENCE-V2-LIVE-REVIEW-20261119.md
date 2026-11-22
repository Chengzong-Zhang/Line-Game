# Persistent inference V2: three-position live engineering review

**Result: `ENGINEERING_PARTIAL`**. The recorded run reports exact V1/V2 numerical output on three selected G11 observations. Independent read-only comparison of the recorded search summaries found identical selected actions and every recorded root's prior, visits and value sum. Both paths completed 16 simulations on each position. This is a three-position engineering check, not general equivalence, a speed benchmark, strength verification, or product admission.

The checker records only the Boolean `numeric_exact`, not the logits, probabilities, or values themselves. Thus the numerical conclusion relies on the checker's recorded comparison; this review did not recompute or independently compare those raw outputs. The review did independently compare the search summaries in the result, count visits, verify PASS was among the roots, and check the bound inputs and timestamps. No model inference, rule engine, search or replay was run for this review.

| Prepared index | V2 session | Root count | V1 / V2 completed simulations | Selected move | V1 / V2 wall ms |
|---:|---|---:|---:|---|---:|
| 0 | cold | 19 | 16 / 16 | (2, 0) | 1610.632 / 802.635 |
| 16 | warm | 20 | 16 / 16 | (2, 0) | 1263.814 / 547.846 |
| 32 | warm | 27 | 16 / 16 | (3, 0) | 1035.617 / 408.058 |

The wall durations include the parent engine setup and adapter decision for each path; V1 uses a fresh worker per request and V2 uses one persistent session. These isolated observations do not establish a general speedup or statistical performance distribution. There is one run, fixed ordering and three correlated prepared positions.

The command exit receipt records exit code 0, start 2026-11-19 22:22:03.839 and finish 22:22:10.707 Beijing time, 6.868 seconds between its timestamps. Both lie inside the authorized window 2026-11-19 22:17:53.219 to 2026-11-20 08:17:53.219. The result file records `EXACT_FIXED_SIM_MATCH` and finished before the command receipt. The associated eight-game screen has its own separate evidence and is not assessed here.

## Evidence and integrity

- Frozen plan SHA-256: `8c15466696d5a6e6e1dd0389e659c780f7d4460beb34b2cccccb13ae144204e0`.
- Authorized window SHA-256: `1f7d069d9b77fa955ea70903a211fdc4c1145b42f654362a8e1697fd1e2a2111`.
- Candidate raw SHA-256: `b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637`; embedded body SHA-256: `3f29e02fbb1e109065e440f444aa270ff61b7b4e4a2f0057188d1ec6ec328e1a`.
- Prepared input SHA-256: `940898d9c87d0fc0e45483990c60b819b8336f8806c6ed75e981528c000eb0b0`; contains 33 units, selected indices 0, 16 and 32.
- Result SHA-256: `2124fbc90e37d6f345515dcd8532c26053a1686ce4f5fa60e24158f8be3e3812`; command-exit receipt SHA-256: `5e51b6859f527f8d94446efd7454ad346847451babce8d52f88c75b45ee8d128`.
- CLI SHA-256: `4848b2d4507b25baa1cd9e0d552c166e4eb6df6d56322abb97bc63cb060e3b0a`; V2 reference SHA-256: `b5d495908ea334c10771f9be08d47d551120ed166762aa6922bf102d2bb69378`.

Plan, window, candidate, prepared input, result and exit hashes were independently recomputed. The candidate's exact embedded-body bytes and selection metadata matched the plan. Eleven relevant source files had the same hashes in snapshots taken before and after the check; this is a local snapshot, not a cryptographically signed execution attestation. The accompanying JSON records the complete source snapshot and actual checks. Raw hash and embedded-body integrity do not independently authenticate the fit, prove model strength, or grant admission.
