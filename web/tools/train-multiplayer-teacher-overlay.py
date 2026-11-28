"""Create a new target-only overlay from the selected shipped two-player MLP.

Original trajectories remain immutable. The lightweight baseline's minimax
targets are unchanged. Every new episode is atomic and can be reused on rerun.
"""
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
from neural_posttraining_core import ROOT, ASSETS, available_models, build_model, canonical, digest, file_hash, sha

loader = importlib.util.spec_from_file_location("mptrain", ROOT / "web/tools/train-multiplayer-models.py")
training = importlib.util.module_from_spec(loader)
loader.loader.exec_module(training)


def main():
    raise RuntimeError('Historical product training is retired: new training requires defensive-training-data-v1.mjs, complete minimax depth >=3, two actual opponent rounds, and defensive root-connected cut-chain labels. Frozen old evidence stays unchanged.')
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-root", type=Path, required=True)
    parser.add_argument("--output-root", type=Path, required=True)
    parser.add_argument("--teacher-id", required=True)
    parser.add_argument("--alpha", type=float, default=0.35)
    args = parser.parse_args()
    assert 0 < args.alpha <= 1
    data, output = args.data_root.resolve(), args.output_root.resolve()
    assert data != output and not output.is_relative_to(data), "Overlay must be outside immutable base dataset."
    base = json.loads((data / "manifest.json").read_text(encoding="utf-8"))
    assert base["status"] == "COMPLETE"
    spec = next(s for s in available_models()[0] if s["id"] == args.teacher_id)
    assert spec.get("model_family") in {"dqn", "ppo", "sac", "gail", "gan"}
    torch.set_num_threads(1)
    teacher = build_model(spec, "cpu")
    teacher.eval()
    sources = {str(Path(__file__).resolve().relative_to(ROOT)).replace("\\", "/"): file_hash(Path(__file__)),
               "web/tools/neural_posttraining_core.py": file_hash(ROOT / "web/tools/neural_posttraining_core.py"),
               "web/web前端/ModelFreeAI.js": file_hash(ROOT / "web/web前端/ModelFreeAI.js")}
    for relative in ("web/web前端/tests/verify-multiplayer-teacher-parity.mjs", "web/web前端/GameEngine.js",
                     "web/web前端/AIEngine.js", "web/web前端/AIStateProtocol.js"):
        sources[relative] = file_hash(ROOT / relative)
    protocol = {"schema": "lifeline-multiplayer-mlp-target-overlay-v1", "base_manifest_sha256": file_hash(data / "manifest.json"),
                "base_identity": base["identity"], "teacher_id": spec["id"], "teacher_asset_sha256": spec["asset_sha256"],
                "alpha": args.alpha, "source_hashes": sources, "distribution": "Web ReLU logits conditioned on actual legal placements; PASS excluded"}
    identity = digest(protocol)
    output.mkdir(parents=True, exist_ok=True)
    if (output / "protocol.json").exists():
        assert training.sealed(output / "protocol.json") == protocol, "Frozen overlay protocol changed."
    else:
        training.atomic_json(output / "protocol.json", protocol)
    records, probes, affected = [], [], 0
    for record in base["episodes"]:
        source_path = data / record["path"]
        assert file_hash(source_path) == record["sha256"]
        episode = json.loads(source_path.read_text(encoding="utf-8"))
        if episode["playerCount"] == 2:
            original = copy.deepcopy(episode)
            episode.pop("integrity", None)
            for index, sample in enumerate(episode["samples"]):
                n = len(sample["target"])
                features = np.asarray(sample["features"], dtype=np.float32).reshape(n, 11)
                state = np.zeros(842, dtype=np.float32)
                state[:n * 7] = features[:, :7].reshape(-1)
                state[840] = episode["gridSize"] / 15
                state[841] = features[0, 10]
                legal = sample["legal"]
                with torch.no_grad():
                    logits = teacher(torch.from_numpy(state).unsqueeze(0))[0, legal]
                    probabilities = torch.softmax(logits, dim=0).double().numpy()
                probabilities /= probabilities.sum()
                target = np.asarray(sample["target"], dtype=np.float64) * (1 - args.alpha)
                target[legal] += args.alpha * probabilities
                target /= target.sum()
                assert np.isfinite(target).all() and abs(target.sum() - 1) < 1e-10
                sample["minimaxTarget"] = sample["target"]
                sample["target"] = target.tolist()
                sample["auxiliaryTeacher"] = {"id": spec["id"], "asset_sha256": spec["asset_sha256"], "alpha": args.alpha,
                                               "legalProbabilities": probabilities.tolist()}
                affected += 1
                # Verify all unrelated sample fields remain exactly unchanged.
                check = {k: v for k, v in sample.items() if k not in {"target", "minimaxTarget", "auxiliaryTeacher"}}
                expected = {k: v for k, v in original["samples"][index].items() if k != "target"}
                assert check == expected
                if index in {0, len(episode["samples"]) - 1}:
                    probes.append({"id": f"{episode['id']}/{index}", "state": sample["state"], "legal": legal,
                                   "probabilities": probabilities.tolist()})
            episode["teacherOverlay"] = {"identity": identity, "base_episode_sha256": record["sha256"]}
            body = copy.deepcopy(episode)
            episode["integrity"] = digest(body)
            raw = canonical(episode) + b"\n"
        else:
            raw = source_path.read_bytes()
        path = output / record["path"]
        if path.exists():
            assert path.read_bytes() == raw, "Existing overlay episode differs; preserve evidence and use a new directory."
        else:
            training.atomic_bytes(path, raw)
        records.append({**record, "sha256": sha(raw), "base_sha256": record["sha256"]})
    probe_path = output / "teacher-parity-probes.json"
    training.atomic_bytes(probe_path, canonical({"spec": spec, "asset_path": str(ASSETS / spec["asset"]), "probes": probes}))
    parity_path = output / "teacher-parity.json"
    result = subprocess.run(["node", str(ROOT / "web/web前端/tests/verify-multiplayer-teacher-parity.mjs"), str(probe_path), str(parity_path)],
                            cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert result.returncode == 0, result.stdout + result.stderr
    parity = json.loads(parity_path.read_text(encoding="utf-8"))
    assert parity["status"] == "PASS_MULTIPLAYER_MLP_TEACHER_PARITY"
    manifest = {k: v for k, v in base.items() if k not in {"integrity", "identity", "episodes", "source_hashes"}}
    manifest.update(identity=identity, episodes=records, source_hashes={**base["source_hashes"], **sources},
                    teacherOverlay=protocol, base_manifest_path=str(data / "manifest.json"))
    training.atomic_json(output / "manifest.json", manifest)
    report = {"status": "PASS_MULTIPLAYER_TARGET_OVERLAY", "identity": identity, "base_identity": base["identity"],
              "teacher_id": spec["id"], "teacher_asset_sha256": spec["asset_sha256"], "alpha": args.alpha,
              "modified_two_player_targets": affected, "unchanged_multiplayer_episode_bytes": sum(r["sha256"] == r["base_sha256"] for r in records),
              "all_original_states_masks_actions_and_basic_targets_preserved": True, "whole_trajectory_splits_preserved": True,
              "teacher_parity": parity, "manifest_sha256": file_hash(output / "manifest.json"), "protocol_sha256": file_hash(output / "protocol.json"),
              "command": subprocess.list2cmdline([sys.executable, "-B", str(Path(__file__).resolve()), "--data-root", str(data),
                                                  "--output-root", str(output), "--teacher-id", spec["id"], "--alpha", str(args.alpha)])}
    training.atomic_json(output / "overlay-verification.json", report)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
