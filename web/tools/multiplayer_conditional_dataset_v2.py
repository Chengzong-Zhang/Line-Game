"""Read exactly audited v2 conditional artifacts without importing Torch.

This is an input adapter, not a replacement for the independent Node auditor.
The audit binds the original JavaScript manifest bytes and every consumed file.
"""
from __future__ import annotations

import copy
import hashlib
import json
import math
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
HEX = re.compile(r"^[a-f0-9]{64}$")
BINDINGS = ("sourceLateDatasetIdentity", "qualificationTeacherProtocolIdentity",
            "fullLabelProtocolIdentity", "qualificationIdentity", "teacherIdentitiesByPlayerCount",
            "teacherCore", "proposalStrategy", "teacherLeafContractIdentity", "teacherLeafSettings")


class DatasetError(ValueError):
    pass


def require(condition, message):
    if not condition:
        raise DatasetError(message)


def file_hash(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def read_sealed(path):
    """Validate the saved JSON number tokens, not Python's numeric spelling."""
    text = Path(path).read_text(encoding="utf-8")
    compact, quoted, escaped = [], False, False
    for char in text.strip():
        if quoted:
            compact.append(char)
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                quoted = False
        elif char == '"':
            quoted = True
            compact.append(char)
        elif not char.isspace():
            compact.append(char)
    raw = "".join(compact)
    require(raw.startswith("{") and raw.endswith("}"), "Sealed JSON must be an object")
    members, start, depth, quoted, escaped = [], 1, 0, False, False
    for index in range(1, len(raw) - 1):
        char = raw[index]
        if quoted:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                quoted = False
        elif char == '"':
            quoted = True
        elif char in "{[":
            depth += 1
        elif char in "}]":
            depth -= 1
        elif char == "," and depth == 0:
            members.append(raw[start:index])
            start = index + 1
    members.append(raw[start:-1])
    require(sum(member.startswith('"integrity":') for member in members) == 1, "Missing/duplicate integrity member")
    body_text = "{" + ",".join(member for member in members if not member.startswith('"integrity":')) + "}"
    value = json.loads(raw)
    seal = value.pop("integrity")
    require(HEX.fullmatch(seal or "") and hashlib.sha256(body_text.encode()).hexdigest() == seal,
            f"Corrupt sealed JSON: {path}")
    return value


def load_audited_dataset(directory, exclusion_path, audit_path, audit_sha256, *, fixture=False):
    directory, exclusion_path, audit_path = map(lambda value: Path(value).resolve(), (directory, exclusion_path, audit_path))
    require(HEX.fullmatch(audit_sha256 or "") is not None and file_hash(audit_path) == audit_sha256, "Assembly audit byte binding mismatch")
    manifest_path = directory / "manifest.json"
    manifest, audit = read_sealed(manifest_path), read_sealed(audit_path)
    require(manifest.get("schema") == "lifeline-multiplayer-conditional-dataset-v2", "Unsupported conditional dataset")
    require(manifest.get("status") == "ASSEMBLED_PENDING_INDEPENDENT_AUDIT", "Unexpected assembly state")
    require(manifest.get("fixture") is fixture and audit.get("fixture") is fixture, "Fixture/real data boundary mismatch")
    require(manifest.get("teacherVersion") in (2, 3), "Unsupported teacher schema version")
    require(audit.get("schema") == "lifeline-multiplayer-conditional-assembly-audit-v2", "Unsupported assembly audit")
    expected = "PASS_CONDITIONAL_ASSEMBLY_FIXTURE_V2" if fixture else "PASS_EXACT_CANONICAL_TEACHER_QUALIFIED_CONDITIONAL_ASSEMBLY_V2"
    require(audit.get("status") == expected, "Exact accepted assembly status required")
    require(audit.get("manifestSha256") == file_hash(manifest_path) and audit.get("datasetIdentity") == manifest.get("identity"), "Audit/manifest identity mismatch")
    require(HEX.fullmatch(manifest.get("identity", "")) is not None, "Missing dataset identity")
    require(audit.get("heldoutBodiesRead") == 0 and audit.get("qualificationUnits") == 48, "Unaccepted qualification/heldout boundary")
    for name in BINDINGS:
        require(name in manifest and manifest[name] == audit.get(name) == manifest["identityBody"].get(name), f"Unbound {name}")
    require(manifest["qualificationTeacherProtocolIdentity"] != manifest["fullLabelProtocolIdentity"], "Trial/full protocol identity alias")
    for field, source in (("verifierSha256", "verify-multiplayer-conditional-assembly-v2.mjs"), ("ioSha256", "multiplayer-conditional-io-v2.mjs")):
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
    forbidden = set()
    for name in ("lateManifest", "earlyManifest", "sacManifest"):
        ref = manifest["inputs"][name]
        path = Path(ref["path"]).resolve()
        require(file_hash(path) == ref["sha256"], "Source manifest drift")
        for record in read_sealed(path)["episodes"]:
            if record["split"] == "heldout":
                forbidden.add(str((path.parent / record["path"]).resolve()).casefold())
    for source_map in (audit.get("files", {}), manifest.get("inputFiles", {}), manifest.get("sourceHashes", {})):
        require(source_map, "Missing independently checked file identities")
        for name, expected_hash in source_map.items():
            path = Path(name).resolve()
            require(str(path).casefold() not in forbidden, "Heldout body alias cannot enter training")
            require(HEX.fullmatch(expected_hash or "") is not None and file_hash(path) == expected_hash, f"Frozen audited input drift: {path}")
            files[str(path)] = expected_hash
    rows, seen, trajectories, observations, buckets = [], set(), set(), {}, {}
    for record in manifest["episodes"]:
        require(record["split"] in ("train", "validation"), "Heldout/invalid split input")
        path = (directory / record["path"]).resolve()
        require(path.is_relative_to(directory) and path != directory, "Unsafe episode path")
        require(file_hash(path) == record["sha256"], "Episode byte drift")
        files[str(path)] = record["sha256"]
        episode = read_sealed(path)
        require(episode["id"] == record["id"] and episode["split"] == record["split"] and len(episode["samples"]) == record["samples"], "Episode identity/count mismatch")
        trajectory = (episode["sourceDatasetIdentity"], episode["sourceTrajectoryId"])
        require(trajectory not in trajectories, "Duplicate or split trajectory")
        trajectories.add(trajectory)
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
                require(label.get("teacherIdentity") == manifest["teacherIdentitiesByPlayerCount"][str(players)] and label.get("leafContractIdentity") == manifest["teacherLeafContractIdentity"], "Qualified teacher identity mismatch")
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
    return manifest, rows, files
