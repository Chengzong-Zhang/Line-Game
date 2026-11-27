"""Exact candidate-only input adapter; qualified conditional v2 remains closed."""
from __future__ import annotations
import copy
from concurrent.futures import ThreadPoolExecutor
import hashlib
import math
import os
from pathlib import Path
from multiplayer_conditional_dataset_v2 import ROOT, HEX, DatasetError, require, read_sealed

FLAGS = {"teacherQualified": False, "strengthVerified": False, "productionPromoted": False, "candidateOnly": True}
BINDINGS = ("sourceLateDatasetIdentity", "labelManifestIdentity", "trialTeacherProtocolIdentity", "fullLabelProtocolIdentity",
            "previousLabelProtocolIdentity", "oldFailureLedgerRef", "inheritanceLedgerRef",
            "teacherIdentitiesByPlayerCount", "teacherCore", "proposalStrategy", "teacherLeafContractIdentity",
            "teacherLeafSettings", "qualificationFailureRefs")


def file_hash(path):
    """Complete content hash using one MiB chunks."""
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()

def load_audited_dataset(directory, exclusion_path, audit_path, audit_sha256, *, fixture=False, on_phase=None):
    def emit_phase(name, **details):
        if on_phase is not None:
            on_phase(name, details)
    emit_phase("manifest-and-audit")
    directory, exclusion_path, audit_path = map(lambda value: Path(value).resolve(), (directory, exclusion_path, audit_path))
    require(HEX.fullmatch(audit_sha256 or "") is not None and file_hash(audit_path) == audit_sha256, "Assembly audit byte binding mismatch")
    manifest_path = directory / "manifest.json"
    manifest, audit = read_sealed(manifest_path), read_sealed(audit_path)
    require(manifest.get("schema") == "lifeline-heuristic-distillation-unqualified-dataset-v2", "Unsupported conditional dataset")
    require(manifest.get("status") == "ASSEMBLED_PENDING_INDEPENDENT_AUDIT", "Unexpected assembly state")
    require(manifest.get("fixture") is fixture and audit.get("fixture") is fixture, "Fixture/real data boundary mismatch")
    require(manifest.get("teacherVersion") == 3, "Unsupported teacher schema version")
    require(audit.get("schema") == "lifeline-heuristic-distillation-unqualified-assembly-audit-v2", "Unsupported assembly audit")
    expected = "PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_FIXTURE_V2" if fixture else "PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_V2"
    require(audit.get("status") == expected, "Exact accepted assembly status required")
    require(audit.get("manifestSha256") == file_hash(manifest_path) and audit.get("datasetIdentity") == manifest.get("identity"), "Audit/manifest identity mismatch")
    require(HEX.fullmatch(manifest.get("identity", "")) is not None, "Missing dataset identity")
    require(audit.get("heldoutBodiesRead") == 0 and type(audit.get("labelSelectionCount")) is int and audit["labelSelectionCount"] > 0,
            "Unaccepted label union/heldout boundary")
    for value in (manifest, manifest["identityBody"], audit):
        for name, expected in FLAGS.items():
            require(value.get(name) is expected, f"Invalid candidate-only flag {name}")
    for name in BINDINGS:
        require(name in manifest and manifest[name] == audit.get(name) == manifest["identityBody"].get(name), f"Unbound {name}")
    require(manifest["trialTeacherProtocolIdentity"] != manifest["fullLabelProtocolIdentity"], "Trial/full protocol identity alias")
    for field, source in (("verifierSha256", "verify-multiplayer-heuristic-assembly-v2.mjs"), ("ioSha256", "multiplayer-conditional-io-v2.mjs")):
        require(audit.get(field) == file_hash(ROOT / "web/tools" / source), "Independent assembly verifier source drift")
    require(manifest["episodes"] == manifest["identityBody"].get("episodes") and manifest["inputs"] == manifest["identityBody"].get("inputs"), "Manifest identity-body mismatch")
    require(manifest["identityBody"].get("sampler", {}).get("cycle") == ["late"] * 6 + ["early"] * 3 + ["sac"], "Sampler contract mismatch")
    files = {str(manifest_path): file_hash(manifest_path), str(audit_path): audit_sha256, str(exclusion_path): file_hash(exclusion_path)}
    exclusions = read_sealed(exclusion_path)
    require(exclusions.get("schema") == "lifeline-teacher-cost-fit-exclusions-v1", "Invalid cost exclusions")
    blocked_ids = {row["sampleId"] for row in exclusions["selections"]}
    blocked_observations = {row["modelObservationHash"] for row in exclusions["selections"]}
    require(len(blocked_ids) == len(blocked_observations) == 4, "Four fixed cost exclusions required")
    require(manifest.get("costExclusionsSha256") == files[str(exclusion_path)] == manifest["inputs"]["costExclusions"]["sha256"], "Cost exclusion byte mismatch")
    # Metadata is enough to refuse aliases of heldout bodies before hashing the
    # audit's saved files. The adapter never opens a heldout trajectory itself.
    emit_phase("heldout-manifest-metadata")
    forbidden, forbidden_physical = set(), set()
    for name in ("lateManifest", "earlyManifest", "sacManifest"):
        ref = manifest["inputs"][name]
        path = Path(ref["path"]).resolve()
        require(file_hash(path) == ref["sha256"], "Source manifest drift")
        for record in read_sealed(path)["episodes"]:
            if record["split"] == "heldout":
                heldout_path = (path.parent / record["path"]).resolve()
                forbidden.add(str(heldout_path).casefold())
                if heldout_path.exists():
                    info = heldout_path.stat()
                    forbidden_physical.add((info.st_dev, info.st_ino))
    # These maps deliberately overlap. Merge their expected byte identities
    # before IO; a repeated reference is not another immutable input. The
    # cache is local to this invocation and never replaces a content hash with
    # a timestamp check. Resolve/physical heldout guards still precede every
    # canonical alias lookup, including aliases of an already verified file.
    emit_phase("merge-immutable-references")
    expected_files = {}
    for source_map in (audit.get("files", {}), manifest.get("inputFiles", {}), manifest.get("sourceHashes", {})):
        require(source_map, "Missing independently checked file identities")
        for name, expected_hash in source_map.items():
            require(HEX.fullmatch(expected_hash or "") is not None, f"Invalid frozen byte identity: {name}")
            require(name not in expected_files or expected_files[name] == expected_hash,
                    f"Conflicting frozen byte identities for path: {name}")
            expected_files[name] = expected_hash
    canonical_hashes, normalized_files = {}, []
    for ordinal, (name, expected_hash) in enumerate(expected_files.items()):
        if ordinal % 128 == 0:
            emit_phase("normalize-immutable-references", completed=ordinal, total=len(expected_files))
        path = Path(name).resolve()
        require(str(path).casefold() not in forbidden, "Heldout body alias cannot enter training")
        info = path.stat()
        require((info.st_dev, info.st_ino) not in forbidden_physical, "Heldout hardlink cannot enter training")
        canonical_name = str(path).casefold() if os.name == "nt" else str(path)
        canonical_key = (canonical_name, info.st_dev, info.st_ino)
        if canonical_key in canonical_hashes:
            require(canonical_hashes[canonical_key][1] == expected_hash, f"Conflicting frozen byte identities for canonical alias: {name}")
        else:
            canonical_hashes[canonical_key] = (path, expected_hash)
        normalized_files.append((str(path), expected_hash))
    # Finish every alias/heldout guard before concurrent content reads. This
    # bounded pool only overlaps immutable IO; no training work runs here.
    def verify_frozen(record):
        path, expected_hash = record
        require(file_hash(path) == expected_hash, f"Frozen audited input drift: {path}")
    emit_phase("verify-immutable-references", completed=0, total=len(canonical_hashes), workers=8)
    with ThreadPoolExecutor(max_workers=8) as pool:
        for ordinal, _ in enumerate(pool.map(verify_frozen, canonical_hashes.values()), 1):
            if ordinal % 128 == 0:
                emit_phase("verify-immutable-references", completed=ordinal, total=len(canonical_hashes), workers=8)
    for name, expected_hash in normalized_files:
        files[name] = expected_hash
    rows, seen, trajectories, observations, buckets = [], set(), set(), {}, {}
    for record in manifest["episodes"]:
        emit_phase("episode-byte-hash", episode=record["id"], samples=record["samples"])
        require(record["split"] in ("train", "validation"), "Heldout/invalid split input")
        path = (directory / record["path"]).resolve()
        require(path.is_relative_to(directory) and path != directory, "Unsafe episode path")
        require(file_hash(path) == record["sha256"], "Episode byte drift")
        files[str(path)] = record["sha256"]
        emit_phase("episode-read-and-seal", episode=record["id"], samples=record["samples"])
        episode = read_sealed(path)
        require(episode["id"] == record["id"] and episode["split"] == record["split"] and len(episode["samples"]) == record["samples"], "Episode identity/count mismatch")
        trajectory = (episode["sourceDatasetIdentity"], episode["sourceTrajectoryId"])
        require(trajectory not in trajectories, "Duplicate or split trajectory")
        trajectories.add(trajectory)
        emit_phase("episode-sample-validation", episode=record["id"], samples=record["samples"])
        for source in episode["samples"]:
            row = copy.deepcopy(source)
            sample_id, observation = row.get("sampleId"), row.get("modelObservationHash", "")
            require(isinstance(sample_id, str) and sample_id and sample_id not in seen, "Missing/duplicate sample ID")
            require(HEX.fullmatch(observation) is not None, "Missing model observation identity")
            require(sample_id not in blocked_ids and observation not in blocked_observations, "Cost calibration state cannot enter fitting")
            seen.add(sample_id)
            group, players, size = row.get("sourceGroup"), row.get("playerCount"), row.get("gridSize")
            require(group == episode["sourceGroup"] == record["sourceGroup"] and group in ("late", "early", "sac"), "Source group mismatch")
            require(type(size) is int and 5 <= size <= 15 and (players == 2 if group == "sac" else players in (3, 4, 5, 6)), "Source/player/size mismatch")
            require(group != "late" or size == 15, "New data must be native size15")
            features, legal, relations = row["features"], row["legal"], row["relations"]
            n = len(features)
            require(n > 0 and all(len(values) == 11 and all(type(v) in (int, float) and math.isfinite(v) for v in values) for values in features), "Invalid features")
            require(legal and len(set(legal)) == len(legal) and all(type(i) is int and 0 <= i < n for i in legal), "Invalid full legal mask")
            require(len(relations) == 3 and all(len(relation) == n and all(len(set(neighbors)) == len(neighbors) and all(type(i) is int and 0 <= i < n for i in neighbors) for neighbors in relation) for relation in relations), "Invalid topology")
            if group == "late":
                label = row["conditionalLabel"]
                require(label.get("schema") == f"lifeline-fixed-candidate-label-v{manifest['teacherVersion']}" and label.get("complete") is True and label.get("eligible") is True and label.get("selectedPass") is False, "Incomplete/ineligible comparison")
                require(label.get("teacherIdentity") == manifest["teacherIdentitiesByPlayerCount"][str(players)] and label.get("leafContractIdentity") == manifest["teacherLeafContractIdentity"], "Unqualified teacher identity mismatch")
                require(label.get("sourceIdentity") == row.get("teacherSourceIdentity") == row["sourceRef"]["sourceStateSha256"], "Teacher source join mismatch")
                require("target" not in row and label.get("legal") == sorted(legal), "Conditional/full target mismatch")
                indices, targets = label["comparisonIndices"], label["conditionalTarget"]
                require(len(indices) >= 2 and len(set(indices)) == len(indices) and all(type(i) is int and i in legal for i in indices), "Invalid comparison set")
                require(label.get("comparisonMask") == [i in indices for i in range(n)], "Comparison mask mismatch")
                require(len(targets) == len(indices) and {item["actionIndex"] for item in targets} == set(indices), "Conditional target mismatch")
                probability = {item["actionIndex"]: item["probability"] for item in targets}
                target = [probability[i] for i in indices]
                require(type(row.get("ply")) is int and (row["ply"] in (32, 64) or row["ply"] >= 96), "Invalid new-data phase")
                row["lossKind"], row["comparisonIndices"], row["phase"] = "conditional", indices, "late" if row["ply"] >= 96 else "early"
            else:
                target = row["target"]
                require(len(target) == n and all(target[i] == 0 for i in range(n) if i not in legal), "Invalid full target")
                target = [target[i] for i in legal]
                row["lossKind"], row["comparisonIndices"], row["phase"] = "full", legal, "replay"
            require(all(type(p) in (int, float) and math.isfinite(p) and p >= 0 for p in target) and abs(sum(target) - 1) <= 1e-5, "Invalid probability target")
            row["lossTarget"], row["split"], row["episodeId"] = target, episode["split"], episode["id"]
            observations.setdefault(observation, set()).add(row["split"])
            key = f"{group}/{players}/{row['phase']}/{row['split']}"
            buckets[key] = buckets.get(key, 0) + 1
            rows.append(row)
    emit_phase("sampler-and-count-validation", samples=len(rows), episodes=len(manifest["episodes"]))
    require(rows and len(rows) == audit.get("samples") and len(manifest["episodes"]) == audit.get("episodes"), "Audited count mismatch")
    require(buckets == audit.get("buckets") == manifest["identityBody"].get("buckets"), "Audited sampler buckets mismatch")
    for row in rows:
        require(row["sourceGroup"] != "late" or len(observations[row["modelObservationHash"]]) == 1, "Late/replay cross-split collision")
    for player in (3, 4, 5, 6):
        for split in ("train", "validation"):
            for phase in ("early", "late"):
                require(buckets.get(f"late/{player}/{phase}/{split}", 0) > 0, "Missing new-data sampler bucket")
            require(buckets.get(f"early/{player}/replay/{split}", 0) > 0, "Missing old multiplayer replay bucket")
    require(buckets.get("sac/2/replay/train", 0) > 0, "Missing SAC replay bucket")
    emit_phase("loader-complete", samples=len(rows), episodes=len(manifest["episodes"]), files=len(files))
    return manifest, rows, files
