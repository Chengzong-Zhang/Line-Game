"""Versioned adapter around frozen v2 numerical helpers and transactions.

The qualified v2 entry is unchanged. This runner adds explicit contract injection
for data/schema/evidence while sharing loss, sampler, batching and parent export.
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
import socket
import sys
import time
import uuid

_BASE_PATH = Path(__file__).resolve().with_name("train-multiplayer-conditional-v2.py")
_spec = importlib.util.spec_from_file_location("frozen_conditional_training_v2", _BASE_PATH)
BASE = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(BASE)
torch, np, ROOT = BASE.torch, BASE.np, BASE.ROOT
sha, digest, file_hash, HEX = BASE.sha, BASE.digest, BASE.file_hash, BASE.HEX
require, ControlledExit = BASE.require, BASE.ControlledExit
atomic_bytes, atomic_json, sealed = BASE.atomic_bytes, BASE.atomic_json, BASE.sealed
build_model, export_bytes, load_parent = BASE.build_model, BASE.export_bytes, BASE.load_parent
select_batch, make_batch, policy_losses = BASE.select_batch, BASE.make_batch, BASE.policy_losses
evaluate, sampling_counts = BASE.evaluate, BASE.sampling_counts


def has_worker_budget(elapsed, worker_wall_seconds, required_remaining_seconds=0):
    return elapsed + required_remaining_seconds < worker_wall_seconds - 3


def checked_evaluate(model, validation, device, batch_size, control):
    """Same BASE metrics and accumulation order, with cooperative batch checks."""
    model.eval()
    buckets = {}
    with torch.no_grad():
        for offset in range(0, len(validation), batch_size):
            control()
            selected = validation[offset:offset + batch_size]
            logits, _ = model(*make_batch(selected, device))
            losses = policy_losses(logits, selected)
            for row, loss in zip(selected, losses.tolist()):
                key = f"{row['sourceGroup']}/{row['playerCount']}/{row['phase']}/s{row['gridSize']}"
                bucket = buckets.setdefault(key, {"count": 0, "ceSum": 0.0, "coverageSum": 0.0})
                bucket["count"] += 1
                bucket["ceSum"] += loss
                bucket["coverageSum"] += len(row["comparisonIndices"]) / len(row["legal"])
    control()
    for bucket in buckets.values():
        bucket["ce"] = bucket["ceSum"] / bucket["count"]
        bucket["coverage"] = bucket["coverageSum"] / bucket["count"]
    macros = {group: sum(b["ce"] for k, b in buckets.items() if k.startswith(group + "/"))
              / sum(k.startswith(group + "/") for k in buckets) for group in ("late", "early")}
    return {"buckets": buckets, "lateConditionalMacroCE": macros["late"], "earlyFullMacroCE": macros["early"]}


def run_training(contract):
    raise RuntimeError('Historical product training is retired: new training requires defensive-training-data-v1.mjs, complete minimax depth >=3, two actual opponent rounds, and defensive root-connected cut-chain labels. Frozen old evidence stays unchanged.')
    """The frozen v2 transaction sequence with explicit versioned boundaries."""
    SOURCES, BINDINGS = contract["sources"], contract["bindings"]
    load_dataset, require_device_recovery = contract["load_dataset"], contract["require_proofs"]
    parser = argparse.ArgumentParser()
    for name in ("run-root", "data-root", "assembly-audit", "config", "cost-exclusions", "parent-output", "parent-verification"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--fixture", action="store_true")
    parser.add_argument("--recovery-verification", type=Path)
    parser.add_argument("--entry-verification", type=Path)
    parser.add_argument("--max-new-units", type=int, default=100000)
    args = parser.parse_args()
    run = args.run_root.resolve()
    run.mkdir(parents=True, exist_ok=True)
    config = json.loads(args.config.read_text(encoding="utf-8"))
    require(config.get("schema") == contract["config_schema"] and config.get("fixture") is args.fixture, "Invalid training config")
    for name, expected in contract["flags"].items():
        require(config.get(name) is expected, f"Invalid candidate-only config flag {name}")
    require(args.fixture or contract["finalized"],
            "Candidate-only real training requires exact unqualified inputs and core/entry verification")
    require(HEX.fullmatch(config.get("assemblyAuditSha256", "")) is not None, "Exact assembly audit byte hash required")
    for key in ("updates", "batchSize", "validationBatchSize", "candidateInterval", "seed", "threads", "workerWallSeconds"):
        require(type(config.get(key)) is int and config[key] > 0, f"Invalid {key}")
    require(config["workerWallSeconds"] <= 300 and 0 < config["learningRate"] < 1 and config["parentKL"] >= 0
            and config["device"] in ("cpu", "cuda") and args.max_new_units >= 0, "Invalid optimization/budget")
    require(all(type(config.get(key, default)) in (int, float) and math.isfinite(config.get(key, default))
                for key, default in (("learningRate", None), ("parentKL", None), ("gradientClip", 1)))
            and config.get("gradientClip", 1) > 0, "Optimizer coefficients must be finite; gradientClip must be positive")
    reserve = config.get("validationReserveSeconds")
    require(type(reserve) in (int, float) and math.isfinite(reserve)
            and 0 < reserve < config["workerWallSeconds"] - 3, "Explicit validation reserve must fit the worker segment")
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
        recovery_path = None if args.fixture else require_device_recovery(args.recovery_verification, args.entry_verification, config)
        os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
        torch.set_num_threads(config["threads"])
        torch.set_num_interop_threads(1)
        torch.use_deterministic_algorithms(True)
        torch.backends.cudnn.benchmark = False
        dataset, rows, files = load_dataset(args.data_root, args.cost_exclusions, args.assembly_audit, config["assemblyAuditSha256"], fixture=args.fixture)
        spec, parent_files = load_parent(args.parent_output.resolve(), args.parent_verification.resolve(), args.fixture)
        files.update({str(path.resolve()): file_hash(path) for path in [args.config, *parent_files, *(ROOT / source for source in SOURCES)]})
        if recovery_path is not None:
            for proof_path in recovery_path:
                files[str(proof_path)] = file_hash(proof_path)
        identity_body = {"schema": contract["identity_schema"], "files": files, "fixture": args.fixture, **contract["flags"],
                         "datasetIdentity": dataset["identity"], "parentAssetSha256": spec["asset_sha256"],
                         "assemblyAuditSha256": config["assemblyAuditSha256"], "teacherVersion": dataset["teacherVersion"],
                         "dataContracts": {name: dataset[name] for name in BINDINGS},
                         "config": config, "torchVersion": str(torch.__version__), "sampler": "6late-3early-1sac; late80percent96plus; players-cycle4"}
        identity = digest(identity_body)
        signatures = {Path(path): (Path(path).stat().st_size, Path(path).stat().st_mtime_ns) for path in files}
        training = [row for row in rows if row["split"] == "train"]
        validation = [row for row in rows if row["split"] == "validation" and row["sourceGroup"] in ("late", "early")]

        def control(requiredRemainingSeconds=0, *, check_files=True):
            for marker, status in (("STOP", "STOPPED"), ("PAUSE", "PAUSED")):
                if (run / marker).exists():
                    raise ControlledExit(status)
            require(absolute_deadline is None or time.time() < absolute_deadline, "Original absolute budget exhausted")
            if check_files:
                require(all((path.stat().st_size, path.stat().st_mtime_ns) == signature for path, signature in signatures.items()), "Frozen input drift")
            if not has_worker_budget(time.monotonic() - started, config["workerWallSeconds"], requiredRemainingSeconds) or new_units >= args.max_new_units:
                raise ControlledExit("YIELDED")

        def evaluate_in_segment(model):
            control(requiredRemainingSeconds=reserve)
            completed_batches = 0

            def batch_control():
                nonlocal completed_batches
                # File identities are checked before/after each full evaluation;
                # checking thousands of immutable files for every batch would
                # dominate inference. Batch checks still observe time and markers.
                control(check_files=False)
                marker = run / "fixture-validation-yield.json"
                if (args.fixture and config.get("testYieldValidationAtStep") == checkpoint["step"]
                        and completed_batches >= config.get("testYieldValidationAfterBatches", float("inf"))
                        and not marker.exists()):
                    atomic_json(marker, {"fixture": True, "step": checkpoint["step"], "completedBatches": completed_batches})
                    raise ControlledExit("YIELDED")
                completed_batches += 1

            result = checked_evaluate(model, validation, device, config["validationBatchSize"], batch_control)
            control()
            return result

        for temporary in run.rglob("*.tmp-*"):
            if not temporary.name.startswith("interrupted-"):
                os.replace(temporary, temporary.with_name("interrupted-" + temporary.name))
        if (run / "checkpoint.json").exists():
            checkpoint = sealed(run / "checkpoint.json")
            require(checkpoint["identity"] == identity, "Frozen identity mismatch")
            require(checkpoint.get("schema") == contract["checkpoint_schema"]
                    and all(checkpoint.get(name) is value for name, value in contract["flags"].items()), "Invalid candidate-only checkpoint")
        else:
            checkpoint = {"schema": contract["checkpoint_schema"], **contract["flags"], "identity": identity, "step": 0,
                          "status": "RUNNING", "active": None, "candidates": []}
            atomic_json(run / "identity.json", identity_body)
            atomic_json(run / "checkpoint.json", checkpoint)
        for candidate in checkpoint["candidates"]:
            for key in ("asset", "manifest"):
                require(file_hash(run / candidate[key]) == candidate[key + "Sha256"], "Completed candidate corruption")
            saved_manifest = sealed(run / candidate["manifest"])
            require(saved_manifest.get("schema") == contract["candidate_schema"]
                    and all(saved_manifest.get(name) is value and saved_manifest["ultimate"].get(name) is value
                            for name, value in contract["flags"].items()), "Invalid candidate-only export")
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
            baseline = evaluate_in_segment(parent)

        def export_candidate():
            if any(candidate["step"] == step for candidate in checkpoint["candidates"]):
                return
            control()
            metrics = evaluate_in_segment(model)
            raw = export_bytes(model, spec)
            require(sha(raw) != spec["asset_sha256"], "No GNN parameter change")
            directory = run / "candidates" / f"step-{step:06d}"
            asset = directory / contract["asset_name"]
            atomic_bytes(asset, raw)
            candidate_spec = {k: copy.deepcopy(v) for k, v in spec.items() if not k.startswith("_")}
            candidate_spec.update(id=contract["candidate_id"], asset=asset.name, asset_sha256=sha(raw), status="TRAINED_UNQUALIFIED_HEURISTIC_CANDIDATE", **contract["flags"],
                                  training={"identity": identity, "updates": step, "method": "unqualified heuristic conditional distillation",
                                            "parent_asset_sha256": spec["asset_sha256"], "optimizer_reset": True,
                                            "value_head_frozen": True, "pass_head_frozen": True, "simple300_unchanged": True})
            manifest_path = directory / "manifest.json"
            atomic_json(manifest_path, {"schema": contract["candidate_schema"], "fixture": args.fixture, **contract["flags"],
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
        atomic_json(run / "training-receipt.json", {"status": "FIXTURE_ONLY_COMPLETE" if args.fixture else "UNQUALIFIED_HEURISTIC_TRAINING_COMPLETE", **contract["flags"],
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

