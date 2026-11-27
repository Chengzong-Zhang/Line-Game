"""Small fixture checks for conditional loss, sampler and update transactions.

Fixtures use six-node synthetic graphs and a four-channel GNN. They do not
generate gameplay labels, claim teacher quality or qualify a real CUDA run.
"""
from __future__ import annotations

import argparse
import copy
import importlib.util
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import time

import numpy as np
import torch
from neural_posttraining_core import ROOT, canonical, digest, file_hash, sha, export_bytes
from lifeline_rl.alphazero.network import NetworkConfig, build_policy_value_network

SCRIPT = ROOT / "web/tools/train-multiplayer-conditional-v1.py"
loader = importlib.util.spec_from_file_location("conditional_training", SCRIPT)
training = importlib.util.module_from_spec(loader)
loader.loader.exec_module(training)


def fixture(root):
    parent, data = root / "parent", root / "data"
    parent.mkdir(parents=True)
    data.mkdir()
    torch.manual_seed(192)
    model = build_policy_value_network("topology_gnn", NetworkConfig(hidden_channels=4, message_passing_layers=1))
    tensors, offset = [], 0
    for name, tensor in model.state_dict().items():
        tensors.append({"name": name, "offset": offset, "length": tensor.numel(), "shape": list(tensor.shape)})
        offset += tensor.numel()
    spec = {"id": "conditional-fixture-parent", "model_kind": "topology_gnn", "network": {"hidden_channels": 4, "message_passing_layers": 1},
            "tensors": tensors, "float_count": offset, "asset": "parent.f32"}
    raw = export_bytes(model, spec)
    (parent / "parent.f32").write_bytes(raw)
    spec["asset_sha256"] = sha(raw)
    training.atomic_json(parent / "manifest.json", {"schema": "conditional-fixture-parent-v1", "model": spec})
    training.atomic_json(parent / "verification.json", {"status": "FIXTURE_ONLY_CONDITIONAL_PARENT", "manifestSha256": file_hash(parent / "manifest.json")})
    excluded = {"schema": "lifeline-teacher-cost-fit-exclusions-v1", "selections": [
        {"sampleId": f"cost-{p}", "modelObservationHash": sha(f"cost-{p}".encode())} for p in (3, 4, 5, 6)]}
    exclusion = root / "cost-exclusions.json"
    exclusion.write_text(json.dumps({**excluded, "integrity": sha(json.dumps(excluded, ensure_ascii=False, separators=(",", ":")).encode())}), encoding="utf-8")
    records = []
    for split in ("train", "validation"):
        groups = [("late", p, phase) for p in (3, 4, 5, 6) for phase in ("early", "late")]
        groups += [("early", p, "replay") for p in (3, 4, 5, 6)]
        if split == "train":
            groups += [("sac", 2, "replay")]
        for group, player, phase in groups:
            episode_id = f"fixture-{group}-{player}-{phase}-{split}"
            samples = []
            for replica in range(2):
                sample_id = episode_id + f"-{replica}"
                features = [[1, i % 2, 0, (i + player) % 2, 0, i / 5, replica / 2, float(i in (0, 5)), 0, 0, 0] for i in range(6)]
                relations = [[[j for j in (i - 1, i + 1) if 0 <= j < 6] for i in range(6)], [[] for _ in range(6)], [[] for _ in range(6)]]
                sample = {"sampleId": sample_id, "modelObservationHash": sha(sample_id.encode()), "sourceGroup": group,
                          "playerCount": player, "gridSize": 15 if group == "late" else 5, "features": features,
                          "relations": relations, "legal": [0, 1, 2, 3, 4, 5], "ply": 96 if phase == "late" else 32}
                if group == "late":
                    source = sha((sample_id + "-source").encode())
                    sample["teacherSourceIdentity"] = source
                    sample["conditionalLabel"] = {"schema": "lifeline-fixed-candidate-label-v1", "complete": True, "eligible": True,
                        "selectedPass": False, "comparisonIndices": [1, 4], "comparisonMask": [False, True, False, False, True, False],
                        "legal": sample["legal"], "sourceIdentity": source, "teacherIdentity": sha(b"fixture-teacher"),
                        "conditionalTarget": [{"actionIndex": 1, "probability": 0.75}, {"actionIndex": 4, "probability": 0.25}]}
                else:
                    sample["target"] = [0.1, 0.3, 0.1, 0.1, 0.3, 0.1]
                samples.append(sample)
            path = data / "episodes" / (episode_id + ".json")
            training.atomic_json(path, {"id": episode_id, "split": split, "samples": samples})
            records.append({"id": episode_id, "split": split, "samples": len(samples), "path": str(path.relative_to(data)), "sha256": file_hash(path)})
    manifest = {"schema": "lifeline-multiplayer-conditional-dataset-v1", "fixture": True, "status": "FIXTURE_ONLY",
                "identity": digest(records), "costExclusionsSha256": file_hash(exclusion), "episodes": records}
    training.atomic_json(data / "manifest.json", manifest)
    config = {"schema": "lifeline-multiplayer-conditional-training-v1", "fixture": True, "updates": 12, "batchSize": 2,
              "validationBatchSize": 4, "candidateInterval": 5, "seed": 8741, "threads": 1, "device": "cpu",
              "workerWallSeconds": 60, "learningRate": 0.0003, "parentKL": 0.1, "gradientClip": 1, "testStepDelayMs": 100}
    config_path = root / "config.json"
    config_path.write_bytes(canonical(config))
    return data, exclusion, parent, config_path, config


