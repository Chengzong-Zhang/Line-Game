# First-night serial data campaign preparation

## Fixed scope and limits

This is an isolated development candidate, not a strength or product-admission claim. The existing corpus extraction reported 460 prefixes, 71 exclusions and 389 unique positions: 329 train and 60 validation, distributed 83/15, 82/15, 82/15 and 82/15 among four cohorts. These counts permit a target of 32 qualified train and 8 qualified validation labels, but do not imply they can be produced within four hours. Different prefixes of the same game remain correlated. Validation comes from already observed development games and is not blind.

The new preparer joins all four existing input arrays without teacher calls or label-based selection. It round-robins cohorts separately within each split, preserving each cohort's existing phase/actor order, and schedules four train then one validation until either split is exhausted, then drains the other. No input is discarded. It verifies each complete canonical state and ID is globally unique, verifies row-to-corpus metadata and the source receipt and hashes, and records the entire source-cohort/row/state mapping. The serial campaign skips further inputs for a split only after that split's qualified target is reached; no-label and verification-unknown outcomes are recorded, not converted into labels.

The editable pre-freeze `TARGETS` constant is currently 32/8; a changed constant or configuration requires a fresh source identity and fresh run. The example budget is the pilot's 1,000,000 nodes / 30 seconds for label search and 1,000,000 nodes / 45 seconds for per-label verification, not evidence of sufficient budget, yield, or run time. All time budgets are wall-clock bounds, and native calls and OS process cleanup may exceed a deadline by scheduling and cleanup latency. Failing to achieve both targets yields a partial campaign, no complete dataset and no fitting.

## Freeze after source stabilization

Prepare the corpus under stable reviewed sources first. Create an external local JSON config with `start_epoch_ms` set to the current epoch milliseconds at the start of the actual eight-hour window (not a future value), `max_interrupted_retries` between 0 and 3, and for example:

```json
{"start_epoch_ms": 0, "max_interrupted_retries": 2, "limits": {"maxNodes": 1000000, "timeMs": 30000, "maxVerificationNodes": 1000000, "verificationTimeMs": 45000}}
```

The zero is intentionally invalid and must be replaced. This config is frozen by hash. Use a new absolute run directory beneath `working/tmp/high-level-ai-20261117`, and run only when the eight-hour clock is actually intended to begin:

```powershell
node web/tools/prepare-defensive-night-campaign-20261118.mjs --prepare '<ABS_CORPUS_DIR>' '<ABS_NEW_RUN_DIR>' '<ABS_CONFIG_JSON>'
```

This creates input, campaign plan, supervisor job, sealed preparation and launch-identity receipts, and finally `frozen-ready.json`; it does not start a process. The job requires that final file as an identity input, so the supervisor fails before starting a worker when preparation stops before readiness. The ready file binds the input, plan, job and preparation receipt hashes. The separate launch-identity receipt records the expected supervisor identity using the precomputed ready-file hash, without a circular dependency. Before launch independently check the ready, preparation and launch receipts and current files; compare the actual supervisor-state identity with the separate launch-identity receipt. This manual comparison remains necessary: the supervisor hashes current files but does not automatically compare them to that expected identity. A failed partial preparation directory is preserved, never overwritten.

Campaign deadline is the common start + 4 hours. The target fit deadline is start + 6 hours and the total deadline is start + 8 hours. The latter two are recorded boundaries, **not automatically enforced by this data job**. Preparation binds the source closure, config, original corpus receipt and all cohort files, as well as generated input and plan, into the supervisor identity.

After review, if still within the data window, the owner may launch the existing supervisor against the generated `job.json` with `node web/tools/supervise-ai-experiment-20261117.mjs --job '<ABS_NEW_RUN_DIR>/job.json' --detach`. This document does not assert that an untested preparer has been validated or that `STARTED_UNVERIFIED` means completion. Source/input/plan/job drift is fatal. Each serial unit has producer checkpoint and receipt; already committed units are checked and not rerun, while an interrupted in-progress search may restart subject to the configured retry bound. Set `PAUSE` or `STOP` in the run root to request a stop; inspect status and evidence, then explicitly use the same supervisor command with `--resume` only when continuation is appropriate. The original absolute data deadline is not extended. FATAL, corruption, source drift or retry exhaustion requires investigation, not silent reinitialization or evidence overwrite.

## After data completion

Only `COMPLETE` with `TARGET_MET_DATASET_READY_NOT_TRAINED`, both quotas, matching campaign/producer receipts and the published `dataset/manifest.json` allows the next stage. The existing campaign repackages its own qualified producer samples into one consumer-compatible dataset and retains original shard proofs and lineage; there is no cross-campaign merge. The relation B path is `train-defensive-policy-v1.mjs --architecture relation-policy-g11-v1 --data-root <dataset>`, which checks manifest/source bindings and performs source-bound per-label verification before fitting; its prepared units and fit updates have separate checkpoints. Keep these original producer files and exact manifest/samples intact. Build and review a separate supervised fitting job **after** the dataset exists, binding the finalized manifest, every sample, all training sources and the actual Python executable. Its absolute deadline must be no later than start + 6 hours and the total deadline; use a fixed command with `--resume` from its first launch so a supervisor retry can recover existing checkpoints. Choose sufficient finite `--max-new-units` and `--max-seconds`, and retain the supervisor's absolute hard cutoff. This design does not create or test that job.

Evaluation occupies the remaining window only if its own protocol, supervision, incremental checkpoints, resume and deadline have been prepared and interruption-tested. An unfinished or failed stage remains partial; a fit receipt is not strength evidence. No automatic orchestration, launch, evaluation or product promotion is provided by this preparer.
