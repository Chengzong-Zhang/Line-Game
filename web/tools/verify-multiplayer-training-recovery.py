"""Exercise real optimizer interruption and existing independent supervision.

This synthetic observation fixture checks reliability only, never game strength.
Raw execution trees remain in local_artifacts.
"""
from __future__ import annotations
import argparse
import importlib.util
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time

import torch
from neural_posttraining_core import ROOT, available_models, canonical, digest, file_hash

SCRIPT = ROOT / "web/tools/train-multiplayer-models.py"
spec_loader = importlib.util.spec_from_file_location("mptrain", SCRIPT)
training = importlib.util.module_from_spec(spec_loader)
spec_loader.loader.exec_module(training)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=ROOT / "local_artifacts/multiplayer-20261022" / f"recovery-{time.time_ns()}")
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    args = parser.parse_args()
    base = args.root.resolve()
    if base.exists():
        raise ValueError("Use a new recovery directory.")
    data = base / "data"
    (data / "episodes").mkdir(parents=True)
    parent = next(s for s in available_models()[0] if s.get("model_kind") == "topology_gnn")
    records = []
    for split in ("train", "validation"):
        for players in (3, 4):
            n = 15 if players == 3 else 61
            features = [[1, 0, 0, 0, 0, i / n, 0, float(i % 3 == 0), 0, 0, 0] for i in range(n)]
            legal = list(range(1, n - 1))
            target = [0.0] * n
            for i in legal:
                target[i] = 0.1 / len(legal)
            target[legal[players]] += 0.9
            candidates = [{"index": i, "features": [1, i / n, (i / n) ** 2, float(i % 2 == 0), *([0] * 12)]} for i in legal]
            sample = {"features": features, "legal": legal, "target": target, "basicTarget": target,
                      "candidateFeatures": candidates, "relations": [[[j for j in (i - 1, i + 1) if 0 <= j < n] for i in range(n)], [[] for _ in range(n)], [[] for _ in range(n)]]}
            episode = {"schema": "lifeline-multiplayer-episode-v1", "id": f"fixture-{players}-{split}", "split": split,
                       "gridSize": 5, "playerCount": players, "boardShape": "triangle" if players == 3 else "hexagon", "samples": [sample]}
            path = data / "episodes" / (episode["id"] + ".json")
            path.write_bytes(canonical(episode))
            records.append({"id": episode["id"], "split": split, "path": "episodes/" + path.name, "sha256": file_hash(path), "samples": 1})
    (data / "manifest.json").write_bytes(canonical({"schema": "lifeline-multiplayer-dataset-v1", "status": "COMPLETE", "identity": digest(records), "episodes": records}))
    config_path = base / "config.json"
    config = {"schema": "lifeline-multiplayer-training-v1", "parent_model_id": parent["id"], "updates": 4,
              "candidate_interval": 2, "batch_size": 2, "validation_batch_size": 2, "seed": 7712, "threads": 1,
              "device": args.device, "learning_rate": 0.0002, "linear_learning_rate": 0.03,
              "parent_kl": 0.1, "gradient_clip": 1, "test_step_delay_ms": 300}
    config_path.write_bytes(canonical(config))
    cases = []

    def command(run, *extra):
        return [sys.executable, "-B", str(SCRIPT), "--run-root", str(run), "--data-root", str(data), "--config", str(config_path), "--max-seconds", "120", *extra]

    def invoke(run, *extra):
        result = subprocess.run(command(run, *extra), cwd=ROOT, capture_output=True, text=True, timeout=150)
        return result.returncode, result.stdout + result.stderr

    def await_step(run, process, step=1):
        deadline = time.monotonic() + 45
        while process.poll() is None and time.monotonic() < deadline:
            try:
                cp = training.sealed(run / "checkpoint.json")
                if cp["progress_units"] == step:
                    return cp
            except (OSError, ValueError):
                pass
            time.sleep(0.015)
        raise AssertionError("Worker did not reach interruption point.")

    resumed, clean = base / "resumed", base / "clean"
    process = subprocess.Popen(command(resumed), cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await_step(resumed, process)
    process.kill()
    process.wait(timeout=20)
    incomplete = resumed / "states" / "incomplete.pt.tmp-fixture"
    incomplete.write_bytes(b"half written checkpoint")
    code, output = invoke(resumed)
    assert code == 0, output
    assert not incomplete.exists() and incomplete.with_name("interrupted-" + incomplete.name).exists()
    code, output = invoke(clean)
    assert code == 0, output
    a, b = training.sealed(resumed / "checkpoint.json"), training.sealed(clean / "checkpoint.json")
    sa = torch.load(resumed / a["active"]["path"], map_location="cpu", weights_only=False)
    sb = torch.load(clean / b["active"]["path"], map_location="cpu", weights_only=False)

    def equal(left, right):
        if isinstance(left, torch.Tensor):
            return torch.equal(left, right)
        if isinstance(left, dict):
            return left.keys() == right.keys() and all(equal(left[k], right[k]) for k in left)
        if isinstance(left, (list, tuple)):
            return len(left) == len(right) and all(equal(x, y) for x, y in zip(left, right))
        return left == right

    assert equal(sa, sb), "Clean/recovered full optimizer/RNG/model state differs."
    assert (resumed / "candidate-manifest.json").read_bytes() == (clean / "candidate-manifest.json").read_bytes()
    cases.append("actual-kill-resume-full-model-linear-optimizer-and-RNG-bit-identical")
    cases.append("half-written-state-isolated")
    before = (resumed / a["active"]["path"]).stat().st_mtime_ns
    code, output = invoke(resumed)
    assert code == 0 and (resumed / a["active"]["path"]).stat().st_mtime_ns == before, output
    cases.append("completed-updates-not-repeated")
    controls = base / "controls"
    controls.mkdir()
    for marker in ("PAUSE", "STOP"):
        (controls / marker).write_text("test")
        code, output = invoke(controls)
        assert code == 75, output
        assert training.sealed(controls / "progress.json")["status"] == ("PAUSED" if marker == "PAUSE" else "STOPPED")
        (controls / marker).unlink()
    code, output = invoke(controls, "--max-new-units", "0")
    assert code == 75, output
    cases.append("pause-stop-and-budget-yield")
    guard = socket.socket()
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        guard.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    port = 40000 + int(training.sha(("multiplayer-worker:" + str(controls).lower()).encode())[:8], 16) % 20000
    guard.bind(("127.0.0.1", port))
    guard.listen(1)
    try:
        code, output = invoke(controls)
        assert code == 78 and "Duplicate worker" in output, output
    finally:
        guard.close()
    cases.append("duplicate-worker-OS-lease-rejected")
    state_path = resumed / a["active"]["path"]
    original = state_path.read_bytes()
    state_path.write_bytes(original[:-1] + bytes([original[-1] ^ 1]))
    code, output = invoke(resumed)
    assert code == 78 and "corruption" in output, output
    state_path.write_bytes(original)
    config_path.write_bytes(canonical({**config, "learning_rate": 0.0003}))
    code, output = invoke(resumed)
    assert code == 78 and "identity mismatch" in output, output
    config_path.write_bytes(canonical(config))
    cases.append("checkpoint-corruption-and-config-drift-rejected")

    supervised = base / "supervised"
    supervised.mkdir()
    job_path = base / "job.json"
    job = {"schema": "lifeline-supervised-job-v1", "run_root": str(supervised), "cwd": str(ROOT),
           "command": command(supervised), "identity_files": [str(SCRIPT), str(config_path), str(data / "manifest.json")],
           "max_wall_seconds": 180, "worker_wall_seconds": 120, "max_restarts": 3, "max_no_progress_exits": 3,
           "stop_grace_seconds": 2, "poll_ms": 60}
    job_path.write_bytes(canonical(job))
    supervisor = subprocess.Popen(["node", str(ROOT / "web/tools/supervise-three-player-job.mjs"), "--job", str(job_path)], cwd=ROOT,
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await_step(supervised, supervisor)
    launch = json.loads((supervised / "worker-1.launch.json").read_text())
    # Kill the actual training child. Independent supervisor must recover it.
    if os.name == "nt":
        import ctypes
        handle = ctypes.windll.kernel32.OpenProcess(1, False, launch["worker_pid"])
        assert handle
        assert ctypes.windll.kernel32.TerminateProcess(handle, 91)
        ctypes.windll.kernel32.CloseHandle(handle)
    else:
        import signal
        os.kill(launch["worker_pid"], signal.SIGKILL)
    assert supervisor.wait(timeout=150) == 0
    state = json.loads((supervised / "supervisor-state.json").read_text())
    assert state["status"] == "COMPLETE" and state["attempts"] >= 2 and state["progress_units"] == 4
    c = training.sealed(supervised / "checkpoint.json")
    sc = torch.load(supervised / c["active"]["path"], map_location="cpu", weights_only=False)
    assert equal(sc, sb)
    cases.append("independent-supervisor-recovers-killed-worker-without-duplicate-updates")
    restarted = base / "supervisor-restart"
    restarted.mkdir()
    restart_job = base / "restart-job.json"
    restart_job.write_bytes(canonical({**job, "run_root": str(restarted), "command": command(restarted)}))
    supervisor_command = ["node", str(ROOT / "web/tools/supervise-three-player-job.mjs"), "--job", str(restart_job)]
    supervisor = subprocess.Popen(supervisor_command, cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await_step(restarted, supervisor)
    supervisor.kill()
    supervisor.wait(timeout=20)
    # The worker-host detects loss of its supervisor IPC connection and reaps
    # the owned child. The restarted supervisor uses the original deadline.
    time.sleep(1)
    supervisor = subprocess.Popen(supervisor_command, cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    assert supervisor.wait(timeout=150) == 0
    c = training.sealed(restarted / "checkpoint.json")
    sr = torch.load(restarted / c["active"]["path"], map_location="cpu", weights_only=False)
    assert equal(sr, sb)
    restart_state = json.loads((restarted / "supervisor-state.json").read_text())
    assert restart_state["status"] == "COMPLETE" and restart_state["attempts"] >= 2
    cases.append("supervisor-death-reaps-child-and-restart-restores-exact-state")
    report = {"status": "PASS_MULTIPLAYER_TRAINING_RECOVERY", "device": args.device, "cases": cases,
              "root": str(base), "fixture": "synthetic observations; recovery evidence only", "script_sha256": file_hash(SCRIPT),
              "verification_command": subprocess.list2cmdline([sys.executable, "-B", str(Path(__file__).resolve()), "--root", str(base), "--device", args.device])}
    training.atomic_json(base / "recovery-report.json", report)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