def equal(left, right):
    if isinstance(left, torch.Tensor):
        return torch.equal(left, right)
    if isinstance(left, dict):
        return left.keys() == right.keys() and all(equal(left[k], right[k]) for k in left)
    if isinstance(left, (list, tuple)):
        return len(left) == len(right) and all(equal(a, b) for a, b in zip(left, right))
    return left == right


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--mode", choices=("unit", "recovery"), default="unit")
    args = parser.parse_args()
    root, output = args.root.resolve(), args.output.resolve()
    assert not root.exists() and not output.exists(), "Use fresh evidence paths"
    root.mkdir(parents=True)
    data, exclusions, parent, config_path, config = fixture(root)
    cases, processes, started = [], [], time.monotonic()
    report = {"status": "RUNNING", "mode": args.mode, "fixtureRoot": str(root), "cases": cases,
              "sourceHashes": {source: file_hash(ROOT / source) for source in training.SOURCES},
              "testSha256": file_hash(Path(__file__)), "boundaries": ["Six-node synthetic four-channel GNN fixture only; no game data.",
                 "CPU transaction checks do not qualify real CUDA training or establish strength.",
                 "Actual launch still needs a new preparation gate with canonical data, qualified teachers and unchanged absolute deadline."]}

    def save():
        training.atomic_json(output.with_suffix(".partial.json"), report)

    def passed(name):
        cases.append(name)
        save()

    save()
    _, rows, _ = training.load_dataset(data, exclusions, fixture=True)
    logits = torch.tensor([[2.0, 9.0, -1.0, 5.0]], requires_grad=True)
    sample = {"comparisonIndices": [0, 2], "lossTarget": np.array([0.4, 0.6], dtype=np.float32)}
    loss = training.policy_losses(logits, [sample]).sum()
    loss.backward()
    assert logits.grad[0, 1].item() == logits.grad[0, 3].item() == 0
    changed = logits.detach().clone()
    changed[0, 1], changed[0, 3] = 1e6, -1e6
    assert torch.equal(training.policy_losses(changed, [sample]), loss.detach().reshape(1))
    expected = -(torch.tensor([0.4, 0.6]) * torch.log_softmax(torch.tensor([2.0, -1.0]), dim=0)).sum()
    assert torch.equal(expected, loss.detach())
    passed("conditional-CE-normalizes-only-compared-actions-and-zero-uncompared-gradient")
    counts = training.sampling_counts(400)
    assert sum(v for k, v in counts.items() if k.startswith("late/")) == 240
    assert sum(v for k, v in counts.items() if k.startswith("early/")) == 120
    assert sum(v for k, v in counts.items() if k.startswith("sac/")) == 40
    for p in (3, 4, 5, 6):
        assert counts[f"late/{p}/late"] == 48 and counts[f"late/{p}/early"] == 12 and counts[f"early/{p}/replay"] == 30
    passed("exact-400-update-6-3-1-and-80percent-late96plus-balanced-player-schedule")
    manifest_path = data / "manifest.json"
    manifest_bytes = manifest_path.read_bytes()
    manifest = training.sealed(manifest_path)
    first = data / manifest["episodes"][0]["path"]
    original_bytes = first.read_bytes()
    original = training.sealed(first)

    def rejected(name, mutate, fragment):
        episode = copy.deepcopy(original)
        manifest_copy = copy.deepcopy(manifest)
        mutate(episode, manifest_copy)
        training.atomic_json(first, episode)
        manifest_copy["episodes"][0]["sha256"] = file_hash(first)
        training.atomic_json(manifest_path, manifest_copy)
        try:
            training.load_dataset(data, exclusions, fixture=True)
        except training.FatalError as error:
            assert fragment in str(error), str(error)
        else:
            raise AssertionError(name + " was accepted")
        finally:
            first.write_bytes(original_bytes)
            manifest_path.write_bytes(manifest_bytes)
        passed(name)

    rejected("fixed-cost-sample-ID-rejected", lambda e, m: e["samples"][0].update(sampleId="cost-3"), "Cost calibration")
    rejected("fixed-cost-observation-hash-rejected", lambda e, m: e["samples"][0].update(modelObservationHash=sha(b"cost-4")), "Cost calibration")
    rejected("duplicate-comparison-rejected", lambda e, m: e["samples"][0]["conditionalLabel"].update(comparisonIndices=[1, 1]), "comparison set")
    rejected("mask-mismatch-rejected", lambda e, m: e["samples"][0]["conditionalLabel"].update(comparisonMask=[True] * 6), "mask/index")
    rejected("ineligible-PASS-teacher-rejected", lambda e, m: e["samples"][0]["conditionalLabel"].update(selectedPass=True), "ineligible")
    rejected("teacher-source-mismatch-rejected", lambda e, m: e["samples"][0].update(teacherSourceIdentity=sha(b"wrong-source")), "source join")
    def heldout(episode, manifest):
        episode["split"] = manifest["episodes"][0]["split"] = "heldout"
    rejected("heldout-input-rejected", heldout, "Heldout")

    def command(run, *extra):
        return [sys.executable, "-B", str(SCRIPT), "--fixture", "--run-root", str(run), "--data-root", str(data),
                "--cost-exclusions", str(exclusions), "--config", str(config_path), "--parent-output", str(parent),
                "--parent-verification", str(parent / "verification.json"), *extra]

    def invoke(run, *extra):
        result = subprocess.run(command(run, *extra), cwd=ROOT, capture_output=True, text=True, timeout=30)
        return result.returncode, result.stdout + result.stderr

    def await_step(run, process, target):
        deadline = time.monotonic() + 25
        while process.poll() is None and time.monotonic() < deadline:
            try:
                checkpoint = training.sealed(run / "checkpoint.json")
                if checkpoint["step"] == target:
                    return checkpoint
            except (OSError, ValueError):
                pass
            time.sleep(0.01)
        raise AssertionError("Worker did not reach requested committed sampler boundary")

    def state(run):
        checkpoint = training.sealed(run / "checkpoint.json")
        return checkpoint, torch.load(run / checkpoint["active"]["path"], map_location="cpu", weights_only=False)

    try:
        if args.mode == "recovery":
            clean, resumed = root / "clean", root / "resumed"
            process = subprocess.Popen(command(resumed), cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            processes.append(process)
            interrupted = await_step(resumed, process, 10)
            saved_candidates = {candidate["manifest"]: (resumed / candidate["manifest"]).read_bytes() for candidate in interrupted["candidates"]}
            process.kill()
            process.wait(timeout=10)
            temporary = resumed / "states" / "partial.pt.tmp-fixture"
            temporary.write_bytes(b"incomplete optimizer state")
            code, details = invoke(resumed)
            assert code == 0, details
            code, details = invoke(clean)
            assert code == 0, details
            a, sa = state(resumed)
            b, sb = state(clean)
            assert equal(sa, sb), "Restored model/optimizer/RNG/sampler state differs"
            assert not temporary.exists() and temporary.with_name("interrupted-" + temporary.name).exists()
            assert all((resumed / path).read_bytes() == raw for path, raw in saved_candidates.items())
            assert [c["assetSha256"] for c in a["candidates"]] == [c["assetSha256"] for c in b["candidates"]]
            passed("actual-kill-at-6-3-1-cycle-boundary-resume-bit-identical-model-optimizer-RNG-sampler")
            passed("half-write-quarantined-and-completed-candidates-byte-preserved")
            mtime = (resumed / a["active"]["path"]).stat().st_mtime_ns
            code, details = invoke(resumed)
            assert code == 0 and mtime == (resumed / a["active"]["path"]).stat().st_mtime_ns, details
            assert temporary.with_name("interrupted-" + temporary.name).exists(), "Previously quarantined evidence moved again"
            passed("completed-job-does-not-retrain")
            controls = root / "controls"
            controls.mkdir()
            for marker, status in (("PAUSE", "PAUSED"), ("STOP", "STOPPED")):
                (controls / marker).write_text("fixture control", encoding="utf-8")
                code, details = invoke(controls)
                assert code == 75 and training.sealed(controls / "progress.json")["status"] == status, details
                (controls / marker).unlink()
            code, details = invoke(controls, "--max-new-units", "0")
            assert code == 75 and training.sealed(controls / "progress.json")["status"] == "YIELDED", details
            passed("pause-stop-and-normal-segment-yield")
            guard = socket.socket()
            if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                guard.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            guard.bind(("127.0.0.1", 40000 + int(sha(("conditional-training:" + str(controls).lower()).encode())[:8], 16) % 20000))
            guard.listen(1)
            try:
                code, details = invoke(controls)
                assert code == 78, details
            finally:
                guard.close()
            passed("duplicate-worker-lease-rejected")
            state_path = resumed / a["active"]["path"]
            raw = state_path.read_bytes()
            state_path.write_bytes(raw[:-1] + bytes([raw[-1] ^ 1]))
            code, details = invoke(resumed)
            assert code == 78 and "corruption" in details, details
            state_path.write_bytes(raw)
            config_path.write_bytes(canonical({**config, "learningRate": 0.0004}))
            code, details = invoke(resumed)
            assert code == 78 and "identity mismatch" in details, details
            config_path.write_bytes(canonical(config))
            passed("optimizer-corruption-and-config-drift-rejected")
            supervised = root / "supervised"
            supervised.mkdir()
            job_path = supervised / "supervised-job.json"
            job_path.write_bytes(canonical({"schema": "lifeline-supervised-job-v1", "run_root": str(supervised), "cwd": str(ROOT),
                "command": command(supervised), "identity_files": [str(SCRIPT), str(config_path), str(data / "manifest.json")],
                "max_wall_seconds": 90, "worker_wall_seconds": 60, "max_restarts": 3, "max_no_progress_exits": 3,
                "stop_grace_seconds": 2, "poll_ms": 60}))
            supervisor = subprocess.Popen(["node", str(ROOT / "web/tools/supervise-three-player-job.mjs"), "--job", str(job_path)],
                cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            processes.append(supervisor)
            await_step(supervised, supervisor, 10)
            launch = json.loads((supervised / "worker-1.launch.json").read_text(encoding="utf-8"))
            if os.name == "nt":
                import ctypes
                handle = ctypes.windll.kernel32.OpenProcess(1, False, launch["worker_pid"])
                assert handle and ctypes.windll.kernel32.TerminateProcess(handle, 91)
                ctypes.windll.kernel32.CloseHandle(handle)
            else:
                import signal
                os.kill(launch["worker_pid"], signal.SIGKILL)
            assert supervisor.wait(timeout=40) == 0
            _, recovered = state(supervised)
            assert equal(recovered, sb)
            supervisor_state = json.loads((supervised / "supervisor-state.json").read_text(encoding="utf-8"))
            assert supervisor_state["status"] == "COMPLETE" and supervisor_state["attempts"] >= 2
            passed("independent-supervisor-recovers-worker-exit-with-identical-final-state")
        assert report["sourceHashes"] == {source: file_hash(ROOT / source) for source in training.SOURCES}, "Source changed during verification"
        assert report["testSha256"] == file_hash(Path(__file__)), "Verifier changed during verification"
        report["sourceHashesUnchanged"] = True
        report["status"] = "PASS_CONDITIONAL_TRAINING_UNIT_FIXTURE" if args.mode == "unit" else "PASS_CONDITIONAL_TRAINING_CPU_RECOVERY_FIXTURE"
        report["elapsedSeconds"] = time.monotonic() - started
        training.atomic_json(output, report)
        print(json.dumps({"status": report["status"], "cases": len(cases), "seconds": report["elapsedSeconds"]}))
    finally:
        for process in processes:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=10)
        save()


if __name__ == "__main__":
    main()
