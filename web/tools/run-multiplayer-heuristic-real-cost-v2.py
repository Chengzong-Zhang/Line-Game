"""External 270-second limit around one fresh scope300 Python cost process."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[2]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--outer-output", type=Path, required=True)
    parser.add_argument("--logs-dir", type=Path, default=ROOT / "local_artifacts/multiplayer-20261023/cost-process-logs")
    parser.add_argument("arguments", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    output = args.outer_output.resolve()
    assert not output.exists()
    arguments = args.arguments[1:] if args.arguments[:1] == ["--"] else args.arguments
    assert "--phase" in arguments and "--output" in arguments and "--data-root" in arguments
    stdout_path = args.logs_dir.resolve() / (output.stem + ".stdout.log")
    stderr_path = stdout_path.with_name(stdout_path.name.replace(".stdout.log", ".stderr.log"))
    assert not stdout_path.exists() and not stderr_path.exists()
    stdout_path.parent.mkdir(parents=True, exist_ok=True)
    command = [sys.executable, "-B", str(ROOT / "web/tools/measure-multiplayer-heuristic-real-cost-v2.py"), *arguments]
    started = time.monotonic()
    report = {"schema": "lifeline-unqualified-heuristic-real-cost-outer-v2", "command": command,
              "hardTimeoutSeconds": 270, "timedOut": False, "exitCode": None,
              "stdoutLog": str(stdout_path), "stderrLog": str(stderr_path),
              "teacherQualified": False, "strengthVerified": False, "productionPromoted": False, "candidateOnly": True}
    with stdout_path.open("xb") as stdout, stderr_path.open("xb") as stderr:
        child = subprocess.Popen(command, cwd=ROOT, stdout=stdout, stderr=stderr,
                                 creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
        try:
            report["exitCode"] = child.wait(timeout=270)
        except subprocess.TimeoutExpired:
            report["timedOut"] = True
            child.kill()
            report["exitCode"] = child.wait(timeout=5)
    report["elapsedSeconds"] = time.monotonic() - started
    report["status"] = "PASS_REAL_COST_PROCESS_EXIT_V2" if report["exitCode"] == 0 and not report["timedOut"] else "FAIL_REAL_COST_PROCESS_EXIT_V2"
    report["outerSourceSha256"] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("x", encoding="utf-8") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    print(json.dumps(report))
    return 0 if report["status"].startswith("PASS_") else 1


if __name__ == "__main__":
    raise SystemExit(main())
