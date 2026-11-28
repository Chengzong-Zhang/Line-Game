"""Durable policy distillation from two-player GNN weights and Web minimax data.

Each optimizer update is a transaction. The existing external job supervisor
owns restart/lifetime budgets; this worker owns the scientific state and locks.
No value-head or playing-strength claim is made by the training receipt.
"""
from __future__ import annotations

import argparse
import copy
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

import numpy as np
import torch
from torch import nn

from neural_posttraining_core import (
    ROOT, ASSETS, available_models, build_model, canonical, digest, export_bytes,
    file_hash, sha,
)

SOURCES = [
    "web/tools/train-multiplayer-models.py", "web/tools/neural_posttraining_core.py",
    "research/iclr2027/lifeline_rl/alphazero/network.py",
]


class FatalError(Exception):
    pass


class ControlledExit(Exception):
    def __init__(self, status):
        self.status = status


def atomic_bytes(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp-" + uuid.uuid4().hex)
    with temporary.open("xb") as handle:
        handle.write(raw)
        handle.flush()
        os.fsync(handle.fileno())
    for attempt in range(8):
        try:
            os.replace(temporary, path)
            return
        except PermissionError:
            if attempt == 7:
                raise
            time.sleep(0.02 * (attempt + 1))


def atomic_json(path, body):
    body = {key: value for key, value in body.items() if key != "integrity"}
    atomic_bytes(path, canonical({**body, "integrity": digest(body)}) + b"\n")


def sealed(path):
    value = json.loads(path.read_text(encoding="utf-8"))
    body = {key: item for key, item in value.items() if key != "integrity"}
    if value.get("integrity") != digest(body):
        raise FatalError(f"Corrupt sealed JSON: {path}")
    return body


def load_dataset(directory):
    directory = Path(directory).resolve()
    manifest_path = directory / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("schema") != "lifeline-multiplayer-dataset-v1" or manifest.get("status") != "COMPLETE":
        raise FatalError("Dataset is not a completed multiplayer dataset.")
    if not manifest.get("identity"):
        raise FatalError("Dataset identity missing.")
    samples, files, ids, counts = [], {str(manifest_path): file_hash(manifest_path)}, set(), {}
    for record in manifest["episodes"]:
        path = (directory / record["path"]).resolve()
        if not path.is_relative_to(directory) or record["id"] in ids:
            raise FatalError("Unsafe episode path or duplicate episode ID.")
        ids.add(record["id"])
        raw = path.read_bytes()
        if sha(raw) != record["sha256"]:
            raise FatalError(f"Episode hash corruption: {record['id']}")
        files[str(path)] = sha(raw)
        episode = json.loads(raw)
        if episode["id"] != record["id"] or episode["split"] != record["split"] or episode["split"] not in {"train", "validation"}:
            raise FatalError("Episode identity/split mismatch.")
        size, players = episode["gridSize"], episode["playerCount"]
        if size not in range(5, 16) or players not in range(2, 7):
            raise FatalError("Unsupported board size/player count.")
        if record.get("samples", len(episode["samples"])) != len(episode["samples"]):
            raise FatalError("Episode sample count mismatch.")
        for original in episode["samples"]:
            feature = np.asarray(original["features"], dtype=np.float32)
            target = np.asarray(original["target"], dtype=np.float32)
            n = target.size
            legal = original["legal"]
            if feature.size != n * 11 or not n or feature.ndim not in (1, 2):
                raise FatalError("Invalid observation dimensions.")
            feature = feature.reshape(n, 11)
            if len(set(legal)) != len(legal) or not legal or any(type(x) is not int or x < 0 or x >= n for x in legal):
                raise FatalError("Invalid point-only legal mask.")
            if not np.isfinite(feature).all() or not np.isfinite(target).all() or np.any(target < 0) or abs(float(target.sum()) - 1) > 1e-5:
                raise FatalError("Nonfinite/unnormalized sample target.")
            illegal = np.ones(n, dtype=bool)
            illegal[legal] = False
            if np.any(target[illegal] != 0):
                raise FatalError("Teacher assigns probability to illegal action.")
            relations = original["relations"]
            if len(relations) != 3 or any(len(rows) != n for rows in relations):
                raise FatalError("Invalid relation dimensions.")
            for rows in relations:
                for neighbors in rows:
                    if len(set(neighbors)) != len(neighbors) or any(type(x) is not int or x < 0 or x >= n for x in neighbors):
                        raise FatalError("Invalid adjacency index.")
            candidates = original["candidateFeatures"]
            indices = [item["index"] for item in candidates]
            if len(set(indices)) != len(indices) or set(indices) != set(legal):
                raise FatalError("Linear policy requires features for every legal action.")
            linear_features = np.asarray([item["features"] for item in candidates], dtype=np.float32)
            basic_target = np.asarray(original.get("basicTarget", original["target"]), dtype=np.float32)
            if linear_features.shape != (len(legal), 16) or not np.isfinite(linear_features).all():
                raise FatalError("Invalid 16-feature linear input.")
            if basic_target.shape != (n,) or not np.isfinite(basic_target).all() or np.any(basic_target < 0) or np.any(basic_target[illegal] != 0) or abs(float(basic_target.sum()) - 1) > 1e-5:
                raise FatalError("Invalid basic target.")
            # Discard full trajectory state after validation to bound training RAM.
            samples.append({"features": feature, "target": target, "legal": legal,
                            "relations": relations, "linear_features": linear_features,
                            "linear_target": basic_target[indices], "indices": indices,
                            "split": episode["split"], "episode_id": episode["id"],
                            "size": size, "players": players})
        key = f"{players}/{size}/{episode['split']}"
        counts[key] = counts.get(key, 0) + 1
    if not samples or any(not any(s["split"] == split for s in samples) for split in ("train", "validation")):
        raise FatalError("Missing whole-trajectory training/validation split.")
    return manifest, samples, files, counts


def make_batch(samples, device):
    batch, nodes = len(samples), max(len(sample["target"]) for sample in samples)
    features = torch.zeros(batch, nodes, 11)
    adjacency = torch.zeros(batch, 3, nodes, nodes)
    node_mask = torch.zeros(batch, nodes, dtype=torch.bool)
    legal = torch.zeros(batch, nodes + 1, dtype=torch.bool)
    targets = torch.zeros(batch, nodes + 1)
    for i, sample in enumerate(samples):
        n = len(sample["target"])
        features[i, :n] = torch.from_numpy(sample["features"])
        node_mask[i, :n] = True
        legal[i, sample["legal"]] = True
        targets[i, :n] = torch.from_numpy(sample["target"])
        for relation, rows in enumerate(sample["relations"]):
            for node, neighbors in enumerate(rows):
                if neighbors:
                    adjacency[i, relation, node, neighbors] = 1 / len(neighbors)
    return tuple(value.to(device) for value in (features, adjacency, node_mask, legal, targets))


def log_distribution(model, batch):
    features, adjacency, mask, legal, target = batch
    logits, _ = model(features, adjacency, mask, legal)
    return torch.log_softmax(logits, dim=1), target


def linear_loss(weights, samples, device):
    losses = []
    for sample in samples:
        features = torch.from_numpy(sample["linear_features"]).to(device)
        target = torch.from_numpy(sample["linear_target"]).to(device)
        losses.append(-(target * torch.log_softmax(features @ weights, dim=0)).sum())
    return torch.stack(losses).mean()


def evaluate(model, weights, samples, device, batch_size=4):
    model.eval()
    ce, linear_ce, top1, total = 0.0, 0.0, 0, 0
    by_players = {}
    with torch.no_grad():
        for start in range(0, len(samples), batch_size):
            selected = samples[start:start + batch_size]
            logp, target = log_distribution(model, make_batch(selected, device))
            loss = -(target * logp).sum(dim=1)
            agreement = logp.argmax(dim=1) == target.argmax(dim=1)
            ce += float(loss.sum())
            linear_ce += float(linear_loss(weights, selected, device)) * len(selected)
            top1 += int(agreement.sum())
            total += len(selected)
            for i, sample in enumerate(selected):
                item = by_players.setdefault(str(sample["players"]), {"count": 0, "ce": 0.0, "top1": 0})
                item["count"] += 1
                item["ce"] += float(loss[i])
                item["top1"] += int(agreement[i])
    for item in by_players.values():
        item["ce"] /= item["count"]
        item["top1"] /= item["count"]
    return {"policy_ce": ce / total, "linear_ce": linear_ce / total,
            "teacher_top1_agreement": top1 / total, "samples": total, "by_players": by_players}


def main():
    raise RuntimeError('Historical product training is retired: new training requires defensive-training-data-v1.mjs, complete minimax depth >=3, two actual opponent rounds, and defensive root-connected cut-chain labels. Frozen old evidence stays unchanged.')
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-root", required=True, type=Path)
    parser.add_argument("--data-root", required=True, type=Path)
    parser.add_argument("--config", required=True, type=Path)
    parser.add_argument("--max-seconds", type=float, default=600)
    parser.add_argument("--max-new-units", type=int, default=100000)
    args = parser.parse_args()
    if args.max_seconds <= 0 or args.max_seconds > 3600 or args.max_new_units < 0:
        raise FatalError("Invalid bounded worker budget.")
    run = args.run_root.resolve()
    run.mkdir(parents=True, exist_ok=True)
    port = 40000 + int(sha(("multiplayer-worker:" + str(run).lower()).encode())[:8], 16) % 20000
    lease = socket.socket()
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        lease.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    try:
        lease.bind(("127.0.0.1", port))
        lease.listen(1)
    except OSError as error:
        lease.close()
        raise FatalError(f"Duplicate worker or unavailable lease: {error}")
    checkpoint, identity = None, None
    started, new_units = time.monotonic(), 0

    def progress(status, message=None):
        atomic_json(run / "progress.json", {"status": status, "identity": identity or "initializing",
                    "progress_units": checkpoint["progress_units"] if checkpoint else 0, "message": message})

    def control():
        for marker, status in (("STOP", "STOPPED"), ("PAUSE", "PAUSED")):
            if (run / marker).exists():
                raise ControlledExit(status)
        if time.monotonic() - started >= args.max_seconds or new_units >= args.max_new_units:
            raise ControlledExit("YIELDED")

    try:
        config = json.loads(args.config.read_text(encoding="utf-8"))
        if config.get("schema") != "lifeline-multiplayer-training-v1":
            raise FatalError("Unsupported configuration.")
        for key in ("updates", "batch_size", "seed", "threads", "candidate_interval"):
            if type(config.get(key)) is not int or config[key] <= 0:
                raise FatalError(f"Invalid {key}.")
        if config["device"] not in {"cpu", "cuda"} or not 0 < config["learning_rate"] < 1 or not 0 < config["linear_learning_rate"] < 1 or config["parent_kl"] < 0:
            raise FatalError("Invalid optimizer configuration.")
        device = config["device"]
        if device == "cuda" and not torch.cuda.is_available():
            raise FatalError("CUDA requested but unavailable.")
        os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
        torch.set_num_threads(config["threads"])
        torch.set_num_interop_threads(1)
        torch.use_deterministic_algorithms(True)
        torch.backends.cudnn.benchmark = False
        specs, _ = available_models()
        spec = next((s for s in specs if s["id"] == config["parent_model_id"]), None)
        if spec is None or spec.get("model_kind") not in {"grid_gnn", "topology_gnn"}:
            raise FatalError("Parent must be an existing hash-validated GNN.")
        dataset, samples, dataset_files, counts = load_dataset(args.data_root)
        training = [s for s in samples if s["split"] == "train"]
        validation = [s for s in samples if s["split"] == "validation"]
        source_hashes = {p: file_hash(ROOT / p) for p in SOURCES}
        identity_body = {"source_hashes": source_hashes, "config_sha256": file_hash(args.config),
                         "dataset_identity": dataset["identity"], "dataset_files": dataset_files,
                         "parent_model_id": spec["id"], "parent_asset_sha256": spec["asset_sha256"],
                         "parent_spec_sha256": digest(spec), "device": device, "torch_version": str(torch.__version__)}
        identity = digest(identity_body)
        paths = [ROOT / p for p in SOURCES] + [Path(p) for p in dataset_files] + [args.config.resolve(), ASSETS / spec["asset"], ASSETS / spec["_manifest"]]
        signatures = {p: (p.stat().st_size, p.stat().st_mtime_ns) for p in paths}

        def check_inputs():
            if any((p.stat().st_size, p.stat().st_mtime_ns) != sig for p, sig in signatures.items()):
                raise FatalError("Frozen input changed during training.")

        if (run / "checkpoint.json").exists():
            checkpoint = sealed(run / "checkpoint.json")
            if checkpoint["identity"] != identity:
                raise FatalError("Frozen identity mismatch; use a new run directory.")
        else:
            checkpoint = {"schema": "lifeline-multiplayer-checkpoint-v1", "identity": identity,
                          "progress_units": 0, "active": None, "candidates": [], "status": "RUNNING"}
            atomic_json(run / "identity.json", identity_body)
            atomic_json(run / "checkpoint.json", checkpoint)
        for item in checkpoint["candidates"]:
            for key in ("manifest", "asset"):
                if file_hash(run / item[key]) != item[key + "_sha256"]:
                    raise FatalError("Completed candidate evidence corruption.")
        for temporary in run.rglob("*.tmp-*"):
            os.replace(temporary, temporary.with_name("interrupted-" + temporary.name))
        if checkpoint["status"] == "COMPLETE":
            if checkpoint["active"] and file_hash(run / checkpoint["active"]["path"]) != checkpoint["active"]["sha256"]:
                raise FatalError("Completed optimizer state corruption.")
            if file_hash(run / "candidate-manifest.json") != checkpoint["candidate_manifest_sha256"]:
                raise FatalError("Completed final manifest corruption.")
            progress("COMPLETE")
            return 0
        progress("RUNNING")
        torch.manual_seed(config["seed"])
        model, parent = build_model(spec, device), build_model(spec, device)
        parent.eval()
        for p in parent.parameters():
            p.requires_grad_(False)
        weights = nn.Parameter(torch.zeros(16, device=device))
        model_parameters = [p for p in model.parameters() if p.requires_grad]
        optimizer = torch.optim.Adam(model_parameters, lr=config["learning_rate"])
        linear_optimizer = torch.optim.Adam([weights], lr=config["linear_learning_rate"])
        rng = random.Random(config["seed"])
        step = 0
        baseline = None
        if checkpoint["active"]:
            active = checkpoint["active"]
            state_path = run / active["path"]
            if file_hash(state_path) != active["sha256"]:
                raise FatalError("Checkpoint bytes corruption.")
            state = torch.load(state_path, map_location=device, weights_only=False)
            if state["identity"] != identity or state["step"] != checkpoint["progress_units"]:
                raise FatalError("Checkpoint identity/step corruption.")
            model.load_state_dict(state["model"])
            with torch.no_grad():
                weights.copy_(state["linear_weights"])
            optimizer.load_state_dict(state["optimizer"])
            linear_optimizer.load_state_dict(state["linear_optimizer"])
            rng.setstate(state["python_rng"])
            torch.set_rng_state(state["torch_rng"].cpu())
            if device == "cuda":
                torch.cuda.set_rng_state_all([r.cpu() for r in state["cuda_rng"]])
            step, baseline = state["step"], state["baseline"]
        if baseline is None:
            control()
            baseline = evaluate(parent, weights, validation, device, config.get("validation_batch_size", 4))
        # Size buckets avoid padding a tiny board to a 631-node hexagonal board.
        buckets = {}
        for sample in training:
            buckets.setdefault((sample["players"], sample["size"]), []).append(sample)
        bucket_keys = sorted(buckets)

        def export_candidate():
            nonlocal checkpoint
            if any(c["step"] == step for c in checkpoint["candidates"]):
                return
            check_inputs()
            metrics = evaluate(model, weights, validation, device, config.get("validation_batch_size", 4))
            raw = export_bytes(model, spec)
            if sha(raw) == spec["asset_sha256"]:
                raise FatalError("No GNN update: refusing to call parent weights a trained candidate.")
            directory = run / "candidates" / f"step-{step:06d}"
            asset_path = directory / "multiplayer-ultimate-v1.f32"
            atomic_bytes(asset_path, raw)
            training_info = {"method": "minimax/light-policy trajectory distillation",
                             "identity": identity, "dataset_identity": dataset["identity"], "updates": step,
                             "parent_model_id": spec["id"], "parent_asset_sha256": spec["asset_sha256"],
                             "baseline_validation": baseline, "validation": metrics,
                             "training_samples": len(training), "validation_samples": len(validation),
                             "optimizer_reset": True, "value_head_frozen": True, "pass_head_frozen": True,
                             "source_hashes": source_hashes, "config_sha256": identity_body["config_sha256"]}
            candidate = {k: copy.deepcopy(v) for k, v in spec.items() if not k.startswith("_")}
            candidate.update(id="multiplayer-ultimate-v1", label="Multiplayer GNN policy candidate",
                             asset="multiplayer-ultimate-v1.f32", asset_sha256=sha(raw),
                             parent_model_id=spec["id"], training=training_info,
                             trained_player_counts=sorted({s["players"] for s in training}),
                             supported_player_counts=[3, 4, 5, 6], trained_board_sizes=sorted({s["size"] for s in training}),
                             observation_contract="multiplayer-relative-11-v1", evidence_tier="application-candidate",
                             status="TRAINED_NOT_STRENGTH_VERIFIED", formal_ready=False)
            basic = {"id": "multiplayer-easy-v1", "kind": "linear-16", "weights": weights.detach().cpu().tolist(),
                     "temperature": 1, "training": training_info, "status": "TRAINED_NOT_STRENGTH_VERIFIED"}
            manifest = {"schema": "lifeline-multiplayer-models-v1", "identity": identity, "step": step,
                        "rulesVersion": "territory-v2", "basic": basic, "ultimate": candidate}
            manifest_path = directory / "manifest.json"
            atomic_json(manifest_path, manifest)
            checkpoint["candidates"].append({"step": step, "manifest": str(manifest_path.relative_to(run)).replace("\\", "/"),
                                            "manifest_sha256": file_hash(manifest_path), "asset": str(asset_path.relative_to(run)).replace("\\", "/"),
                                            "asset_sha256": sha(raw), "validation": metrics})
            atomic_json(run / "checkpoint.json", checkpoint)
            print(json.dumps({"candidate_step": step, "validation": metrics}), flush=True)

        # A killed export is recreated from the committed optimizer state.
        if step and (step % config["candidate_interval"] == 0 or step == config["updates"]):
            export_candidate()
        while step < config["updates"]:
            control()
            check_inputs()
            bucket = buckets[bucket_keys[rng.randrange(len(bucket_keys))]]
            selected = [bucket[rng.randrange(len(bucket))] for _ in range(config["batch_size"])]
            batch = make_batch(selected, device)
            model.train()
            logp, target = log_distribution(model, batch)
            with torch.no_grad():
                parent_logp, _ = log_distribution(parent, batch)
            ce = -(target * logp).sum(dim=1).mean()
            kl = (parent_logp.exp() * (parent_logp - logp)).sum(dim=1).mean()
            objective = ce + config["parent_kl"] * kl
            basic_loss = linear_loss(weights, selected, device)
            if not bool(torch.isfinite(objective)) or not bool(torch.isfinite(basic_loss)):
                raise FatalError("Nonfinite optimization objective.")
            optimizer.zero_grad(set_to_none=True)
            linear_optimizer.zero_grad(set_to_none=True)
            objective.backward()
            basic_loss.backward()
            torch.nn.utils.clip_grad_norm_(model_parameters, config.get("gradient_clip", 1))
            torch.nn.utils.clip_grad_norm_([weights], config.get("gradient_clip", 1))
            optimizer.step()
            linear_optimizer.step()
            step += 1
            if any(not bool(torch.isfinite(p).all()) for p in [*model.parameters(), weights]):
                raise FatalError("Nonfinite parameter update.")
            state = {"identity": identity, "step": step, "model": model.state_dict(), "linear_weights": weights.detach(),
                     "optimizer": optimizer.state_dict(), "linear_optimizer": linear_optimizer.state_dict(),
                     "python_rng": rng.getstate(), "torch_rng": torch.get_rng_state(),
                     "cuda_rng": torch.cuda.get_rng_state_all() if device == "cuda" else None, "baseline": baseline,
                     "last_objective": float(objective.detach()), "last_linear_loss": float(basic_loss.detach())}
            buffer = io.BytesIO()
            torch.save(state, buffer)
            state_path = run / "states" / f"step-{step:06d}-{uuid.uuid4().hex}.pt"
            atomic_bytes(state_path, buffer.getvalue())
            previous = checkpoint["active"]
            checkpoint.update(progress_units=step, active={"path": str(state_path.relative_to(run)).replace("\\", "/"),
                              "sha256": file_hash(state_path), "previous_path": previous["path"] if previous else None})
            atomic_json(run / "checkpoint.json", checkpoint)
            new_units += 1
            progress("RUNNING")
            # Retain the most recent two transaction states and every candidate.
            if previous and previous.get("previous_path"):
                retired = (run / previous["previous_path"]).resolve()
                if not retired.is_relative_to((run / "states").resolve()):
                    raise FatalError("Unsafe checkpoint retention path.")
                retired.unlink(missing_ok=True)
            if config.get("test_step_delay_ms", 0):
                time.sleep(config["test_step_delay_ms"] / 1000)
            if step % config["candidate_interval"] == 0 or step == config["updates"]:
                export_candidate()
        best = min(checkpoint["candidates"], key=lambda c: (c["validation"]["policy_ce"], c["step"]))
        selected_manifest = sealed(run / best["manifest"])
        selected_manifest["ultimate"]["asset"] = best["asset"]
        selected_manifest["selection"] = {"basis": "minimum held-out trajectory policy cross entropy; playing strength pending", "step": best["step"]}
        atomic_json(run / "candidate-manifest.json", selected_manifest)
        atomic_json(run / "training-receipt.json", {"status": "TRAINING_COMPLETE_NOT_STRENGTH_VERIFIED",
                    "identity": identity, "source_hashes": source_hashes, "config_sha256": identity_body["config_sha256"],
                    "dataset_identity": dataset["identity"], "updates": step, "candidate_steps": [c["step"] for c in checkpoint["candidates"]],
                    "selected_step": best["step"], "training_samples": len(training), "validation_samples": len(validation),
                    "episode_counts": counts, "baseline": baseline, "selected_validation": best["validation"],
                    "limitations": ["Held-out policy loss is not win rate.", "Truncated trajectories are not terminal outcome labels.",
                                    "Inherited value/pass heads are frozen; backbone updates can change their predictions.",
                                    "Opponent identity is pooled; this encoder does not distinguish individual opponent alliances."]})
        checkpoint.update(status="COMPLETE", candidate_manifest_sha256=file_hash(run / "candidate-manifest.json"))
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
    except FatalError as error:
        print(f"FATAL: {error}", file=sys.stderr)
        raise SystemExit(78)
