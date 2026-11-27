"""Small stdlib-only checks of the actual numerical verifier hash helper."""
from __future__ import annotations

import argparse
import ast
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import time

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "web/tools/verify-multiplayer-heuristic-numerics-v2.py"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--work-root", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    started = time.monotonic()
    work, output = args.work_root.resolve(), args.output.resolve()
    assert work.is_relative_to(ROOT / "local_artifacts") and not work.exists()
    assert not output.exists()
    work.mkdir(parents=True, exist_ok=False)
    raw = SOURCE.read_bytes()
    tree = ast.parse(raw.decode("utf-8"), filename=str(SOURCE))
    helper = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == "rehash_bound_files"]
    assert len(helper) == 1
    phases = []
    namespace = {"Path": Path, "hashlib": hashlib, "ThreadPoolExecutor": ThreadPoolExecutor,
                 "phase": lambda name, **details: phases.append({"phase": name, **details})}
    exec(compile(ast.Module(body=helper, type_ignores=[]), str(SOURCE), "exec"), namespace)
    verify = namespace["rehash_bound_files"]
    # A multi-chunk file plus a nonalphabetical map exercises EOF and ordering.
    paths = [work / "z-multichunk.bin", work / "a-short.bin", work / "empty.bin"]
    contents = [bytes(range(256)) * 8193 + b"last-37-bytes" * 3, b"short", b""]
    for path, content in zip(paths, contents):
        path.write_bytes(content)
    expected = {str(path): hashlib.sha256(content).hexdigest() for path, content in zip(paths, contents)}
    checks = []
    verify(expected, "first-pass")
    assert phases[-1]["files"] == 3 and phases[-1]["threads"] == 8
    checks.append("complete-multichunk-short-empty-and-ordered-map")
    verify(expected, "second-independent-pass")
    checks.append("unchanged-fresh-second-pass")
    paths[0].write_bytes(contents[0][:-1] + b"X")
    try:
        verify(expected, "cross-pass-mutation")
        raise RuntimeError("Mutated final chunk was accepted")
    except AssertionError as error:
        assert "cross-pass-mutation" in str(error)
    checks.append("cross-pass-last-chunk-mutation-rejected")
    paths[0].write_bytes(contents[0])
    paths[1].unlink()
    try:
        verify(expected, "missing-input")
        raise RuntimeError("Missing input was accepted")
    except FileNotFoundError:
        pass
    checks.append("missing-input-rejected")
    paths[1].write_bytes(contents[1])
    verify(expected, "restored-inputs")
    assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == hashlib.sha256(raw).hexdigest()
    checks.append("fresh-restored-inputs-and-source-unchanged")
    report = {"schema": "lifeline-numerics-rehash-helper-fixture-v2", "status": "PASS_NUMERICS_REHASH_HELPER_V2",
              "teacherQualified": False, "strengthVerified": False, "productionPromoted": False, "candidateOnly": True,
              "checks": checks, "sourcePath": str(SOURCE), "sourceSha256": hashlib.sha256(raw).hexdigest(),
              "elapsedSeconds": time.monotonic() - started, "workRoot": str(work),
              "limits": ["Stdlib hash-helper checks only; no model, numerical parity or strength acceptance."]}
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("x", encoding="utf-8") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    print(json.dumps(report))


if __name__ == "__main__":
    main()
