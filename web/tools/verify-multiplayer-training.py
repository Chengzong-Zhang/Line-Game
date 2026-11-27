"""Independently inspect trained bytes and check actual JavaScript GNN parity."""
from __future__ import annotations
import argparse
import copy
import importlib.util
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
import torch

from neural_posttraining_core import ROOT, available_models, build_model, canonical, file_hash, load_asset_state

loader = importlib.util.spec_from_file_location("mptrain", ROOT / "web/tools/train-multiplayer-models.py")
training = importlib.util.module_from_spec(loader)
loader.loader.exec_module(training)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-root", required=True, type=Path)
    parser.add_argument("--data-root", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--candidate-step", type=int)
    args = parser.parse_args()
    run, output = args.run_root.resolve(), args.output_dir.resolve()
    checkpoint = training.sealed(run / "checkpoint.json")
    assert checkpoint["status"] == "COMPLETE", "Training incomplete."
    identity = training.sealed(run / "identity.json")
    assert checkpoint["identity"] == training.digest(identity), "Training identity corruption."
    for relative, expected in identity["source_hashes"].items():
        assert file_hash(ROOT / relative) == expected, "Frozen training source drift."
    for filename, expected in identity["dataset_files"].items():
        assert file_hash(Path(filename)) == expected, "Frozen dataset corruption."
    assert file_hash(run / checkpoint["active"]["path"]) == checkpoint["active"]["sha256"]
    assert file_hash(run / "candidate-manifest.json") == checkpoint["candidate_manifest_sha256"]
    final_manifest = training.sealed(run / "candidate-manifest.json")
    step = args.candidate_step or final_manifest["selection"]["step"]
    candidate = next(c for c in checkpoint["candidates"] if c["step"] == step)
    assert file_hash(run / candidate["manifest"]) == candidate["manifest_sha256"]
    manifest = training.sealed(run / candidate["manifest"])
    spec, basic = manifest["ultimate"], manifest["basic"]
    asset_path = run / candidate["asset"]
    assert file_hash(asset_path) == spec["asset_sha256"] == candidate["asset_sha256"]
    assert spec["training"]["updates"] == basic["training"]["updates"] == step > 0
    parent_spec = next(s for s in available_models()[0] if s["id"] == spec["parent_model_id"])
    parent_state = load_asset_state(parent_spec)
    state = load_asset_state(spec, asset_path)
    changed = [name for name in state if not torch.equal(state[name], parent_state[name])]
    assert changed and any(name.startswith("input_projection.") for name in changed), "Backbone was not trained."
    assert any(name.startswith("point_policy.") for name in changed), "Policy head was not trained."
    assert not any(name.startswith(("value_head.", "pass_policy.")) for name in changed), "Unsupervised heads changed."
    assert all(torch.isfinite(value).all() for value in state.values())
    assert len(basic["weights"]) == 16 and all(np.isfinite(basic["weights"])) and any(abs(x) > 1e-7 for x in basic["weights"])
    assert spec["asset_sha256"] != parent_spec["asset_sha256"]
    torch.set_num_threads(1)
    model = build_model(parent_spec, "cpu")
    model.load_state_dict(state)
    model.eval()
    dataset, samples, _, counts = training.load_dataset(args.data_root)
    train_ids = {s["episode_id"] for s in samples if s["split"] == "train"}
    val_ids = {s["episode_id"] for s in samples if s["split"] == "validation"}
    assert not train_ids.intersection(val_ids), "Trajectory split leak."
    assert {s["players"] for s in samples} >= {2, 3, 4, 5, 6}
    assert {(s["players"], s["size"], s["split"]) for s in samples} == {
        (players, size, split) for players in range(2, 7) for size in range(5, 16)
        for split in ("train", "validation")}, "Missing player/size/split coverage."
    validation = [s for s in samples if s["split"] == "validation"]
    validation_metrics = training.evaluate(model, torch.tensor(basic["weights"]), validation, "cpu")
    assert abs(validation_metrics["policy_ce"] - candidate["validation"]["policy_ce"]) < 5e-5
    probe_path = run / "parity-probes.json"
    probes, state_splits = [], {}
    with torch.no_grad():
        for record in dataset["episodes"]:
            episode = json.loads((args.data_root / record["path"]).read_text(encoding="utf-8"))
            for original in episode["samples"]:
                state_splits.setdefault(training.digest(original["state"]), set()).add(episode["split"])
            if episode["split"] != "validation" or episode["playerCount"] < 3:
                continue
            # Beginning and final sampled state cover every size/player-count cell.
            for index in sorted({0, len(episode["samples"]) - 1}):
                original = episode["samples"][index]
                sample = {"features": np.asarray(original["features"], dtype=np.float32).reshape(-1, 11),
                          "target": np.asarray(original["target"], dtype=np.float32), "legal": original["legal"],
                          "relations": original["relations"]}
                batch = training.make_batch([sample], "cpu")
                logits, value = model(*batch[:4])
                probabilities = torch.softmax(logits, dim=1)[0]
                probes.append({"id": f"{episode['id']}/{index}", "state": original["state"],
                               "features": np.asarray(original["features"]).reshape(-1).tolist(), "relations": original["relations"],
                               "legal": original["legal"], "candidateFeatures": original["candidateFeatures"],
                               "logits": logits[0, original["legal"]].tolist(), "probabilities": probabilities[original["legal"]].tolist(),
                               "value": float(value[0])})
    probe_path.write_bytes(canonical({"spec": spec, "basic": basic, "asset_path": str(asset_path), "probes": probes}))
    parity_report_path = run / "javascript-parity-report.json"
    result = subprocess.run(["node", str(ROOT / "web/web前端/tests/verify-multiplayer-model-parity.mjs"), str(probe_path), str(parity_report_path)],
                            cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=180)
    assert result.returncode == 0, result.stdout + result.stderr
    parity = json.loads(parity_report_path.read_text(encoding="utf-8"))
    assert parity["status"] == "PASS_MULTIPLAYER_MODEL_PARITY"
    output.mkdir(parents=True, exist_ok=True)
    public_spec = copy.deepcopy(spec)
    public_spec["asset"] = "multiplayer-ultimate-v1.f32"
    public_spec["parent_asset_sha256"] = parent_spec["asset_sha256"]
    public_spec["status"] = "TRAINED_NUMERICALLY_VERIFIED_STRENGTH_PENDING"
    basic = copy.deepcopy(basic)
    basic["status"] = "TRAINED_NUMERICALLY_VERIFIED_STRENGTH_PENDING"
    production_manifest = {"schema": {"name": "lifeline-multiplayer-runtime", "version": 1},
                           "rulesVersion": "territory-v2", "models": [basic, public_spec],
                           "selection": ({"basis": "explicit candidate-stage verification", "step": step}
                                         if args.candidate_step else final_manifest["selection"]), "strength_verified": False}
    training.atomic_bytes(output / public_spec["asset"], asset_path.read_bytes())
    training.atomic_json(output / "manifest.json", production_manifest)
    report = {"status": "PASS_MULTIPLAYER_TRAINING_NUMERICS", "training_identity": checkpoint["identity"], "selected_step": step,
              "dataset_identity": dataset["identity"], "parent_model_id": parent_spec["id"], "parent_asset_sha256": parent_spec["asset_sha256"],
              "asset_sha256": spec["asset_sha256"], "asset_bytes": asset_path.stat().st_size,
              "changed_tensor_count": len(changed), "changed_tensors": changed,
              "frozen_heads_bit_identical": True, "all_parameters_finite": True,
              "independent_trajectory_splits": {"train": len(train_ids), "validation": len(val_ids)},
              "shared_serialized_states_across_splits": sum(len(splits) > 1 for splits in state_splits.values()),
              "validation_scope": "Whole trajectories held out; this is not a claim that every validation position is unseen.",
              "baseline_validation": spec["training"]["baseline_validation"], "validation": validation_metrics,
              "javascript_parity": parity, "output_manifest_sha256": file_hash(output / "manifest.json"),
              "source_hashes": {"web/tools/verify-multiplayer-training.py": file_hash(Path(__file__)),
                                "web/web前端/tests/verify-multiplayer-model-parity.mjs": file_hash(ROOT / "web/web前端/tests/verify-multiplayer-model-parity.mjs")},
              "strength_status": "NOT_ESTABLISHED_BY_NUMERICAL_CHECKS",
              "verification_command": subprocess.list2cmdline([sys.executable, "-B", str(Path(__file__).resolve()), "--run-root", str(run), "--data-root", str(args.data_root.resolve()), "--output-dir", str(output)])}
    training.atomic_json(run / "numerical-verification.json", report)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
