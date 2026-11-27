"""Bounded new-entry checks, reusing the unchanged v2 fixture and core proof.

No games, real data, full model, promotion or new supervisor implementation.
"""
from __future__ import annotations
import argparse
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from neural_posttraining_core import ROOT, canonical, file_hash
from multiplayer_heuristic_dataset_v2 import FLAGS, read_sealed, DatasetError
from multiplayer_heuristic_entry_v2 import require_entry_proof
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
    parser.add_argument("--wall-seconds", type=int, default=200)
    args = parser.parse_args()
    assert 60 <= args.wall_seconds <= 200
    started, root, output = time.monotonic(), args.root.resolve(), args.output.resolve()
    assert not root.exists() and not output.exists(), "Fresh evidence paths required"
    root.mkdir(parents=True)
    data, exclusions, parent, config_path, config = harness.fixture(root, args)
    config.update(schema=training.CONTRACT["config_schema"], **FLAGS, testStepDelayMs=500, validationReserveSeconds=2,
                  testYieldValidationAtStep=5, testYieldValidationAfterBatches=1,
                  recoveryVerificationSha256=file_hash(args.core_verification))
    config_path.write_bytes(canonical(config))
    checks, children, processes = [], [], []
    report = {"schema": "lifeline-unqualified-heuristic-entry-verification-v2", "status": "RUNNING", **FLAGS, "fixture": True,
              "device": args.device, "torchVersion": str(training.BASE.torch.__version__), "cudaVersion": training.BASE.torch.version.cuda,
              "coreRecoveryRef": {"path": str(args.core_verification.resolve()), "sha256": file_hash(args.core_verification)},
              "sourceHashes": {source: file_hash(ROOT / source) for source in training.SOURCES},
              "verifierSha256": file_hash(Path(__file__)), "checks": checks, "children": children,
              "assemblyAuditRef": {"path": str(args.assembly_audit.resolve()), "sha256": file_hash(args.assembly_audit)},
              "maximumWallSeconds": args.wall_seconds, "verificationCommand": [sys.executable, *sys.argv], "localFixtureRoot": str(root),
              "limits": ["Synthetic six-node/four-channel candidate only.", "Reuses exact device core recovery for unchanged numerical helpers and supervisor.",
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

    def spawn(run, **kwargs):
        label = f"{len(children) + 1:02d}-{run.name}"
        logs = root / "child-logs"
        logs.mkdir(exist_ok=True)
        child = {"command": command(run, **kwargs), "stdout": str(logs / (label + ".stdout.log")), "stderr": str(logs / (label + ".stderr.log"))}
        with open(child["stdout"], "xb") as stdout, open(child["stderr"], "xb") as stderr:
            process = subprocess.Popen(child["command"], cwd=ROOT, stdout=stdout, stderr=stderr)
        child["pid"] = process.pid
        children.append(child)
        processes.append((process, child))
        return process, child

    def invoke(run, expected=0, **kwargs):
        process, child = spawn(run, **kwargs)
        process.wait(timeout=remaining(45))
        child["exitCode"] = process.returncode
        assert process.returncode == expected, Path(child["stderr"]).read_text(encoding="utf-8", errors="replace")
        save()

    def state(run):
        checkpoint = training.sealed(run / "checkpoint.json")
        return checkpoint, training.BASE.torch.load(run / checkpoint["active"]["path"], map_location="cpu", weights_only=False)

    try:
        save()
        training.BASE.require_device_recovery(args.core_verification.resolve(), config)
        manifest, rows, _ = training.load_dataset(data, exclusions, args.assembly_audit, config["assemblyAuditSha256"], fixture=True)
        assert len(rows) == 42 and manifest["candidateOnly"] is True
        passed("exact-unqualified-loader-and-core-recovery")
        assert all(getattr(training, name) is getattr(training.BASE, name) for name in ("policy_losses", "make_batch", "sampling_counts", "select_batch", "evaluate"))
        passed("shared-loss-batch-sampler-functions")
        assert training_core.has_worker_budget(16.9, 60, 40) and not training_core.has_worker_budget(17, 60, 40)
        assert training_core.has_worker_budget(56.9, 60) and not training_core.has_worker_budget(57, 60)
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
        assert interrupted_validation["step"] == 5 and interrupted_validation["completedBatches"] == 1
        interrupted_checkpoint = training.sealed(resumed / "checkpoint.json")
        assert interrupted_checkpoint["step"] == 5 and interrupted_checkpoint["active"] and not interrupted_checkpoint["candidates"]
        clean.mkdir()
        training.atomic_json(clean / "fixture-validation-yield.json", {"fixture": True, "preseededForCleanComparison": True})
        process, child = spawn(resumed)
        deadline = time.monotonic() + remaining(45)
        checkpoint = None
        while process.poll() is None and time.monotonic() < deadline:
            if (resumed / "checkpoint.json").exists():
                checkpoint = training.sealed(resumed / "checkpoint.json")
                if checkpoint["step"] == 10:
                    break
            time.sleep(.025)
        assert checkpoint and checkpoint["step"] == 10 and process.poll() is None, "Worker missed committed 6/3/1 boundary"
        saved_candidates = {candidate["manifest"]: (resumed / candidate["manifest"]).read_bytes() for candidate in checkpoint["candidates"]}
        process.kill()
        process.wait(timeout=remaining(10))
        child["exitCode"] = process.returncode
        child["intentionalKillAtStep"] = 10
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
        report.update(status=f"PASS_UNQUALIFIED_HEURISTIC_{args.device.upper()}_ENTRY_V2", sourceHashesUnchanged=True,
                      completedUpdates=12, elapsedSeconds=time.monotonic() - started, fixtureConfig=config)
        provisional = root / "accepted-entry-proof.json"
        training.atomic_json(provisional, report)
        accepted = {**config, "entryVerificationSha256": file_hash(provisional)}
        assert require_entry_proof(provisional, args.core_verification, accepted) == provisional
        for field in FLAGS:
            damaged = {**report, field: not FLAGS[field]}
            path = root / (field + "-forged-proof.json")
            training.atomic_json(path, damaged)
            try:
                require_entry_proof(path, args.core_verification, {**config, "entryVerificationSha256": file_hash(path)})
            except DatasetError:
                continue
            raise AssertionError("Invalid entry proof flag accepted")
        checks.append("real-entry-proof-gate-and-forged-promotion-flags")
        report["elapsedSeconds"] = time.monotonic() - started
        training.atomic_json(output, report)
        print(json.dumps({"status": report["status"], "checks": len(checks), "seconds": report["elapsedSeconds"]}))
    except Exception as error:
        report.update(status="FAIL_UNQUALIFIED_HEURISTIC_ENTRY_V2", error=f"{type(error).__name__}: {error}", elapsedSeconds=time.monotonic() - started)
        save()
        raise
    finally:
        for process, child in processes:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=10)
            child["exitCode"] = process.returncode


if __name__ == "__main__":
    main()
