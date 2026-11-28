"""Bounded observation of the unchanged real loader; no model or data edits."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import time

ROOT = Path(__file__).resolve().parents[2]


def main():
    parser = argparse.ArgumentParser()
    for name in ("data-root", "assembly-audit", "cost-exclusions", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--worker", action="store_true")
    args = parser.parse_args()
    output = args.output.resolve()
    if not args.worker:
        assert not output.exists()
        started = time.monotonic()
        child = subprocess.Popen([sys.executable, "-B", str(Path(__file__).resolve()), *sys.argv[1:], "--worker"], cwd=ROOT)
        timed_out = False
        try:
            code = child.wait(timeout=30)
        except subprocess.TimeoutExpired:
            timed_out = True
            child.kill()
            code = child.wait(timeout=5)
        outer = {"schema": "lifeline-loader-diagnostic-outer-v2", "maximumChildSeconds": 30,
                 "cooperativeObservationSeconds": 25, "timedOut": timed_out, "exitCode": code,
                 "elapsedSeconds": time.monotonic() - started, "report": str(output)}
        with output.with_suffix(".outer.json").open("x", encoding="utf-8") as stream:
            json.dump(outer, stream, ensure_ascii=False, indent=2)
        print(json.dumps(outer))
        return 0 if code in (0, 75) else 1

    import multiplayer_heuristic_dataset_v2 as loader
    started, finished = time.monotonic(), threading.Event()
    functions, stack, lock = {}, [], threading.RLock()
    report = {"schema": "lifeline-loader-io-diagnostic-v2", "status": "OBSERVING_UNCHANGED_LOADER",
              "teacherQualified": False, "strengthVerified": False, "productionPromoted": False, "candidateOnly": True,
              "loaderPass": False, "observedSources": {str(Path(loader.__file__)): hashlib.sha256(Path(loader.__file__).read_bytes()).hexdigest()},
              "heldoutBodiesRead": 0, "verificationCommand": [sys.executable, *sys.argv]}
    output.parent.mkdir(parents=True, exist_ok=True)

    def save(status=None):
        with lock:
            value = {**report, "elapsedSeconds": time.monotonic() - started,
                     "functions": {name: dict(values) for name, values in functions.items()},
                     "activeCalls": [{**item, "elapsedSeconds": time.monotonic() - item["started"]} for item in stack]}
            if status:
                value["status"] = status
        temporary = str(output) + ".tmp"
        with open(temporary, "w", encoding="utf-8") as stream:
            json.dump(value, stream, ensure_ascii=False, indent=2)
        os.replace(temporary, output)

    def wrap(name, original):
        functions[name] = {"calls": 0, "completed": 0, "totalSeconds": 0.0, "maxSeconds": 0.0, "maxPath": None}
        def timed(*values, **kwargs):
            tick = time.monotonic()
            item = {"name": name, "path": str(values[0]), "started": tick}
            with lock:
                functions[name]["calls"] += 1
                stack.append(item)
            try:
                return original(*values, **kwargs)
            finally:
                elapsed = time.monotonic() - tick
                with lock:
                    record = functions[name]
                    record["completed"] += 1
                    record["totalSeconds"] += elapsed
                    if elapsed > record["maxSeconds"]:
                        record["maxSeconds"], record["maxPath"] = elapsed, item["path"]
                    stack.remove(item)
        return timed

    loader.file_hash = wrap("file_hash", loader.file_hash)
    loader.read_sealed = wrap("read_sealed", loader.read_sealed)
    Path.resolve = wrap("Path.resolve", Path.resolve)
    Path.stat = wrap("Path.stat", Path.stat)
    def watch():
        while not finished.wait(1):
            if time.monotonic() - started >= 25:
                save("BOUNDED_DIAGNOSTIC_INTERRUPTED_NO_LOADER_PASS")
                os._exit(75)
            save()
    monitor = threading.Thread(target=watch, daemon=True)
    monitor.start()
    try:
        manifest, rows, files = loader.load_audited_dataset(args.data_root, args.cost_exclusions, args.assembly_audit,
                                                           loader.file_hash(args.assembly_audit), fixture=False)
        report.update(loaderPass=True, samples=len(rows), episodes=len(manifest["episodes"]), files=len(files))
        finished.set()
        monitor.join()
        save("COMPLETE_UNCHANGED_LOADER_DIAGNOSTIC")
        return 0
    except Exception as error:
        report["error"] = f"{type(error).__name__}: {error}"
        finished.set()
        monitor.join()
        save("FAIL_UNCHANGED_LOADER_DIAGNOSTIC")
        raise


if __name__ == "__main__":
    raise SystemExit(main())
