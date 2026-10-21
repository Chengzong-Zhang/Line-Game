"""Check existing v4 Worker fixtures through an isolated in-process backend."""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
MODEL = "three-player-search-v4-round12"
COLORS = {"BLACK", "WHITE", "PURPLE"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixture-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        raise FileExistsError("Refusing to replace an existing verification receipt")
    backend = ROOT / "web/web后端/training_contributions.py"
    spec = importlib.util.spec_from_file_location("v4_contribution_receiver_verification", backend)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert MODEL in module.THREE_PLAYER_MODEL_IDS
    environment_before = {key: os.environ.get(key) for key in ("LIFELINE_CONTRIBUTIONS_DIR", "LIFELINE_NODE")}
    sources = [Path(__file__), backend, ROOT / "web/tools/validate_contribution.mjs",
               ROOT / "web/web前端/GameEngine.js", ROOT / "web/web前端/ReplayCodec.js",
               ROOT / "web/web前端/ResearchAI.js",
               ROOT / f"web/web前端/assets/research-ai/{MODEL}.json"]
    fixtures = []
    for count in (1, 2):
        for focal in ("BLACK", "WHITE", "PURPLE"):
            path = args.fixture_root / f"ai{count}-{focal.lower()}.json"
            payload = json.loads(path.read_bytes())
            expected_seats = {focal} if count == 1 else COLORS - {focal}
            actors = payload["context"]["actors"]
            assert set(actors) == COLORS
            assert {seat for seat, actor in actors.items() if actor["kind"] == "ai"} == expected_seats
            for seat in expected_seats:
                assert actors[seat] == {"kind": "ai", "strategy": "three-player", "modelId": MODEL}
            assert payload["replay"]["terminal"] and payload["replay"]["actions"]
            fixtures.append((path, payload, sorted(expected_seats)))
            sources.append(path)
    digest = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
    source_hashes = {str(path.resolve()): digest(path) for path in sources}

    def client_for(store):
        app = FastAPI()
        app.include_router(module.create_router(store))
        return TestClient(app)

    def stored_rows(store):
        with store.connect() as database:
            return database.execute("SELECT game_id,document,received_at FROM inbox ORDER BY game_id").fetchall()

    rows, seen, shared_results = [], {}, []
    with tempfile.TemporaryDirectory(prefix="lifeline-v4-contribution-") as temporary:
        for path, payload, seats in fixtures:
            directory = Path(temporary) / path.stem
            store = module.ContributionStore(directory)
            with client_for(store) as client:
                first = client.post("/api/training/contributions", json=payload)
                assert first.status_code == 200, first.text
                assert first.json()["status"] == "awaiting_review"
                before = stored_rows(store)
                assert len(before) == 1
                record = json.loads(before[0][1])
                assert record["context"]["actors"] == payload["context"]["actors"]
                assert record["replay"] == payload["replay"]
                assert record["replay"]["terminal"] == payload["replay"]["terminal"]
                repeated = client.post("/api/training/contributions", json=payload)
                assert repeated.status_code == 200, repeated.text
                assert repeated.json() == {"game_id": first.json()["game_id"], "status": "duplicate"}
            restarted = module.ContributionStore(directory).accept(payload)
            assert restarted == repeated.json()
            assert stored_rows(store) == before, "Duplicate/restart must not overwrite data or timestamps"
            rows.append({"fixture": str(path.resolve()), "fixtureSha256": source_hashes[str(path.resolve())],
                         "aiSeats": seats, "gameId": first.json()["game_id"], "httpStatus": first.status_code,
                         "acceptStatus": first.json()["status"], "repeatStatus": repeated.json()["status"],
                         "restartStatus": restarted["status"], "storedRows": 1,
                         "actorsPreserved": True, "fullReplayAndTerminalPreserved": True,
                         "duplicateLeavesBytesAndTimestampUnchanged": True})
        # Deduplication is by gameplay, not actor labels. Check this explicitly
        # instead of assuming that six seat fixtures imply six distinct games.
        shared = module.ContributionStore(Path(temporary) / "shared")
        with client_for(shared) as client:
            for path, payload, seats in fixtures:
                response = client.post("/api/training/contributions", json=payload)
                assert response.status_code == 200, response.text
                result = response.json()
                expected = "duplicate" if result["game_id"] in seen else "awaiting_review"
                assert result["status"] == expected
                seen.setdefault(result["game_id"], payload)
                shared_results.append({"fixture": path.name, **result})
            before = stored_rows(shared)
            for _, payload, _ in fixtures:
                response = client.post("/api/training/contributions", json=payload)
                assert response.status_code == 200 and response.json()["status"] == "duplicate", response.text
            assert stored_rows(shared) == before
        assert len(before) == len(seen)
        for game_id, document, _ in before:
            record = json.loads(document)
            assert record["context"]["actors"] == seen[game_id]["context"]["actors"]
            assert record["replay"] == seen[game_id]["replay"]
    assert environment_before == {key: os.environ.get(key) for key in environment_before}
    assert all(digest(Path(path)) == expected for path, expected in source_hashes.items())
    receipt = {"status": "PASS_V4_BACKEND_CONTRIBUTION_RECEIVER", "createdAt": datetime.now(timezone.utc).isoformat(),
               "python": sys.version, "command": subprocess.list2cmdline([sys.executable, str(Path(__file__).resolve()),
                   "--fixture-root", str(args.fixture_root.resolve()), "--output", str(args.output.resolve())]),
               "modelId": MODEL, "fixturesAcceptedInIsolation": len(rows), "rows": rows,
               "sharedStore": {"uniqueGameplayRows": len(seen), "firstPass": shared_results,
                   "secondPassAllDuplicate": True, "firstAcceptedActorsAndReplayPreserved": True},
               "sourceHashes": source_hashes, "collectionEnvironmentUnchanged": True,
               "temporaryStoresRemoved": True, "networkServerStarted": False, "remoteUpload": False,
               "scope": "Existing synthetic v4 Worker terminal fixtures through real FastAPI router, ContributionStore, SQLite and Node rule replay validator via in-process TestClient; no server, remote upload or collection-switch changes."}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("x", encoding="utf-8", newline="\n") as handle:
        json.dump(receipt, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print(json.dumps({"status": receipt["status"], "fixturesAccepted": len(rows),
                      "uniqueGameplayRows": len(seen), "output": str(args.output.resolve())}))


if __name__ == "__main__":
    main()
