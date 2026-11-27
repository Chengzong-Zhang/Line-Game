"""Freeze a bounded, supervised refinement job after all upstream gates pass.

The target overlay is checked against the audited base trajectories. This is a
new warm-start experiment, never a mutation or resume of the first-stage run.
"""
from __future__ import annotations
import argparse
import importlib.util
import json
from pathlib import Path
import sys

from neural_posttraining_core import ROOT, ASSETS, available_models, file_hash


def module(name, filename):
    loader = importlib.util.spec_from_file_location(name, ROOT / "web/tools" / filename)
    value = importlib.util.module_from_spec(loader)
    loader.loader.exec_module(value)
    return value


def main():
    p = argparse.ArgumentParser()
    for name in ("run-root", "data-root", "base-data-root", "config", "parent-output",
                 "parent-verification", "first-stage-gates", "live-replay", "recovery-report", "overlay-live-audit"):
        p.add_argument("--" + name, type=Path, required=True)
    args = p.parse_args()
    read = lambda path: json.loads(path.read_text(encoding="utf-8"))
    training = module("training", "train-multiplayer-models.py")
    refine = module("refine", "train-multiplayer-refine.py")
    prepare = module("prepare", "train-multiplayer-prepare-job.py")
    run, data, base = args.run_root.resolve(), args.data_root.resolve(), args.base_data_root.resolve()
    assert run not in {data, base, args.parent_output.resolve()}
    config, manifest, original = read(args.config), read(data / "manifest.json"), read(base / "manifest.json")
    overlay = training.sealed(data / "overlay-verification.json")
    protocol = training.sealed(data / "protocol.json")
    gates = training.sealed(args.first_stage_gates)
    recovery = training.sealed(args.recovery_report)
    live = read(args.live_replay)
    current_overlay = read(args.overlay_live_audit)
    assert manifest["status"] == original["status"] == "COMPLETE"
    assert gates["status"] == "PASS_MULTIPLAYER_PRETRAINING_GATES"
    for path, expected in gates["evidence_sha256"].items():
        assert file_hash(Path(path)) == expected, f"First-stage evidence drift: {path}"
    assert overlay["status"] == "PASS_MULTIPLAYER_TARGET_OVERLAY"
    assert overlay["manifest_sha256"] == file_hash(data / "manifest.json")
    assert overlay["protocol_sha256"] == file_hash(data / "protocol.json")
    assert overlay["identity"] == manifest["identity"]
    assert overlay["base_identity"] == gates["dataset_identity"] == original["identity"]
    assert protocol["base_manifest_sha256"] == file_hash(base / "manifest.json")
    assert overlay["whole_trajectory_splits_preserved"]
    assert overlay["all_original_states_masks_actions_and_basic_targets_preserved"]
    assert overlay["teacher_parity"]["status"] == "PASS_MULTIPLAYER_MLP_TEACHER_PARITY"
    assert config["auxiliary_teacher"] == overlay["teacher_id"] == protocol["teacher_id"]
    assert config["auxiliary_teacher_alpha"] == overlay["alpha"] == protocol["alpha"]
    assert current_overlay["status"] == "PASS_SAC_OVERLAY_INDEPENDENT_CURRENT_SOURCE"
    assert current_overlay["baseManifestSha256"] == file_hash(base / "manifest.json")
    assert current_overlay["overlayManifestSha256"] == overlay["manifest_sha256"]
    assert current_overlay["protocolSha256"] == overlay["protocol_sha256"]
    assert current_overlay["datasetIdentity"] == manifest["identity"]
    assert current_overlay["teacherAssetSha256"] == overlay["teacher_asset_sha256"]
    assert current_overlay["alpha"] == overlay["alpha"]
    assert current_overlay["allStatesMasksActionsBasicTargetsAndSplitsPreserved"]
    assert current_overlay["currentWebTeacherProbabilityChecks"] == 592
    assert current_overlay["unchangedMultiplayerEpisodes"] == 88
    for path, expected in current_overlay["sourceHashes"].items():
        assert file_hash(ROOT / path) == expected, f"Current teacher source drift: {path}"
    teacher = next(s for s in available_models()[0] if s["id"] == overlay["teacher_id"])
    assert file_hash(ASSETS / teacher["asset"]) == overlay["teacher_asset_sha256"] == teacher["asset_sha256"]
    # Recheck every original sample field, not merely a prior report's boolean.
    changed, unchanged = 0, 0
    assert len(manifest["episodes"]) == len(original["episodes"]) == 110
    for current, old in zip(manifest["episodes"], original["episodes"]):
        assert current["id"] == old["id"] and current["split"] == old["split"]
        assert current["base_sha256"] == old["sha256"]
        old_path, new_path = (base / old["path"]).resolve(), (data / current["path"]).resolve()
        assert old_path.is_relative_to(base) and new_path.is_relative_to(data)
        assert file_hash(old_path) == old["sha256"] and file_hash(new_path) == current["sha256"]
        if old["playerCount"] != 2:
            assert old_path.read_bytes() == new_path.read_bytes()
            unchanged += 1
            continue
        before, after = read(old_path), read(new_path)
        assert {k: v for k, v in before.items() if k not in {"integrity", "samples"}} == {
            k: v for k, v in after.items() if k not in {"integrity", "samples", "teacherOverlay"}}
        assert len(before["samples"]) == len(after["samples"])
        for first, second in zip(before["samples"], after["samples"]):
            assert second["minimaxTarget"] == first["target"]
            assert {k: v for k, v in first.items() if k != "target"} == {
                k: v for k, v in second.items() if k not in {"target", "minimaxTarget", "auxiliaryTeacher"}}
            changed += 1
    assert changed == overlay["modified_two_player_targets"] == 592
    assert unchanged == overlay["unchanged_multiplayer_episode_bytes"] == 88
    assert live["status"] == "PASS_FROZEN_LIVE_RULES_AND_TERMINAL_LABELS_V2"
    assert live["scoringScope"] == "actual-terminal-labels-only"
    assert live["datasetIdentity"] == original["identity"]
    assert live["canonicalScoringChecks"] == 17 and live["unscoredTruncatedStates"] == 93
    for path, expected in live["sourceHashes"].items():
        assert file_hash(ROOT / path) == expected, f"Live rule replay drift: {path}"
    source = ROOT / "web/tools/train-multiplayer-refine.py"
    assert recovery["status"] == "PASS_MULTIPLAYER_TRAINING_RECOVERY"
    assert recovery["script_sha256"] == file_hash(source)
    assert recovery["device"] == config["device"]
    assert recovery["reused_harness_sha256"] == file_hash(ROOT / "web/tools/verify-multiplayer-training-recovery.py")
    provider, parent_files = refine.parent_provider(args.parent_output.resolve(), args.parent_verification.resolve())
    parent = next(s for s in provider()[0] if s["id"] == config["parent_model_id"])
    assert recovery["parent_asset_sha256"] == parent["asset_sha256"]
    for path, expected in recovery["parent_artifacts"].items():
        assert file_hash(Path(path)) == expected
    evidence = [args.first_stage_gates.resolve(), args.live_replay.resolve(), args.recovery_report.resolve(), args.overlay_live_audit.resolve(),
                data / "manifest.json", data / "protocol.json", data / "overlay-verification.json",
                data / "teacher-parity.json", base / "manifest.json", *parent_files]
    run.mkdir(parents=True, exist_ok=True)
    gate_path = run / "training-gates.json"
    gate = {"status": "PASS_MULTIPLAYER_REFINEMENT_GATES", "dataset_identity": manifest["identity"],
            "evidence_sha256": {str(path): file_hash(path) for path in evidence},
            "first_stage_parent_asset_sha256": parent["asset_sha256"], "teacher_asset_sha256": teacher["asset_sha256"],
            "live_rule_source_hashes": live["sourceHashes"], "prior_policy_updates": parent["prior_policy_updates"],
            "modified_two_player_targets": changed, "unchanged_multiplayer_episodes": unchanged,
            "config_sha256": file_hash(args.config), "initialization": "weights-only; new optimizer and RNG",
            "limits": {"updates": config["updates"], "wall_seconds": 900},
            "scope": "development candidate; fitting and numerical parity do not establish playing strength"}
    prepare.write_new(gate_path, {**gate, "integrity": training.digest(gate)})
    files = [source, Path(__file__).resolve(), ROOT / "web/tools/train-multiplayer-models.py",
             ROOT / "web/tools/neural_posttraining_core.py", ROOT / "research/iclr2027/lifeline_rl/alphazero/network.py",
             args.config.resolve(), ASSETS / teacher["asset"], ASSETS / teacher["_manifest"], gate_path, *evidence]
    job = {"schema": "lifeline-supervised-job-v1", "run_root": str(run), "cwd": str(ROOT),
           "command": [sys.executable, "-B", str(source), "--parent-output", str(args.parent_output.resolve()),
                       "--parent-verification", str(args.parent_verification.resolve()), "--run-root", str(run),
                       "--data-root", str(data), "--config", str(args.config.resolve()), "--max-seconds", "240"],
           "identity_files": list(dict.fromkeys(str(path) for path in files)), "max_wall_seconds": 900,
           "worker_wall_seconds": 300, "max_restarts": 3, "max_no_progress_exits": 3,
           "stop_grace_seconds": 3, "poll_ms": 200}
    job_path = run / "supervised-job.json"
    prepare.write_new(job_path, job)
    print(json.dumps({"status": gate["status"], "job": str(job_path), "job_sha256": file_hash(job_path),
                      "gates_sha256": file_hash(gate_path)}))


if __name__ == "__main__":
    main()
