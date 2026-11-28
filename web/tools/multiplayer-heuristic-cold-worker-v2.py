"""One supervised cold validation; no fitting, export, or timing resumption."""
from __future__ import annotations

import hashlib
import importlib.util
import json
import os
from pathlib import Path
import sys
import time

from multiplayer_heuristic_dataset_v2 import ROOT, FLAGS, file_hash, read_sealed


def main():
    assert len(sys.argv) == 3 and sys.argv[1] == "--run-root"
    run = Path(sys.argv[2]).resolve()
    protocol_path = run / "protocol.json"
    protocol = read_sealed(protocol_path)
    assert protocol["schema"] == "lifeline-heuristic-supervised-cold-protocol-v2"
    assert protocol["runRoot"] == str(run) and protocol["formalUpdates"] == 0
    assert all(protocol.get(name) is expected for name, expected in FLAGS.items())
    assert os.environ.get("LIFELINE_SUPERVISOR_ATTEMPT") == "1", "Cold timing cannot resume/retry"
    assert not (run / "cost.json").exists() and not (run / "progress.json").exists()
    identity = file_hash(protocol_path)

    def progress(status, **extra):
        body = {"schema": "lifeline-heuristic-supervised-cold-progress-v2", **FLAGS,
                "identity": identity, "status": status, "progress_units": int(status == "COMPLETE"),
                "formalUpdates": 0, "modelExported": False, "checkpointWritten": False,
                "innerCostClockScope": "Cost-module load after wrapper protocol validation and stdlib loader import; outer host segment is authoritative.",
                "timeEpochMs": int(time.time() * 1000), **extra}
        raw = json.dumps(body, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        sealed = {**body, "integrity": hashlib.sha256(raw.encode()).hexdigest()}
        temporary = run / "progress.json.tmp"
        temporary.write_text(json.dumps(sealed, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        os.replace(temporary, run / "progress.json")

    progress("RUNNING")
    try:
        for marker in ("STOP", "PAUSE"):
            assert not (run / marker).exists(), f"Cold run received {marker}"
        source = ROOT / "web/tools/measure-multiplayer-heuristic-real-cost-v2.py"
        assert file_hash(source) == protocol["files"][str(source.resolve())]
        module_spec = importlib.util.spec_from_file_location("supervised_cold_cost_v2", source)
        cost = importlib.util.module_from_spec(module_spec)
        module_spec.loader.exec_module(cost)
        sys.argv = [str(source), *protocol["costArguments"]]
        assert cost.main() == 0
        report = read_sealed(run / "cost.json")
        assert report["status"] == "PASS_REAL_LOADER_AND_VALIDATION_COST_V2"
        assert report["phase"] == "cold-baseline" and report["updatesMeasured"] == 0
        assert report["validationCompleted"] is True
        assert report["completedValidationBatches"] == report["expectedValidationBatches"]
        assert report["datasetIdentity"] == protocol["datasetIdentity"]
        assert report["modelExported"] is False and report["checkpointWritten"] is False
        for marker in ("STOP", "PAUSE"):
            assert not (run / marker).exists(), f"Cold run received {marker}"
        progress("COMPLETE", costSha256=file_hash(run / "cost.json"))
        return 0
    except Exception as error:
        progress("FAILED", error=f"{type(error).__name__}: {error}")
        raise


if __name__ == "__main__":
    raise SystemExit(main())
