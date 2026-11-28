"""Bounded CUDA throughput proxy; no fitted model, evaluation or labels saved."""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import statistics
import sys
import time

STARTED = time.monotonic()
CPU_STARTED = time.process_time()
for name in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS", "NUMEXPR_NUM_THREADS"):
    os.environ[name] = "1"
os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"

from multiplayer_conditional_dataset_v2 import ROOT, file_hash, read_sealed

PARENT = ROOT / "local_artifacts/multiplayer-20261022/training-rollout-v1"
LABEL_RUN = ROOT / "local_artifacts/multiplayer-20261023/heuristic-distillation-unqualified-v1"
LATE = ROOT / "local_artifacts/multiplayer-20261023/late-data-v1"
SAMPLE_ID = "late-p4-s15-r0-train-ply32"
EXPECTED_PARENT = "34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--wall-seconds", type=int, default=75)
    args = parser.parse_args()
    assert 30 <= args.wall_seconds <= 75
    output = args.output.resolve()
    assert not output.exists() and not output.with_suffix(".partial.json").exists()
    output.parent.mkdir(parents=True, exist_ok=True)
    deadline = STARTED + args.wall_seconds
    inputs = {}
    report = {"schema": "lifeline-unqualified-heuristic-full-model-calibration-v1", "status": "RUNNING",
        "calibrationOnly": True, "teacherQualified": False, "strengthVerified": False, "productionPromoted": False,
        "candidateOnly": True, "heldoutBodiesRead": 0, "modelExported": False, "checkpointWritten": False,
        "device": "cuda", "threads": 1, "threadEnvironment": {name: os.environ[name] for name in
        ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS", "NUMEXPR_NUM_THREADS")},
        "maximumWallSeconds": args.wall_seconds, "outerMaximumWallSeconds": 90, "inputHashes": inputs,
        "sourceHashes": {}, "updateSeconds": [], "validationBatchSeconds": [], "completedValidationSamples": 0,
        "verificationCommand": [sys.executable, *sys.argv], "limits": [
            "One real allowed train position is repeated; this is a size-15 maximum-node-count throughput proxy.",
            "No actual validation loss, data assembly acceptance, numerical parity, strength or training-completion result.",
            "Five measured updates and one warmup modify an ephemeral model only; no model or optimizer is exported.",
            "Measured while one real CPU label worker is permitted to run; its observed state is recorded.",
            "Actual validation uses mixed smaller boards; a proxy exceeding 60 seconds does not prove actual segment failure."]}

    def save(final=False):
        report["elapsedSeconds"] = time.monotonic() - STARTED
        report["processCpuSeconds"] = time.process_time() - CPU_STARTED
        body = json.dumps(report, ensure_ascii=False, separators=(",", ":"), sort_keys=True, allow_nan=False).encode()
        sealed = {**report, "integrity": hashlib.sha256(body).hexdigest()}
        destination = output if final else output.with_suffix(".partial.json")
        temporary = destination.with_suffix(destination.suffix + ".tmp")
        temporary.write_text(json.dumps(sealed, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
        os.replace(temporary, destination)

    def budget():
        if time.monotonic() >= deadline - 2:
            raise TimeoutError("Calibration cooperative wall budget reached")

    def read(path, sealed=True):
        path = Path(path).resolve()
        inputs[str(path)] = file_hash(path)
        return read_sealed(path) if sealed else json.loads(path.read_text(encoding="utf-8"))

    def label_state():
        value = read_sealed(LABEL_RUN / "supervisor-state.json")
        return {name: value.get(name) for name in ("status", "supervisor_pid", "worker_pid", "worker_identity", "worker_attempt")}

    try:
        report["labelWorkerAtStart"] = label_state()
        protocol = read(LABEL_RUN / "protocol.json")
        source_ref = next(row for row in protocol["selections"] if row["sampleId"] == SAMPLE_ID)
        assert source_ref["split"] == "train" and source_ref["playerCount"] == 4 and source_ref["ply"] == 32
        manifest = read(LATE / "manifest.json")
        allowed = next(row for row in manifest["episodes"] if row["id"] == source_ref["trajectoryId"])
        assert allowed["split"] == "train"
        episode_path = (LATE / allowed["path"]).resolve()
        assert episode_path == Path(source_ref["path"]).resolve() and episode_path.is_relative_to(LATE.resolve())
        for row in manifest["episodes"]:
            if row["split"] == "heldout":
                blocked = (LATE / row["path"]).resolve()
                assert episode_path != blocked and (not blocked.exists() or not episode_path.samefile(blocked))
        assert file_hash(episode_path) == allowed["sha256"] == source_ref["episodeSha256"]
        episode = read(episode_path)
        sample = next(row for row in episode["samples"] if row["sampleId"] == SAMPLE_ID)
        assert sample["split"] == "train" and sample["modelObservationHash"] == source_ref["modelObservationHash"]
        exclusions = read(ROOT / "docs/verification/multiplayer-20261022/teacher-cost-exclusions-v1.json")
        assert all(row["sampleId"] != SAMPLE_ID and row["modelObservationHash"] != sample["modelObservationHash"] for row in exclusions["selections"])
        saved_label = read(LABEL_RUN / "units" / SAMPLE_ID / "label.json")
        assert saved_label["schema"] == "lifeline-heuristic-distillation-unqualified-label-record-v1"
        assert saved_label["identity"] == json.loads((LABEL_RUN / "protocol.json").read_text(encoding="utf-8"))["integrity"]
        label = saved_label["label"]
        assert label["complete"] is True and label["eligible"] is True and label["selectedPass"] is False
        assert label["legal"] == sorted(sample["legal"]) and len(label["comparisonIndices"]) >= 2
        assert set(label["comparisonIndices"]).issubset(sample["legal"])
        old_manifest = read(ROOT / "local_artifacts/multiplayer-20261022/data-v2/manifest-final.json")
        old_validation = sum(row["samples"] for row in old_manifest["episodes"] if row["split"] == "validation" and row["playerCount"] in (3, 4, 5, 6))
        new_validation = sum(row["split"] == "validation" for row in protocol["selections"])
        assert old_validation == 1368 and new_validation == 24
        total = old_validation + new_validation
        parent_manifest = read(PARENT / "output/manifest.json", sealed=False)
        parent_proof = read(PARENT / "numerical-verification.json", sealed=False)
        assert parent_proof["status"] == "PASS_MULTIPLAYER_TRAINING_NUMERICS"
        assert parent_proof["output_manifest_sha256"] == file_hash(PARENT / "output/manifest.json")
        spec = next(row for row in parent_manifest["models"] if row["id"] == "multiplayer-ultimate-v1")
        asset = (PARENT / "output" / spec["asset"]).resolve()
        assert asset.is_relative_to((PARENT / "output").resolve())
        assert file_hash(asset) == spec["asset_sha256"] == parent_proof["asset_sha256"] == EXPECTED_PARENT
        inputs[str(asset)] = EXPECTED_PARENT
        spec = {**spec, "asset": str(asset)}
        report.update(sampleId=SAMPLE_ID, sampleObservationHash=sample["modelObservationHash"], parentAssetSha256=EXPECTED_PARENT,
            network=spec["network"], floatCount=spec["float_count"], originalValidationMetadataSamples=old_validation,
            plannedNewValidationMetadataSamples=new_validation, targetValidationSamples=total, targetValidationBatches=(total + 3) // 4,
            repeatedTensor=True, sourceSplit="train", costExclusionMatches=0)
        budget()
        entry = ROOT / "web/tools/train-multiplayer-conditional-v2.py"
        loader = importlib.util.spec_from_file_location("calibration_conditional_helpers", entry)
        training = importlib.util.module_from_spec(loader)
        loader.loader.exec_module(training)
        torch, np = training.torch, training.np
        sources = [*training.SOURCES, str(Path(__file__).resolve())]
        report["sourceHashes"] = {str((ROOT / name).resolve()): file_hash(ROOT / name) for name in sources}
        assert torch.cuda.is_available()
        torch.set_num_threads(1)
        torch.set_num_interop_threads(1)
        torch.use_deterministic_algorithms(True)
        torch.backends.cudnn.benchmark = False
        features = np.asarray(sample["features"], dtype=np.float32).reshape(-1, 11)
        assert len(features) == 631
        probabilities = {item["actionIndex"]: item["probability"] for item in label["conditionalTarget"]}
        row = {"features": features, "relations": sample["relations"], "legal": sample["legal"], "comparisonIndices": label["comparisonIndices"],
               "lossTarget": np.asarray([probabilities[index] for index in label["comparisonIndices"]], dtype=np.float32)}
        assert np.isfinite(row["lossTarget"]).all() and abs(float(row["lossTarget"].sum()) - 1) < 1e-5
        model, parent = training.build_model(spec, "cuda"), training.build_model(spec, "cuda")
        parent.eval()
        for parameter in parent.parameters():
            parameter.requires_grad_(False)
        parameters = [parameter for parameter in model.parameters() if parameter.requires_grad]
        optimizer = torch.optim.Adam(parameters, lr=0.0001)
        torch.cuda.reset_peak_memory_stats()
        report.update(nodes=631, trainBatchSize=2, validationBatchSize=4, torchVersion=str(torch.__version__), cudaVersion=torch.version.cuda,
                      cudaDeviceName=torch.cuda.get_device_name(), actualTorchThreads=torch.get_num_threads())
        save()
        for index in range(6):
            budget()
            torch.cuda.synchronize()
            started = time.monotonic()
            selected = [row, row]
            batch = training.make_batch(selected, "cuda")
            model.train()
            logits, _ = model(*batch)
            with torch.no_grad():
                parent_logits, _ = parent(*batch)
            logp, parent_logp = torch.log_softmax(logits, dim=1), torch.log_softmax(parent_logits, dim=1)
            loss = training.policy_losses(logits, selected).mean() + 0.1 * (parent_logp.exp() * (parent_logp - logp)).sum(dim=1).mean()
            assert bool(torch.isfinite(loss))
            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(parameters, 1)
            optimizer.step()
            assert all(bool(torch.isfinite(parameter).all()) for parameter in model.parameters())
            torch.cuda.synchronize()
            elapsed = time.monotonic() - started
            if index == 0:
                report["warmupUpdateSeconds"] = elapsed
            else:
                report["updateSeconds"].append(elapsed)
        report["medianUpdateSeconds"] = statistics.median(report["updateSeconds"])
        report["maxUpdateSeconds"] = max(report["updateSeconds"])
        save()
        model.eval()
        validation_started = time.monotonic()
        with torch.no_grad():
            for offset in range(0, total, 4):
                budget()
                torch.cuda.synchronize()
                started = time.monotonic()
                selected = [row] * min(4, total - offset)
                logits, _ = model(*training.make_batch(selected, "cuda"))
                assert all(value >= 0 for value in training.policy_losses(logits, selected).tolist())
                torch.cuda.synchronize()
                report["validationBatchSeconds"].append(time.monotonic() - started)
                report["completedValidationSamples"] += len(selected)
                if len(report["validationBatchSeconds"]) % 40 == 0:
                    save()
        report["fullRepeatedValidationSeconds"] = time.monotonic() - validation_started
        report["medianValidationBatchSeconds"] = statistics.median(report["validationBatchSeconds"])
        report["maxValidationBatchSeconds"] = max(report["validationBatchSeconds"])
        report["peakCudaAllocatedBytes"] = torch.cuda.max_memory_allocated()
        report["fiveUpdatesPlusValidationSecondsProxy"] = 5 * report["medianUpdateSeconds"] + report["fullRepeatedValidationSeconds"]
        report["labelWorkerAtEnd"] = label_state()
        assert all(file_hash(Path(path)) == expected for path, expected in {**inputs, **report["sourceHashes"]}.items())
        report["inputAndSourceHashesUnchanged"] = True
        report["status"] = "COMPLETE_CALIBRATION_ONLY_REPEATED_TENSOR_PROXY"
        save(final=True)
    except Exception as error:
        report["status"] = "CALIBRATION_BUDGET_EXHAUSTED" if isinstance(error, TimeoutError) else "CALIBRATION_FAILED"
        report["error"] = f"{type(error).__name__}: {error}"
        save(final=True)
        raise
    print(json.dumps({key: report[key] for key in ("status", "elapsedSeconds", "processCpuSeconds", "medianUpdateSeconds",
        "fullRepeatedValidationSeconds", "fiveUpdatesPlusValidationSecondsProxy", "peakCudaAllocatedBytes")}))


if __name__ == "__main__":
    main()
