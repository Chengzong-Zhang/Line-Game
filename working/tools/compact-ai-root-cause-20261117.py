"""Archive original AI receipts locally and retain compact, linked evidence."""

import argparse
import hashlib
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
DOCUMENTS = ROOT / "working/docs/verification/ai-root-cause-20261117"
ARCHIVE = ROOT / "working/tmp/ai-root-cause-20261117/evidence-raw"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def omitted(value, kind):
    encoded = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return {
        "archivedContent": kind,
        "items": len(value),
        "compactJsonUtf8Sha256": digest(encoded),
    }


def decision_summary(value):
    summary = {name: value.get(name) for name in
               ("action", "legal", "actorMatches", "referenceBest", "wallMs", "status", "error")}
    summary["chosenOutcome"] = (value.get("chosenReference") or {}).get("outcome")
    summary["phase"] = {name: item for name, item in value.get("phase", {}).items()
                        if not isinstance(item, (dict, list))}
    statistics = value.get("searchStats") or {}
    summary["search"] = {name: statistics[name] for name in
                         ("algorithm", "completedDepth", "partial", "complete", "decisionSource")
                         if name in statistics}
    summary["moves"] = (value.get("result") or {}).get("moves")
    return summary


def compact(value, key=""):
    if isinstance(value, dict):
        if "gridEntries" in value and "historyHashes" in value:
            return omitted(value, "complete native state")
        if key == "results" and "baseline" in value and "candidate" in value:
            return {name: decision_summary(value[name]) for name in ("baseline", "candidate")}
        if key in {"searchStats", "tacticalInfo", "probe", "fallbackSearch", "tacticalSearch"}:
            retained = {name: item for name, item in value.items()
                        if not isinstance(item, (dict, list)) or name in {"point", "areas"}}
            for name in ("exactEndgame", "selected", "anchor", "terminal", "before", "after"):
                if name in value:
                    retained[name] = compact(value[name], name)
            return retained
        if key == "result" and value.get("type") == "RESULT":
            return {name: compact(value[name], name)
                    for name in ("type", "moves", "currentPlayer", "positionRevision") if name in value}
        return {name: compact(item, name) for name, item in value.items()}
    if isinstance(value, list):
        if key in {"messages", "events"}:
            summary = omitted(value, "Worker message sequence")
            summary["types"] = [item.get("type") for item in value if isinstance(item, dict)]
            finals = [item for item in value if isinstance(item, dict) and item.get("type") == "RESULT"]
            summary["finalResult"] = compact(finals[-1], "result") if finals else None
            return summary
        if key in {"evaluated", "rootComparisons", "probes"}:
            return omitted(value, key)
        if key in {"prefix", "replies", "probes"} and len(value) > 16:
            return omitted(value, key)
        return [compact(item) for item in value]
    return value


def archive(name):
    source = (DOCUMENTS / name).resolve()
    if source.parent != DOCUMENTS.resolve() or source.suffix != ".json":
        raise ValueError("Expected one JSON receipt filename inside the current evidence directory")
    target = ARCHIVE / source.name
    derived = DOCUMENTS / (source.stem + ".compact.json")
    if target.exists() or derived.exists():
        raise FileExistsError("Original archive and compact evidence require new filenames")
    data = source.read_bytes()
    parsed = json.loads(data.decode("utf-8-sig"))
    record = {
        "schema": "lifeline-compact-evidence-v1",
        "originalPath": source.relative_to(ROOT).as_posix(),
        "archivePath": target.relative_to(ROOT).as_posix(),
        "originalSha256": digest(data),
        "originalBytes": len(data),
        "evidence": compact(parsed),
    }
    with target.open("xb") as stream:
        stream.write(data)
    if digest(target.read_bytes()) != record["originalSha256"]:
        raise ValueError("Archived bytes failed verification")
    with derived.open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(record, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    source.unlink()
    print(json.dumps({"receipt": derived.name, "originalSha256": record["originalSha256"],
                      "bytes": derived.stat().st_size}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipts", nargs="+")
    args = parser.parse_args()
    ARCHIVE.mkdir(parents=True, exist_ok=True)
    for name in args.receipts:
        archive(name)


if __name__ == "__main__":
    main()
