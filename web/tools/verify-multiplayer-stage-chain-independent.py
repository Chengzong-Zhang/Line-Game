"""Read-only, standard-library identity audit of the three-stage candidate."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import struct
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode("utf-8")


def digest(value):
    return hashlib.sha256(canonical(value)).hexdigest()


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    root, report_path = args.root.resolve(), args.report.resolve()
    require(not report_path.exists(), "Do not overwrite audit evidence")
    inputs = {}

    def file_hash(path):
        path = Path(path).resolve()
        value = hashlib.sha256(path.read_bytes()).hexdigest()
        inputs[str(path)] = value
        return value

    def read(path):
        path = Path(path)
        file_hash(path)
        value = json.loads(path.read_text(encoding="utf-8"))
        if "integrity" in value:
            body = {k: v for k, v in value.items() if k != "integrity"}
            require(value["integrity"] == digest(body), f"Corrupt Python seal: {path}")
        return value

    def check_hashes(mapping):
        for name, expected in mapping.items():
            path = Path(name)
            require(file_hash(path if path.is_absolute() else ROOT / path) == expected, f"Bound input changed: {name}")

    def model_map(manifest):
        result = {m["id"]: m for m in manifest["models"]}
        require(len(result) == len(manifest["models"]) == 2, "Unexpected model count")
        require(set(result) == {"multiplayer-easy-v1", "multiplayer-ultimate-v1"}, "Model IDs")
        return result

    stages, prior_updates, executed_updates = [], 0, 0
    for name in ["training", "training-sac-v2", "training-rollout-v1"]:
        run = root / name
        manifest = read(run / "output/manifest.json")
        numeric = read(run / "numerical-verification.json")
        training = read(run / "training-receipt.json")
        progress = read(run / "progress.json")
        models = model_map(manifest)
        ultimate = models["multiplayer-ultimate-v1"]
        asset = (run / "output" / ultimate["asset"]).resolve()
        require(asset.is_relative_to(run / "output"), "Asset path escaped stage output")
        raw = asset.read_bytes()
        require(file_hash(asset) == ultimate["asset_sha256"] == numeric["asset_sha256"], "Stage asset identity")
        require(len(raw) == ultimate["float_count"] * 4 and all(math.isfinite(v[0]) for v in struct.iter_unpack("<f", raw)), "Finite weight payload")
        require(numeric["status"] == "PASS_MULTIPLAYER_TRAINING_NUMERICS", "Numerical stage incomplete")
        require(numeric["javascript_parity"]["status"] == "PASS_MULTIPLAYER_MODEL_PARITY", "Parity missing")
        require(file_hash(run / "output/manifest.json") == numeric["output_manifest_sha256"], "Numeric manifest binding")
        require(numeric["selected_step"] == ultimate["training"]["updates"] == training["selected_step"], "Selected step identity")
        require(progress["status"] == "COMPLETE" and progress["progress_units"] == training["updates"], "Executed updates incomplete")
        require(training["selected_step"] in training["candidate_steps"], "Selection is not a trained candidate")
        check_hashes(numeric["source_hashes"])
        if stages:
            previous = stages[-1]
            require(ultimate["parent_asset_sha256"] == previous["ultimate"]["asset_sha256"], "Parent asset mismatch")
            require(ultimate["parent_training"] == previous["ultimate"]["training"], "Parent training metadata mismatch")
            require(ultimate["prior_policy_updates"] == prior_updates, "Cumulative parent updates mismatch")
            check_hashes(numeric["warm_start_parent_artifacts"])
            for tensor in ultimate["tensors"]:
                if tensor["name"].startswith(("value_head.", "pass_policy.")):
                    start, end = tensor["offset"] * 4, (tensor["offset"] + tensor["length"]) * 4
                    require(raw[start:end] == previous["raw"][start:end], "Frozen head bytes changed")
        prior_updates += training["selected_step"]
        executed_updates += training["updates"]
        stages.append({"name": name, "run": run, "models": models, "ultimate": ultimate, "numeric": numeric,
                       "training": training, "raw": raw, "asset": asset})

    final = read(root / "final-output-v3/manifest.json")
    receipt = read(root / "final-output-v3/assembly-receipt.json")
    final_models = model_map(final)
    simple, ultimate = final_models["multiplayer-easy-v1"], final_models["multiplayer-ultimate-v1"]
    require(simple == stages[0]["models"]["multiplayer-easy-v1"], "Simple must remain original selected 300-step model")
    require(ultimate == stages[-1]["ultimate"], "Final GNN must be exact verified third-stage specification")
    final_asset = root / "final-output-v3" / ultimate["asset"]
    require(final_asset.read_bytes() == stages[-1]["raw"], "Final GNN bytes differ")
    require(final["strength_verified"] is False, "Numerical assembly cannot claim strength")
    require(receipt["status"] == "PASS_MULTIPLAYER_VERIFIED_STAGE_CHAIN_ASSEMBLY", "Missing assembly receipt")
    require(receipt["manifest_sha256"] == file_hash(root / "final-output-v3/manifest.json"), "Assembly manifest binding")
    require(receipt["asset_sha256"] == file_hash(final_asset) == ultimate["asset_sha256"], "Assembly asset binding")
    require(receipt["basic_spec_sha256"] == digest(simple) and receipt["ultimate_spec_sha256"] == digest(ultimate), "Assembly spec hashes")
    require(receipt["basic_selected_updates"] == simple["training"]["updates"] == 300, "Simple updates changed")
    require(receipt["ultimate_total_selected_policy_updates"] == prior_updates == 475, "Selected update sum")
    require(executed_updates == 500, "Executed update sum")
    check_hashes(receipt["source_artifacts"])

    last = stages[-1]
    identity = read(last["run"] / "identity.json")
    recovery = read(root / "refinement-rollout-recovery-v1/refinement-recovery-report.json")
    recovery_identity = read(root / "refinement-rollout-recovery-v1/clean/identity.json")
    gates = read(last["run"] / "preparation-gates.json")
    runtime_numeric = read(last["run"] / "numerical-runtime-sources.json")
    javascript = read(last["run"] / "javascript-parity-report.json")
    require(last["training"]["identity"] == identity["integrity"], "Training identity seal")
    require(last["training"]["source_hashes"] == identity["source_hashes"] == recovery_identity["source_hashes"], "Recovery dependency identity")
    check_hashes(identity["source_hashes"])
    check_hashes(identity["dataset_files"])
    require(len(identity["dataset_files"]) == 111, "Unexpected bound dataset file count")
    require(last["training"]["dataset_identity"] == identity["dataset_identity"] == last["numeric"]["dataset_identity"], "Dataset identity")
    require(recovery["status"] == "PASS_MULTIPLAYER_TRAINING_RECOVERY" and len(recovery["cases"]) == 8, "Recovery gate")
    require(recovery["script_sha256"] == identity["source_hashes"]["web/tools/train-multiplayer-refine.py"], "Recovery adapter identity")
    require(gates["status"] == "PASS_ROLLOUT_REFINEMENT_PREPARATION" and gates["prior_policy_updates"] == 400, "Preparation gate")
    check_hashes(gates["evidence_sha256"])
    require(runtime_numeric["status"] == "PASS_MULTIPLAYER_RUNTIME_BOUND_NUMERICS" and runtime_numeric["exitCode"] == 0
            and runtime_numeric["sourcesUnchangedDuringVerification"] is True, "Runtime numerical receipt")
    check_hashes(runtime_numeric["sourceHashes"])
    require(runtime_numeric["numericalReportSha256"] == file_hash(last["run"] / "numerical-verification.json"), "Runtime numeric hash")
    require(runtime_numeric["javascriptParitySha256"] == file_hash(last["run"] / "javascript-parity-report.json"), "Runtime parity hash")
    require(javascript == last["numeric"]["javascript_parity"], "Nested parity differs")
    runtime = {name: file_hash(ROOT / "web/web前端" / name) for name in ["MultiplayerModel.js", "MultiplayerRuntime.js", "MultiplayerRollout.js"]}
    report = {"status": "PASS_MULTIPLAYER_STAGE_CHAIN_INDEPENDENT", "manifest_sha256": file_hash(root / "final-output-v3/manifest.json"),
              "asset_sha256": file_hash(final_asset), "asset_bytes": len(last["raw"]), "simple_unchanged_from_stage_one": True,
              "simple_selected_updates": 300, "selected_stage_updates": [s["training"]["selected_step"] for s in stages],
              "executed_stage_updates": [s["training"]["updates"] for s in stages], "total_selected_updates": prior_updates,
              "total_executed_updates": executed_updates, "all_three_numerical_artifact_bindings_validated": True,
              "all_weights_finite": True, "refinement_value_and_pass_head_bytes_unchanged": True,
              "final_output_exact_selected_stage_three_asset": True, "third_stage_recovery_dependencies_equal_training": True,
              "third_stage_dataset_files_checked": len(identity["dataset_files"]), "final_runtime_numeric_source_binding_verified": True,
              "final_javascript_parity": javascript, "runtime_source_hashes_at_review": runtime, "input_hashes": inputs,
              "verifier_sha256": file_hash(__file__), "command": subprocess.list2cmdline([sys.executable, "-B", str(Path(__file__).resolve()), *sys.argv[1:]]),
              "limitations": ["Read-only identity audit; no training rerun, browser measurement, or strength promotion.",
                              "Selected 475 updates differ from the 500 updates actually executed.",
                              "Simple policy is the original 300-step result; refinement linear byproducts are excluded.",
                              "Value/PASS tensors are unchanged but shared hidden representations can change predictions.",
                              "Original trajectory splits overlap in serialized states; repeated labels are explicit sample weights.",
                              "This audit does not copy final artifacts into the application."]}
    with report_path.open("xb") as file:
        file.write(canonical({**report, "integrity": digest(report)}) + b"\n")
    print(json.dumps({"status": report["status"], "manifest_sha256": report["manifest_sha256"], "asset_sha256": report["asset_sha256"],
                      "selected_updates": prior_updates, "executed_updates": executed_updates, "report_sha256": file_hash(report_path)}, indent=2))


if __name__ == "__main__":
    main()
