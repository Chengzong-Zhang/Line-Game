"""Prepare an immutable supervised v2 run; does not import Torch or launch it."""
from __future__ import annotations

import argparse
import ast
import json
import math
from pathlib import Path
import shutil
import subprocess

from multiplayer_heuristic_dataset_v1 import ROOT, FLAGS, file_hash, load_audited_dataset, read_sealed, require
from multiplayer_heuristic_entry_v1 import worker_sources, require_core_recovery, require_entry_proof


def main():
    parser = argparse.ArgumentParser()
    for name in ("run-root", "config", "data-root", "assembly-audit", "cost-exclusions", "parent-output", "parent-verification", "recovery-verification", "entry-verification", "python"):
        parser.add_argument("--" + name, required=True, type=Path)
    parser.add_argument("--fixture", action="store_true")
    args = parser.parse_args()
    run = args.run_root.resolve()
    require(not run.exists(), "Preparation requires a new run directory; resume through the launcher")
    config_path, worker = args.config.resolve(), ROOT / "web/tools/train-multiplayer-heuristic-v1.py"
    config = json.loads(config_path.read_text(encoding="utf-8"))
    require(config.get("schema") == "lifeline-heuristic-distillation-unqualified-training-v1" and config.get("fixture") is args.fixture, "Wrong config/schema boundary")
    require(type(config.get("maxWallSeconds")) is int and 30 < config["maxWallSeconds"] <= 86400, "Explicit bounded absolute budget required")
    for key in ("updates", "batchSize", "validationBatchSize", "candidateInterval", "seed", "threads", "workerWallSeconds"):
        require(type(config.get(key)) is int and config[key] > 0, f"Invalid {key}")
    require(config["workerWallSeconds"] <= 300 and config["workerWallSeconds"] < config["maxWallSeconds"], "Worker segment exceeds absolute budget")
    reserve = config.get("validationReserveSeconds")
    require(type(reserve) in (int, float) and math.isfinite(reserve)
            and 0 < reserve < config["workerWallSeconds"] - 3, "Explicit validation reserve must fit the worker segment")
    require(all(type(config.get(key)) in (int, float) and math.isfinite(config[key]) for key in ("learningRate", "parentKL"))
            and 0 < config["learningRate"] < 1 and config["parentKL"] >= 0, "Invalid optimizer coefficients")
    for name, expected in FLAGS.items():
        require(config.get(name) is expected, f"Invalid candidate-only config flag {name}")
    sources = worker_sources()
    manifest, _, files = load_audited_dataset(args.data_root, args.cost_exclusions, args.assembly_audit,
                                             config.get("assemblyAuditSha256"), fixture=args.fixture)
    recovery_path = require_core_recovery(args.recovery_verification, config)
    entry_path = require_entry_proof(args.entry_verification, recovery_path, config)
    parent_root, parent_proof = args.parent_output.resolve(), args.parent_verification.resolve()
    parent_manifest_path = parent_root / "manifest.json"
    if args.fixture:
        parent_manifest, parent_report = read_sealed(parent_manifest_path), read_sealed(parent_proof)
        require(parent_report.get("status") == "FIXTURE_ONLY_CONDITIONAL_PARENT" and parent_report.get("manifestSha256") == file_hash(parent_manifest_path), "Unverified fixture parent")
        parent = parent_manifest["model"]
    else:
        parent_manifest = json.loads(parent_manifest_path.read_text(encoding="utf-8"))
        parent_report = json.loads(parent_proof.read_text(encoding="utf-8"))
        require(parent_report.get("status") == "PASS_MULTIPLAYER_TRAINING_NUMERICS" and parent_report.get("output_manifest_sha256") == file_hash(parent_manifest_path), "Unverified trained parent")
        matches = [spec for spec in parent_manifest["models"] if spec["id"] == "multiplayer-ultimate-v1"]
        require(len(matches) == 1, "Ambiguous trained parent")
        parent = matches[0]
        require(parent["model_kind"] in ("topology_gnn", "grid_gnn") and parent["training"]["updates"] > 0, "Invalid trained parent")
        require(parent["asset_sha256"] == parent_report["asset_sha256"], "Parent report asset mismatch")
    asset = (parent_root / parent["asset"]).resolve()
    require(asset.is_relative_to(parent_root) and file_hash(asset) == parent["asset_sha256"], "Parent asset drift")
    python = args.python.resolve()
    require(python.is_file(), "Explicit Python executable does not exist")
    for path in (config_path, recovery_path, entry_path, parent_manifest_path, parent_proof, asset):
        files[str(path)] = file_hash(path)
    infrastructure = ["web/tools/prepare-multiplayer-heuristic-v1.py", "web/tools/multiplayer-heuristic-training-launch-v1.mjs",
        "web/tools/multiplayer-conditional-io-v2.mjs", "web/tools/multiplayer-heuristic-dispatch-v1.mjs",
        "web/tools/supervise-three-player-job.mjs", "web/tools/multiplayer-data-deadline-guard.mjs", "web/tools/multiplayer-data-lib.mjs",
        "web/tools/verify-multiplayer-conditional-v2.py", "web/tools/verify-multiplayer-heuristic-entry-v1.py"]
    implementations = {str((ROOT / source).resolve()): file_hash(ROOT / source) for source in [*sources, *infrastructure]}
    command = [str(python), "-B", str(worker), "--run-root", str(run), "--config", str(config_path),
        "--data-root", str(args.data_root.resolve()), "--assembly-audit", str(args.assembly_audit.resolve()),
        "--cost-exclusions", str(args.cost_exclusions.resolve()), "--parent-output", str(parent_root),
        "--parent-verification", str(parent_proof), "--recovery-verification", str(recovery_path), "--entry-verification", str(entry_path), *(["--fixture"] if args.fixture else [])]
    protocol = {"schema": "lifeline-heuristic-distillation-unqualified-training-protocol-v1", **FLAGS, "fixture": args.fixture, "runRoot": str(run), "config": config,
        "command": command, "datasetIdentity": manifest["identity"], "parentAssetSha256": parent["asset_sha256"],
        "assemblyAuditRef": {"path": str(args.assembly_audit.resolve()), "sha256": config["assemblyAuditSha256"]},
        "recoveryRef": {"path": str(recovery_path), "sha256": config["recoveryVerificationSha256"]},
        "entryRef": {"path": str(entry_path), "sha256": config["entryVerificationSha256"]},
        "files": files, "implementations": implementations, "frozen": {}}
    job = {"schema": "lifeline-supervised-job-v1", "run_root": str(run), "cwd": str(ROOT), "command": command,
        "identity_files": sorted({str(run / "protocol.json"), *files, *implementations}),
        "max_wall_seconds": config["maxWallSeconds"], "worker_wall_seconds": config["workerWallSeconds"],
        "max_restarts": 3, "max_no_progress_exits": 3, "stop_grace_seconds": 2, "poll_ms": 100}
    # The shared transport consumes native JavaScript seals. This bounded JSON
    # bridge preserves that format instead of guessing JS numeric serialization.
    bridge = """const fs=require('node:fs'),crypto=require('node:crypto');
const data=JSON.parse(fs.readFileSync(0,'utf8'));
for(const item of data){let value=item.body;if(item.sealed)value={...value,integrity:crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex')};
fs.writeFileSync(item.path,JSON.stringify(value)+'\\n',{flag:'wx'});}
"""
    require(shutil.which("node") is not None, "Node runtime unavailable")
    run.mkdir(parents=True, exist_ok=False)
    subprocess.run(["node", "-e", bridge], input=json.dumps([
        {"path": str(run / "protocol.json"), "body": protocol, "sealed": True},
        {"path": str(run / "supervised-job.json"), "body": job, "sealed": False}], ensure_ascii=False),
        text=True, encoding="utf-8", cwd=ROOT, check=True, timeout=10)
    print(json.dumps({"status": "PREPARED_UNQUALIFIED_HEURISTIC_V1_NOT_LAUNCHED", "runRoot": str(run), "fixture": args.fixture,
        "device": config["device"], "protocolSha256": file_hash(run / "protocol.json"), "maxWallSeconds": config["maxWallSeconds"]}))


if __name__ == "__main__":
    main()
