"""Narrow regression checks for unique immutable IO; no Torch or fitting."""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import sys
import time
from types import SimpleNamespace
import multiplayer_heuristic_dataset_v2 as loader


def write_new(path, value):
    raw = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
    with path.open("x", encoding="utf-8") as stream:
        stream.write(json.dumps({**value, "integrity": hashlib.sha256(raw.encode()).hexdigest()},
                               ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n")


def main():
    parser = argparse.ArgumentParser()
    for name in ("root", "data-root", "assembly-audit", "cost-exclusions", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args()
    root, output = args.root.resolve(), args.output.resolve()
    root.mkdir(parents=True, exist_ok=False)
    assert not output.exists()
    started, checks = time.monotonic(), []
    manifest = loader.read_sealed(args.data_root / "manifest.json")
    audit = loader.read_sealed(args.assembly_audit)
    reference = str(Path(manifest["inputs"]["selection"]["path"]).resolve())
    expected = audit["files"][reference]
    assert manifest["inputFiles"][reference] == expected
    counts, original_hash = {}, loader.file_hash
    def counted(path):
        key = str(Path(path))
        counts[key] = counts.get(key, 0) + 1
        return original_hash(path)
    loader.file_hash = counted
    def load(path):
        return loader.load_audited_dataset(args.data_root, args.cost_exclusions, path, original_hash(path), fixture=True)
    baseline, rows, files = load(args.assembly_audit)
    assert len(rows) == 42 and counts[reference] == 1
    old_source = loader.ROOT / "web/tools/experiments/multiplayer_heuristic_dataset_v2_before_unique_io.py"
    assert original_hash(old_source) == "27ec8fd39071d7658e43c3ee29c18df658130ecd7bfe893b3e34f0d40ae9c9e2"
    old_spec = importlib.util.spec_from_file_location("heuristic_loader_before_unique_io", old_source)
    old_loader = importlib.util.module_from_spec(old_spec)
    old_spec.loader.exec_module(old_loader)
    old_manifest, old_rows, old_files = old_loader.load_audited_dataset(args.data_root, args.cost_exclusions, args.assembly_audit,
                                                                      original_hash(args.assembly_audit), fixture=True)
    assert baseline == old_manifest and rows == old_rows and files == old_files
    checks.append("overlapping-raw-reference-hashed-once-with-identical-loaded-rows")
    # An equivalent lexical alias still traverses canonical and physical
    # heldout guards, but need not reread the exact same immutable bytes.
    path = Path(reference)
    # Sealed JSON sorts keys. Put the alias after the canonical reference so
    # the negative case exercises an already-verified cache entry rather than
    # failing on the first bad hash before the alias conflict can be observed.
    alias = str(path.parent.parent / "zz-lexical-alias" / ".." / path.parent.name / path.name)
    assert alias != reference and Path(alias).resolve() == path
    assert reference < alias
    same_alias = {**audit, "files": {**audit["files"], alias: expected}}
    same_path = root / "same-alias.json"
    write_new(same_path, same_alias)
    counts.clear()
    _, second_rows, _ = load(same_path)
    assert rows == second_rows and counts[reference] == 1
    checks.append("canonical-alias-hashed-once-with-identical-loaded-rows")
    for name, changed, message in (
        ("raw-conflict", {**audit, "files": {**audit["files"], reference: "0" * 64}}, "Conflicting frozen byte identities for path"),
        ("alias-conflict", {**audit, "files": {**audit["files"], alias: "0" * 64}}, "Conflicting frozen byte identities for canonical alias"),
    ):
        report_path = root / (name + ".json")
        write_new(report_path, changed)
        try:
            load(report_path)
        except loader.DatasetError as error:
            assert message in str(error), str(error)
        else:
            raise AssertionError(name + " was accepted")
        checks.append(name + "-rejected")
    source_manifest = Path(manifest["inputs"]["lateManifest"]["path"])
    heldout = next(record for record in loader.read_sealed(source_manifest)["episodes"] if record["split"] == "heldout")
    heldout_path = (source_manifest.parent / heldout["path"]).resolve()
    blocked_audit = root / "heldout-before-parallel-reads.json"
    write_new(blocked_audit, {**audit, "files": {**audit["files"], str(heldout_path): heldout["sha256"]}})
    counts.clear()
    try:
        load(blocked_audit)
    except loader.DatasetError as error:
        assert "Heldout body alias" in str(error), str(error)
    else:
        raise AssertionError("Heldout body was accepted")
    assert counts.get(reference, 0) == 0 and counts.get(str(heldout_path), 0) == 0
    checks.append("all-immutable-physical-guards-finish-before-parallel-content-reads")
    # Simulate two physical files differing only by case in a Windows
    # case-sensitive directory; do not change any system directory setting.
    assert os.name == "nt", "This specific alias regression uses Windows semantics"
    case_paths = [root / "PhysicalA.input", root / "Physicala.input"]
    simulated_hashes = {str(path): hashlib.sha256(str(index).encode()).hexdigest() for index, path in enumerate(case_paths)}
    case_audit = root / "physical-case-aliases.json"
    write_new(case_audit, {**audit, "files": {**audit["files"], **simulated_hashes}})
    original_stat, observed = Path.stat, {}
    def simulated_stat(path, *values, **kwargs):
        key = str(path)
        if key in simulated_hashes:
            return SimpleNamespace(st_dev=987654, st_ino=list(simulated_hashes).index(key)+1)
        return original_stat(path, *values, **kwargs)
    def simulated_hash(path):
        key = str(path)
        if key in simulated_hashes:
            observed[key] = observed.get(key, 0) + 1
            return simulated_hashes[key]
        return counted(path)
    try:
        Path.stat, loader.file_hash = simulated_stat, simulated_hash
        _, case_rows, _ = load(case_audit)
        assert rows == case_rows and observed == {str(path): 1 for path in case_paths}
    finally:
        Path.stat, loader.file_hash = original_stat, counted
    checks.append("windows-casefold-distinct-physical-files-both-content-hashed")
    # No process-wide cache may hide changed or missing bytes in a later call.
    extra = root / "independent-input.txt"
    extra.write_text("original", encoding="utf-8")
    extra_audit = root / "extra-audit.json"
    write_new(extra_audit, {**audit, "files": {**audit["files"], str(extra): original_hash(extra)}})
    load(extra_audit)
    extra.write_text("modified", encoding="utf-8")
    try:
        load(extra_audit)
    except loader.DatasetError as error:
        assert "Frozen audited input drift" in str(error)
    else:
        raise AssertionError("Cross-call content mutation was accepted")
    checks.append("next-invocation-rehashes-content-and-rejects-mutation")
    extra.unlink()
    try:
        load(extra_audit)
    except FileNotFoundError:
        pass
    else:
        raise AssertionError("Missing input was accepted")
    checks.append("next-invocation-rejects-missing-input")
    loader.file_hash = original_hash
    stream_fixture = root / "streamed-content.bin"
    stream_bytes = b"complete-stream-check" * 150000
    stream_fixture.write_bytes(stream_bytes)
    assert original_hash(stream_fixture) == hashlib.sha256(stream_bytes).hexdigest()
    checks.append("complete-multiple-chunk-sha256-matches-direct-digest")
    report = {"schema": "lifeline-heuristic-unique-loader-io-verification-v2", "status": "PASS_UNIQUE_LOADER_IO_V2",
              **loader.FLAGS, "fixture": True, "checks": checks, "samples": len(rows), "elapsedSeconds": time.monotonic() - started,
              "loaderSha256": original_hash(Path(loader.__file__)), "verifierSha256": original_hash(Path(__file__)),
              "originalLoaderSnapshotSha256": original_hash(old_source),
              "assemblyAuditSha256": original_hash(args.assembly_audit), "verificationCommand": [sys.executable, *sys.argv],
              "limits": ["Synthetic exact-row equivalence and input identity rejection only.",
                         "No training, recovery, real-input timing or strength claim."]}
    output.parent.mkdir(parents=True, exist_ok=True)
    write_new(output, report)
    print(json.dumps({"status": report["status"], "checks": len(checks), "elapsedSeconds": report["elapsedSeconds"]}))


if __name__ == "__main__":
    main()
