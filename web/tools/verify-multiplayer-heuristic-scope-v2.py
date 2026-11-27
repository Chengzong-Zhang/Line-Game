"""New actual entry scope: 300-second segments and 25-update validation.

The original numerical core proof remains an anchor for its original scope.
This synthetic recovery proof exercises the new scope through the real entry.
"""
from __future__ import annotations
import argparse
import copy
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from unittest.mock import patch
from neural_posttraining_core import ROOT, canonical, file_hash
from multiplayer_heuristic_dataset_v2 import FLAGS, read_sealed, DatasetError
from multiplayer_heuristic_entry_v2 import require_entry_proof, require_proof_bundle, SCOPE_SCHEMA
import multiplayer_heuristic_entry_v2 as entry_gate
import multiplayer_policy_training_core_v1 as training_core


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


training = module("unqualified_training_entry", ROOT / "web/tools/train-multiplayer-heuristic-v2.py")
harness = module("unchanged_conditional_fixture", ROOT / "web/tools/verify-multiplayer-conditional-v2.py")


def main():
    parser = argparse.ArgumentParser()
    for name in ("root", "output", "data-root", "assembly-audit", "cost-exclusions", "core-verification"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--device", choices=("cpu", "cuda"), default="cpu")
    parser.add_argument("--wall-seconds", type=int, default=300)
    args = parser.parse_args()
    assert 120 <= args.wall_seconds <= 300
    started, root, output = time.monotonic(), args.root.resolve(), args.output.resolve()
    assert not root.exists() and not output.exists(), "Fresh evidence paths required"
    root.mkdir(parents=True)
    data, exclusions, parent, config_path, config = harness.fixture(root, args)
    config.update(schema=training.CONTRACT["config_schema"], **FLAGS, updates=52, candidateInterval=25,
                  workerWallSeconds=300, testStepDelayMs=100, validationReserveSeconds=2,
                  testYieldValidationAtStep=25, testYieldValidationAfterBatches=1,
                  recoveryVerificationSha256=file_hash(args.core_verification))
    config_path.write_bytes(canonical(config))
    checks, children, processes, supervised_runs = [], [], [], []
    entry_read_patch = None
    report = {"schema": SCOPE_SCHEMA, "status": "RUNNING", **FLAGS, "fixture": True, "coreAnchorOnly": True,
              "device": args.device, "torchVersion": str(training.BASE.torch.__version__), "cudaVersion": training.BASE.torch.version.cuda,
              "cudaDeviceName": training.BASE.torch.cuda.get_device_name() if args.device == "cuda" else None,
              "coreRecoveryRef": {"path": str(args.core_verification.resolve()), "sha256": file_hash(args.core_verification)},
              "sourceHashes": {source: file_hash(ROOT / source) for source in training.SOURCES},
              "supervisionHashes": {"web/tools/supervise-three-player-job.mjs": file_hash(ROOT / "web/tools/supervise-three-player-job.mjs")},
              "acceptedConfigScope": {"threads": 1, "maxBatchSize": 2, "maxValidationBatchSize": 4,
                  "candidateInterval": 25, "maxWorkerWallSeconds": 300, "optimizer": "Adam", "dtype": "float32",
                  "samplingCycle": ["late"] * 6 + ["early"] * 3 + ["sac"], "deterministicAlgorithms": True},
              "verifierSha256": file_hash(Path(__file__)), "checks": checks, "children": children,
              "assemblyAuditRef": {"path": str(args.assembly_audit.resolve()), "sha256": file_hash(args.assembly_audit)},
              "maximumWallSeconds": args.wall_seconds, "verificationCommand": [sys.executable, *sys.argv], "localFixtureRoot": str(root),
              "limits": ["Synthetic six-node/four-channel candidate only.", "Old core evidence is an original-scope numerical/device/source anchor only.",
                         "Actual 300/25 scope is tested here through the new entry, including independent supervisor recovery.",
                         "No real fitting, full-model parity, teacher qualification, strength, browser or promotion claim."]}

    def save():
        training.atomic_json(output.with_suffix(".partial.json"), report)

    def passed(name):
        checks.append(name)
        save()

    def remaining(limit):
        value = args.wall_seconds - (time.monotonic() - started)
        assert value > 0, "Entry fixture total wall limit exhausted"
        return min(limit, value)

    def command(run, override_config=None, override_audit=None):
        return [sys.executable, "-B", str(ROOT / "web/tools/train-multiplayer-heuristic-v2.py"), "--fixture", "--run-root", str(run),
                "--config", str(override_config or config_path), "--data-root", str(data), "--assembly-audit", str(override_audit or args.assembly_audit.resolve()),
                "--cost-exclusions", str(exclusions), "--parent-output", str(parent), "--parent-verification", str(parent / "verification.json")]

    def spawn(run, explicit_command=None, **kwargs):
        label = f"{len(children) + 1:02d}-{run.name}"
        logs = root / "child-logs"
        logs.mkdir(exist_ok=True)
        child = {"command": explicit_command or command(run, **kwargs), "stdout": str(logs / (label + ".stdout.log")), "stderr": str(logs / (label + ".stderr.log"))}
        with open(child["stdout"], "xb") as stdout, open(child["stderr"], "xb") as stderr:
            process = subprocess.Popen(child["command"], cwd=ROOT, stdout=stdout, stderr=stderr)
        child["pid"] = process.pid
        children.append(child)
        processes.append((process, child))
        return process, child

    def invoke(run, expected=0, **kwargs):
        process, child = spawn(run, **kwargs)
        process.wait(timeout=remaining(60))
        child["exitCode"] = process.returncode
        assert process.returncode == expected, Path(child["stderr"]).read_text(encoding="utf-8", errors="replace")
        save()

    def state(run):
        checkpoint = training.sealed(run / "checkpoint.json")
        return checkpoint, training.BASE.torch.load(run / checkpoint["active"]["path"], map_location="cpu", weights_only=False)

    def await_step(run, process, step):
        deadline = time.monotonic() + remaining(60)
        while process.poll() is None and time.monotonic() < deadline:
            try:
                checkpoint = training.sealed(run / "checkpoint.json")
                if checkpoint["step"] == step:
                    return checkpoint
            except (OSError, ValueError):
                pass
            time.sleep(.025)
        raise AssertionError(f"Worker missed committed step {step}")

    try:
        save()
        anchor_proof = read_sealed(args.core_verification)
        anchor_config = {**anchor_proof["fixtureConfig"], "recoveryVerificationSha256": file_hash(args.core_verification)}
        training.BASE.require_device_recovery(args.core_verification.resolve(), anchor_config)
        manifest, rows, _ = training.load_dataset(data, exclusions, args.assembly_audit, config["assemblyAuditSha256"], fixture=True)
        assert len(rows) == 42 and manifest["candidateOnly"] is True
        passed("exact-unqualified-loader-and-core-recovery")
        assert all(getattr(training, name) is getattr(training.BASE, name) for name in ("policy_losses", "make_batch", "sampling_counts", "select_batch", "evaluate"))
        passed("shared-loss-batch-sampler-functions")
        assert training_core.has_worker_budget(256.9, 300, 40) and not training_core.has_worker_budget(257, 300, 40)
        assert training_core.has_worker_budget(296.9, 300) and not training_core.has_worker_budget(297, 300)
        os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
        training.BASE.torch.set_num_threads(1)
        training.BASE.torch.use_deterministic_algorithms(True)
        parent_spec, _ = training.BASE.load_parent(parent, parent / "verification.json", True)
        check_model = training.BASE.build_model(parent_spec, args.device)
        validation = [row for row in rows if row["split"] == "validation" and row["sourceGroup"] in ("late", "early")]
        expected_metrics = training.BASE.evaluate(check_model, validation, args.device, config["validationBatchSize"])
        observed_metrics = training_core.checked_evaluate(check_model, validation, args.device, config["validationBatchSize"], lambda: None)
        assert harness.equal(expected_metrics, observed_metrics), "Checked evaluator changed bucket accumulation"
        passed("validation-reserve-boundary-and-checked-BASE-bucket-equivalence")
        resumed, clean = root / "resumed", root / "clean"
        invoke(resumed, expected=75)
        interrupted_validation = training.sealed(resumed / "fixture-validation-yield.json")
        assert interrupted_validation["step"] == 25 and interrupted_validation["completedBatches"] == 1
        interrupted_checkpoint = training.sealed(resumed / "checkpoint.json")
        assert interrupted_checkpoint["step"] == 25 and interrupted_checkpoint["active"] and not interrupted_checkpoint["candidates"]
        clean.mkdir()
        training.atomic_json(clean / "fixture-validation-yield.json", {"fixture": True, "preseededForCleanComparison": True})
        process, child = spawn(resumed)
        checkpoint = await_step(resumed, process, 50)
        assert checkpoint["candidates"] and process.poll() is None
        saved_candidates = {candidate["manifest"]: (resumed / candidate["manifest"]).read_bytes() for candidate in checkpoint["candidates"]}
        process.kill()
        process.wait(timeout=remaining(10))
        child["exitCode"] = process.returncode
        child["intentionalKillAtStep"] = 50
        temporary = resumed / "states/partial.pt.tmp-fixture"
        temporary.write_bytes(b"interrupted-write")
        invoke(resumed)
        invoke(clean)
        left, left_state = state(resumed)
        right, right_state = state(clean)
        assert harness.equal(left_state, right_state), "Resumed model/optimizer/RNG/sampler differs"
        assert [c["assetSha256"] for c in left["candidates"]] == [c["assetSha256"] for c in right["candidates"]]
        assert harness.equal([c["validation"] for c in left["candidates"]], [c["validation"] for c in right["candidates"]]), "Resumed candidate validation differs"
        assert not temporary.exists() and temporary.with_name("interrupted-" + temporary.name).exists()
        assert all((resumed / path).read_bytes() == raw for path, raw in saved_candidates.items())
        passed("kill-resume-model-optimizer-rng-sampler-identical")
        passed("validation-batch-yield-resume-identical")
        for value in [training.sealed(resumed / "identity.json"), left, training.sealed(resumed / "training-receipt.json")]:
            assert all(value.get(name) is expected for name, expected in FLAGS.items())
        for candidate in left["candidates"]:
            value = training.sealed(resumed / candidate["manifest"])
            assert value["schema"] == training.CONTRACT["candidate_schema"]
            assert value["ultimate"]["id"] == training.CONTRACT["candidate_id"]
            assert all(value.get(name) is expected and value["ultimate"].get(name) is expected for name, expected in FLAGS.items())
        passed("candidate-only-schemas-and-flags")
        completed_bytes = {candidate["manifest"]: (resumed / candidate["manifest"]).read_bytes() for candidate in left["candidates"]}
        optimizer_mtime = (resumed / left["active"]["path"]).stat().st_mtime_ns
        invoke(resumed)
        assert (resumed / left["active"]["path"]).stat().st_mtime_ns == optimizer_mtime
        assert all((resumed / path).read_bytes() == raw for path, raw in completed_bytes.items())
        passed("completed-candidate-byte-preservation")
        supervised = root / "supervised"
        supervised.mkdir()
        training.atomic_json(supervised / "fixture-validation-yield.json", {"fixture": True, "preseededForSupervisedRecovery": True})
        job_path = supervised / "supervised-job.json"
        job = {"schema": "lifeline-supervised-job-v1", "run_root": str(supervised), "cwd": str(ROOT),
               "command": command(supervised), "identity_files": [str(ROOT / source) for source in training.SOURCES]
                   + [str(config_path), str(args.assembly_audit.resolve()), str(data / "manifest.json")],
               "max_wall_seconds": 330, "worker_wall_seconds": 300, "max_restarts": 3,
               "max_no_progress_exits": 3, "stop_grace_seconds": 2, "poll_ms": 100}
        job_path.write_bytes(canonical(job))
        supervisor, supervisor_child = spawn(supervised, explicit_command=["node", str(ROOT / "web/tools/supervise-three-player-job.mjs"), "--job", str(job_path)])
        supervised_runs.append((supervised, supervisor))
        saved_checkpoint = await_step(supervised, supervisor, 50)
        assert saved_checkpoint["candidates"]
        supervisor_before = read_sealed(supervised / "supervisor-state.json")
        original_deadline = supervisor_before["deadline_epoch_ms"]
        original_job_hash = file_hash(job_path)
        kept = {candidate["manifest"]: (supervised / candidate["manifest"]).read_bytes() for candidate in saved_checkpoint["candidates"]}
        launch = json.loads((supervised / f"worker-{supervisor_before['attempts']}.launch.json").read_text(encoding="utf-8"))
        if os.name == "nt":
            import ctypes
            handle = ctypes.windll.kernel32.OpenProcess(1, False, launch["worker_pid"])
            assert handle and ctypes.windll.kernel32.TerminateProcess(handle, 91)
            ctypes.windll.kernel32.CloseHandle(handle)
        else:
            import signal
            os.kill(launch["worker_pid"], signal.SIGKILL)
        supervisor_child["intentionalWorkerKillAtStep"] = 50
        assert supervisor.wait(timeout=remaining(60)) == 0
        supervisor_after = read_sealed(supervised / "supervisor-state.json")
        assert supervisor_after["status"] == "COMPLETE" and supervisor_after["attempts"] >= 2
        assert supervisor_after["deadline_epoch_ms"] == original_deadline and file_hash(job_path) == original_job_hash
        _, supervised_state = state(supervised)
        assert harness.equal(supervised_state, right_state)
        assert all((supervised / name).read_bytes() == raw for name, raw in kept.items())
        report.update(supervisorAbsoluteBudgetPreserved=True, supervisorRecoveredStateIdentical=True,
                      supervisorOriginalDeadlineEpochMs=original_deadline, supervisorAttempts=supervisor_after["attempts"])
        passed("independent-supervisor-recovers-worker-exit-with-original-deadline")
        passed("completed-candidates-preserved-through-supervised-recovery")
        bad_config = root / "promoted-config.json"
        bad_config.write_bytes(canonical({**config, "teacherQualified": True}))
        invoke(root / "bad-flags", expected=78, override_config=bad_config)
        wrong_audit = read_sealed(args.assembly_audit.resolve())
        wrong_audit.update(schema="lifeline-multiplayer-conditional-assembly-audit-v2", status="PASS_EXACT_CANONICAL_TEACHER_QUALIFIED_CONDITIONAL_ASSEMBLY_V2")
        wrong_path = root / "qualified-proof.json"
        training.atomic_json(wrong_path, wrong_audit)
        bad_data_config = root / "wrong-data-config.json"
        bad_data_config.write_bytes(canonical({**config, "assemblyAuditSha256": file_hash(wrong_path)}))
        invoke(root / "bad-data", expected=78, override_config=bad_data_config, override_audit=wrong_path)
        passed("wrong-data-and-promotion-flags-rejected")
        assert report["sourceHashes"] == {source: file_hash(ROOT / source) for source in training.SOURCES}
        assert report["supervisionHashes"] == {"web/tools/supervise-three-player-job.mjs": file_hash(ROOT / "web/tools/supervise-three-player-job.mjs")}
        # No consumable PASS may exist until all gate self-checks have passed.
        # Disk fixtures are explicitly SELF_TEST_ONLY. Only this test process
        # substitutes an in-memory status for exact self-check paths.
        checks.append("new-scope-proof-rejects-outside-config-and-source-drift")
        report.update(sourceHashesUnchanged=True,
                      completedUpdates=52, elapsedSeconds=time.monotonic() - started, fixtureConfig=config)
        accepted_payload = copy.deepcopy(report)
        accepted_payload["status"] = f"PASS_UNQUALIFIED_HEURISTIC_{args.device.upper()}_SCOPE_RECOVERY_V2"
        selfcheck_values, original_entry_read = {}, entry_gate.read_sealed
        def write_selfcheck(path, value):
            training.atomic_json(path, {**value, "status": "SELF_TEST_ONLY_SCOPE_GATE_FIXTURE"})
            selfcheck_values[str(path.resolve())] = copy.deepcopy(value)
        def selfcheck_read(path):
            key = str(Path(path).resolve())
            return copy.deepcopy(selfcheck_values[key]) if key in selfcheck_values else original_entry_read(path)
        provisional = root / "self-test-only-entry-proof.json"
        write_selfcheck(provisional, accepted_payload)
        accepted = {**config, "entryVerificationSha256": file_hash(provisional)}
        try:
            require_entry_proof(provisional, args.core_verification, accepted)
        except DatasetError as error:
            assert "Exact completed candidate entry verification required" in str(error), str(error)
        else:
            raise AssertionError("Disk self-test evidence was consumable before mock")
        entry_read_patch = patch.object(entry_gate, "read_sealed", side_effect=selfcheck_read)
        entry_read_patch.start()
        assert require_entry_proof(provisional, args.core_verification, accepted) == provisional
        core_ref, entry_ref, checked_anchor = require_proof_bundle(args.core_verification, provisional, accepted)
        assert checked_anchor["candidateInterval"] == 5 and checked_anchor["workerWallSeconds"] == 60
        assert training.require_proofs(core_ref, entry_ref, accepted) == [core_ref, entry_ref]
        for change in ({"workerWallSeconds": 301}, {"candidateInterval": 26}, {"threads": 2}, {"batchSize": 3}, {"validationBatchSize": 5}):
            try:
                require_proof_bundle(core_ref, provisional, {**accepted, **change})
            except DatasetError:
                pass
            else:
                raise AssertionError(f"Extended entry accepted untested configuration: {change}")
        legacy = copy.deepcopy(accepted_payload)
        legacy.update(schema="lifeline-unqualified-heuristic-entry-verification-v2",
                      status=f"PASS_UNQUALIFIED_HEURISTIC_{args.device.upper()}_ENTRY_V2",
                      verifierSha256=file_hash(ROOT / "web/tools/verify-multiplayer-heuristic-entry-v2.py"))
        legacy_path = root / "old-scope-cannot-authorize-300-25.json"
        write_selfcheck(legacy_path, legacy)
        try:
            require_proof_bundle(core_ref, legacy_path, {**accepted, "entryVerificationSha256": file_hash(legacy_path)})
        except DatasetError as error:
            assert "Config exceeds recovered core scope" in str(error), str(error)
        else:
            raise AssertionError("Original-scope proof authorized the extended actual config")
        drifted = copy.deepcopy(accepted_payload)
        drifted["sourceHashes"]["web/tools/train-multiplayer-heuristic-v2.py"] = "0" * 64
        drift_path = root / "wrong-source-scope.json"
        write_selfcheck(drift_path, drifted)
        try:
            require_proof_bundle(core_ref, drift_path, {**accepted, "entryVerificationSha256": file_hash(drift_path)})
        except DatasetError:
            pass
        else:
            raise AssertionError("Extended entry accepted source drift")
        for field in FLAGS:
            damaged = {**accepted_payload, field: not FLAGS[field]}
            path = root / (field + "-forged-proof.json")
            write_selfcheck(path, damaged)
            try:
                require_entry_proof(path, args.core_verification, {**config, "entryVerificationSha256": file_hash(path)})
            except DatasetError:
                continue
            raise AssertionError("Invalid entry proof flag accepted")
        checks.append("real-entry-proof-gate-and-forged-promotion-flags")
        entry_read_patch.stop()
        entry_read_patch = None
        for selfcheck_path in selfcheck_values:
            assert original_entry_read(selfcheck_path)["status"] == "SELF_TEST_ONLY_SCOPE_GATE_FIXTURE"
        report["status"] = accepted_payload["status"]
        report["elapsedSeconds"] = time.monotonic() - started
        training.atomic_json(output, report)
        print(json.dumps({"status": report["status"], "checks": len(checks), "seconds": report["elapsedSeconds"]}))
    except Exception as error:
        report.update(status="FAIL_UNQUALIFIED_HEURISTIC_SCOPE_RECOVERY_V2", error=f"{type(error).__name__}: {error}", elapsedSeconds=time.monotonic() - started)
        save()
        raise
    finally:
        if entry_read_patch is not None:
            entry_read_patch.stop()
        for supervised, supervisor in supervised_runs:
            if supervisor.poll() is None:
                (supervised / "STOP").write_text("Bounded scope fixture cleanup", encoding="utf-8")
                try:
                    supervisor.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    pass
        for process, child in processes:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=10)
            child["exitCode"] = process.returncode


if __name__ == "__main__":
    main()
