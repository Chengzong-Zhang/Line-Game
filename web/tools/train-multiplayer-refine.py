"""Start a distinct distillation experiment from a verified multiplayer GNN.

This is an explicit weights-only warm start, not same-experiment resume. The
original trainer supplies identical transactional optimizer/RNG recovery; this
adapter adds a hash-verified parent candidate without altering frozen v1 code.
"""
from __future__ import annotations
import argparse
import copy
import importlib.util
import json
import os
import subprocess
from pathlib import Path
import sys

from neural_posttraining_core import ROOT, available_models, file_hash


def parent_provider(output, verification):
    manifest_path = output / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    report = json.loads(verification.read_text(encoding="utf-8"))
    assert report["status"] == "PASS_MULTIPLAYER_TRAINING_NUMERICS"
    assert file_hash(manifest_path) == report["output_manifest_sha256"]
    parent = copy.deepcopy(next(s for s in manifest["models"] if s["id"] == "multiplayer-ultimate-v1"))
    assert parent["model_kind"] in {"topology_gnn", "grid_gnn"} and parent["training"]["updates"] > 0
    asset_path = (output / parent["asset"]).resolve()
    assert asset_path.is_relative_to(output)
    assert file_hash(asset_path) == report["asset_sha256"] == parent["asset_sha256"]
    parent["parent_training"] = copy.deepcopy(parent["training"])
    parent["prior_policy_updates"] = parent.get("prior_policy_updates", 0) + parent["training"]["updates"]
    parent["asset"] = str(asset_path)
    parent["_manifest"] = str(manifest_path)
    parent["initialization_contract"] = "verified multiplayer candidate weights; optimizer and RNG reset in new experiment"

    def provider():
        specs, hashes = available_models()
        assert not any(s["id"] == parent["id"] for s in specs), "Ambiguous candidate parent identity."
        return [*specs, copy.deepcopy(parent)], {**hashes, str(manifest_path): file_hash(manifest_path)}

    return provider, [manifest_path, verification, asset_path]


def main():
    raise RuntimeError('Historical product training is retired: new training requires defensive-training-data-v1.mjs, complete minimax depth >=3, two actual opponent rounds, and defensive root-connected cut-chain labels. Frozen old evidence stays unchanged.')
    verification_command = subprocess.list2cmdline([sys.executable, "-B", str(Path(__file__).resolve()), *sys.argv[1:]])
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--parent-output", type=Path, default=os.environ.get("LIFELINE_MP_PARENT_OUTPUT"))
    parser.add_argument("--parent-verification", type=Path, default=os.environ.get("LIFELINE_MP_PARENT_VERIFICATION"))
    parser.add_argument("--verify", action="store_true")
    args, remaining = parser.parse_known_args()
    if args.parent_output is None or args.parent_verification is None:
        parser.error("A verified parent output directory and numerical report are required.")
    output, verification = args.parent_output.resolve(), args.parent_verification.resolve()
    provider, parent_files = parent_provider(output, verification)
    filename = "verify-multiplayer-training.py" if args.verify else "train-multiplayer-models.py"
    loader = importlib.util.spec_from_file_location("multiplayer_refinement_target", ROOT / "web/tools" / filename)
    module = importlib.util.module_from_spec(loader)
    loader.loader.exec_module(module)
    module.available_models = provider
    if not args.verify:
        module.SOURCES = [*module.SOURCES, "web/tools/train-multiplayer-refine.py",
                          *(str(path.relative_to(ROOT)).replace("\\", "/") for path in parent_files)]
    sys.argv = [str(ROOT / "web/tools" / filename), *remaining]
    result = module.main()
    if args.verify:
        root_index = remaining.index("--run-root")
        report_path = Path(remaining[root_index + 1]).resolve() / "numerical-verification.json"
        report = module.training.sealed(report_path)
        report["verification_command"] = verification_command
        report["source_hashes"]["web/tools/train-multiplayer-refine.py"] = file_hash(Path(__file__))
        report["warm_start_parent_artifacts"] = {str(path): file_hash(path) for path in parent_files}
        module.training.atomic_json(report_path, report)
    return result or 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"FATAL refinement parent or input validation: {type(error).__name__}: {error}", file=sys.stderr)
        raise SystemExit(78)
