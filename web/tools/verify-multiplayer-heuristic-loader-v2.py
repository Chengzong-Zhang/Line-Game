"""Small, stdlib-only tests of the exact audited-data adapter; no training."""
from __future__ import annotations

import argparse
import ast
import copy
import hashlib
import json
from pathlib import Path
import time

from multiplayer_heuristic_dataset_v2 import ROOT, FLAGS, DatasetError, file_hash, load_audited_dataset, read_sealed


def write_new(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    value = {key: item for key, item in value.items() if key != "integrity"}
    raw = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
    sealed = json.dumps({**value, "integrity": hashlib.sha256(raw.encode()).hexdigest()}, ensure_ascii=False,
                        sort_keys=True, separators=(",", ":"), allow_nan=False)
    with path.open("x", encoding="utf-8") as stream:
        stream.write(sealed + "\n")


def main():
    parser = argparse.ArgumentParser()
    for name in ("root", "output", "data-root", "assembly-audit", "cost-exclusions"):
        parser.add_argument("--" + name, required=True, type=Path)
    args = parser.parse_args()
    root = args.root.resolve()
    root.mkdir(parents=True, exist_ok=False)
    started, cases = time.monotonic(), []
    sources = [ROOT / "web/tools" / name for name in ("multiplayer_heuristic_dataset_v2.py", "train-multiplayer-heuristic-v2.py",
        "verify-multiplayer-heuristic-loader-v2.py", "verify-multiplayer-heuristic-assembly-v2.mjs", "multiplayer-heuristic-io-v1.mjs")]
    source_hashes = {str(path): file_hash(path) for path in sources}
    audit_path = args.assembly_audit.resolve()
    audit = read_sealed(audit_path)
    manifest, rows, files = load_audited_dataset(args.data_root, args.cost_exclusions, audit_path, file_hash(audit_path), fixture=True)
    assert len(rows) == 42 and len(manifest["episodes"]) == 18
    assert {row["lossKind"] for row in rows} == {"conditional", "full"}
    cases.append("exact-v3-audit-and-javascript-number-token-chain-loaded")
    assert manifest["teacherVersion"] == 3 and manifest["teacherIdentitiesByPlayerCount"]["3"] != manifest["teacherIdentitiesByPlayerCount"]["4"]
    cases.append("player-specific-unqualified-teacher-identities-preserved")
    assert all(manifest.get(name) is value for name, value in FLAGS.items())
    cases.append("candidate-only-flags-preserved")

    def reject(name, mutate, message, fixture=True):
        changed = copy.deepcopy(audit)
        mutate(changed)
        path = root / (name + ".json")
        write_new(path, changed)
        try:
            load_audited_dataset(args.data_root, args.cost_exclusions, path, file_hash(path), fixture=fixture)
        except DatasetError as error:
            assert message in str(error), str(error)
        else:
            raise AssertionError(name + " was accepted")
        cases.append(name)

    reject("generic-PASS-status-rejected", lambda row: row.update(status="PASS_FAKE"), "Exact accepted")
    reject("different-manifest-bytes-rejected", lambda row: row.update(manifestSha256="0" * 64), "Audit/manifest")
    reject("label-union-alias-rejected", lambda row: row.update(labelManifestIdentity="0" * 64), "Unbound labelManifestIdentity")
    reject("old-protocol-alias-rejected", lambda row: row.update(previousLabelProtocolIdentity="0" * 64), "Unbound previousLabelProtocolIdentity")
    reject("old-failure-ledger-alias-rejected", lambda row: row.update(oldFailureLedgerRef={}), "Unbound oldFailureLedgerRef")
    reject("inheritance-ledger-alias-rejected", lambda row: row.update(inheritanceLedgerRef={}), "Unbound inheritanceLedgerRef")
    reject("stale-verifier-source-rejected", lambda row: row.update(verifierSha256="0" * 64), "verifier source drift")
    reject("missing-label-selection-count-rejected", lambda row: row.update(labelSelectionCount=0), "label union/heldout")
    for flag in FLAGS:
        reject("promotion-flag-" + flag, lambda row, flag=flag: row.update({flag: not FLAGS[flag]}), "candidate-only flag")
    reject("fixture-cannot-enter-real-loader", lambda row: None, "Fixture/real", fixture=False)
    late = read_sealed(Path(manifest["inputs"]["lateManifest"]["path"]))
    heldout = next(record for record in late["episodes"] if record["split"] == "heldout")
    heldout_path = (Path(manifest["inputs"]["lateManifest"]["path"]).parent / heldout["path"]).resolve()
    assert not heldout_path.exists()
    reject("heldout-alias-refused-before-byte-open", lambda row: row["files"].update({str(heldout_path): heldout["sha256"]}), "Heldout body alias")
    token_path = root / "python-number-tokens.json"
    body = '{"values":[1.0,1e-07,-0.0]}'
    token_path.write_text('{"integrity":"' + hashlib.sha256(body.encode()).hexdigest() + '",' + body[1:], encoding="utf-8")
    assert read_sealed(token_path)["values"] == [1, 1e-7, 0]
    cases.append("python-original-number-tokens-retained")
    assert source_hashes == {str(path): file_hash(path) for path in sources}
    report = {"schema": "lifeline-unqualified-heuristic-loader-fixture-verification-v2", "status": "PASS_UNQUALIFIED_HEURISTIC_LOADER_FIXTURE_V2",
              "cases": cases, **FLAGS, "samples": len(rows), "episodes": len(manifest["episodes"]), "sourceHashes": source_hashes,
              "assemblyAuditSha256": file_hash(audit_path), "elapsedSeconds": time.monotonic() - started,
              "realTrainingGate": "REQUIRES_REAL_UNQUALIFIED_AUDIT_AND_CORE_AND_ENTRY_RECOVERY", "limits": ["Synthetic assembled v3 inputs only.", "No Torch import, fitting, GPU operation, recovery or strength test."]}
    write_new(args.output.resolve(), report)
    print(json.dumps({"status": report["status"], "cases": len(cases), "seconds": report["elapsedSeconds"]}))


if __name__ == "__main__":
    main()
