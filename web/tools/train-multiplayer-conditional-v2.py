"""Versioned conditional-policy refinement; no old experiment is modified.

Real jobs require qualified, audited data plus independent supervision and an
immutable absolute deadline. Fixture mode exercises transactions only.
"""
from __future__ import annotations

import argparse
import copy
import importlib.util
import io
import json
import math
import os
from pathlib import Path
import random
import re
import socket
import sys
import time
import uuid

import numpy as np
import torch

from neural_posttraining_core import ROOT, canonical, digest, file_hash, sha, build_model, export_bytes
from multiplayer_conditional_dataset_v2 import BINDINGS, DatasetError, load_audited_dataset

SOURCES = ["web/tools/train-multiplayer-conditional-v2.py", "web/tools/multiplayer_conditional_dataset_v2.py", "web/tools/neural_posttraining_core.py",
           "web/tools/train-multiplayer-refine.py", "research/iclr2027/lifeline_rl/alphazero/network.py"]
CYCLE = ("late",) * 6 + ("early",) * 3 + ("sac",)
HEX = re.compile(r"^[a-f0-9]{64}$")
# This names the accepted input schema, not permission to train. Real execution
# independently requires exact real-data audit and current device recovery.
# Freeze this source BEFORE recovery, avoiding a post-recovery flag edit.
REAL_DATA_CONTRACT_FINALIZED = True


class FatalError(Exception):
    pass


class ControlledExit(Exception):
    def __init__(self, status):
        self.status = status


def require(condition, message):
    if not condition:
        raise FatalError(message)


