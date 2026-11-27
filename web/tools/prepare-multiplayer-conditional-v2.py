"""Prepare an immutable supervised v2 run; does not import Torch or launch it."""
from __future__ import annotations

import argparse
import ast
import json
import math
from pathlib import Path
import shutil
import subprocess

from multiplayer_conditional_dataset_v2 import ROOT, file_hash, load_audited_dataset, read_sealed, require


def main():
    parser = argparse.ArgumentParser()
    for name in ("run-root", "config", "data-root", "assembly-audit", "cost-exclusions", "parent-output", "parent-verification", "recovery-verification", "python"):
        parser.add_argument("--" + name, required=True, type=Path)
    parser.add_argument("--fixture", action="store_true")
    args = parser.parse_args()
    run = args.run_root.resolve()
    require(not run.exists(), "Preparation requires a new run directory; resume through the launcher")
    config_path, worker = args.config.resolve(), ROOT / "web/tools/train-multiplayer-conditional-v2.py"
    config = json.loads(config_path.read_text(encoding="utf-8"))
    require(config.get("schema") == "lifeline-multiplayer-conditional-training-v2" and config.get("fixture") is args.fixture, "Wrong config/schema boundary")
    require(type(config.get("maxWallSeconds")) is int and 30 < config["maxWallSeconds"] <= 86400, "Explicit bounded absolute budget required")
    for key in ("updates", "batchSize", "validationBatchSize", "candidateInterval", "seed", "threads", "workerWallSeconds"):
        require(type(config.get(key)) is int and config[key] > 0, f"Invalid {key}")
    require(config["workerWallSeconds"] <= 300 and config["workerWallSeconds"] < config["maxWallSeconds"], "Worker segment exceeds absolute budget")
    require(all(type(config.get(key)) in (int, float) and math.isfinite(config[key]) for key in ("learningRate", "parentKL"))
            and 0 < config["learningRate"] < 1 and config["parentKL"] >= 0, "Invalid optimizer coefficients")
    values = {}
    for statement in ast.parse(worker.read_text(encoding="utf-8")).body:
        if isinstance(statement, ast.Assign):
            for target in statement.targets:
                if isinstance(target, ast.Name) and target.id in ("SOURCES", "REAL_DATA_CONTRACT_FINALIZED"):
                    values[target.id] = ast.literal_eval(statement.value)
    require(args.fixture or values.get("REAL_DATA_CONTRACT_FINALIZED") is True, "Real worker schema is not finalized")
    sources = values["SOURCES"]
    manifest, _, files = load_audited_dataset(args.data_root, args.cost_exclusions, args.assembly_audit,
                                             config.get("assemblyAuditSha256"), fixture=args.fixture)
    recovery_path = args.recovery_verification.resolve()
    require(file_hash(recovery_path) == config.get("recoveryVerificationSha256"), "Recovery receipt byte binding mismatch")
    recovery = read_sealed(recovery_path)
    require(config.get("device") in ("cpu", "cuda") and recovery.get("device") == config["device"], "Recovery device mismatch")
    require(recovery.get("schema") == "lifeline-conditional-training-fixture-verification-v2" and recovery.get("mode") == "recovery"
            and recovery.get("fixture") is True and recovery.get("sourceHashesUnchanged") is True
            and recovery.get("status") == f"PASS_CONDITIONAL_TRAINING_V2_{config['device'].upper()}_RECOVERY_FIXTURE", "Exact completed device recovery required")
    require(recovery.get("sourceHashes") == {source: file_hash(ROOT / source) for source in sources}, "Recovery training source drift")
    require(recovery.get("testSha256") == file_hash(ROOT / "web/tools/verify-multiplayer-conditional-v2.py"), "Recovery verifier source drift")
    require(recovery.get("supervisionHashes") == {"web/tools/supervise-three-player-job.mjs": file_hash(ROOT / "web/tools/supervise-three-player-job.mjs")}, "Recovery supervisor drift")
    tested, scope = recovery["fixtureConfig"], recovery["acceptedConfigScope"]
    expected_scope = {"threads": tested["threads"], "maxBatchSize": tested["batchSize"], "maxValidationBatchSize": tested["validationBatchSize"],
                      "candidateInterval": tested["candidateInterval"], "maxWorkerWallSeconds": tested["workerWallSeconds"],
                      "optimizer": "Adam", "dtype": "float32", "samplingCycle": ["late"] * 6 + ["early"] * 3 + ["sac"], "deterministicAlgorithms": True}
    require(scope == expected_scope and tested["device"] == config["device"], "Invalid recovery configuration scope")
    require(config["threads"] == scope["threads"] and config["batchSize"] <= scope["maxBatchSize"]
            and config["validationBatchSize"] <= scope["maxValidationBatchSize"] and config["candidateInterval"] == scope["candidateInterval"]
            and 10 <= config["workerWallSeconds"] <= scope["maxWorkerWallSeconds"], "Config exceeds recovered scope")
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
    for path in (config_path, recovery_path, parent_manifest_path, parent_proof, asset):
        files[str(path)] = file_hash(path)
    infrastructure = ["web/tools/prepare-multiplayer-conditional-v2.py", "web/tools/multiplayer-conditional-launch-v2.mjs",
        "web/tools/multiplayer-conditional-io-v2.mjs", "web/tools/multiplayer-conditional-dispatch-v2.mjs",
        "web/tools/supervise-three-player-job.mjs", "web/tools/multiplayer-data-deadline-guard.mjs", "web/tools/multiplayer-data-lib.mjs",
        "web/tools/verify-multiplayer-conditional-v2.py"]
    implementations = {str((ROOT / source).resolve()): file_hash(ROOT / source) for source in [*sources, *infrastructure]}
    command = [str(python), "-B", str(worker), "--run-root", str(run), "--config", str(config_path),
        "--data-root", str(args.data_root.resolve()), "--assembly-audit", str(args.assembly_audit.resolve()),
        "--cost-exclusions", str(args.cost_exclusions.resolve()), "--parent-output", str(parent_root),
        "--parent-verification", str(parent_proof), "--recovery-verification", str(recovery_path), *(["--fixture"] if args.fixture else [])]
    protocol = {"schema": "lifeline-conditional-training-protocol-v2", "fixture": args.fixture, "runRoot": str(run), "config": config,
        "command": command, "datasetIdentity": manifest["identity"], "parentAssetSha256": parent["asset_sha256"],
        "assemblyAuditRef": {"path": str(args.assembly_audit.resolve()), "sha256": config["assemblyAuditSha256"]},
        "recoveryRef": {"path": str(recovery_path), "sha256": config["recoveryVerificationSha256"]},
        "files": files, "implementations": implementations, "frozen": {}}
    job = {"schema": "lifeline-supervised-job-v1", "run_root": str(run), "cwd": str(ROOT), "command": command,
        "identity_files": sorted({str(run / "protocol.json"), *files, *implementations}),
        "max_wall_seconds": config["maxWallSeconds"], "worker_wall_seconds": config["workerWallSeconds"],
        "max_restarts": 12, "max_no_progress_exits": 3, "stop_grace_seconds": 2, "poll_ms": 100}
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
    print(json.dumps({"status": "PREPARED_CONDITIONAL_V2_NOT_LAUNCHED", "runRoot": str(run), "fixture": args.fixture,
        "device": config["device"], "protocolSha256": file_hash(run / "protocol.json"), "maxWallSeconds": config["maxWallSeconds"]}))


if __name__ == "__main__":
    main()
