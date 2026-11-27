"""Small, stdlib-only tests of the exact audited-data adapter; no training."""
from __future__ import annotations

import argparse
import ast
import copy
import hashlib
import json
from pathlib import Path
import time

from multiplayer_conditional_dataset_v2 import ROOT, DatasetError, file_hash, load_audited_dataset, read_sealed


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
    sources = [ROOT / "web/tools" / name for name in ("multiplayer_conditional_dataset_v2.py", "train-multiplayer-conditional-v2.py",
        "verify-multiplayer-conditional-loader-v2.py", "verify-multiplayer-conditional-assembly-v2.mjs", "multiplayer-conditional-io-v2.mjs")]
    source_hashes = {str(path): file_hash(path) for path in sources}
    audit_path = args.assembly_audit.resolve()
    audit = read_sealed(audit_path)
    manifest, rows, files = load_audited_dataset(args.data_root, args.cost_exclusions, audit_path, file_hash(audit_path), fixture=True)
    assert len(rows) == 42 and len(manifest["episodes"]) == 18
    assert {row["lossKind"] for row in rows} == {"conditional", "full"}
    cases.append("exact-v3-audit-and-javascript-number-token-chain-loaded")
    assert manifest["teacherVersion"] == 3 and manifest["teacherIdentitiesByPlayerCount"]["3"] != manifest["teacherIdentitiesByPlayerCount"]["4"]
    cases.append("player-specific-qualified-teacher-identities-preserved")
    for name, expected in (("train-multiplayer-conditional-v1.py", False), ("train-multiplayer-conditional-v2.py", True)):
        tree = ast.parse((ROOT / "web/tools" / name).read_text(encoding="utf-8"))
        assignments = [node.value.value for node in tree.body if isinstance(node, ast.Assign) and isinstance(node.value, ast.Constant)
                       and any(isinstance(target, ast.Name) and target.id == "REAL_DATA_CONTRACT_FINALIZED" for target in node.targets)]
        assert assignments == [expected]
    cases.append("v1-gate-closed-v2-exact-schema-fixed-before-device-recovery")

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
    reject("qualification-protocol-alias-rejected", lambda row: row.update(qualificationIdentity="0" * 64), "Unbound qualificationIdentity")
    reject("stale-verifier-source-rejected", lambda row: row.update(verifierSha256="0" * 64), "verifier source drift")
    reject("missing-native-replay-units-rejected", lambda row: row.update(qualificationUnits=47), "qualification/heldout")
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
    report = {"schema": "lifeline-conditional-loader-fixture-verification-v2", "status": "PASS_EXACT_AUDITED_CONDITIONAL_LOADER_FIXTURE_V2",
              "cases": cases, "samples": len(rows), "episodes": len(manifest["episodes"]), "sourceHashes": source_hashes,
              "assemblyAuditSha256": file_hash(audit_path), "elapsedSeconds": time.monotonic() - started,
              "realTrainingGate": "REQUIRES_REAL_AUDIT_AND_CURRENT_DEVICE_RECOVERY", "limits": ["Synthetic assembled v3 inputs only.", "No Torch import, fitting, GPU operation, recovery or strength test."]}
    write_new(args.output.resolve(), report)
    print(json.dumps({"status": report["status"], "cases": len(cases), "seconds": report["elapsedSeconds"]}))


if __name__ == "__main__":
    main()
