"""Stdlib evidence gate for the candidate-only entry, reusable by preparation."""
from __future__ import annotations
import ast
from pathlib import Path
from multiplayer_heuristic_dataset_v2 import ROOT, FLAGS, require, read_sealed, file_hash

WORKER = ROOT / "web/tools/train-multiplayer-heuristic-v2.py"
ENTRY_VERIFIER = ROOT / "web/tools/verify-multiplayer-heuristic-entry-v2.py"
SCOPE_VERIFIER = ROOT / "web/tools/verify-multiplayer-heuristic-scope-v2.py"
SCOPE_SCHEMA = "lifeline-unqualified-heuristic-scope-recovery-v2"


def worker_sources():
    tree = ast.parse(WORKER.read_text(encoding="utf-8"))
    return next(ast.literal_eval(node.value) for node in tree.body if isinstance(node, ast.Assign)
                and any(isinstance(target, ast.Name) and target.id == "SOURCES" for target in node.targets))


def require_entry_proof(path, core_path, config):
    require(path is not None, "New unqualified entry verification is required")
    path, core_path = Path(path).resolve(), Path(core_path).resolve()
    require(file_hash(path) == config.get("entryVerificationSha256"), "Entry verification byte binding mismatch")
    proof = read_sealed(path)
    extended = proof.get("schema") == SCOPE_SCHEMA
    expected_status = (f"PASS_UNQUALIFIED_HEURISTIC_{config['device'].upper()}_SCOPE_RECOVERY_V2" if extended
                       else f"PASS_UNQUALIFIED_HEURISTIC_{config['device'].upper()}_ENTRY_V2")
    require(proof.get("schema") in ("lifeline-unqualified-heuristic-entry-verification-v2", SCOPE_SCHEMA)
            and proof.get("status") == expected_status
            and proof.get("fixture") is True and proof.get("sourceHashesUnchanged") is True,
            "Exact completed candidate entry verification required")
    for name, expected in FLAGS.items():
        require(proof.get(name) is expected, f"Invalid entry flag {name}")
    require(proof.get("device") == config["device"], "Entry device mismatch")
    require(proof.get("coreRecoveryRef") == {"path": str(core_path), "sha256": file_hash(core_path)}, "Entry/core recovery mismatch")
    require(proof.get("sourceHashes") == {source: file_hash(ROOT / source) for source in worker_sources()}, "Entry source drift")
    require(proof.get("verifierSha256") == file_hash(SCOPE_VERIFIER if extended else ENTRY_VERIFIER), "Entry verifier drift")
    required = {"exact-unqualified-loader-and-core-recovery", "shared-loss-batch-sampler-functions",
                "kill-resume-model-optimizer-rng-sampler-identical", "candidate-only-schemas-and-flags",
                "completed-candidate-byte-preservation", "wrong-data-and-promotion-flags-rejected",
                "validation-reserve-boundary-and-checked-BASE-bucket-equivalence", "validation-batch-yield-resume-identical"}
    require(required.issubset(set(proof.get("checks", []))), "Missing entry checks")
    if extended:
        require(proof.get("coreAnchorOnly") is True and proof.get("completedUpdates") == 52, "Incomplete extended scope evidence")
        tested, scope = proof.get("fixtureConfig", {}), proof.get("acceptedConfigScope", {})
        integer_fields = ("threads", "batchSize", "validationBatchSize", "candidateInterval", "workerWallSeconds")
        require(all(type(config.get(name)) is int and config[name] > 0 for name in integer_fields), "Invalid actual scope integer")
        require(all(type(tested.get(name)) is int for name in (*integer_fields, "updates")), "Invalid tested scope integer")
        expected_scope = {"threads": 1, "maxBatchSize": 2, "maxValidationBatchSize": 4,
                          "candidateInterval": 25, "maxWorkerWallSeconds": 300, "optimizer": "Adam", "dtype": "float32",
                          "samplingCycle": ["late"] * 6 + ["early"] * 3 + ["sac"], "deterministicAlgorithms": True}
        require(scope == expected_scope and tested.get("workerWallSeconds") == 300 and tested.get("candidateInterval") == 25
                and tested.get("updates") == 52 and tested.get("device") == config["device"]
                and tested.get("threads") == 1 and tested.get("batchSize") == 2 and tested.get("validationBatchSize") == 4,
                "Invalid tested extended scope")
        require(config["threads"] == 1 and 0 < config["batchSize"] <= 2 and 0 < config["validationBatchSize"] <= 4
                and config["candidateInterval"] == 25 and 10 <= config["workerWallSeconds"] <= 300,
                "Config exceeds recovered entry scope")
        required_scope_checks = {"independent-supervisor-recovers-worker-exit-with-original-deadline",
                                 "completed-candidates-preserved-through-supervised-recovery",
                                 "new-scope-proof-rejects-outside-config-and-source-drift"}
        require(required_scope_checks.issubset(set(proof.get("checks", []))), "Missing extended scope checks")
        require(proof.get("supervisorAbsoluteBudgetPreserved") is True and proof.get("supervisorRecoveredStateIdentical") is True,
                "Missing supervised recovery outcome")
        require(proof.get("supervisionHashes") == {"web/tools/supervise-three-player-job.mjs": file_hash(ROOT / "web/tools/supervise-three-player-job.mjs")},
                "Extended scope supervisor drift")
        anchor = read_sealed(core_path)
        for field in ("torchVersion", *(["cudaVersion", "cudaDeviceName"] if config["device"] == "cuda" else [])):
            require(proof.get(field) is not None and proof.get(field) == anchor.get(field), "Extended scope runtime differs from core anchor")
    return path


