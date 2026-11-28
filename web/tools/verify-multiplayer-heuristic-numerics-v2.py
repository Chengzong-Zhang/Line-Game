"""Typed unqualified adapter using the unchanged Torch helpers and JS parity.

No training, gameplay evaluation, model selection beyond the saved training
receipt, production asset replacement, or model promotion is performed here.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

import numpy as np
import torch

from multiplayer_heuristic_dataset_v2 import FLAGS, load_audited_dataset, read_sealed
from multiplayer_heuristic_entry_v2 import require_proof_bundle
from neural_posttraining_core import ROOT, build_model, canonical, export_bytes, file_hash, load_asset_state, sha

WORKER = ROOT / "web/tools/train-multiplayer-heuristic-v2.py"
PARENT_ROOT = ROOT / "local_artifacts/multiplayer-20261022/training-rollout-v1/output"
PARENT_ASSET_SHA256 = "34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a"
JS_VERIFIER = ROOT / "web/web前端/tests/verify-multiplayer-model-parity.mjs"
module_spec = importlib.util.spec_from_file_location("unqualified_heuristic_numerical_source", WORKER)
training = importlib.util.module_from_spec(module_spec)
module_spec.loader.exec_module(training)
PHASE_SINK = None
PHASE_STARTED = None


def phase(name, **details):
    """Append durable diagnostics without rewriting an active partial file."""
    if PHASE_SINK is None:
        return
    row = {"phase": name, "elapsedSeconds": time.monotonic() - PHASE_STARTED, **details}
    with PHASE_SINK.open("a", encoding="utf-8") as stream:
        stream.write(json.dumps(row, ensure_ascii=False, allow_nan=False) + "\n")
        stream.flush()
        os.fsync(stream.fileno())


def rehash_bound_files(expected_files, label):
    """Fresh complete reads on every invocation; ordered results, no hash cache."""
    def one(item):
        name, expected = item
        digest = hashlib.sha256()
        with Path(name).open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
        assert digest.hexdigest() == expected, f"{label}: {name}"
        return name

    phase("bound-rehash-start", label=label, files=len(expected_files), threads=8)
    with ThreadPoolExecutor(max_workers=8) as executor:
        names = list(executor.map(one, expected_files.items()))
    assert names == list(expected_files), "Independent rehash omitted/reordered an input"
    phase("bound-rehash-complete", label=label, files=len(names), threads=8)


def check_flags(*values):
    for value in values:
        assert all(value.get(name) is expected for name, expected in FLAGS.items()), "Candidate-only flags changed"


def inside(root, name):
    path = (root / name).resolve()
    assert path != root and path.is_relative_to(root), "Artifact path escapes root"
    return path


def javascript_sources(entry):
    """Bind the verifier's local import graph, including model/engine helpers."""
    pending, result = [entry], {}
    pattern = re.compile(r"(?:\bfrom\s*|\bimport\s*\()\s*['\"](\.[^'\"]+)['\"]")
    while pending:
        path = pending.pop().resolve()
        if str(path) in result:
            continue
        assert path.is_relative_to(ROOT) and path.is_file()
        result[str(path)] = file_hash(path)
        for relative in pattern.findall(path.read_text(encoding="utf-8")):
            target = (path.parent / relative.split("?")[0]).resolve()
            if target.suffix in (".js", ".mjs"):
                pending.append(target)
    return result


