"""Use existing atomic service transactions against the verified r4/ordered baseline."""
import importlib.util
import json
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
R4_MANIFEST = 'd756e423ec1ada529b36bd146213f6d6d84253d99b1669e3a2ab210e63abdfaa'
R4_RELEASE = 'wechat-service-all-20261030-r4'
R4_FILES = 594
COLLECTOR_MANIFEST = '8afb8f4a89073002b69c65e2844232f3c1a7d70f9dea1b3e94e983ba7f222d4f'


def load_module(name, relative):
    path = HERE / name
    if not path.is_file():
        path = ROOT / relative / name
    spec = importlib.util.spec_from_file_location(name.replace('.', '_'), path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


shared = load_module('activate_service_schema6_r6_release.py', 'wechat/tools')
rollback_scan = load_module('player_feedback_rollback_scan.py', 'wechat/tools')
base, require = shared.base, shared.require


def nested_predecessor(service, candidate, prefix, expected_hash, expected_release, expected_count):
    directory = base.safe_path(service / prefix)
    manifest = base.safe_path(directory / 'release-manifest.json')
    base.regular(manifest)
    raw = manifest.read_bytes()
    require(base.sha(raw) == expected_hash, 'PREDECESSOR_MANIFEST_DRIFT')
    previous = json.loads(raw)
    require(previous.get('schemaVersion') == 1 and previous.get('kind') == 'wechat-complete-runtime-release'
        and previous.get('releaseId') == expected_release and isinstance(previous.get('candidate'), dict)
        and len(previous['candidate']) == expected_count, 'PREDECESSOR_MANIFEST_SCHEMA')
    entries = previous['candidate']
    nested = {name[len(prefix + '/service/'):]: value for name, value in candidate.items()
        if name.startswith(prefix + '/service/')}
    require(nested == entries, 'PREDECESSOR_INVENTORY_DRIFT')
    require(candidate.get(prefix + '/release-manifest.json') == expected_hash, 'PREDECESSOR_MANIFEST_NOT_PACKAGED')
    expected_names = {prefix + '/release-manifest.json', *(prefix + '/service/' + name for name in entries)}
    require({name for name in candidate if name.startswith(prefix + '/')} == expected_names, 'PREDECESSOR_EXTRA_FILES')
    require(base.tree(directory / 'service') == entries, 'PREDECESSOR_TREE_DRIFT')
    return previous


def load_manifest(path, expected_hash):
    path = base.safe_path(path)
    base.regular(path)
    raw = path.read_bytes()
    require(re.fullmatch(r'[a-f0-9]{64}', expected_hash) and base.sha(raw) == expected_hash, 'MANIFEST_HASH_MISMATCH')
    document = json.loads(raw)
    require(document.get('schemaVersion') == 1 and document.get('kind') == 'wechat-complete-runtime-release', 'MANIFEST_SCHEMA')
    require(re.fullmatch(r'wechat-service-all-[0-9]{8}-r[1-9][0-9]*', document.get('releaseId', '')), 'RELEASE_ID')
    for role in ('baseline', 'candidate'):
        entries = document.get(role)
        require(isinstance(entries, dict) and len(entries) >= R4_FILES, 'INCOMPLETE_RUNTIME')
        for name, value in entries.items():
            require(isinstance(name, str) and not name.startswith('/') and '\\' not in name and ':' not in name
                and all(part not in ('', '.', '..') for part in name.split('/'))
                and isinstance(value, str) and re.fullmatch(r'[a-f0-9]{64}', value), 'MANIFEST_ENTRY')
    service = path.parent / 'service'
    previous = nested_predecessor(service, document['candidate'], 'ranked-predecessor-r4',
        R4_MANIFEST, R4_RELEASE, R4_FILES)
    require(document['baseline'] == previous['candidate'], 'VERIFIED_R4_BASELINE_DRIFT')
    require(document.get('predecessorManifestSha256') == R4_MANIFEST, 'R4_MANIFEST_ANCHOR')
    nested_predecessor(service, document['candidate'], shared.R6_PREFIX, shared.R6_MANIFEST_SHA256,
        'wechat-service-all-20261029-r6', 266)
    require(document['site'] == previous['site'], 'VERIFIED_SITE_DRIFT')
    require(document['site'].get('database') == previous['site']['database']
        and document['site']['database'].get('path') == '/var/lib/lifeline-wechat/wechat.sqlite3'
        and document['site']['database'].get('device') == 64514
        and document['site']['database'].get('inode') == 1053174, 'DATABASE_IDENTITY_PIN')
    shared.retained_metadata(document)
    require(document.get('rollbackScanSha256') == base.sha((HERE / 'player_feedback_rollback_scan.py').read_bytes()), 'ROLLBACK_SCAN_DRIFT')
    return document


def require_verified_rollback_safe(adapter):
    require(adapter.doc.get('rollbackScanSha256') == base.sha((HERE / 'player_feedback_rollback_scan.py').read_bytes()), 'ROLLBACK_SCAN_DRIFT')
    adapter.assert_quiescent()
    raw = base.command([adapter.site['python'], '-B', str(HERE / 'player_feedback_rollback_scan.py'), str(adapter.database)],
        user=(adapter.site['uid'], adapter.site['gid']), timeout=120)
    result = json.loads(raw)
    expected_keys = {'activeOrdinary', 'activeRankedR4', 'activeRankedR6',
        *rollback_scan.BLOCKING_COUNTS, 'historicalRooms'}
    require(isinstance(result, dict) and set(result) == expected_keys
        and all(type(value) is int and value >= 0 for value in result.values()), 'ROLLBACK_SCAN_INVALID')
    adapter.assert_quiescent()
    adapter.event('VERIFIED_R4_ROLLBACK_ROOM_AGGREGATE', **result)
    require(not any(result[name] for name in rollback_scan.BLOCKING_COUNTS), 'R4_ROLLBACK_INCOMPATIBLE_OR_UNKNOWN_ACTIVE_ROOMS')


def main():
    role, *forwarded = sys.argv[1:]
    if role == 'shared':
        shared.load_manifest = load_manifest
        shared.require_r6_rollback_safe = require_verified_rollback_safe
        sys.argv = [sys.argv[0], *forwarded]
        return shared.main()
    require(role == 'collector', 'SERVICE_ROLE')
    collector = load_module('activate_collector_no_copy_release.py', 'web/tools')
    collector.PREVIOUS_SHA = COLLECTOR_MANIFEST
    sys.argv = [sys.argv[0], *forwarded]
    collector.main()
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