def require_proof_bundle(core_path, entry_path, config):
    """Validate actual scope first; old core evidence retains its old scope."""
    require(core_path is not None, "Core recovery anchor is required")
    core_path = Path(core_path).resolve()
    entry = require_entry_proof(entry_path, core_path, config)
    proof = read_sealed(entry)
    anchor_config = config
    if proof["schema"] == SCOPE_SCHEMA:
        anchor = read_sealed(core_path)
        anchor_config = {**anchor["fixtureConfig"], "recoveryVerificationSha256": config.get("recoveryVerificationSha256")}
        require(anchor_config.get("device") == config["device"], "Actual and anchored devices differ")
    core = require_core_recovery(core_path, anchor_config)
    return core, entry, anchor_config


def require_core_recovery(path, config):
    """Mirror the frozen core gate without importing Torch in preparation."""
    require(path is not None, "Core recovery verification is required")
    path = Path(path).resolve()
    require(file_hash(path) == config.get("recoveryVerificationSha256"), "Core recovery byte binding mismatch")
    proof = read_sealed(path)
    require(proof.get("schema") == "lifeline-conditional-training-fixture-verification-v2"
            and proof.get("status") == f"PASS_CONDITIONAL_TRAINING_V2_{config['device'].upper()}_RECOVERY_FIXTURE"
            and proof.get("mode") == "recovery" and proof.get("fixture") is True
            and proof.get("sourceHashesUnchanged") is True and proof.get("device") == config["device"], "Exact core recovery required")
    tree = ast.parse((ROOT / "web/tools/train-multiplayer-conditional-v2.py").read_text(encoding="utf-8"))
    sources = next(ast.literal_eval(node.value) for node in tree.body if isinstance(node, ast.Assign)
                   and any(isinstance(target, ast.Name) and target.id == "SOURCES" for target in node.targets))
    require(proof.get("sourceHashes") == {source: file_hash(ROOT / source) for source in sources}, "Core recovery source drift")
    require(proof.get("testSha256") == file_hash(ROOT / "web/tools/verify-multiplayer-conditional-v2.py"), "Core verifier source drift")
    require(proof.get("supervisionHashes") == {"web/tools/supervise-three-player-job.mjs": file_hash(ROOT / "web/tools/supervise-three-player-job.mjs")}, "Core supervisor source drift")
    tested, scope = proof["fixtureConfig"], proof["acceptedConfigScope"]
    expected = {"threads": tested["threads"], "maxBatchSize": tested["batchSize"], "maxValidationBatchSize": tested["validationBatchSize"],
                "candidateInterval": tested["candidateInterval"], "maxWorkerWallSeconds": tested["workerWallSeconds"],
                "optimizer": "Adam", "dtype": "float32", "samplingCycle": ["late"] * 6 + ["early"] * 3 + ["sac"], "deterministicAlgorithms": True}
    require(scope == expected and tested["device"] == config["device"], "Invalid core configuration scope")
    require(config["threads"] == scope["threads"] and config["batchSize"] <= scope["maxBatchSize"]
            and config["validationBatchSize"] <= scope["maxValidationBatchSize"] and config["candidateInterval"] == scope["candidateInterval"]
            and 10 <= config["workerWallSeconds"] <= scope["maxWorkerWallSeconds"], "Config exceeds recovered core scope")
    return path
