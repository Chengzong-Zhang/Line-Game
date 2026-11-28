"""One real stdlib loader acceptance after independent assembly audit."""
from __future__ import annotations
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import sys
import time
from multiplayer_heuristic_dataset_v2 import ROOT, FLAGS, file_hash, load_audited_dataset


def main():
    parser = argparse.ArgumentParser()
    for name in ("data-root", "assembly-audit", "cost-exclusions", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args()
    output = args.output.resolve()
    partial = output.with_suffix(".partial.json")
    assert not output.exists() and not partial.exists()
    started = time.monotonic()
    sources = [ROOT / "web/tools" / name for name in ("multiplayer_heuristic_dataset_v2.py", "multiplayer_conditional_dataset_v2.py", "verify-multiplayer-heuristic-real-loader-v2.py")]
    hashes = {str(path): file_hash(path) for path in sources}
    report = {"schema": "lifeline-unqualified-heuristic-real-loader-verification-v2",
              "status": "RUNNING_REAL_UNQUALIFIED_HEURISTIC_LOADER_V2", **FLAGS, "fixture": False,
              "heldoutBodiesRead": 0, "sourceHashes": hashes, "diagnosticPhaseTracking": True,
              "phaseTimings": {}, "verificationCommand": [sys.executable, *sys.argv],
              "limits": ["One actual audited loader acceptance, no Torch import, update or export.",
                         "Phase receipts and final complete content rehash are included; not a single cold-load benchmark.",
                         "Does not establish process or supervised validation cost, playing strength or promotion."]}
    output.parent.mkdir(parents=True, exist_ok=True)
    current, phase_started = None, started
    def save(final=False):
        report["elapsedSeconds"] = time.monotonic() - started
        raw = json.dumps(report, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
        value = json.dumps({**report, "integrity": hashlib.sha256(raw.encode()).hexdigest()},
                           ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n"
        if final:
            with output.open("x", encoding="utf-8") as stream:
                stream.write(value)
        else:
            temporary = partial.with_suffix(".tmp")
            with temporary.open("w", encoding="utf-8") as stream:
                stream.write(value)
                stream.flush()
                os.fsync(stream.fileno())
            # Windows readers may momentarily deny delete-sharing. Keep the
            # diagnostic atomic, but bound contention retries to one second;
            # the independent process deadline still covers this wait.
            for attempt in range(21):
                try:
                    os.replace(temporary, partial)
                    break
                except PermissionError:
                    if attempt == 20:
                        raise
                    time.sleep(0.05)
    def phase(name, details):
        nonlocal current, phase_started
        now = time.monotonic()
        if current is not None:
            prior = report["phaseTimings"][current]
            duration = now - phase_started
            prior["seconds"] += duration
            if duration > prior["maxSeconds"]:
                prior["maxSeconds"] = duration
                prior["slowestDetails"] = report["currentPhase"]["details"]
        record = report["phaseTimings"].setdefault(name, {"entries": 0, "seconds": 0.0, "maxSeconds": 0.0, "slowestDetails": None})
        record["entries"] += 1
        current, phase_started = name, now
        report["currentPhase"] = {"name": name, "details": details, "startedAtSeconds": now - started}
        save()
    try:
        phase("assembly-audit-byte-hash", {})
        audit_sha = file_hash(args.assembly_audit)
        manifest, rows, files = load_audited_dataset(args.data_root, args.cost_exclusions, args.assembly_audit,
                                                   audit_sha, fixture=False, on_phase=phase)
        report.update(datasetIdentity=manifest["identity"], samples=len(rows), episodes=len(manifest["episodes"]),
                      assemblyAuditSha256=audit_sha, loaderCompletedAtSeconds=time.monotonic()-started)
        phase("summarize-loaded-buckets", {})
        buckets = {}
        for row in rows:
            key = f"{row['sourceGroup']}/{row['playerCount']}/{row['split']}"
            buckets[key] = buckets.get(key, 0) + 1
        all_files = {**files, **hashes}
        def rehash(record):
            path, expected = record
            assert file_hash(Path(path)) == expected, f"Input changed during real loader: {path}"
        phase("final-content-rehash", {"completed": 0, "total": len(all_files), "workers": 8})
        with ThreadPoolExecutor(max_workers=8) as pool:
            for index, _ in enumerate(pool.map(rehash, all_files.items()), 1):
                if index % 128 == 0:
                    phase("final-content-rehash", {"completed": index, "total": len(all_files), "workers": 8})
        phase("complete", {"files": len(all_files)})
        files_digest = hashlib.sha256(json.dumps(files, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        report.update(status="PASS_REAL_UNQUALIFIED_HEURISTIC_LOADER_V2", buckets=buckets,
                      inputFileCount=len(files), inputFilesCanonicalSha256=files_digest, sourceAndInputHashesUnchanged=True)
        save(final=True)
    except Exception as error:
        report.update(status="FAIL_REAL_UNQUALIFIED_HEURISTIC_LOADER_V2", error=f"{type(error).__name__}: {error}")
        save(final=True)
        raise
    print(json.dumps({key: report[key] for key in ("status", "samples", "episodes", "elapsedSeconds")}))


if __name__ == "__main__":
    main()
