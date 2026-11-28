"""Prepare a supervised training job only after independent dataset gates pass.

Does not launch or rewrite existing jobs. Use the printed existing supervisor
command; its worker validates the full dataset and source identity on resume.
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import sys

from neural_posttraining_core import ROOT, ASSETS, available_models, canonical, digest, file_hash


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_new(path, value):
    raw = canonical(value) + b"\n"
    if path.exists():
        if path.read_bytes() != raw:
            raise ValueError(f"Refusing to rewrite a different frozen job artifact: {path}")
    else:
        with path.open("xb") as handle:
            handle.write(raw)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--run-root", required=True, type=Path)
    p.add_argument("--data-root", required=True, type=Path)
    p.add_argument("--config", required=True, type=Path)
    p.add_argument("--data-audit", required=True, type=Path)
    p.add_argument("--live-replay", required=True, type=Path)
    p.add_argument("--recovery-report", required=True, type=Path)
    args = p.parse_args()
    run, data = args.run_root.resolve(), args.data_root.resolve()
    source = ROOT / "web/tools/train-multiplayer-models.py"
    manifest_path, final_path = data / "manifest.json", data / "manifest-final.json"
    manifest, final = read(manifest_path), read(final_path)
    audit, live, recovery = read(args.data_audit), read(args.live_replay), read(args.recovery_report)
    assert manifest["status"] == final["status"] == "COMPLETE"
    assert manifest["episodes"] == final["episodes"] and manifest["source_hashes"] == final["source_hashes"]
    assert audit["status"] == "PASS-DATA-REPLAY-AND-CONTRACT"
    assert live["schema"] == "lifeline-multiplayer-live-replay-v2"
    assert live["status"] == "PASS_FROZEN_LIVE_RULES_AND_TERMINAL_LABELS_V2"
    assert live["scoringScope"] == "actual-terminal-labels-only"
    assert live["canonicalScoringChecks"] == audit["terminal"] == 17
    assert live["unscoredTruncatedStates"] == audit["truncated"] == 93
    assert recovery["status"] == "PASS_MULTIPLAYER_TRAINING_RECOVERY"
    assert audit["manifest_sha256"] == live["manifestSha256"] == file_hash(manifest_path)
    assert audit["publication_manifest_sha256"] == file_hash(final_path)
    assert audit["identity"] == live["datasetIdentity"] == manifest["identity"]
    assert audit["episodes"] == live["episodes"] == len(manifest["episodes"]) == 110
    assert audit["samples"] == live["samples"] and live["actions"] == audit["steps"]
    assert recovery["script_sha256"] == file_hash(source)
    config = read(args.config)
    assert recovery["device"] == config["device"]
    for relative, expected in live["sourceHashes"].items():
        assert file_hash(ROOT / relative) == expected, f"Live replay source drift: {relative}"
    spec = next(s for s in available_models()[0] if s["id"] == config["parent_model_id"])
    evidence = [manifest_path, final_path, args.data_audit.resolve(), args.live_replay.resolve(), args.recovery_report.resolve()]
    gates = {"status": "PASS_MULTIPLAYER_PRETRAINING_GATES", "dataset_identity": manifest["identity"],
             "evidence_sha256": {str(path): file_hash(path) for path in evidence},
             "live_rule_source_hashes": live["sourceHashes"], "training_script_sha256": file_hash(source),
             "config_sha256": file_hash(args.config), "parent_asset_sha256": spec["asset_sha256"],
             "verified_episode_count": 110, "verified_samples": audit["samples"]}
    run.mkdir(parents=True, exist_ok=True)
    gate_path = run / "training-gates.json"
    write_new(gate_path, {**gates, "integrity": digest(gates)})
    files = [source, Path(__file__).resolve(), ROOT / "web/tools/neural_posttraining_core.py",
             ROOT / "research/iclr2027/lifeline_rl/alphazero/network.py", args.config.resolve(),
             ASSETS / spec["asset"], ASSETS / spec["_manifest"], gate_path, *evidence]
    job = {"schema": "lifeline-supervised-job-v1", "run_root": str(run), "cwd": str(ROOT),
           "command": [sys.executable, "-B", str(source), "--run-root", str(run), "--data-root", str(data),
                       "--config", str(args.config.resolve()), "--max-seconds", "240"],
           "identity_files": [str(path) for path in files], "max_wall_seconds": 900,
           "worker_wall_seconds": 300, "max_restarts": 3, "max_no_progress_exits": 3,
           "stop_grace_seconds": 3, "poll_ms": 200}
    job_path = run / "supervised-job.json"
    write_new(job_path, job)
    print(json.dumps({"status": gates["status"], "job": str(job_path), "job_sha256": file_hash(job_path),
                      "gates_sha256": file_hash(gate_path), "launch": ["node", str(ROOT / "web/tools/supervise-three-player-job.mjs"), "--job", str(job_path)]}))


if __name__ == "__main__":
    main()
