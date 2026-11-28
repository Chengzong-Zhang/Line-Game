"""Read fixed source/package allowlists and public GET endpoints; no deployment."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import urllib.request


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def probe(url):
    try:
        with urllib.request.urlopen(url, timeout=12) as response:
            body = response.read()
            return {"url": url, "httpStatus": response.status,
                    "sha256": hashlib.sha256(body).hexdigest(),
                    "response": json.loads(body) if "/api/" in url else None}
    except Exception as error:
        return {"url": url, "error": type(error).__name__ + ": " + str(error)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--main", type=Path, required=True)
    parser.add_argument("--mini", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    names = ["web/web后端/server.py", "web/web后端/online_bots.py",
             "web/web后端/training_contributions.py", "web/web后端/contribution_asgi.py",
             "web/web后端/requirements.txt", "web/web后端/wechat_online.py",
             "web/tools/online_bot_bridge.mjs", "web/tools/validate_contribution.mjs",
             "web/tools/training_contribution_schema.mjs", "web/web前端/GameEngine.js",
             "web/web前端/ReplayCodec.js", "web/web前端/StartingPoints.js", "web/web前端/ResearchAI.js"]
    workspaces = {label: {name: sha(root / name) if (root / name).is_file() else None for name in names}
                  for label, root in (("main", args.main), ("mini", args.mini))}
    prep_path = args.mini / "docs/verification/wechat-contribution-0121-compat-20261023/local-preparation-receipt.json"
    prep = json.loads(prep_path.read_text(encoding="utf-8-sig"))
    package = Path(prep["packageDirectory"])
    artifacts = {name: {"expected": expected, "actual": sha(package / name)}
                 for name, expected in prep["artifacts"].items()}
    inputs = {destination: {"source": relative, "expected": prep["files"][destination],
                           "actual": sha(args.mini / relative)}
              for destination, relative in prep["sourcePaths"].items()}
    urls = ["https://lifelinegame.cn/api/health",
            "https://lifelinegame.cn/api/training/contributions/status",
            "https://lifelinegame.cn/api/wechat/status", "https://lifelinegame.cn/GameEngine.js"]
    with ThreadPoolExecutor(max_workers=4) as pool:
        public = list(pool.map(probe, urls))
    result = {"schema": "lifeline-current-sync-backend-audit-v1",
              "checkedAtUtc": datetime.now(timezone.utc).isoformat(),
              "sourceHashes": workspaces, "collectorPackageDirectory": str(package),
              "collectorPackageArtifactChecks": artifacts, "collectorPackageInputChecks": inputs,
              "collectorPackageMatches": all(row["actual"] == row["expected"] for row in [*artifacts.values(), *inputs.values()]),
              "publicGetChecks": public, "remoteAuthenticatedInspection": False,
              "externalWriteRequests": 0, "credentialsRead": False,
              "scope": "Current local allowlist and public GET observations only; service filesystem requires fresh authenticated preflight"}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"output": str(args.output), "collectorPackageMatches": result["collectorPackageMatches"], "publicGetChecks": public}, ensure_ascii=False))


if __name__ == "__main__":
    main()
