"""Text-only derivation of the Hard-anchor arena; never imports game code."""
import hashlib
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
ANCHORS = {
    "heuristic-strength-v2.mjs": "fbd0877ddd84f493a2144d4757b7485d80aa3668639d25d7eeb85491446eeec3",
    "heuristic-strength-launch-v2.mjs": "17b4dc96bb3b2946578f143fc3ebf3e089cd4255781fc585175a7220e8281104",
    "verify-heuristic-strength-v2.mjs": "3f2202596fb2586c1c571cd9c90d19a47fc8c8a37acfadbbfea644ff62ceea45",
    "verify-heuristic-strength-recovery-v2.mjs": "082982a69e14fd62af1d6cf3e4eafe554072496bb0856965bbc52c5931aaf241",
    "heuristic-strength-v2.config.json": "5f4276b06fa8be94f583878e328b9653da3427293ed86f73a50f3b39253c1804",
}
REPLACEMENTS = [
    ("heuristic-strength-recovery-v2", "heuristic-strength-recovery-v3"),
    ("heuristic-strength-launch-v2", "heuristic-strength-launch-v3"),
    ("heuristic-strength-v2", "heuristic-strength-v3"),
    ("multiplayer-ultimate-heuristic-unqualified-v2-experiment", "multiplayer-ultimate-hard-anchor-gnn-order-v1-experiment"),
    ("heuristic-v2-lazy-gnn-anytime-v1", "hard-anchor-gnn-order-v1"),
    ("MultiplayerHeuristicCandidateRuntimeV2.mjs", "MultiplayerHardAnchorGnnOrderRuntimeV1.mjs"),
    ("PASS_HEURISTIC_CANDIDATE_RUNTIME_V2", "PASS_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1"),
    ("adapter.loadHeuristicCandidateRuntime(engine,{model,experimentIdentity:identity,variant:'heuristic',candidateIdentity:protocol.candidateIdentity})",
     "adapter.loadHardAnchorGnnOrderRuntime(engine,{model,experimentIdentity:identity,candidateIdentity:protocol.candidateIdentity})"),
    ("Candidate heuristic leaf evaluation is a new algorithm, not a pure speed-equivalence change.",
     "Hard-anchored GNN root visit ordering is a new algorithm, not a strength-equivalence or causal diagnosis claim."),
    ("Heuristic candidate is a new algorithm; no canonical-lazy performance-equivalence claim.",
     "Hard-anchored GNN root visit ordering is a new algorithm; no strength-equivalence or single-factor causal claim."),
    ("Unchanged four-tier-development-screen-v2; original runtime-pilot-v4 protocol remains immutable.",
     "Unchanged four-tier-development-screen-v2; original runtime-pilot-v4 and heuristic-strength-v2 evidence remain immutable."),
    ("// Isolated candidate arena derived from hard-strength-v2's durable native runner.\r\n// The original 32-game screen is unchanged; this is a new algorithm identity.",
     "// Hard-anchor GNN-order arena derived from the recovered heuristic-strength-v2 runner.\r\n// Only candidate runtime identity changes; the original 32-game screen is unchanged."),
]


def derive(name, raw):
    text = raw.decode("utf-8")
    changes = []
    for before, after in REPLACEMENTS:
        count = text.count(before)
        if count:
            text = text.replace(before, after)
            changes.append({"from": before, "to": after, "count": count})
    text, schemas = re.subn(r"lifeline-heuristic-strength([a-z-]*)-v2", r"lifeline-heuristic-strength\1-v3", text)
    text, statuses = re.subn(r"\b([A-Z_]*HEURISTIC_STRENGTH[A-Z_]*)_V2\b", r"\1_V3", text)
    changes.extend([{"schemaSuffixV2ToV3": schemas}, {"arenaStatusSuffixV2ToV3": statuses}])
    return text.encode("utf-8"), changes


if __name__ == "__main__":
    sha = lambda raw: hashlib.sha256(raw).hexdigest()
    derived = []
    for source, anchor in ANCHORS.items():
        raw = (HERE / source).read_bytes()
        assert sha(raw) == anchor, "Frozen v2 source changed; refuse derivation"
        target = source.replace("-v2", "-v3")
        body, changes = derive(source, raw)
        assert not (HERE / target).exists(), "Fresh v3 target required"
        derived.append((source, target, raw, body, changes))
    manifest_path = HERE / "heuristic-strength-v3.derivation.json"
    assert not manifest_path.exists()
    for source, target, raw, body, changes in derived:
        with (HERE / target).open("xb") as stream:
            stream.write(body)
    manifest = {"schema": "lifeline-heuristic-strength-v3-source-derivation", "status": "TEXT_DERIVED_NOT_EXECUTED",
                "algorithmVersion": "hard-anchor-gnn-order-v1", "oldSourcesUnchanged": True,
                "candidatePackageVersion": "unqualified-heuristic-numerics-v2", "originalDevelopmentGate": "four-tier-development-screen-v2",
                "teacherQualified": False, "strengthVerified": False, "productionPromoted": False, "candidateOnly": True,
                "files": [{"source": source, "sourceSha256": sha(raw), "target": target, "targetSha256": sha(body), "changes": changes}
                          for source, target, raw, body, changes in derived],
                "generatorSha256": sha(Path(__file__).read_bytes()),
                "boundary": "Text-only candidate adapter and arena version derivation. No syntax, recovery, inference, game or strength verification."}
    with manifest_path.open("x", encoding="utf-8") as stream:
        json.dump(manifest, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    print(json.dumps({"status": manifest["status"], "files": len(derived), "manifest": str(manifest_path)}))
