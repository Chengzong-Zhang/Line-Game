"""Capture selected production AI identities without changing the server."""

import datetime
import argparse
import difflib
import hashlib
import json
from pathlib import Path
import platform
import re
import subprocess


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "working/docs/verification/ai-reliability-20261117/baseline.json"
ORIGIN = "https://lifelinegame.cn/"
FILES = [
    "AIWorker.js", "AIEngine.js", "AIStateProtocol.js", "GameEngine.js",
    "GameController.js", "LocalAIModes.js", "LocalAIWorkerFactory.js",
    "MultiplayerRuntime.js", "MultiplayerHardWorkerRuntime.js",
    "RootStability.js", "RootTacticalOverlay.js", "MultiplayerStandardDefense.js",
    "AIPassDisciplineV4.js", "TopologySearchAI.js", "DefensiveTrainingTeacher.js",
    "DefensiveTrainingContract.js",
]


def fetch(name):
    return subprocess.check_output([
        "curl.exe", "--fail", "--silent", "--show-error", "--max-time", "20",
        ORIGIN + name,
    ])


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def normalized(data):
    return re.sub(rb"\?v=[A-Za-z0-9_-]+", b"?v=CACHE_VERSION", data).replace(b"\r\n", b"\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    output = parser.parse_args().output
    if output.exists():
        raise SystemExit("Evidence already exists. Choose a fresh --output path for a new observation.")
    manifest_bytes = fetch("release-manifest.json")
    manifest = json.loads(manifest_bytes)
    items = []
    for name in FILES:
        path = ROOT / "web/web前端" / name
        if not path.exists():
            items.append({"file": name, "localMissing": True})
            continue
        local = path.read_bytes()
        try:
            public = fetch(name)
        except subprocess.CalledProcessError as error:
            items.append({"file": name, "sourceSha256": sha256(local), "publicFetchExit": error.returncode})
            continue
        equal = normalized(local) == normalized(public)
        item = {
            "file": name,
            "sourceSha256": sha256(local),
            "publicSha256": sha256(public),
            "equalIgnoringCacheVersionAndCRLF": equal,
        }
        if not equal:
            item["differenceSample"] = list(difflib.unified_diff(
                local.decode("utf8").splitlines(), public.decode("utf8").splitlines(),
            ))[:28]
        items.append(item)
    report = {
        "schemaVersion": 1,
        "checkedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "baseCommit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
        "branch": subprocess.check_output(["git", "branch", "--show-current"], cwd=ROOT, text=True).strip(),
        "worktree": str(ROOT),
        "publicOrigin": ORIGIN,
        "manifestSha256": sha256(manifest_bytes),
        "manifestIdentity": {key: value for key, value in manifest.items() if key not in {"files", "artifacts", "entries"}},
        "files": items,
        "device": {"platform": platform.platform(), "processor": platform.processor()},
        "scope": "Selected public runtime files. Cache-query and CRLF normalization is explicit. Complete release equivalence was not checked.",
        "command": "python working/tools/audit-ai-runtime-20261117.py",
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    print(json.dumps({"manifestIdentity": report["manifestIdentity"], "files": items}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