def atomic_bytes(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp-" + uuid.uuid4().hex)
    with temporary.open("xb") as stream:
        stream.write(raw)
        stream.flush()
        os.fsync(stream.fileno())
    for attempt in range(8):
        try:
            os.replace(temporary, path)
            return
        except PermissionError:
            if attempt == 7:
                raise
            time.sleep(0.02 * (attempt + 1))


def atomic_json(path, body):
    body = {k: v for k, v in body.items() if k != "integrity"}
    atomic_bytes(path, canonical({**body, "integrity": digest(body)}) + b"\n")


def sealed(path, *, javascript=False):
    value = json.loads(path.read_text(encoding="utf-8"))
    body = {k: v for k, v in value.items() if k != "integrity"}
    expected = sha(json.dumps(body, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()) if javascript else digest(body)
    require(value.get("integrity") == expected, f"Corrupt sealed JSON: {path}")
    return body


def schedule(step):
    """Zero-based step; the schedule has no uncommitted mutable cursor."""
    require(type(step) is int and step >= 0, "Invalid sampler step")
    group = CYCLE[step % 10]
    ordinal = (step // 10) * CYCLE.count(group) + CYCLE[:step % 10].count(group)
    if group == "late":
        return {"group": group, "player": 3 + ordinal % 4, "phase": "early" if ordinal % 5 == 4 else "late"}
    return {"group": group, "player": 3 + ordinal % 4 if group == "early" else 2, "phase": "replay"}


def sampling_counts(step):
    counts = {}
    for index in range(step):
        item = schedule(index)
        key = f"{item['group']}/{item['player']}/{item['phase']}"
        counts[key] = counts.get(key, 0) + 1
    return counts


def load_dataset(directory, exclusion_path, assembly_audit, audit_sha256, *, fixture=False):
    try:
        manifest, rows, files = load_audited_dataset(directory, exclusion_path, assembly_audit, audit_sha256, fixture=fixture)
    except (DatasetError, OSError, KeyError, TypeError, ValueError) as error:
        raise FatalError(str(error)) from error
    for row in rows:
        row["features"] = np.asarray(row["features"], dtype=np.float32)
        row["lossTarget"] = np.asarray(row["lossTarget"], dtype=np.float32)
    return manifest, rows, files


def require_device_recovery(path, config):
    require(path is not None, "Real worker requires a device-specific recovery receipt")
    path = path.resolve()
    require(HEX.fullmatch(config.get("recoveryVerificationSha256", "")) is not None
            and file_hash(path) == config["recoveryVerificationSha256"], "Recovery receipt byte mismatch")
    proof = sealed(path)
    require(proof.get("schema") == "lifeline-conditional-training-fixture-verification-v2"
            and proof.get("fixture") is True and proof.get("mode") == "recovery"
            and proof.get("status") == f"PASS_CONDITIONAL_TRAINING_V2_{config['device'].upper()}_RECOVERY_FIXTURE"
            and proof.get("device") == config["device"] and proof.get("sourceHashesUnchanged") is True,
            "Exact current device recovery status required")
    require(proof.get("torchVersion") == str(torch.__version__), "Recovery Torch runtime mismatch")
    if config["device"] == "cuda":
        require(proof.get("cudaVersion") == torch.version.cuda and proof.get("cudaDeviceName") == torch.cuda.get_device_name(), "Recovery CUDA runtime/device mismatch")
    require(proof.get("sourceHashes") == {source: file_hash(ROOT / source) for source in SOURCES}, "Recovery training source drift")
    require(proof.get("testSha256") == file_hash(ROOT / "web/tools/verify-multiplayer-conditional-v2.py"), "Recovery verifier source drift")
    require(proof.get("supervisionHashes") == {"web/tools/supervise-three-player-job.mjs": file_hash(ROOT / "web/tools/supervise-three-player-job.mjs")}, "Recovery supervisor source drift")
    tested, scope = proof.get("fixtureConfig", {}), proof.get("acceptedConfigScope", {})
    require(tested.get("device") == config["device"] and scope == {
        "threads": tested.get("threads"), "maxBatchSize": tested.get("batchSize"),
        "maxValidationBatchSize": tested.get("validationBatchSize"), "candidateInterval": tested.get("candidateInterval"),
        "maxWorkerWallSeconds": tested.get("workerWallSeconds"), "optimizer": "Adam", "dtype": "float32",
        "samplingCycle": list(CYCLE), "deterministicAlgorithms": True}, "Missing exact recovery configuration scope")
    require(config["threads"] == scope["threads"] and 1 <= config["batchSize"] <= scope["maxBatchSize"]
            and 1 <= config["validationBatchSize"] <= scope["maxValidationBatchSize"]
            and config["candidateInterval"] == scope["candidateInterval"]
            and 10 <= config["workerWallSeconds"] <= scope["maxWorkerWallSeconds"], "Real optimization configuration exceeds recovered scope")
    return path

def select_batch(training, step, rng, batch_size):
    item = schedule(step)
    available = [row for row in training if row["sourceGroup"] == item["group"]
                 and row["playerCount"] == item["player"] and row["phase"] == item["phase"]]
    sizes = sorted({row["gridSize"] for row in available})
    size = sizes[rng.randrange(len(sizes))]
    bucket = [row for row in available if row["gridSize"] == size]
    return [bucket[rng.randrange(len(bucket))] for _ in range(batch_size)]


def make_batch(samples, device):
    batch, nodes = len(samples), max(len(row["features"]) for row in samples)
    features, adjacency = torch.zeros(batch, nodes, 11), torch.zeros(batch, 3, nodes, nodes)
    mask, legal = torch.zeros(batch, nodes, dtype=torch.bool), torch.zeros(batch, nodes + 1, dtype=torch.bool)
    for i, row in enumerate(samples):
        n = len(row["features"])
        features[i, :n] = torch.from_numpy(row["features"])
        mask[i, :n], legal[i, row["legal"]] = True, True
        for relation, neighbor_rows in enumerate(row["relations"]):
            for node, neighbors in enumerate(neighbor_rows):
                if neighbors:
                    adjacency[i, relation, node, neighbors] = 1 / len(neighbors)
    return tuple(value.to(device) for value in (features, adjacency, mask, legal))


def policy_losses(logits, samples):
    # Gather before normalizing: unscored legal logits have no teacher gradient.
    return torch.stack([-(torch.as_tensor(row["lossTarget"], device=logits.device)
                          * torch.log_softmax(logits[i, row["comparisonIndices"]], dim=0)).sum()
                        for i, row in enumerate(samples)])


def evaluate(model, validation, device, batch_size):
    model.eval()
    buckets = {}
    with torch.no_grad():
        for offset in range(0, len(validation), batch_size):
            selected = validation[offset:offset + batch_size]
            logits, _ = model(*make_batch(selected, device))
            losses = policy_losses(logits, selected)
            for row, loss in zip(selected, losses.tolist()):
                key = f"{row['sourceGroup']}/{row['playerCount']}/{row['phase']}/s{row['gridSize']}"
                bucket = buckets.setdefault(key, {"count": 0, "ceSum": 0.0, "coverageSum": 0.0})
                bucket["count"] += 1
                bucket["ceSum"] += loss
                bucket["coverageSum"] += len(row["comparisonIndices"]) / len(row["legal"])
    for bucket in buckets.values():
        bucket["ce"] = bucket["ceSum"] / bucket["count"]
        bucket["coverage"] = bucket["coverageSum"] / bucket["count"]
    macros = {group: sum(b["ce"] for k, b in buckets.items() if k.startswith(group + "/"))
              / sum(k.startswith(group + "/") for k in buckets) for group in ("late", "early")}
    return {"buckets": buckets, "lateConditionalMacroCE": macros["late"], "earlyFullMacroCE": macros["early"]}


def load_parent(output, verification, fixture):
    if not fixture:
        loader = importlib.util.spec_from_file_location("conditional_parent", ROOT / "web/tools/train-multiplayer-refine.py")
        module = importlib.util.module_from_spec(loader)
        loader.loader.exec_module(module)
        provider, files = module.parent_provider(output, verification)
        return next(spec for spec in provider()[0] if spec["id"] == "multiplayer-ultimate-v1"), files
    manifest_path = output / "manifest.json"
    report, manifest = sealed(verification), sealed(manifest_path)
    require(report.get("status") == "FIXTURE_ONLY_CONDITIONAL_PARENT" and report["manifestSha256"] == file_hash(manifest_path), "Invalid fixture parent")
    spec = manifest["model"]
    path = (output / spec["asset"]).resolve()
    require(path.is_relative_to(output) and file_hash(path) == spec["asset_sha256"], "Fixture parent corruption")
    spec["asset"], spec["_manifest"] = str(path), str(manifest_path)
    return spec, [manifest_path, verification, path]


def main():
    raise RuntimeError('Historical product training is retired: new training requires defensive-training-data-v1.mjs, complete minimax depth >=3, two actual opponent rounds, and defensive root-connected cut-chain labels. Frozen old evidence stays unchanged.')
    parser = argparse.ArgumentParser()
    for name in ("run-root", "data-root", "assembly-audit", "config", "cost-exclusions", "parent-output", "parent-verification"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--fixture", action="store_true")
    parser.add_argument("--recovery-verification", type=Path)
    parser.add_argument("--max-new-units", type=int, default=100000)
    args = parser.parse_args()
    run = args.run_root.resolve()
    run.mkdir(parents=True, exist_ok=True)
    config = json.loads(args.config.read_text(encoding="utf-8"))
    require(config.get("schema") == "lifeline-multiplayer-conditional-training-v2" and bool(config.get("fixture")) == args.fixture, "Invalid training config")
    require(args.fixture or REAL_DATA_CONTRACT_FINALIZED,
            "Real conditional training is disabled pending complete qualified labels, exact assembly audit and accepted recovery/parity")
    require(HEX.fullmatch(config.get("assemblyAuditSha256", "")) is not None, "Exact assembly audit byte hash required")
    for key in ("updates", "batchSize", "validationBatchSize", "candidateInterval", "seed", "threads", "workerWallSeconds"):
        require(type(config.get(key)) is int and config[key] > 0, f"Invalid {key}")
    require(config["workerWallSeconds"] <= 300 and 0 < config["learningRate"] < 1 and config["parentKL"] >= 0
            and config["device"] in ("cpu", "cuda") and args.max_new_units >= 0, "Invalid optimization/budget")
    require(all(type(config.get(key, default)) in (int, float) and math.isfinite(config.get(key, default))
                for key, default in (("learningRate", None), ("parentKL", None), ("gradientClip", 1)))
            and config.get("gradientClip", 1) > 0, "Optimizer coefficients must be finite; gradientClip must be positive")
    require(args.fixture or os.environ.get("LIFELINE_SUPERVISOR_ATTEMPT"), "Real training requires independent supervision")
    lease = socket.socket()
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        lease.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    lease.bind(("127.0.0.1", 40000 + int(sha(("conditional-training:" + str(run).lower()).encode())[:8], 16) % 20000))
    lease.listen(1)
    checkpoint, identity, started, new_units = None, None, time.monotonic(), 0

    def progress(status, message=None):
        atomic_json(run / "progress.json", {"status": status, "identity": identity,
                    "progress_units": checkpoint["step"] if checkpoint else 0, "message": message})

    absolute_deadline = None
    try:
        if not args.fixture:
            budget = sealed(run / "absolute-budget.json", javascript=True)
            require(budget.get("noResumeBudgetExtension") is True
                    and budget["jobSha256"] == file_hash(run / "supervised-job.json")
                    and budget["protocolSha256"] == file_hash(run / "protocol.json"), "Absolute budget binding mismatch")
            absolute_deadline = budget["originalDeadlineEpochMs"] / 1000
            require(time.time() < absolute_deadline, "Original absolute budget exhausted")
        device = config["device"]
        require(device != "cuda" or torch.cuda.is_available(), "CUDA unavailable")
        recovery_path = None if args.fixture else require_device_recovery(args.recovery_verification, config)
        os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
        torch.set_num_threads(config["threads"])
        torch.set_num_interop_threads(1)
        torch.use_deterministic_algorithms(True)
        torch.backends.cudnn.benchmark = False
        dataset, rows, files = load_dataset(args.data_root, args.cost_exclusions, args.assembly_audit, config["assemblyAuditSha256"], fixture=args.fixture)
        spec, parent_files = load_parent(args.parent_output.resolve(), args.parent_verification.resolve(), args.fixture)
        files.update({str(path.resolve()): file_hash(path) for path in [args.config, *parent_files, *(ROOT / source for source in SOURCES)]})
        if recovery_path is not None:
            files[str(recovery_path)] = file_hash(recovery_path)
        identity_body = {"schema": "lifeline-conditional-training-identity-v2", "files": files, "fixture": args.fixture,
                         "datasetIdentity": dataset["identity"], "parentAssetSha256": spec["asset_sha256"],
                         "assemblyAuditSha256": config["assemblyAuditSha256"], "teacherVersion": dataset["teacherVersion"],
                         "dataContracts": {name: dataset[name] for name in BINDINGS},
                         "config": config, "torchVersion": str(torch.__version__), "sampler": "6late-3early-1sac; late80percent96plus; players-cycle4"}
        identity = digest(identity_body)
        signatures = {Path(path): (Path(path).stat().st_size, Path(path).stat().st_mtime_ns) for path in files}
        training = [row for row in rows if row["split"] == "train"]
        validation = [row for row in rows if row["split"] == "validation" and row["sourceGroup"] in ("late", "early")]

        def control():
            for marker, status in (("STOP", "STOPPED"), ("PAUSE", "PAUSED")):
                if (run / marker).exists():
                    raise ControlledExit(status)
            require(absolute_deadline is None or time.time() < absolute_deadline, "Original absolute budget exhausted")
            require(all((path.stat().st_size, path.stat().st_mtime_ns) == signature for path, signature in signatures.items()), "Frozen input drift")
            if time.monotonic() - started >= config["workerWallSeconds"] - 3 or new_units >= args.max_new_units:
                raise ControlledExit("YIELDED")

        for temporary in run.rglob("*.tmp-*"):
            if not temporary.name.startswith("interrupted-"):
                os.replace(temporary, temporary.with_name("interrupted-" + temporary.name))
        if (run / "checkpoint.json").exists():
            checkpoint = sealed(run / "checkpoint.json")
            require(checkpoint["identity"] == identity, "Frozen identity mismatch")
        else:
            checkpoint = {"schema": "lifeline-conditional-checkpoint-v2", "identity": identity, "step": 0,
                          "status": "RUNNING", "active": None, "candidates": []}
            atomic_json(run / "identity.json", identity_body)
            atomic_json(run / "checkpoint.json", checkpoint)
        for candidate in checkpoint["candidates"]:
            for key in ("asset", "manifest"):
                require(file_hash(run / candidate[key]) == candidate[key + "Sha256"], "Completed candidate corruption")
        if checkpoint["status"] == "COMPLETE":
            require(file_hash(run / checkpoint["active"]["path"]) == checkpoint["active"]["sha256"], "Completed optimizer corruption")
            require(file_hash(run / "training-receipt.json") == checkpoint["receiptSha256"], "Completed receipt corruption")
            progress("COMPLETE")
            return 0
        torch.manual_seed(config["seed"])
        model, parent = build_model(spec, device), build_model(spec, device)
        parent.eval()
        for parameter in parent.parameters():
            parameter.requires_grad_(False)
        parameters = [parameter for parameter in model.parameters() if parameter.requires_grad]
        optimizer = torch.optim.Adam(parameters, lr=config["learningRate"])
        rng, step, baseline, sample_chain = random.Random(config["seed"]), 0, None, sha(b"")
        if checkpoint["active"]:
            active = checkpoint["active"]
            require(file_hash(run / active["path"]) == active["sha256"], "Optimizer checkpoint corruption")
            state = torch.load(run / active["path"], map_location=device, weights_only=False)
            require(state["identity"] == identity and state["step"] == checkpoint["step"]
                    and state["samplingCounts"] == sampling_counts(state["step"]), "Optimizer/sampler identity mismatch")
            model.load_state_dict(state["model"])
            optimizer.load_state_dict(state["optimizer"])
            rng.setstate(state["pythonRng"])
            torch.set_rng_state(state["torchRng"].cpu())
            if device == "cuda":
                torch.cuda.set_rng_state_all([value.cpu() for value in state["cudaRng"]])
            step, baseline, sample_chain = state["step"], state["baseline"], state["sampleChain"]
        control()
        if baseline is None:
            baseline = evaluate(parent, validation, device, config["validationBatchSize"])

        def export_candidate():
            if any(candidate["step"] == step for candidate in checkpoint["candidates"]):
                return
            control()
            metrics = evaluate(model, validation, device, config["validationBatchSize"])
            raw = export_bytes(model, spec)
            require(sha(raw) != spec["asset_sha256"], "No GNN parameter change")
            directory = run / "candidates" / f"step-{step:06d}"
            asset = directory / "multiplayer-conditional-v2.f32"
            atomic_bytes(asset, raw)
            candidate_spec = {k: copy.deepcopy(v) for k, v in spec.items() if not k.startswith("_")}
            candidate_spec.update(id="multiplayer-ultimate-conditional-v2-candidate", asset=asset.name, asset_sha256=sha(raw), status="TRAINED_NOT_STRENGTH_VERIFIED",
                                  training={"identity": identity, "updates": step, "method": "conditional fixed-candidate distillation",
                                            "parent_asset_sha256": spec["asset_sha256"], "optimizer_reset": True,
                                            "value_head_frozen": True, "pass_head_frozen": True, "simple300_unchanged": True})
            manifest_path = directory / "manifest.json"
            atomic_json(manifest_path, {"schema": "lifeline-conditional-candidate-v2", "fixture": args.fixture,
                        "identity": identity, "step": step, "ultimate": candidate_spec, "validation": metrics})
            checkpoint["candidates"].append({"step": step, "asset": str(asset.relative_to(run)), "assetSha256": sha(raw),
                         "manifest": str(manifest_path.relative_to(run)), "manifestSha256": file_hash(manifest_path), "validation": metrics})
            atomic_json(run / "checkpoint.json", checkpoint)

        if step and (step % config["candidateInterval"] == 0 or step == config["updates"]):
            export_candidate()
        while step < config["updates"]:
            control()
            selected = select_batch(training, step, rng, config["batchSize"])
            batch = make_batch(selected, device)
            model.train()
            logits, _ = model(*batch)
            with torch.no_grad():
                parent_logits, _ = parent(*batch)
            logp, parent_logp = torch.log_softmax(logits, dim=1), torch.log_softmax(parent_logits, dim=1)
            teacher_ce = policy_losses(logits, selected).mean()
            parent_kl = (parent_logp.exp() * (parent_logp - logp)).sum(dim=1).mean()
            objective = teacher_ce + config["parentKL"] * parent_kl
            require(bool(torch.isfinite(objective)), "Nonfinite objective")
            optimizer.zero_grad(set_to_none=True)
            objective.backward()
            torch.nn.utils.clip_grad_norm_(parameters, config.get("gradientClip", 1))
            optimizer.step()
            require(all(bool(torch.isfinite(parameter).all()) for parameter in model.parameters()), "Nonfinite parameter update")
            sample_chain = digest({"previous": sample_chain, "step": step, "samples": [row["sampleId"] for row in selected]})
            step += 1
            state = {"identity": identity, "step": step, "model": model.state_dict(), "optimizer": optimizer.state_dict(),
                     "pythonRng": rng.getstate(), "torchRng": torch.get_rng_state(), "cudaRng": torch.cuda.get_rng_state_all() if device == "cuda" else None,
                     "samplingCounts": sampling_counts(step), "sampleChain": sample_chain, "baseline": baseline,
                     "lastSampleIds": [row["sampleId"] for row in selected], "lastTeacherCE": float(teacher_ce.detach()), "lastParentKL": float(parent_kl.detach())}
            buffer = io.BytesIO()
            torch.save(state, buffer)
            state_path = run / "states" / f"step-{step:06d}-{uuid.uuid4().hex}.pt"
            atomic_bytes(state_path, buffer.getvalue())
            previous = checkpoint["active"]
            checkpoint.update(step=step, active={"path": str(state_path.relative_to(run)), "sha256": file_hash(state_path),
                              "previousPath": previous["path"] if previous else None})
            atomic_json(run / "checkpoint.json", checkpoint)
            new_units += 1
            progress("RUNNING")
            if previous and previous.get("previousPath"):
                retired = (run / previous["previousPath"]).resolve()
                require(retired.is_relative_to((run / "states").resolve()), "Unsafe state retention path")
                retired.unlink(missing_ok=True)
            if args.fixture and config.get("testStepDelayMs"):
                time.sleep(config["testStepDelayMs"] / 1000)
            if step % config["candidateInterval"] == 0 or step == config["updates"]:
                export_candidate()
        best = min(checkpoint["candidates"], key=lambda c: (c["validation"]["lateConditionalMacroCE"], c["step"]))
        atomic_json(run / "training-receipt.json", {"status": "FIXTURE_ONLY_COMPLETE" if args.fixture else "TRAINING_COMPLETE_NOT_STRENGTH_VERIFIED",
                    "identity": identity, "updates": step, "selectedStep": best["step"], "selected": best,
                    "baseline": baseline, "samplingCounts": sampling_counts(step), "sampleChain": sample_chain,
                    "simple300Changed": False, "sourceHashes": {source: files[str((ROOT / source).resolve())] for source in SOURCES},
                    "boundaries": ["Conditional CE and full-legal replay CE are reported separately.", "Full-legal KL is a parent retention term, not an unscored-action teacher label.",
                                   "Loss/continuation completion is not playing strength or browser latency acceptance."]})
        checkpoint.update(status="COMPLETE", receiptSha256=file_hash(run / "training-receipt.json"))
        atomic_json(run / "checkpoint.json", checkpoint)
        progress("COMPLETE")
        return 0
    except ControlledExit as error:
        progress(error.status)
        return 75
    except Exception as error:
        progress("FATAL", str(error))
        print(f"FATAL: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
        return 78
    finally:
        lease.close()


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"FATAL initialization: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
        raise SystemExit(78)
