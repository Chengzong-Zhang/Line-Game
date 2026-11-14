"""Reuse atomic service transactions with the exact 2026-11-13 predecessor."""
import importlib.util
import json
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SHARED_PREDECESSOR = 'e768e4090285706763a32c74f5f7f705fc2a6fa25e440b9ed70804426f69b418'
COLLECTOR_PREDECESSOR = 'a8c321dcea6491401bfb4b9ad241582845789d5b4d66b8b18a27469f4f90b3ef'
FEEDBACK_PREFIX = 'ranked-predecessor-20261113'
SHARED_CHANGED = {
    'web/web后端/wechat_online.py',
    *('web/web前端/' + name + '.js' for name in ['BoardDefinition', 'BoardPaths', 'TopologyGameEngine', 'TopologyStartingPoints']),
    *('wechat/minigame/src/topology/' + name + '.js' for name in ['BoardDefinition', 'BoardEditor', 'BoardPaths', 'BoardPresets', 'TopologyGameEngine', 'TopologyStartingPoints']),
}
COLLECTOR_CHANGED = {name for name in SHARED_CHANGED if name.startswith('web/web前端/')}


def load(name, directory):
    file = HERE / name
    if not file.is_file():
        file = ROOT / directory / name
    spec = importlib.util.spec_from_file_location(name.replace('.', '_'), file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


feedback = load('activate_player_feedback_service_release.py', 'wechat/tools')
shared, base, require = feedback.shared, feedback.base, feedback.require
rollback_scan = load('geometric_service_rollback_scan.py', 'web/tools')


def predecessor(directory, expected):
    file = base.safe_path(directory / 'predecessor-release-manifest.json')
    base.regular(file)
    raw = file.read_bytes()
    require(base.sha(raw) == expected, 'PREDECESSOR_MANIFEST_HASH')
    return json.loads(raw)


def check_delta(before, after, allowed):
    require(set(before) <= set(after), 'RUNTIME_DELETION')
    changed = {name for name in before if before[name] != after[name]}
    require(changed <= allowed, 'UNRELATED_RUNTIME_CHANGE')
    return changed


def load_shared_manifest(path, expected_hash):
    path = base.safe_path(path)
    base.regular(path)
    raw = path.read_bytes()
    require(re.fullmatch(r'[a-f0-9]{64}', expected_hash) and base.sha(raw) == expected_hash, 'MANIFEST_HASH_MISMATCH')
    document = json.loads(raw)
    require(document.get('schemaVersion') == 1 and document.get('kind') == 'wechat-complete-runtime-release', 'MANIFEST_SCHEMA')
    require(document.get('releaseId') == 'wechat-service-all-20261114-r1', 'RELEASE_ID')
    for role in ('baseline', 'candidate'):
        entries = document.get(role)
        require(isinstance(entries, dict) and len(entries) >= 1191, 'INCOMPLETE_RUNTIME')
        for name, value in entries.items():
            require(isinstance(name, str) and not name.startswith('/') and '\\' not in name and ':' not in name
                and all(part not in ('', '.', '..') for part in name.split('/'))
                and isinstance(value, str) and re.fullmatch(r'[a-f0-9]{64}', value), 'MANIFEST_ENTRY')
    previous = predecessor(path.parent, SHARED_PREDECESSOR)
    require(previous.get('releaseId') == 'wechat-service-all-20261113-r1'
        and document['baseline'] == previous['candidate'] and document['site'] == previous['site']
        and document.get('predecessorManifestSha256') == SHARED_PREDECESSOR, 'VERIFIED_PREDECESSOR_DRIFT')
    check_delta(document['baseline'], document['candidate'], SHARED_CHANGED)
    service = path.parent / 'service'
    feedback.nested_predecessor(service, document['candidate'], FEEDBACK_PREFIX,
        SHARED_PREDECESSOR, 'wechat-service-all-20261113-r1', 1191)
    feedback.nested_predecessor(service, document['candidate'], 'ranked-predecessor-r4',
        feedback.R4_MANIFEST, feedback.R4_RELEASE, feedback.R4_FILES)
    feedback.nested_predecessor(service, document['candidate'], shared.R6_PREFIX,
        shared.R6_MANIFEST_SHA256, 'wechat-service-all-20261029-r6', 266)
    additions = set(document['candidate']) - set(document['baseline'])
    require(all(name.startswith(FEEDBACK_PREFIX + '/') for name in additions), 'UNRELATED_RUNTIME_ADDITION')
    shared.retained_metadata(document)
    require(document.get('rollbackScanSha256') == base.sha(Path(rollback_scan.__file__).read_bytes()), 'ROLLBACK_SCAN_DRIFT')
    return document


def require_rollback_safe(adapter):
    adapter.assert_quiescent()
    require(adapter.doc.get('rollbackScanSha256') == base.sha(Path(rollback_scan.__file__).read_bytes()), 'ROLLBACK_SCAN_DRIFT')
    raw = base.command([adapter.site['python'], '-B', str(Path(rollback_scan.__file__)), str(adapter.database)],
        user=(adapter.site['uid'], adapter.site['gid']), timeout=120)
    result = json.loads(raw)
    keys = {'activeOrdinary', 'activeRankedCompatible', *rollback_scan.BLOCKING_COUNTS, 'historicalRooms'}
    require(set(result) == keys and all(type(value) is int and value >= 0 for value in result.values()), 'ROLLBACK_SCAN_INVALID')
    adapter.assert_quiescent()
    adapter.event('VERIFIED_20261113_ROLLBACK_ROOM_AGGREGATE', **result)
    require(not any(result[name] for name in rollback_scan.BLOCKING_COUNTS), 'ROLLBACK_INCOMPATIBLE_OR_UNKNOWN_ACTIVE_ROOMS')


def check_collector_manifest(path):
    document = json.loads(path.read_bytes())
    previous = predecessor(path.parent, COLLECTOR_PREDECESSOR)
    require(document['site'] == previous['site'], 'COLLECTOR_SITE_DRIFT')
    if document.get('rollbackOfManifestSha256'):
        forward_path = path.parent / 'forward-release-manifest.json'
        require(base.sha(forward_path.read_bytes()) == document['rollbackOfManifestSha256'], 'COLLECTOR_FORWARD_MANIFEST_DRIFT')
        forward = json.loads(forward_path.read_bytes())
        require(document['baseline'] == forward['candidate'] and document['candidate'] == previous['candidate']
            and forward['baseline'] == previous['candidate'], 'COLLECTOR_REVERSE_PLAN_DRIFT')
        check_delta(document['candidate'], document['baseline'], COLLECTOR_CHANGED)
    else:
        require(document['baseline'] == previous['candidate'], 'COLLECTOR_BASELINE_DRIFT')
        check_delta(document['baseline'], document['candidate'], COLLECTOR_CHANGED)
    require(set(document['baseline']) == set(document['candidate']), 'COLLECTOR_RUNTIME_ADDITION')
    return document


def main():
    role, *forwarded = sys.argv[1:]
    if role == 'shared':
        shared.load_manifest = load_shared_manifest
        shared.require_r6_rollback_safe = require_rollback_safe
        sys.argv = [sys.argv[0], *forwarded]
        return shared.main()
    require(role == 'collector', 'SERVICE_ROLE')
    index = forwarded.index('--manifest')
    check_collector_manifest(Path(forwarded[index + 1]))
    collector = load('activate_collector_no_copy_release.py', 'web/tools')
    collector.PREVIOUS_SHA = COLLECTOR_PREDECESSOR
    sys.argv = [sys.argv[0], *forwarded]
    collector.main()
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
