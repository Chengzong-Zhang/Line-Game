"""Small fixture checks for conditional loss, sampler and update transactions.

Fixtures use an independently audited synthetic v3 assembly and a four-channel
GNN. Device-specific recovery is separate from real-data/GNN export parity.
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

SCRIPT = ROOT / "web/tools/train-multiplayer-conditional-v2.py"
loader = importlib.util.spec_from_file_location("conditional_training", SCRIPT)
training = importlib.util.module_from_spec(loader)
loader.loader.exec_module(training)


def fixture(root, args):
    parent, data = root / "parent", args.data_root.resolve()
    parent.mkdir(parents=True)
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
    config = {"schema": "lifeline-multiplayer-conditional-training-v2", "fixture": True, "updates": 12, "batchSize": 2,
              "validationBatchSize": 4, "candidateInterval": 5, "seed": 8741, "threads": 1, "device": args.device,
              "assemblyAuditSha256": file_hash(args.assembly_audit),
              "workerWallSeconds": 60, "learningRate": 0.0003, "parentKL": 0.1, "gradientClip": 1, "testStepDelayMs": 100}
    config_path = root / "config.json"
    config_path.write_bytes(canonical(config))
    return data, args.cost_exclusions.resolve(), parent, config_path, config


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
    parser.add_argument("--device", choices=("cpu", "cuda"), default="cpu")
    parser.add_argument("--wall-seconds", type=int, default=200)
    for name in ("data-root", "assembly-audit", "cost-exclusions"):
        parser.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args()
    assert 30 <= args.wall_seconds <= 300
    started = time.monotonic()
    assert args.device != "cuda" or torch.cuda.is_available(), "Requested CUDA fixture is unavailable"
    root, output = args.root.resolve(), args.output.resolve()
    assert not root.exists() and not output.exists(), "Use fresh evidence paths"
    root.mkdir(parents=True)
    data, exclusions, parent, config_path, config = fixture(root, args)
    cases, processes, supervised_processes, child_runs = [], [], [], []
    tracked_processes = []
    report = {"schema": "lifeline-conditional-training-fixture-verification-v2", "status": "RUNNING", "mode": args.mode, "fixture": True,
              "device": args.device, "torchVersion": str(torch.__version__), "cudaVersion": torch.version.cuda,
              "cudaDeviceName": torch.cuda.get_device_name() if args.device == "cuda" else None,
              "wallSeconds": args.wall_seconds,
              "assemblyAuditSha256": file_hash(args.assembly_audit), "fixtureRoot": str(root), "cases": cases, "childRuns": child_runs,
              "verificationCommand": [sys.executable, *sys.argv], "childWindowSeconds": 40,
              "sourceHashes": {source: file_hash(ROOT / source) for source in training.SOURCES},
              "supervisionHashes": {"web/tools/supervise-three-player-job.mjs": file_hash(ROOT / "web/tools/supervise-three-player-job.mjs")},
              "fixtureConfig": config, "acceptedConfigScope": {"threads": config["threads"], "maxBatchSize": config["batchSize"],
                  "maxValidationBatchSize": config["validationBatchSize"], "candidateInterval": config["candidateInterval"],
                  "maxWorkerWallSeconds": config["workerWallSeconds"], "optimizer": "Adam", "dtype": "float32",
                  "samplingCycle": list(training.CYCLE), "deterministicAlgorithms": True},
              "testSha256": file_hash(Path(__file__)), "boundaries": ["Six-node synthetic four-channel GNN fixture only; no game data.",
                 "Device-specific synthetic transaction checks do not establish full-model numerical parity or playing strength.",
                 "Actual launch still needs a new preparation gate with canonical data, qualified teachers and unchanged absolute deadline."]}

    def save():
        training.atomic_json(output.with_suffix(".partial.json"), report)

    def passed(name):
        cases.append(name)
        save()

    save()
    _, rows, _ = training.load_dataset(data, exclusions, args.assembly_audit, config["assemblyAuditSha256"], fixture=True)
    assert len(rows) == 42
    passed("exact-independent-assembly-receipt-loaded")
    logits = torch.tensor([[2.0, 9.0, -1.0, 5.0]], device=args.device, requires_grad=True)
    sample = {"comparisonIndices": [0, 2], "lossTarget": np.array([0.4, 0.6], dtype=np.float32)}
    loss = training.policy_losses(logits, [sample]).sum()
    loss.backward()
    assert logits.grad[0, 1].item() == logits.grad[0, 3].item() == 0
    changed = logits.detach().clone()
    changed[0, 1], changed[0, 3] = 1e6, -1e6
    assert torch.equal(training.policy_losses(changed, [sample]), loss.detach().reshape(1))
    expected = -(torch.tensor([0.4, 0.6], device=args.device) * torch.log_softmax(torch.tensor([2.0, -1.0], device=args.device), dim=0)).sum()
    assert torch.equal(expected, loss.detach())
    passed("conditional-CE-normalizes-only-compared-actions-and-zero-uncompared-gradient")
    counts = training.sampling_counts(400)
    assert sum(v for k, v in counts.items() if k.startswith("late/")) == 240
    assert sum(v for k, v in counts.items() if k.startswith("early/")) == 120
    assert sum(v for k, v in counts.items() if k.startswith("sac/")) == 40
    for p in (3, 4, 5, 6):
        assert counts[f"late/{p}/late"] == 48 and counts[f"late/{p}/early"] == 12 and counts[f"early/{p}/replay"] == 30
    passed("exact-400-update-6-3-1-and-80percent-late96plus-balanced-player-schedule")
    def command(run, *extra):
        return [sys.executable, "-B", str(SCRIPT), "--fixture", "--run-root", str(run), "--data-root", str(data),
                "--assembly-audit", str(args.assembly_audit.resolve()),
                "--cost-exclusions", str(exclusions), "--config", str(config_path), "--parent-output", str(parent),
                "--parent-verification", str(parent / "verification.json"), *extra]

    def remaining(limit):
        value = args.wall_seconds - (time.monotonic() - started)
        assert value > 0, "Conditional recovery fixture absolute wall budget exhausted"
        return min(limit, value)

    def logged_paths(label):
        directory = root / "child-logs"
        directory.mkdir(exist_ok=True)
        prefix = directory / f"{len(child_runs) + 1:03d}-{label}"
        entry = {"label": label, "stdout": str(prefix.with_suffix(".stdout.log")), "stderr": str(prefix.with_suffix(".stderr.log")),
                 "startedElapsedSeconds": time.monotonic() - started}
        child_runs.append(entry)
        return entry

    def spawn_logged(arguments, label):
        entry = logged_paths(label)
        with open(entry["stdout"], "xb") as stdout, open(entry["stderr"], "xb") as stderr:
            process = subprocess.Popen(arguments, cwd=ROOT, stdout=stdout, stderr=stderr)
        entry["pid"] = process.pid
        processes.append(process)
        tracked_processes.append((entry, process))
        return process

    def invoke(run, *extra):
        entry = logged_paths(run.name)
        try:
            with open(entry["stdout"], "xb") as stdout, open(entry["stderr"], "xb") as stderr:
                result = subprocess.run(command(run, *extra), cwd=ROOT, stdout=stdout, stderr=stderr, timeout=remaining(40))
            entry["exitCode"] = result.returncode
            return result.returncode, Path(entry["stdout"]).read_text(encoding="utf-8", errors="replace") + Path(entry["stderr"]).read_text(encoding="utf-8", errors="replace")
        except subprocess.TimeoutExpired:
            entry["timedOut"] = True
            raise
        finally:
            entry["endedElapsedSeconds"] = time.monotonic() - started

    def await_step(run, process, target):
        deadline = time.monotonic() + remaining(40)
        while process.poll() is None and time.monotonic() < deadline:
            try:
                checkpoint = training.sealed(run / "checkpoint.json")
                if checkpoint["step"] == target:
                    return checkpoint
            except (OSError, ValueError):
                pass
            time.sleep(0.01)
        checkpoint = training.sealed(run / "checkpoint.json") if (run / "checkpoint.json").exists() else None
        report["boundaryFailure"] = {"run": str(run), "requestedStep": target, "lastStep": checkpoint.get("step") if checkpoint else None,
                                      "workerExitCode": process.poll(), "elapsedSeconds": time.monotonic() - started}
        raise AssertionError(f"Worker did not reach committed sampler boundary: {report['boundaryFailure']}")

    def state(run):
        checkpoint = training.sealed(run / "checkpoint.json")
        return checkpoint, torch.load(run / checkpoint["active"]["path"], map_location="cpu", weights_only=False)

    try:
        if args.mode == "recovery":
            clean, resumed = root / "clean", root / "resumed"
            process = spawn_logged(command(resumed), "initial-worker")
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
                "command": command(supervised), "identity_files": [str(SCRIPT), str(config_path), str(data / "manifest.json"), str(args.assembly_audit.resolve())],
                "max_wall_seconds": 90, "worker_wall_seconds": 60, "max_restarts": 3, "max_no_progress_exits": 3,
                "stop_grace_seconds": 2, "poll_ms": 60}))
            supervisor = spawn_logged(["node", str(ROOT / "web/tools/supervise-three-player-job.mjs"), "--job", str(job_path)], "supervisor")
            supervised_processes.append((supervised, supervisor))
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
            assert supervisor.wait(timeout=remaining(40)) == 0
            _, recovered = state(supervised)
            assert equal(recovered, sb)
            supervisor_state = json.loads((supervised / "supervisor-state.json").read_text(encoding="utf-8"))
            assert supervisor_state["status"] == "COMPLETE" and supervisor_state["attempts"] >= 2
            passed("independent-supervisor-recovers-worker-exit-with-identical-final-state")
        assert report["sourceHashes"] == {source: file_hash(ROOT / source) for source in training.SOURCES}, "Source changed during verification"
        assert report["testSha256"] == file_hash(Path(__file__)), "Verifier changed during verification"
        assert report["supervisionHashes"] == {"web/tools/supervise-three-player-job.mjs": file_hash(ROOT / "web/tools/supervise-three-player-job.mjs")}, "Supervisor changed during verification"
        report["sourceHashesUnchanged"] = True
        report["status"] = "PASS_CONDITIONAL_TRAINING_V2_UNIT_FIXTURE" if args.mode == "unit" else f"PASS_CONDITIONAL_TRAINING_V2_{args.device.upper()}_RECOVERY_FIXTURE"
        if args.mode == "recovery":
            proof_path = root / "completed-recovery-proof-selfcheck.json"
            training.atomic_json(proof_path, report)
            accepted_config = {**config, "recoveryVerificationSha256": file_hash(proof_path)}
            assert training.require_device_recovery(proof_path, accepted_config) == proof_path
            for change in ({"device": "cpu" if args.device == "cuda" else "cuda"}, {"threads": 2},
                           {"batchSize": 3}, {"candidateInterval": 6}, {"workerWallSeconds": 61}):
                try:
                    training.require_device_recovery(proof_path, {**accepted_config, **change})
                except training.FatalError:
                    pass
                else:
                    raise AssertionError(f"Worker accepted recovery outside its verified scope: {change}")
            changed_proof = copy.deepcopy(report)
            changed_proof["sourceHashes"]["web/tools/train-multiplayer-conditional-v2.py"] = "0" * 64
            changed_path = root / "changed-source-proof-must-fail.json"
            training.atomic_json(changed_path, changed_proof)
            try:
                training.require_device_recovery(changed_path, {**accepted_config, "recoveryVerificationSha256": file_hash(changed_path)})
            except training.FatalError as error:
                assert "source drift" in str(error)
            else:
                raise AssertionError("Worker accepted recovery for different source bytes")
            for field in ["torchVersion", *(["cudaVersion", "cudaDeviceName"] if args.device == "cuda" else [])]:
                wrong_environment = copy.deepcopy(report)
                wrong_environment[field] = "different-unverified-runtime"
                path = root / f"changed-{field}-must-fail.json"
                training.atomic_json(path, wrong_environment)
                try:
                    training.require_device_recovery(path, {**accepted_config, "recoveryVerificationSha256": file_hash(path)})
                except training.FatalError as error:
                    assert "runtime" in str(error)
                else:
                    raise AssertionError(f"Worker accepted recovery from another environment: {field}")
            passed("real-worker-independently-binds-device-runtime-source-and-recovered-config-scope")
        report["elapsedSeconds"] = time.monotonic() - started
        for entry, process in tracked_processes:
            entry["exitCode"] = process.poll()
        training.atomic_json(output, report)
        print(json.dumps({"status": report["status"], "cases": len(cases), "seconds": report["elapsedSeconds"]}))
    except BaseException as error:
        report["status"] = "FAIL_CONDITIONAL_TRAINING_V2_FIXTURE"
        report["failure"] = {"type": type(error).__name__, "message": str(error), "elapsedSeconds": time.monotonic() - started}
        raise
    finally:
        for run, supervisor in supervised_processes:
            if supervisor.poll() is None:
                (run / "STOP").write_text("Fixture finalizer requested stop.\n", encoding="utf-8")
                try:
                    supervisor.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    pass
        for process in processes:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=10)
        for entry, process in tracked_processes:
            entry["exitCode"] = process.poll()
        save()


if __name__ == "__main__":
    main()
