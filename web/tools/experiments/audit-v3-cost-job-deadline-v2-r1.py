"""Read-only audit of frozen r1 evidence; never imports/runs fixture code.

Only the requested fresh audit JSON is written. Re-audit with --out NEW_PATH.
"""
import argparse
import hashlib
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
RUN = ROOT / "local_artifacts/multiplayer-20261023/v3-cost-job-deadline-v2-r1"
DOCS = ROOT / "docs/verification/multiplayer-20261022"
EXPECTED_MANIFEST = "95fc3959e57559ff5f65264abc916d221d726f4ee5eb0fd6651e25df1c63c6c0"


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def load(path):
    return json.loads(Path(path).read_bytes())


def evidence(path, expected=None, binary=False):
    path = Path(path)
    raw = path.read_bytes()
    row = {"path": str(path), "sha256": digest(raw), "bytes": len(raw)}
    if expected is not None:
        assert row["sha256"] == expected, f"Evidence identity changed: {path}"
        row["matchesExpected"] = True
    if not binary:
        raw.decode("utf-8", errors="strict")
        row.update(utf8Bom=raw.startswith(b"\xef\xbb\xbf"),
                   crlfCount=raw.count(b"\r\n"), lfCount=raw.count(b"\n"),
                   bareCrCount=raw.count(b"\r")-raw.count(b"\r\n"),
                   endsWithLf=raw.endswith(b"\n"))
    return row


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=DOCS / "v3-cost-job-deadline-v2-r1-independent-audit.json")
    args = parser.parse_args()
    assert not args.out.exists(), "Fresh audit output required; never overwrite accepted evidence"
    manifest_path = DOCS / "v3-cost-job-deadline-v2-r1-manifest.json"
    manifest = load(manifest_path)
    assert str(RUN) == manifest["runRoot"]
    manifest_rows = [evidence(manifest_path, EXPECTED_MANIFEST), evidence(RUN / "manifest.json", EXPECTED_MANIFEST)]
    source_rows = [evidence(path, expected, path.lower().endswith(".exe")) for path, expected in manifest["sourceHashes"].items()]
    assert len(source_rows) == 9
    copies = manifest["sourceCopies"]
    assert len(copies) == 7
    assert {str(p) for p in (RUN / "sources").iterdir()} == {r["path"] for r in copies}
    copy_rows = []
    for row in copies:
        assert row["sha256"] == manifest["sourceHashes"][row["original"]]
        item = evidence(row["path"], row["sha256"])
        assert Path(row["path"]).read_bytes() == Path(row["original"]).read_bytes()
        item["original"] = row["original"]
        item["byteIdenticalToOriginal"] = True
        copy_rows.append(item)
    product_rows = [evidence(ROOT / "web/web前端" / (name+".js"), expected)
                    for name, expected in manifest["currentProductUnchanged"].items()]

    outer_path = DOCS / "v3-cost-job-deadline-v2-r1-outer.json"
    suite_path = RUN / "gate-result.json"
    case_path = RUN / "cases/01-normal/result.json"
    request_path = RUN / "cases/01-normal/run/request.json"
    observation_path = DOCS / "v3-cost-job-deadline-v2-r1-execution-observation.json"
    outer, suite, case, request = map(load, [outer_path, suite_path, case_path, request_path])
    envelope = load(RUN / "gate-envelope.json")
    observation = load(observation_path)
    assert outer["status"] == "FAIL_V3_JOB_DEADLINE_OUTER" and suite["status"] == "FAIL_MECHANISM"
    assert case["status"] == "FAIL" and suite["completedCases"] == 1
    assert len(suite["cases"]) == 1 and suite["cases"][0]["caseId"] == "01-normal"
    assert suite["sourceHashesBefore"] == manifest["sourceHashes"] == request["sourceHashes"]
    assert suite["manifestSha256"] == case["manifestSha256"] == outer["manifestSha256"] == EXPECTED_MANIFEST
    assert envelope["originEpochMs"] == outer["startedEpochMs"]
    assert envelope["deadlineEpochMs"] == outer["originalDeadlineEpochMs"] == suite["absoluteDeadlineEpochMs"]
    assert outer["originalDeadlineEpochMs"] - outer["startedEpochMs"] == 60000
    assert outer["checkerExited"] is True and outer["checkerExitCode"] == 1 and outer["forcedStop"] is False

    journal_path = RUN / "cases/01-normal/journal.ndjson"
    journal_bytes = journal_path.read_bytes()
    assert journal_bytes.endswith(b"\n") and b"\r" not in journal_bytes
    journal = []
    previous = None
    for number, raw in enumerate(journal_bytes.splitlines(), 1):
        row = json.loads(raw)
        marker = raw.rfind(b',"sha256":"')
        assert marker >= 0 and raw.endswith(b'"}')
        body = raw[:marker] + b"}"
        assert digest(body) == row["sha256"]
        assert row["sequence"] == number and row["previous"] == previous
        previous = row["sha256"]
        journal.append(row)
    assert len(journal) == case["journalSequence"] == 3
    assert previous == case["journalFinalHash"]
    assert [r["kind"] for r in journal] == ["guardian-spawn-bound", "guardian-event", "forced-cleanup-attempt"]
    assert journal[1]["value"] == case["events"][0]
    assert journal[2]["value"] == case["forcedCleanup"][0]
    bound = journal[0]["value"]
    cleanup = case["forcedCleanup"][0]
    assert bound["pid"] == cleanup["pid"] == 35636
    assert bound["creationFileTime"] == cleanup["creationFileTime"]
    assert bound["imagePath"] == manifest["pwshPath"]
    reject = case["events"][0]["event"]
    guardian = case["guardians"][0]
    assert reject["token"] == guardian["token"] == request["launchToken"]
    assert reject["event"] == "GUARDIAN_SETUP_REJECTED" and reject["rootCreated"] is False
    assert reject["entryResumed"] is False and reject["stopSent"] is False
    assert reject["error"] == "Original STOP threshold reached before dispatch; no budget extension"
    assert guardian["exitObservedMs"] is None and guardian["reportClosedObservedMs"] is None
    assert len(case["members"]) == 0 and case["fixtureEvidence"] is None
    assert guardian["fallbackFired"] is False and guardian["fallbackError"]
    assert sorted(p.name for p in (RUN / "cases/01-normal/run").iterdir()) == ["request.json"]
    assert sorted(p.name for p in (RUN / "cases").iterdir()) == ["01-normal"]
    assert (RUN / "gate.stderr.log").read_bytes() == b""

    events = outer["externalEvents"]
    assert len(events) == 2
    case_event = next(e for e in events if e["payload"]["event"] == "CASE_CLOSED")
    suite_event = next(e for e in events if e["payload"]["event"] == "SUITE_CLOSED")
    assert case_event["payload"]["path"] == suite["cases"][0]["path"] == str(case_path)
    assert case_event["payload"]["sha256"] == suite["cases"][0]["sha256"] == digest(case_path.read_bytes())
    assert suite_event["payload"]["sha256"] == outer["gateReceiptSha256"] == digest(suite_path.read_bytes())
    assert suite_event["payload"]["path"] == str(suite_path)
    assert case_event["payload"]["caseOriginTimestamp"] == case["originTimestamp"] == suite["cases"][0]["originTimestamp"]
    assert case_event["timestampFrequency"] == case["timestampFrequency"] == 10000000
    stdout_events = [json.loads(line) for line in (RUN / "gate.stdout.log").read_bytes().splitlines()]
    assert stdout_events == [e["payload"] for e in events]
    external_case_ms = (int(case_event["receivedTimestamp"])-int(case["originTimestamp"]))*1000/case["timestampFrequency"]
    external_suite_ms = (int(suite_event["receivedTimestamp"])-int(suite["originTimestamp"]))*1000/suite["timestampFrequency"]
    assert 0 <= external_case_ms < 6000 and outer["checkerExitObservedAtMs"] < 60000
    receipts = [evidence(p) for p in [outer_path, suite_path, case_path, request_path, journal_path,
                 RUN / "gate-envelope.json", RUN / "gate.stdout.log", RUN / "gate.stderr.log", observation_path]]
    text_rows = manifest_rows+copy_rows+receipts
    assert all(not r["utf8Bom"] and r["crlfCount"] == r["bareCrCount"] == 0 for r in text_rows)

    result = {
        "schema": "lifeline-v3-cost-job-deadline-independent-audit-v2-r1",
        "auditStatus": "PASS_EVIDENCE_AUDIT_WITH_GUARDIAN_EXIT_EVIDENCE_GAP",
        "mechanismStatus": "FAIL_COLD_ADMISSION_BEFORE_CONTROLLED_DISPATCH",
        "scope": "persisted-evidence-only; no fixture rerun, compilation, game or training",
        "auditScript": evidence(Path(__file__)),
        "reproduce": "python web/tools/experiments/audit-v3-cost-job-deadline-v2-r1.py --out NEW_FRESH_AUDIT_PATH.json",
        "manifestEvidence": manifest_rows,
        "sourceEvidence": {"liveSourcesAndExecutablesVerified": 9, "sourceCopiesVerified": 7,
                           "sourceCopiesAreSevenFilesNotNine": True, "live": source_rows, "copies": copy_rows},
        "productHashEvidence": product_rows,
        "receiptEvidence": receipts,
        "journalEvidence": {"completeSealedRecords": 3, "allSealsAndPreviousLinksVerified": True,
                            "partialTrailingWrite": False, "finalSeal": previous,
                            "kinds": [r["kind"] for r in journal]},
        "caseEvidence": {"attemptedCases": 1, "passedCases": 0, "failedCases": ["01-normal"],
                         "unexecutedCases": manifest["caseIds"][1:], "guardianSetupRejection": reject,
                         "guardianBoundIdentity": bound, "controlledRootBindings": 0,
                         "controlledEntryResumed": False, "gameDispatchCount": 0,
                         "durableFixtureSteps": 0, "fixtureCheckpointPresent": False,
                         "guardianFinalReportPresent": False, "jobCreationObserved": False,
                         "checkerHelperLoaded": True, "guardianCompilationCompleted": None,
                         "slowPreparationPhaseIdentified": False},
        "timeEvidence": {"caseOriginalQpc": case["originTimestamp"], "caseOriginalEpochMs": case["originEpochMs"],
                         "caseLimitMs": 6000, "caseSelfReportedCloseMs": case_event["payload"]["elapsedAfterCloseMs"],
                         "caseExternalCloseFromQpcMs": external_case_ms,
                         "suiteExternalCloseFromCheckerQpcMs": external_suite_ms,
                         "suiteCloseReceivedAtOuterMs": suite_event["receivedAtOuterMs"],
                         "checkerExitObservedAtOuterMs": outer["checkerExitObservedAtMs"],
                         "checkerExitCode": outer["checkerExitCode"], "outerForcedStop": outer["forcedStop"],
                         "outerElapsedBeforeReportWriteMs": outer["elapsedBeforeReportWriteMs"],
                         "outerOriginalLimitMs": 60000, "coldFailureClosedWithinCaseLimit": True,
                         "mechanismDeadlineScenariosExecuted": False},
        "cleanupEvidence": {"guardianExitObservedMs": guardian["exitObservedMs"],
                            "guardianHeldHandleExitProven": False, "forcedCleanupAttempts": case["forcedCleanup"],
                            "cleanupError": guardian["fallbackError"], "guardianTimerFired": guardian["fallbackFired"],
                            "guardianResidualCountByHeldHandle": None,
                            "checkerHeldSpawnHandleExitObserved": True,
                            "note": "Failure cleanup discards its final Wait result and does not persist a guardian exit event. Later process inventory is a separate observation."},
        "executionObservation": {"path": str(observation_path), "sha256": digest(observation_path.read_bytes()),
                                 "provenance": "root transcription of tool output; not an independent raw logger or a new held-handle observation",
                                 "content": observation},
        "archiveConstraints": {"allAuditedTextEvidenceUtf8WithoutBom": True, "allAuditedTextEvidenceLfOnly": True,
                               "gitAttributesObserved": "* text=auto eol=lf; these bytes need no CRLF conversion",
                               "preserveBytes": "Copy frozen manifests, receipts and sources byte-for-byte. Do not reserialize or normalize them. Executables stay external and hash-bound."},
        "limits": [
            "A source review is not compilation or mechanism execution proof.",
            "The rejection does not identify which of hashing, compilation or other preparation consumed the budget.",
            "Win32=0 is the recorded error text, not a reliable diagnosis: the failure path calls Wait before retrieving the last error.",
            "There is no guardian held-handle exit record. A later no-residual snapshot cannot replace it.",
            "Stress, duplicate, both guardian-death injections and the negative table did not run.",
            "No real cost, sixteen continuations, new training, strength verification or production admission follows from this audit."],
        "realCostAdmitted": False, "calibrationComplete": False, "teacherQualified": False,
        "trainingExecuted": False, "strengthVerified": False, "productionPromoted": False,
    }
    with args.out.open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(result, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    print(json.dumps({"status": result["auditStatus"], "mechanismStatus": result["mechanismStatus"],
                      "out": str(args.out), "sha256": digest(args.out.read_bytes()),
                      "caseExternalCloseMs": external_case_ms}, ensure_ascii=True))


if __name__ == "__main__":
    main()
