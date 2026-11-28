"""Assemble verified stages without replacing the first-stage simple policy.

Writes only the requested local output. A separate application integration step
decides whether this numerical candidate is eligible for production promotion.
"""
from __future__ import annotations
import argparse
import copy
import json
from pathlib import Path
import subprocess
import sys

from neural_posttraining_core import ROOT, canonical, digest, file_hash


def read(path):
    value = json.loads(path.read_text(encoding="utf-8"))
    body = {k: v for k, v in value.items() if k != "integrity"}
    assert value["integrity"] == digest(body), f"Corrupt sealed input: {path}"
    return body


def write_new(path, raw):
    if path.exists():
        assert path.read_bytes() == raw, f"Refusing to overwrite existing evidence: {path}"
    else:
        path.write_bytes(raw)


def seal(value):
    return canonical({**value, "integrity": digest(value)}) + b"\n"


def main():
    p = argparse.ArgumentParser()
    for name in ("first-output", "first-verification", "refined-output", "refined-verification", "output"):
        p.add_argument("--" + name, type=Path, required=True)
    args = p.parse_args()
    first_output, refined_output, output = args.first_output.resolve(), args.refined_output.resolve(), args.output.resolve()
    assert output not in {first_output, refined_output}
    stages = []
    files = [Path(__file__).resolve()]
    for directory, report_path in ((first_output, args.first_verification.resolve()),
                                   (refined_output, args.refined_verification.resolve())):
        report, manifest = read(report_path), read(directory / "manifest.json")
        assert report["status"] == "PASS_MULTIPLAYER_TRAINING_NUMERICS"
        assert report["javascript_parity"]["status"] == "PASS_MULTIPLAYER_MODEL_PARITY"
        assert report["output_manifest_sha256"] == file_hash(directory / "manifest.json")
        basic = next(s for s in manifest["models"] if s["id"] == "multiplayer-easy-v1")
        ultimate = next(s for s in manifest["models"] if s["id"] == "multiplayer-ultimate-v1")
        asset = (directory / ultimate["asset"]).resolve()
        assert asset.is_relative_to(directory)
        assert report["asset_sha256"] == ultimate["asset_sha256"] == file_hash(asset)
        assert report["selected_step"] == ultimate["training"]["updates"]
        files.extend([directory / "manifest.json", report_path, asset])
        stages.append((manifest, report, basic, ultimate, asset))
    first, refined = stages
    assert refined[3]["parent_asset_sha256"] == first[3]["asset_sha256"]
    assert refined[3]["prior_policy_updates"] == first[3]["training"]["updates"]
    assert refined[3]["parent_training"] == first[3]["training"]
    assert refined[1]["warm_start_parent_artifacts"][str(first_output / "manifest.json")] == file_hash(first_output / "manifest.json")
    basic, ultimate = copy.deepcopy(first[2]), copy.deepcopy(refined[3])
    assert basic == first[2] and ultimate == refined[3]
    manifest = {"schema": {"name": "lifeline-multiplayer-runtime", "version": 1}, "rulesVersion": "territory-v2",
                "models": [basic, ultimate], "strength_verified": False,
                "selection": {"basis": "simple policy from verified stage one; ultimate from verified SAC-assisted refinement",
                              "basic": first[0]["selection"], "ultimate": refined[0]["selection"]},
                "provenance": {"first_stage_manifest_sha256": file_hash(first_output / "manifest.json"),
                               "refinement_manifest_sha256": file_hash(refined_output / "manifest.json"),
                               "first_stage_numerical_report_sha256": file_hash(args.first_verification),
                               "refinement_numerical_report_sha256": file_hash(args.refined_verification),
                               "basic_unchanged_from_first_stage": True}}
    output.mkdir(parents=True, exist_ok=True)
    write_new(output / ultimate["asset"], refined[4].read_bytes())
    write_new(output / "manifest.json", seal(manifest))
    exported = read(output / "manifest.json")
    assert exported["models"][0] == first[2]
    assert exported["models"][1] == refined[3]
    assert (output / ultimate["asset"]).read_bytes() == refined[4].read_bytes()
    receipt = {"status": "PASS_MULTIPLAYER_VERIFIED_STAGE_ASSEMBLY", "manifest_sha256": file_hash(output / "manifest.json"),
               "asset_sha256": file_hash(output / ultimate["asset"]), "asset_bytes": refined[4].stat().st_size,
               "basic_spec_sha256": digest(basic), "basic_unchanged_from_first_stage": True,
               "ultimate_spec_sha256": digest(ultimate), "ultimate_unchanged_from_verified_refinement": True,
               "basic_selected_updates": basic["training"]["updates"],
               "ultimate_prior_policy_updates": ultimate["prior_policy_updates"],
               "ultimate_selected_refinement_updates": ultimate["training"]["updates"],
               "source_artifacts": {str(path): file_hash(path) for path in files},
               "command": subprocess.list2cmdline([sys.executable, "-B", str(Path(__file__).resolve()), *sys.argv[1:]]),
               "strength_status": "NOT_ESTABLISHED_BY_NUMERICAL_CHECKS",
               "limitations": ["Development training; validation policy loss is not win rate.",
                               f"Whole trajectories held out; {first[1]['shared_serialized_states_across_splits']} serialized states overlap across splits.",
                               "Value/pass head tensors were frozen; multiplayer values are not calibrated.",
                               "SAC transfers knowledge through labels, not incompatible MLP weight copying.",
                               "The refinement linear-policy byproduct is intentionally excluded."]}
    write_new(output / "assembly-receipt.json", seal(receipt))
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    main()
