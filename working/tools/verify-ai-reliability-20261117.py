#!/usr/bin/env python3
"""Run the frozen AI reliability checks serially with bounded subprocesses."""
from __future__ import annotations

import argparse
import hashlib
import json
import shlex
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CHECKS = {
    "baseline": [
        "web/web前端/tests/verify-ai-result-contract-20261117.mjs",
        "web/web前端/tests/verify-root-stability-mode-20261117.mjs",
    ],
    "final": [
        "web/web前端/tests/verify-ai-result-contract-20261117.mjs",
        "web/web前端/tests/verify-ai-result-compatibility-20261117.mjs",
        "web/web前端/tests/verify-root-stability-mode-20261117.mjs",
        "web/web前端/tests/verify-root-stability.mjs",
        "web/web前端/tests/verify-root-actions.mjs",
        "web/web前端/tests/verify-minimax-voluntary-pass.mjs",
        "web/web前端/tests/verify-worker-terminal-winning-pass.mjs",
        "web/web前端/tests/verify-ai-control-flow.mjs",
        "web/web前端/tests/verify-root-action-ai.mjs",
        "web/web前端/tests/verify-worker-session-recovery-20261112.mjs",
        "web/web前端/tests/verify-multiplayer-standard-defense.mjs",
        "web/web前端/tests/verify-multiplayer-hard-reply-resilience.mjs",
        "web/web前端/tests/verify-defensive-training-v1.mjs",
    ],
}
HASH_FILES = [
    "web/web前端/OnlineApp.js",
    "web/web前端/RootStability.js",
    "web/web前端/RootTacticalOverlay.js",
    "web/web前端/GameEngine.js",
    "web/web前端/tests/verify-ai-result-compatibility-20261117.mjs",
    "web/web前端/tests/verify-ai-result-contract-20261117.mjs",
    "web/web前端/tests/verify-root-stability-mode-20261117.mjs",
    "working/tools/verify-ai-reliability-20261117.py",
]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--phase", choices=CHECKS, required=True)
    parser.add_argument("--timeout", type=int, default=120,
                        help="external timeout per check in seconds (maximum 120)")
    parser.add_argument("--total-timeout", type=int, default=600,
                        help="overall phase timeout in seconds (maximum 600)")
    parser.add_argument("--output", type=Path,
                        help="new evidence path; existing files are never overwritten")
    args = parser.parse_args()
    if args.timeout < 1 or args.timeout > 120 or args.total_timeout < 1 or args.total_timeout > 600:
        parser.error("--timeout must be 1..120 and --total-timeout must be 1..600 seconds")
    default_target = ROOT / "working/docs/verification/ai-reliability-20261117" / (
        "F-baseline.json" if args.phase == "baseline" else "F-results.json")
    target = (ROOT / args.output).resolve() if args.output and not args.output.is_absolute() else (
        args.output.resolve() if args.output else default_target)
    if target.exists():
        parser.error(f"refusing to overwrite existing evidence: {target}; choose a new --output path")
    run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
    raw_dir = ROOT / "working/tmp/ai-reliability-20261117" / run_id
    raw_dir.mkdir(parents=True, exist_ok=False)
    records = []
    phase_started = time.monotonic()
    for relative in CHECKS[args.phase]:
        remaining = args.total_timeout - (time.monotonic() - phase_started)
        if remaining <= 0:
            log_path = raw_dir / (Path(relative).stem + ".log")
            log_path.write_text("NOT RUN: overall phase deadline exhausted\n", encoding="utf-8")
            records.append({"command": f"node {relative}", "exitCode": None,
                            "timedOut": False, "notRun": True, "durationSeconds": 0,
                            "log": str(log_path.relative_to(ROOT)).replace("\\", "/")})
            print(f"{relative}: NOT RUN total deadline exhausted log={records[-1]['log']}", flush=True)
            continue
        started = time.monotonic()
        command = ["node", relative]
        try:
            result = subprocess.run(command, cwd=ROOT, text=True, stdout=subprocess.PIPE,
                                    stderr=subprocess.STDOUT, encoding="utf-8", errors="replace",
                                    timeout=min(args.timeout, remaining), check=False)
            code, output, timed_out = result.returncode, result.stdout, False
        except subprocess.TimeoutExpired as error:
            code = None
            output = error.stdout or ""
            if isinstance(output, bytes):
                output = output.decode("utf-8", errors="replace")
            output += f"\nEXTERNAL_TIMEOUT after {args.timeout}s\n"
            timed_out = True
        duration = round(time.monotonic() - started, 3)
        log_path = raw_dir / (Path(relative).stem + ".log")
        log_path.write_text(output, encoding="utf-8")
        records.append({"command": " ".join(command), "exitCode": code,
                        "timedOut": timed_out, "durationSeconds": duration,
                        "log": str(log_path.relative_to(ROOT)).replace("\\", "/")})
        print(f"{relative}: exit={code} timeout={timed_out} duration={duration:.3f}s log={records[-1]['log']}", flush=True)
    evidence = {
        "schemaVersion": 1,
        "phase": args.phase,
        "checkedAt": datetime.now(timezone.utc).isoformat(),
        "baseCommit": "2c23aeab60c38628fc077186b1fd50dd38f014c2",
        "branch": subprocess.run(["git", "branch", "--show-current"], cwd=ROOT, text=True,
                                  stdout=subprocess.PIPE, check=True).stdout.strip(),
        "worktree": str(ROOT),
        "timeoutSecondsPerCheck": args.timeout,
        "totalTimeoutSeconds": args.total_timeout,
        "durationSeconds": round(time.monotonic() - phase_started, 3),
        "runnerCommand": shlex.join(["python", *sys.argv]),
        "sourceSha256": {relative: sha256(ROOT / relative) for relative in HASH_FILES},
        "checks": records,
        "scope": "Node contract and regression checks only; not browser, device, match-strength, or training evidence.",
    }
    if args.phase == "baseline":
        runner_exit = 0 if all(record["exitCode"] != 0 and not record["timedOut"] for record in records) else 1
    else:
        runner_exit = 0 if all(record["exitCode"] == 0 and not record["timedOut"] and not record.get("notRun") for record in records) else 1
    evidence["runnerExitCode"] = runner_exit
    target.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"evidence={target}", flush=True)
    return runner_exit


if __name__ == "__main__":
    sys.exit(main())