def main():
    parser = argparse.ArgumentParser()
    for name in ("run-root", "data-root", "assembly-audit", "cost-exclusions", "parent-output", "parent-verification", "output-dir"):
        parser.add_argument("--" + name, required=True, type=Path)
    parser.add_argument("--candidate-step", type=int)
    parser.add_argument("--device", choices=("cpu", "cuda"), default="cpu")
    parser.add_argument("--wall-seconds", type=int, default=180)
    parser.add_argument("--phase-output", type=Path)
    args = parser.parse_args()
    assert 30 <= args.wall_seconds <= 300
    started = time.monotonic()
    run, output = args.run_root.resolve(), args.output_dir.resolve()
    assert not output.exists(), "Fresh numerical output required; previous evidence is immutable"
    assert not output.is_relative_to((ROOT / "web/web前端/assets").resolve()), "Export is a candidate package, not a production write"
    phase_path = (args.phase_output or output.with_name(output.name + ".phases.jsonl")).resolve()
    assert phase_path != output and not phase_path.is_relative_to(output), "Phase evidence must be outside the fresh candidate output directory"
    assert not phase_path.exists(), "Fresh numerical phase evidence required"
    phase_path.parent.mkdir(parents=True, exist_ok=True)
    with phase_path.open("x", encoding="utf-8"):
        pass
    global PHASE_SINK, PHASE_STARTED
    PHASE_SINK, PHASE_STARTED = phase_path, started
    phase("started", cooperativeBudgetSeconds=args.wall_seconds,
          clockScope="After Python module imports; external timeout must include the complete process")
    source_hashes = {str(ROOT / name): file_hash(ROOT / name) for name in training.SOURCES}
    source_hashes.update(javascript_sources(JS_VERIFIER))
    source_hashes[str(Path(__file__).resolve())] = file_hash(Path(__file__))

    def remaining(maximum):
        value = args.wall_seconds - (time.monotonic() - started)
        assert value > 0, "Numerical verification wall budget exhausted"
        return min(value, maximum)

    checkpoint, identity, receipt = [read_sealed(run / name) for name in ("checkpoint.json", "identity.json", "training-receipt.json")]
    assert checkpoint["schema"] == training.CONTRACT["checkpoint_schema"] and checkpoint["status"] == "COMPLETE"
    assert identity["schema"] == training.CONTRACT["identity_schema"] and identity["fixture"] is False
    identity_hash = training.BASE.digest(identity)
    assert checkpoint["identity"] == receipt["identity"] == identity_hash
    assert file_hash(run / "training-receipt.json") == checkpoint["receiptSha256"]
    assert receipt["status"] == "UNQUALIFIED_HEURISTIC_TRAINING_COMPLETE"
    assert checkpoint["step"] == receipt["updates"] == identity["config"]["updates"] > 0
    check_flags(checkpoint, identity, identity["config"], receipt)
    assert identity["config"]["schema"] == training.CONTRACT["config_schema"]
    assert receipt["samplingCounts"] == training.sampling_counts(receipt["updates"])
    assert file_hash(inside(run, checkpoint["active"]["path"])) == checkpoint["active"]["sha256"]
    rehash_bound_files(identity["files"], "Frozen training input drift before numerical verification")
    remaining(180)
    phase("real-loader-start")
    manifest, loaded_rows, files = load_audited_dataset(args.data_root, args.cost_exclusions, args.assembly_audit,
                                                     identity["assemblyAuditSha256"], fixture=False,
                                                     on_phase=lambda name, details: phase("loader:" + name, **details))
    phase("real-loader-complete", samples=len(loaded_rows))
    assert manifest["identity"] == identity["datasetIdentity"]
    assert all(identity["files"].get(name) == value for name, value in files.items())
    check_flags(manifest, manifest["identityBody"])
    assert identity["dataContracts"] == {name: manifest[name] for name in training.BINDINGS}
    # Recheck the exact source-bound proofs without requiring a CUDA device for
    # a CPU-only numerical inspection of a previously trained CUDA candidate.
    def bound_proof(name):
        paths = [Path(path).resolve() for path, expected in identity["files"].items()
                 if expected == identity["config"][name]]
        assert len(paths) == 1, "Missing or ambiguous bound recovery proof"
        return paths[0]
    core_path, entry_path, _ = require_proof_bundle(bound_proof("recoveryVerificationSha256"),
                                                 bound_proof("entryVerificationSha256"), identity["config"])
    rows = [{**row, "features": np.asarray(row["features"], dtype=np.float32),
             "lossTarget": np.asarray(row["lossTarget"], dtype=np.float32)} for row in loaded_rows]
    assert receipt["selected"] in checkpoint["candidates"] and receipt["selectedStep"] == receipt["selected"]["step"]
    step = args.candidate_step if args.candidate_step is not None else receipt["selectedStep"]
    matches = [row for row in checkpoint["candidates"] if row["step"] == step]
    assert len(matches) == 1 and 0 < step <= checkpoint["step"]
    candidate = matches[0]
    for item in checkpoint["candidates"]:
        for field in ("asset", "manifest"):
            assert file_hash(inside(run, item[field])) == item[field + "Sha256"], "Completed candidate drift"
    candidate_path, asset = inside(run, candidate["manifest"]), inside(run, candidate["asset"])
    document = read_sealed(candidate_path)
    assert document["schema"] == training.CONTRACT["candidate_schema"] and document["fixture"] is False
    assert document["identity"] == identity_hash and document["step"] == step
    spec = document["ultimate"]
    check_flags(document, spec)
    assert spec["id"] == training.CONTRACT["candidate_id"]
    assert spec["status"] == "TRAINED_UNQUALIFIED_HEURISTIC_CANDIDATE" and spec["training"]["updates"] == step
    assert spec["training"]["identity"] == identity_hash
    assert asset == inside(candidate_path.parent, spec["asset"])
    assert file_hash(asset) == spec["asset_sha256"] == candidate["assetSha256"]
    assert args.parent_output.resolve() == PARENT_ROOT.resolve(), "Unexpected selected multiplayer parent path"
    parent, parent_files = training.BASE.load_parent(args.parent_output.resolve(), args.parent_verification.resolve(), False)
    assert parent["asset_sha256"] == PARENT_ASSET_SHA256, "Selected multiplayer parent changed"
    assert parent["asset_sha256"] == identity["parentAssetSha256"] == spec["training"]["parent_asset_sha256"]
    assert all(identity["files"].get(str(path.resolve())) == file_hash(path) for path in parent_files)
    assert parent["network"] == spec["network"] and parent["tensors"] == spec["tensors"]
    parent_state, state = load_asset_state(parent), load_asset_state(spec, asset)
    assert all(torch.isfinite(value).all() for value in state.values())
    changed = [name for name in state if not torch.equal(state[name], parent_state[name])]
    assert any(name.startswith("input_projection.") for name in changed), "No backbone update"
    assert any(name.startswith("point_policy.") for name in changed), "No policy update"
    assert not any(name.startswith(("value_head.", "pass_policy.")) for name in changed), "Unsupervised head parameters changed"
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    model = build_model(parent, "cpu")
    model.load_state_dict(state)
    model.eval()
    assert export_bytes(model, spec) == asset.read_bytes(), "Float32 export does not reproduce the saved candidate bytes"
    validation = [row for row in rows if row["split"] == "validation" and row["sourceGroup"] in ("late", "early")]
    remaining(180)
    phase("saved-candidate-validation-start", samples=len(validation), device="cpu")
    metrics = training.evaluate(model, validation, "cpu", identity["config"]["validationBatchSize"])
    phase("saved-candidate-validation-complete", samples=len(validation), device="cpu")
    remaining(180)
    for key in ("lateConditionalMacroCE", "earlyFullMacroCE"):
        assert abs(metrics[key] - candidate["validation"][key]) < 5e-5, f"Saved validation metric differs: {key}"
    # Use first and last validation sample per source/player/size. Every source
    # state remains bound to the independently audited original episode bytes.
    buckets = {}
    for row in validation:
        buckets.setdefault((row["sourceGroup"], row["playerCount"], row["gridSize"]), []).append(row)
    selected = {row["sampleId"]: row for values in buckets.values() for row in (values[0], values[-1])}
    assert {(row["playerCount"], row["gridSize"]) for row in selected.values()} >= {(players, size) for players in (3, 4, 5, 6) for size in range(5, 16)}
    assert {row["playerCount"] for row in selected.values() if row["sourceGroup"] == "late" and row["ply"] >= 96} == {3, 4, 5, 6}
    cuda_model, gpu_error = None, {"logits": 0.0, "probabilities": 0.0, "value": 0.0}
    if args.device == "cuda":
        assert torch.cuda.is_available()
        import os
        os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
        cuda_model = build_model(parent, "cuda")
        cuda_model.load_state_dict(state)
        cuda_model.eval()
        assert export_bytes(cuda_model, spec) == asset.read_bytes()
    probes, episodes = [], {}
    phase("native-probes-start", samples=len(selected), cuda=args.device == "cuda")
    with torch.no_grad():
        for row in selected.values():
            remaining(180)
            ref = row["sourceRef"]
            if ref["path"] not in episodes:
                assert file_hash(Path(ref["path"])) == ref["sha256"]
                episodes[ref["path"]] = read_sealed(Path(ref["path"]))
            original = episodes[ref["path"]]["samples"][ref["ordinal"]]
            assert original.get("sampleId", row["sampleId"]) == row["sampleId"]
            assert np.array_equal(np.asarray(original["features"], dtype=np.float32).reshape(-1, 11), row["features"])
            assert original["legal"] == row["legal"] and original["relations"] == row["relations"]
            assert "candidateFeatures" in original and original["state"].get("rulesVersion") == "territory-v2"
            logits, value = model(*training.make_batch([row], "cpu"))
            legal = row["legal"]
            probabilities = torch.softmax(logits, dim=1)[0, legal]
            if cuda_model is not None:
                other_logits, other_value = cuda_model(*training.make_batch([row], "cuda"))
                other_probability = torch.softmax(other_logits, dim=1)[0, legal].cpu()
                gpu_error["logits"] = max(gpu_error["logits"], float((other_logits[0, legal].cpu() - logits[0, legal]).abs().max()))
                gpu_error["probabilities"] = max(gpu_error["probabilities"], float((other_probability - probabilities).abs().max()))
                gpu_error["value"] = max(gpu_error["value"], float((other_value.cpu() - value).abs().max()))
            probes.append({"id": row["sampleId"], "state": original["state"], "features": np.asarray(original["features"]).reshape(-1).tolist(),
                "relations": original["relations"], "legal": legal, "candidateFeatures": original["candidateFeatures"],
                "logits": logits[0, legal].tolist(), "probabilities": probabilities.tolist(), "value": float(value[0])})
    assert gpu_error["logits"] < 1e-4 and gpu_error["probabilities"] < 1e-5 and gpu_error["value"] < 1e-4
    phase("native-probes-complete", probes=len(probes))
    output.mkdir(parents=True, exist_ok=False)
    probe_path, parity_path = output / "parity-probes.json", output / "javascript-parity-report.json"
    probe_path.write_bytes(canonical({"spec": spec, "asset_path": str(asset), "probes": probes}))
    phase("node-parity-start", probes=len(probes))
    result = subprocess.run(["node", str(JS_VERIFIER), str(probe_path), str(parity_path)], cwd=ROOT, capture_output=True,
                            text=True, encoding="utf-8", timeout=remaining(180))
    phase("node-parity-exit", exitCode=result.returncode)
    (output / "javascript.stdout.log").write_text(result.stdout, encoding="utf-8")
    (output / "javascript.stderr.log").write_text(result.stderr, encoding="utf-8")
    assert result.returncode == 0, result.stdout + result.stderr
    parity = json.loads(parity_path.read_text(encoding="utf-8"))
    assert parity["status"] == "PASS_MULTIPLAYER_MODEL_PARITY" and parity["assetSha256"] == spec["asset_sha256"]
    assert parity["probes"] == len(probes) and parity["actualEngineLegalMasks"] and parity["statePreserved"]
    exported = copy.deepcopy(spec)
    exported["asset"] = training.CONTRACT["asset_name"]
    (output / exported["asset"]).write_bytes(asset.read_bytes())
    package = {"schema": {"name": "lifeline-multiplayer-runtime", "version": 1}, "models": [exported],
               "selection": {"basis": "explicit saved candidate" if args.candidate_step is not None else "saved conditional validation selection", "step": step},
               **FLAGS, "strength_verified": False, "production_promoted": False,
               "parentLineage": "Continued multiplayer GNN with SAC policy replay; no SAC tensor copying."}
    training.atomic_json(output / "manifest.json", package)
    rehash_bound_files(source_hashes, "Verification source changed during execution")
    rehash_bound_files(identity["files"], "Training input changed during verification")
    assert file_hash(asset) == candidate["assetSha256"] and file_hash(candidate_path) == candidate["manifestSha256"]
    remaining(180)
    report = {"schema": "lifeline-unqualified-heuristic-numerical-verification-v2", "status": "PASS_UNQUALIFIED_HEURISTIC_V2_NUMERICS", **FLAGS,
              "fixture": False, "trainingIdentity": identity_hash, "datasetIdentity": manifest["identity"], "selectedStep": step,
              "assetSha256": spec["asset_sha256"], "outputManifestSha256": file_hash(output / "manifest.json"),
              "assemblyAuditSha256": identity["assemblyAuditSha256"], "sourceHashes": source_hashes,
              "coreRecoveryRef": {"path": str(core_path), "sha256": file_hash(core_path)},
              "entryVerificationRef": {"path": str(entry_path), "sha256": file_hash(entry_path)},
              "heldoutBodiesRead": 0, "parentOutput": str(PARENT_ROOT.resolve()),
              "inputHashes": {str(run / name): file_hash(run / name) for name in ("identity.json", "checkpoint.json", "training-receipt.json")},
              "candidateManifestSha256": file_hash(candidate_path), "parentAssetSha256": parent["asset_sha256"],
              "changedTensorNames": changed, "frozenHeadParametersBitIdentical": True, "float32RoundTripBitIdentical": True,
              "validation": metrics, "javascriptParity": parity, "cpuCudaParity": {"tested": args.device == "cuda", "maxErrors": gpu_error if args.device == "cuda" else None},
              "torchVersion": str(torch.__version__), "cudaVersion": torch.version.cuda,
              "cudaDeviceName": torch.cuda.get_device_name() if args.device == "cuda" else None,
              "elapsedSeconds": time.monotonic() - started, "cooperativeBudgetSeconds": args.wall_seconds,
              "boundInputRehash": {"threads": 8, "chunkBytes": 1048576, "filesPerInputPass": len(identity["files"]),
                                   "independentInputPasses": 2, "fullContentReads": True, "crossPassCache": False},
              "phaseEvidence": str(phase_path),
              "verificationCommand": [sys.executable, *sys.argv],
              "limits": ["Numerical/export/native-state parity on the listed validation probes only; no heldout bodies opened.",
                         "The teacher remains unqualified; heuristic preference distillation is not a calibrated win target.",
                         "Parent is the fixed multiplayer GNN lineage; SAC knowledge enters via existing policy replay labels.",
                         "This uses the actual JavaScript model under Node; browser Worker/Canvas/device scheduling remains a separate gate.",
                         "Frozen head parameters do not imply frozen value/PASS predictions when the backbone changes.",
                         "Wall budget checks are cooperative around Torch operations; execution requires an external process timeout.",
                         "No playing-strength claim, production write, model promotion or four-tier ordering claim."]}
    training.atomic_json(output / "numerical-verification.json", report)
    phase("complete", status=report["status"], probes=len(probes))
    print(json.dumps({"status": report["status"], "probes": len(probes), "device": args.device, "output": str(output)}))


if __name__ == "__main__":
    try:
        main()
    except BaseException as error:
        try:
            phase("failed", errorType=type(error).__name__, error=str(error))
        except Exception:
            pass  # A diagnostic write failure must not mask the original error.
        raise
