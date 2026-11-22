# G2 isolated inference parity — 2026-11-22

Result: **EXACT_PARITY_COMPLETE**. On the G2 candidate and its retained prepared corpus, V2 and V3 returned `Object.is`-equal values for every logit, every probability, and the value for all 2,343 observations across 148 prepared records. Wall-clock diagnostic elapsed: 29,269.81 ms; exit code 0.

- Candidate SHA-256: `bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a`
- Fit receipt SHA-256: `5428e289e7a9cddfb23fedb6c6ade0b0d736c00840526bd722530ccda4a78845`; it records 400 completed updates, 148 prepared records and 2,343 prepared rows.
- Prepared index SHA-256: `2fb4ca6105b7cb71a9d0de6639a1dbf0f40be67b13b88d6802c907848119941a`; the script checks its receipt binding, each record's hash and ID, and unit counts.
- V2 source SHA-256: `b5d495908ea334c10771f9be08d47d551120ed166762aa6922bf102d2bb69378`.
- V3 source SHA-256: `4474916f11161a13fb0ff05462fb413f3ae0b07e8d035be916805267a9b5925d` (verified before and after comparisons).
- Script SHA-256: `711b3d873d1dab5f4fde9b1586025da86e278be7a822f39d33be9bc8324012e7`.

Command from repository root: `node working/tools/verify-G2-INFERENCE-PARITY-20261122.mjs`. The script enforces the shared absolute deadline and 60-second diagnostic limit and uses exclusive creation for its JSON result; a repeat requires preserving the existing JSON separately. Machine-readable receipt is `G2-INFERENCE-PARITY-20261122.json` beside this report.

Scope: retained prepared corpus only, not all reachable positions. This is a CPU inference comparison, not a performance benchmark, search equivalence test, independent strength evaluation, product admission, or release. No training, search, GPU work, live-source modification, or publication was performed for this check.