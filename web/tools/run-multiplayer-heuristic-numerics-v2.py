"""Independent 330-second process-tree deadline for candidate numerics only."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[2]
VERIFIER = ROOT / "web/tools/verify-multiplayer-heuristic-numerics-v2.py"
FLAGS = {"teacherQualified": False, "strengthVerified": False, "productionPromoted": False, "candidateOnly": True}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--outer-output", required=True, type=Path)
    parser.add_argument("--logs-dir", required=True, type=Path)
    parser.add_argument("arguments", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    outer, logs = args.outer_output.resolve(), args.logs_dir.resolve()
    assert not outer.exists()
    arguments = args.arguments[1:] if args.arguments[:1] == ["--"] else args.arguments
    def option(name):
        assert arguments.count(name) == 1
        return arguments[arguments.index(name) + 1]
    assert option("--wall-seconds") == "300"
    output = Path(option("--output-dir")).resolve()
    assert not output.exists()
    assert option("--device") == "cuda"
    stdout_path, stderr_path = logs / (outer.stem + ".stdout.log"), logs / (outer.stem + ".stderr.log")
    assert not stdout_path.exists() and not stderr_path.exists()
    logs.mkdir(parents=True, exist_ok=True)
    command = [sys.executable, "-B", str(VERIFIER), *arguments]
    source_hash = hashlib.sha256(VERIFIER.read_bytes()).hexdigest()
    report = {"schema": "lifeline-unqualified-heuristic-numerics-outer-v2", **FLAGS,
              "command": command, "hardTimeoutSeconds": 330, "cooperativeBudgetSeconds": 300,
              "timeoutClockScope": "Complete numerical child process; cleanup may consume at most 10 additional seconds",
              "cleanupReserveSeconds": 10,
              "timedOut": False, "exitCode": None, "childReaped": False,
              "stdoutLog": str(stdout_path), "stderrLog": str(stderr_path),
              "verifierSourceSha256": source_hash}
    started = time.monotonic()
    with stdout_path.open("xb") as stdout, stderr_path.open("xb") as stderr:
        child = subprocess.Popen(command, cwd=ROOT, stdout=stdout, stderr=stderr,
                                 creationflags=(subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP) if os.name == "nt" else 0,
                                 start_new_session=os.name != "nt")
        report["childPid"] = child.pid
        try:
            report["exitCode"] = child.wait(timeout=max(0.001, started + 330 - time.monotonic()))
        except BaseException as error:
            report["timedOut"] = isinstance(error, subprocess.TimeoutExpired)
            report["executionError"] = repr(error)
        finally:
            # Kill the exact process tree created above, including a Node parity
            # child, after a timeout or interruption. Never target unrelated PIDs.
            if child.poll() is None:
                try:
                    if os.name == "nt":
                        cleanup = subprocess.run(["taskkill", "/PID", str(child.pid), "/T", "/F"],
                                                 capture_output=True, timeout=5, creationflags=subprocess.CREATE_NO_WINDOW)
                        report["treeTerminationExitCode"] = cleanup.returncode
                    else:
                        os.killpg(child.pid, signal.SIGKILL)
                except Exception as error:
                    report["treeTerminationError"] = repr(error)
                finally:
                    try:
                        if child.poll() is None:
                            child.kill()
                        report["exitCode"] = child.wait(timeout=5)
                    except Exception as error:
                        report["childReapError"] = repr(error)
        report["childReaped"] = child.poll() is not None
    report["elapsedSeconds"] = time.monotonic() - started
    report["verifierSourceUnchanged"] = hashlib.sha256(VERIFIER.read_bytes()).hexdigest() == source_hash
    numerical_path = output / "numerical-verification.json"
    accepted = False
    if numerical_path.is_file():
        try:
            numerical = json.loads(numerical_path.read_text(encoding="utf-8"))
            report["numericalStatus"] = numerical.get("status")
            report["numericalReportSha256"] = hashlib.sha256(numerical_path.read_bytes()).hexdigest()
            accepted = numerical.get("status") == "PASS_UNQUALIFIED_HEURISTIC_V2_NUMERICS" and all(numerical.get(k) is v for k, v in FLAGS.items())
        except Exception as error:
            report["numericalReportReadError"] = repr(error)
    report["status"] = "PASS_UNQUALIFIED_HEURISTIC_NUMERICS_PROCESS_V2" if (
        report["exitCode"] == 0 and not report["timedOut"] and "executionError" not in report
        and report["childReaped"] and report["verifierSourceUnchanged"] and accepted
    ) else "FAIL_UNQUALIFIED_HEURISTIC_NUMERICS_PROCESS_V2"
    report["outerSourceSha256"] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    outer.parent.mkdir(parents=True, exist_ok=True)
    with outer.open("x", encoding="utf-8") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    print(json.dumps(report))
    return 0 if report["status"].startswith("PASS_") else 1


if __name__ == "__main__":
    raise SystemExit(main())
