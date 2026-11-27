"""Candidate-only thin entry; no qualified-v2 input or model is relabelled."""
from __future__ import annotations
import sys
from multiplayer_policy_training_core_v1 import BASE, run_training
from multiplayer_heuristic_dataset_v1 import BINDINGS, FLAGS, DatasetError, load_audited_dataset
from multiplayer_heuristic_entry_v1 import require_core_recovery, require_entry_proof

SOURCES = ["web/tools/train-multiplayer-heuristic-v1.py", "web/tools/multiplayer_policy_training_core_v1.py",
           "web/tools/multiplayer_heuristic_dataset_v1.py", "web/tools/multiplayer_heuristic_entry_v1.py",
           "web/tools/train-multiplayer-conditional-v2.py", "web/tools/multiplayer_conditional_dataset_v2.py",
           "web/tools/neural_posttraining_core.py", "web/tools/train-multiplayer-refine.py",
           "research/iclr2027/lifeline_rl/alphazero/network.py"]
REAL_DATA_CONTRACT_FINALIZED = True
CYCLE, sampling_counts, policy_losses = BASE.CYCLE, BASE.sampling_counts, BASE.policy_losses
make_batch, select_batch, evaluate = BASE.make_batch, BASE.select_batch, BASE.evaluate
atomic_json, sealed, file_hash = BASE.atomic_json, BASE.sealed, BASE.file_hash


def load_dataset(directory, exclusions, audit, audit_sha256, *, fixture=False):
    try:
        manifest, rows, files = load_audited_dataset(directory, exclusions, audit, audit_sha256, fixture=fixture)
    except DatasetError as error:
        raise BASE.FatalError(str(error)) from error
    for row in rows:
        row["features"] = BASE.np.asarray(row["features"], dtype=BASE.np.float32)
        row["lossTarget"] = BASE.np.asarray(row["lossTarget"], dtype=BASE.np.float32)
    return manifest, rows, files


def require_proofs(core_path, entry_path, config):
    # Both the stdlib preparer and the actual unchanged v2 runtime gate agree.
    core = require_core_recovery(core_path, config)
    BASE.require_device_recovery(core, config)
    return [core, require_entry_proof(entry_path, core, config)]


CONTRACT = {"sources": SOURCES, "bindings": BINDINGS, "flags": FLAGS, "finalized": REAL_DATA_CONTRACT_FINALIZED,
            "load_dataset": load_dataset, "require_proofs": require_proofs,
            "config_schema": "lifeline-heuristic-distillation-unqualified-training-v1",
            "identity_schema": "lifeline-heuristic-distillation-unqualified-training-identity-v1",
            "checkpoint_schema": "lifeline-heuristic-distillation-unqualified-checkpoint-v1",
            "candidate_schema": "lifeline-heuristic-distillation-unqualified-candidate-v1",
            "candidate_id": "multiplayer-ultimate-heuristic-unqualified-v1-candidate", "asset_name": "multiplayer-heuristic-unqualified-v1.f32"}


def main():
    raise RuntimeError('Historical product training is retired: new training requires defensive-training-data-v1.mjs, complete minimax depth >=3, two actual opponent rounds, and defensive root-connected cut-chain labels. Frozen old evidence stays unchanged.')
    return run_training(CONTRACT)


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"FATAL initialization: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
        raise SystemExit(78)
