"""Bounded real loader/setup/validation cost, one explicit phase per process.

No optimizer/model is saved. The complete audited mixed-size validation is used
in original order; this is neither a fitted candidate nor a strength result.
Run each phase with an external 90-second timeout after real assembly acceptance.
"""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import random
import statistics
import sys
import time

STARTED = time.monotonic()
for name in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS", "NUMEXPR_NUM_THREADS"):
    os.environ[name] = "1"
os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
from multiplayer_heuristic_dataset_v1 import ROOT, FLAGS, file_hash, read_sealed
from multiplayer_heuristic_entry_v1 import worker_sources


def main():
    parser = argparse.ArgumentParser()
    for name in ("data-root", "assembly-audit", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--phase", choices=("cold-baseline", "candidate-validation"), required=True)
    parser.add_argument("--wall-seconds", type=int, default=75)
    parser.add_argument("--draft-config", type=Path, default=ROOT / "web/tools/configs/multiplayer-heuristic-training-v1.draft.json")
    parser.add_argument("--cost-exclusions", type=Path, default=ROOT / "docs/verification/multiplayer-20261022/teacher-cost-exclusions-v1.json")
    parser.add_argument("--core-verification", type=Path, default=ROOT / "docs/verification/multiplayer-20261022/conditional-recovery-v2-cuda-r1.json")
    parser.add_argument("--entry-verification", type=Path, default=ROOT / "docs/verification/multiplayer-20261022/heuristic-entry-v1-cuda-r2.json")
    args = parser.parse_args()
    assert 30 <= args.wall_seconds <= 75
    output = args.output.resolve()
    assert not output.exists() and not output.with_suffix(".partial.json").exists()
    output.parent.mkdir(parents=True, exist_ok=True)
    deadline = STARTED + args.wall_seconds
    report = {"schema": "lifeline-unqualified-heuristic-real-cost-v1", "status": "RUNNING", **FLAGS,
        "phase": args.phase,
        "calibrationOnly": True, "modelExported": False, "checkpointWritten": False, "heldoutBodiesRead": 0,
        "maximumWallSeconds": args.wall_seconds, "outerMaximumWallSeconds": 90,
        "verificationCommand": [sys.executable, *sys.argv], "sourceHashes": {}, "inputHashes": {},
        "updateSeconds": [], "completedValidationBatches": 0, "limits": [
            "One real complete loader and mixed-size validation calibration, not a fitted candidate or strength evaluation.",
            "Cold-baseline runs parent validation before any update, matching the first training segment.",
            "Candidate-validation runs five ephemeral audited train updates in a separate fresh process; no model is retained.",
            "Complete validation follows the unchanged BASE order and metrics. Only a metrics digest is retained.",
            "Validation frequency must be selected before the actual fit, using cost rather than calibration losses.",
            "A separately arranged resource window and an external 90-second hard timeout are required."]}

    def save(final=False):
        report["elapsedSeconds"] = time.monotonic() - STARTED
        raw = json.dumps(report, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
        sealed = {**report, "integrity": hashlib.sha256(raw.encode()).hexdigest()}
        path = output if final else output.with_suffix(".partial.json")
        temporary = path.with_suffix(path.suffix + ".tmp")
        temporary.write_text(json.dumps(sealed, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
        os.replace(temporary, path)

    def budget():
        if time.monotonic() >= deadline - 2:
            raise TimeoutError("Real calibration wall budget reached")

    def pin(path):
        path = Path(path).resolve()
        report["inputHashes"][str(path)] = file_hash(path)
        return path

    try:
        draft = json.loads(pin(args.draft_config).read_text(encoding="utf-8"))
        assert draft["schema"] == "lifeline-unqualified-heuristic-training-draft-v1"
        assert all(draft.get(name) is expected for name, expected in FLAGS.items())
        config = {**draft["trainingConfig"], "assemblyAuditSha256": file_hash(pin(args.assembly_audit)),
                  "entryVerificationSha256": file_hash(pin(args.entry_verification))}
        pin(args.core_verification)
        assert config["device"] == "cuda" and config["threads"] == 1 and config["workerWallSeconds"] == 60
        assert config["batchSize"] == 2 and config["validationBatchSize"] == 4 and config["candidateInterval"] == 5
        assert config["validationReserveSeconds"] == 40
        report["measuredConfig"] = {name: config[name] for name in ("device", "threads", "batchSize", "validationBatchSize",
            "candidateInterval", "workerWallSeconds", "validationReserveSeconds", "learningRate", "parentKL", "gradientClip", "seed")}
        parent = draft["parent"]
        parent_root, parent_proof = (ROOT / parent["output"]).resolve(), (ROOT / parent["verification"]).resolve()
        assert file_hash(pin(parent_root / "manifest.json")) == parent["expectedManifestSha256"]
        assert file_hash(pin(parent_proof)) == parent["expectedVerificationSha256"]
        # Capture numerical/loader code before any dynamic import or dataset
        # loading. The device-specific proof independently checks these hashes.
        report["sourceHashes"] = {str((ROOT / name).resolve()): file_hash(ROOT / name)
                                  for name in [*worker_sources(), str(Path(__file__).resolve())]}
        save()
        spec = importlib.util.spec_from_file_location("real_cost_heuristic_entry", ROOT / "web/tools/train-multiplayer-heuristic-v1.py")
        training = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(training)
        from multiplayer_policy_training_core_v1 import build_model, load_parent, checked_evaluate
        torch = training.BASE.torch
        report["secondsAfterImports"] = time.monotonic() - STARTED
        training.require_proofs(args.core_verification, args.entry_verification, config)
        assert all(file_hash(Path(path)) == expected for path, expected in report["sourceHashes"].items())
        assert torch.cuda.is_available()
        torch.set_num_threads(1)
        torch.set_num_interop_threads(1)
        torch.use_deterministic_algorithms(True)
        torch.backends.cudnn.benchmark = False
        budget()
        loader_started = time.monotonic()
        dataset, rows, files = training.load_dataset(args.data_root, args.cost_exclusions, args.assembly_audit,
                                                     config["assemblyAuditSha256"], fixture=False)
        report["loaderSeconds"] = time.monotonic() - loader_started
        report["inputHashes"].update(files)
        parent_spec, parent_files = load_parent(parent_root, parent_proof, False)
        assert parent_spec["asset_sha256"] == parent["expectedAssetSha256"]
        for path in parent_files:
            pin(path)
        assert set(report["sourceHashes"]) == {str((ROOT / name).resolve())
                                              for name in [*training.SOURCES, str(Path(__file__).resolve())]}
        train_rows = [row for row in rows if row["split"] == "train"]
        validation = [row for row in rows if row["split"] == "validation" and row["sourceGroup"] in ("late", "early")]
        assert train_rows and validation
        signatures = {Path(path): (Path(path).stat().st_size, Path(path).stat().st_mtime_ns)
                      for path in {**report["inputHashes"], **report["sourceHashes"]}}
        report.update(datasetIdentity=dataset["identity"], trainSamples=len(train_rows), validationSamples=len(validation),
            realMixedSizeValidation=True, validationNodeCounts=sorted({len(row["features"]) for row in validation}),
            expectedValidationBatches=(len(validation) + config["validationBatchSize"] - 1) // config["validationBatchSize"],
            parentAssetSha256=parent_spec["asset_sha256"], torchVersion=str(torch.__version__), cudaVersion=torch.version.cuda,
            cudaDeviceName=torch.cuda.get_device_name(), actualTorchThreads=torch.get_num_threads())
        torch.manual_seed(config["seed"])
        model, parent_model = build_model(parent_spec, "cuda"), build_model(parent_spec, "cuda")
        parent_model.eval()
        for parameter in parent_model.parameters():
            parameter.requires_grad_(False)
        parameters = [parameter for parameter in model.parameters() if parameter.requires_grad]
        optimizer = torch.optim.Adam(parameters, lr=config["learningRate"])
        rng = random.Random(config["seed"])
        torch.cuda.synchronize()
        torch.cuda.reset_peak_memory_stats()
        report["secondsAtModelAndOptimizerReady"] = time.monotonic() - STARTED
        save()
        for step in range(0 if args.phase == "cold-baseline" else 5):
            budget()
            started = time.monotonic()
            selected = training.select_batch(train_rows, step, rng, config["batchSize"])
            batch = training.make_batch(selected, "cuda")
            model.train()
            logits, _ = model(*batch)
            with torch.no_grad():
                parent_logits, _ = parent_model(*batch)
            logp, parent_logp = torch.log_softmax(logits, dim=1), torch.log_softmax(parent_logits, dim=1)
            loss = training.policy_losses(logits, selected).mean() + config["parentKL"] * (parent_logp.exp() * (parent_logp-logp)).sum(dim=1).mean()
            assert bool(torch.isfinite(loss))
            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(parameters, config["gradientClip"])
            optimizer.step()
            assert all(bool(torch.isfinite(parameter).all()) for parameter in model.parameters())
            torch.cuda.synchronize()
            report["updateSeconds"].append(time.monotonic()-started)
        assert all((path.stat().st_size, path.stat().st_mtime_ns) == signature for path, signature in signatures.items())
        report["secondsAtValidationStart"] = time.monotonic() - STARTED
        validation_started = time.monotonic()
        validation_control_calls = 0

        def control():
            nonlocal validation_control_calls
            budget()
            validation_control_calls += 1
            # The first callback precedes batch 1; the final callback certifies
            # the last batch. Never label a merely started batch complete.
            report["completedValidationBatches"] = min(report["expectedValidationBatches"], validation_control_calls - 1)
            if report["completedValidationBatches"] % 40 == 0:
                save()

        metrics = checked_evaluate(parent_model if args.phase == "cold-baseline" else model,
                                   validation, "cuda", config["validationBatchSize"], control)
        torch.cuda.synchronize()
        report["fullRealValidationSeconds"] = time.monotonic() - validation_started
        report["secondsAtValidationEnd"] = time.monotonic() - STARTED
        assert all((path.stat().st_size, path.stat().st_mtime_ns) == signature for path, signature in signatures.items())
        report["validationMetricsSha256"] = hashlib.sha256(json.dumps(metrics, sort_keys=True, allow_nan=False).encode()).hexdigest()
        assert sum(row["count"] for row in metrics["buckets"].values()) == len(validation)
        report.update(validationCompleted=True, validationBuckets=len(metrics["buckets"]),
            updatesMeasured=len(report["updateSeconds"]),
            medianUpdateSeconds=statistics.median(report["updateSeconds"]) if report["updateSeconds"] else None,
            maxUpdateSeconds=max(report["updateSeconds"]) if report["updateSeconds"] else None,
            peakCudaAllocatedBytes=torch.cuda.max_memory_allocated())
        reserve, segment = config["validationReserveSeconds"], config["workerWallSeconds"]
        report["segmentCostChecks"] = {
            "startupAndReserveFit": report["secondsAtModelAndOptimizerReady"] + reserve < segment - 3,
            "freshProcessPreValidationAndReserveFit": report["secondsAtValidationStart"] + reserve < segment - 3,
            "completeValidationFitsReserve": report["fullRealValidationSeconds"] < reserve,
            "freshProcessThroughCompleteValidationFit": report["secondsAtValidationEnd"] < segment - 3}
        assert all(file_hash(Path(path)) == expected for path, expected in {**report["inputHashes"], **report["sourceHashes"]}.items())
        report["inputAndSourceHashesUnchanged"] = True
        report["status"] = "PASS_REAL_LOADER_AND_VALIDATION_COST_V1" if all(report["segmentCostChecks"].values()) else "FAIL_REAL_SEGMENT_COST_V1"
        save(final=True)
    except Exception as error:
        report["status"] = "TIMEOUT_REAL_HEURISTIC_COST_V1" if isinstance(error, TimeoutError) else "FAIL_REAL_HEURISTIC_COST_V1"
        report["error"] = f"{type(error).__name__}: {error}"
        save(final=True)
        raise
    print(json.dumps({name: report[name] for name in ("status", "elapsedSeconds", "loaderSeconds", "secondsAtModelAndOptimizerReady",
        "fullRealValidationSeconds", "medianUpdateSeconds", "segmentCostChecks")}))
    return 0 if report["status"] == "PASS_REAL_LOADER_AND_VALIDATION_COST_V1" else 1


if __name__ == "__main__":
    raise SystemExit(main())
