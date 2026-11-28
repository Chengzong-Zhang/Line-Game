"""Read-only, standard-library audit of the two verified multiplayer stages.

This does not rerun training or establish playing strength. Evidence is written
to a new path; existing reports and model outputs are never overwritten.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[2]


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=False, allow_nan=False).encode("utf-8")


def digest(value):
    return hashlib.sha256(canonical(value)).hexdigest()


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    run = args.root.resolve()
    report_path = args.report.resolve()
    require(not report_path.exists(), f"Refusing to replace evidence: {report_path}")
    inputs = {}

    def read(relative):
        path = run / relative
        inputs[str(path.relative_to(ROOT))] = sha(path)
        raw = json.loads(path.read_text(encoding="utf-8"))
        if "integrity" in raw:
            body = {k: v for k, v in raw.items() if k != "integrity"}
            require(raw["integrity"] == digest(body), f"Corrupt sealed input: {relative}")
        return raw

    def check_hashes(mapping):
        for name, expected in mapping.items():
            path = Path(name)
            if not path.is_absolute():
                path = ROOT / path
            require(sha(path) == expected, f"Changed bound artifact: {path}")
            inputs[str(path.relative_to(ROOT))] = expected

    first = read("training/output/manifest.json")
    refined = read("training-sac-v2/output/manifest.json")
    final = read("final-output/manifest.json")
    first_verification = read("training/numerical-verification.json")
    refined_verification = read("training-sac-v2/numerical-verification.json")
    assembly = read("final-output/assembly-receipt.json")
    gates = read("training-sac-v2/training-gates.json")
    recovery = read("refinement-recovery-v1/refinement-recovery-report.json")
    recovery_identity = read("refinement-recovery-v1/clean/identity.json")
    run_identity = read("training-sac-v2/identity.json")
    training = read("training-sac-v2/training-receipt.json")
    progress = read("training-sac-v2/progress.json")
    runtime_numerics = read("training-sac-v2/numerical-runtime-sources.json")
    javascript_parity = read("training-sac-v2/javascript-parity-report.json")

    def models(manifest):
        result = {model["id"]: model for model in manifest["models"]}
        require(len(result) == len(manifest["models"]), "Duplicate model identifiers")
        require(set(result) == {"multiplayer-easy-v1", "multiplayer-ultimate-v1"}, "Unexpected model identifiers")
        return result

    first_models, refined_models, final_models = map(models, (first, refined, final))
    easy = final_models["multiplayer-easy-v1"]
    ultimate = final_models["multiplayer-ultimate-v1"]
    first_ultimate = first_models["multiplayer-ultimate-v1"]
    require(easy == first_models["multiplayer-easy-v1"], "Simple policy changed during final assembly")
    require(ultimate == refined_models["multiplayer-ultimate-v1"], "Ultimate specification changed during assembly")
    require(final["strength_verified"] is False, "Numerical assembly must not claim strength")

    for name, manifest, verification in (
            ("training", first, first_verification),
            ("training-sac-v2", refined, refined_verification)):
        require(verification["status"] == "PASS_MULTIPLAYER_TRAINING_NUMERICS", "Missing numerical gate")
        require(verification["javascript_parity"]["status"] == "PASS_MULTIPLAYER_MODEL_PARITY", "Missing parity gate")
        require(verification["output_manifest_sha256"] == sha(run / name / "output/manifest.json"), "Manifest mismatch")
        spec = models(manifest)["multiplayer-ultimate-v1"]
        asset = (run / name / "output" / spec["asset"]).resolve()
        require(asset.is_relative_to(run / name / "output"), "Asset path escaped output")
        require(sha(asset) == spec["asset_sha256"] == verification["asset_sha256"], "Asset mismatch")
        require(verification["selected_step"] == spec["training"]["updates"], "Selection mismatch")
        check_hashes(verification["source_hashes"])
        inputs[str(asset.relative_to(ROOT))] = sha(asset)

    final_asset = (run / "final-output" / ultimate["asset"]).resolve()
    refined_asset = run / "training-sac-v2/output" / ultimate["asset"]
    require(final_asset.is_relative_to(run / "final-output"), "Final asset escaped output")
    require(final_asset.read_bytes() == refined_asset.read_bytes(), "Final asset is not byte-identical")
    require(ultimate["parent_asset_sha256"] == first_ultimate["asset_sha256"], "Wrong warmstart parent")
    require(ultimate["parent_training"] == first_ultimate["training"], "Parent training lineage changed")
    prior, selected = ultimate["prior_policy_updates"], ultimate["training"]["updates"]
    require(prior == first_ultimate["training"]["updates"] == 300, "Unexpected first stage")
    require(selected == training["selected_step"], "Selected refinement step differs from receipt")
    require(progress["status"] == "COMPLETE" and progress["progress_units"] == training["updates"] == 100,
            "Refinement execution is incomplete")
    require(selected in training["candidate_steps"] and selected <= training["updates"], "Invalid selected step")
    require(training["identity"] == run_identity["integrity"] == progress["identity"], "Run identity mismatch")
    require(training["source_hashes"] == run_identity["source_hashes"] == recovery_identity["source_hashes"],
            "Training dependencies differ from the tested recovery dependencies")
    check_hashes(run_identity["source_hashes"])
    check_hashes(run_identity["dataset_files"])
    require(recovery["status"] == "PASS_MULTIPLAYER_TRAINING_RECOVERY" and len(recovery["cases"]) == 8,
            "Missing recovery gate")
    require(recovery["script_sha256"] == run_identity["source_hashes"]["web/tools/train-multiplayer-refine.py"],
            "Recovery adapter differs from run adapter")
    require(gates["status"] == "PASS_MULTIPLAYER_REFINEMENT_GATES", "Missing refinement gates")
    require(gates["config_sha256"] == run_identity["config_sha256"] == training["config_sha256"], "Config mismatch")
    require(gates["dataset_identity"] == run_identity["dataset_identity"] == training["dataset_identity"], "Dataset mismatch")
    require(gates["initialization"] == "weights-only; new optimizer and RNG", "Warmstart protocol changed")
    check_hashes(gates["evidence_sha256"])
    check_hashes(gates["live_rule_source_hashes"])
    require(runtime_numerics["status"] == "PASS_MULTIPLAYER_RUNTIME_BOUND_NUMERICS"
            and runtime_numerics["exitCode"] == 0
            and runtime_numerics["sourcesUnchangedDuringVerification"] is True,
            "Missing runtime-bound numerical verification")
    require(runtime_numerics["numericalReportSha256"] == sha(run / "training-sac-v2/numerical-verification.json"),
            "Runtime receipt binds a different numerical report")
    require(runtime_numerics["javascriptParitySha256"] == sha(run / "training-sac-v2/javascript-parity-report.json"),
            "Runtime receipt binds a different parity report")
    require(javascript_parity == refined_verification["javascript_parity"], "Nested parity report differs")
    check_hashes(runtime_numerics["sourceHashes"])
    check_hashes(assembly["source_artifacts"])
    require(assembly["status"] == "PASS_MULTIPLAYER_VERIFIED_STAGE_ASSEMBLY", "Missing assembly receipt")
    require(assembly["manifest_sha256"] == sha(run / "final-output/manifest.json"), "Assembly manifest mismatch")
    require(assembly["asset_sha256"] == sha(final_asset) == ultimate["asset_sha256"], "Assembly asset mismatch")
    require(assembly["basic_spec_sha256"] == digest(easy), "Simple specification receipt mismatch")
    require(assembly["ultimate_spec_sha256"] == digest(ultimate), "Ultimate specification receipt mismatch")
    require(assembly["basic_selected_updates"] == easy["training"]["updates"], "Simple updates mismatch")
    require(assembly["ultimate_prior_policy_updates"] == prior, "Prior updates mismatch")
    require(assembly["ultimate_selected_refinement_updates"] == selected, "Refinement updates mismatch")

    runtime_names = ["GameEngine.js", "AIEngine.js", "AIStateProtocol.js", "MultiplayerModel.js", "MultiplayerSearch.js"]
    runtime_sources = {"web/web前端/" + name: sha(ROOT / "web/web前端" / name) for name in runtime_names}
    report = {
        "schema": "lifeline-independent-multiplayer-assembly-v1",
        "status": "PASS_MULTIPLAYER_ASSEMBLY_INDEPENDENT",
        "simple_spec_unchanged_from_stage_one": True,
        "ultimate_spec_and_asset_unchanged_from_verified_refinement": True,
        "tested_recovery_dependency_identity_matches_training": True,
        "runtime_bound_numerical_receipt_verified": True,
        "bound_dataset_files_verified": len(run_identity["dataset_files"]),
        "refinement_executed_updates": training["updates"],
        "simple_selected_updates": easy["training"]["updates"],
        "ultimate_prior_updates": prior,
        "ultimate_selected_refinement_updates": selected,
        "ultimate_total_selected_updates": prior + selected,
        "final_manifest_sha256": sha(run / "final-output/manifest.json"),
        "final_asset_sha256": sha(final_asset),
        "final_asset_bytes": final_asset.stat().st_size,
        "refinement_policy_ce_baseline": refined_verification["baseline_validation"]["policy_ce"],
        "refinement_policy_ce_selected": refined_verification["validation"]["policy_ce"],
        "runtime_source_hashes_at_review": runtime_sources,
        "input_hashes": inputs,
        "verifier_sha256": sha(__file__),
        "verification_command": subprocess.list2cmdline([sys.executable, "-B", str(Path(__file__).resolve()), *sys.argv[1:]]),
        "limitations": ["This read-only assembly check does not rerun numerical inference or training.",
                        "Validation policy loss and numerical parity do not establish playing strength.",
                        "The split unit is trajectory; 177 serialized states overlap across splits.",
                        "Current runtime hashes record review identity, not a universal latency guarantee."]}
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_bytes(canonical({**report, "integrity": digest(report)}) + b"\n")
    print(json.dumps({"status": report["status"], "report": str(report_path), "report_sha256": sha(report_path),
                      "simple_updates": easy["training"]["updates"], "ultimate_updates": prior + selected}, indent=2))


if __name__ == "__main__":
    main()
