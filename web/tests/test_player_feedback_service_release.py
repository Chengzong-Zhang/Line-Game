"""Synthetic service provenance and aggregate rollback gates for the new release."""
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import sqlite3
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('feedback_release', ROOT / 'wechat/tools/activate_player_feedback_service_release.py')
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)
scan = release.rollback_scan


def room(**fields):
    return {'status': 'playing', 'expiresAt': 200,
        'settings': {'playerCount': 2, 'rulesVersion': 'territory-v3'},
        'state': {'currentPlayer': 'BLACK', 'stateHash': 'synthetic', 'gameOver': False},
        'players': {'BLACK': 'synthetic'}, 'actions': [], 'seq': 0, 'matchId': 'synthetic', **fields}


def counts(*rooms):
    connection = sqlite3.connect(':memory:')
    connection.execute('PRAGMA user_version=6')
    connection.execute('CREATE TABLE wx_rooms (expires INTEGER, document TEXT)')
    for value in rooms:
        if isinstance(value, str):
            connection.execute('INSERT INTO wx_rooms VALUES (200, ?)', (value,))
        else:
            connection.execute('INSERT INTO wx_rooms VALUES (?, ?)', (value['expiresAt'], json.dumps(value)))
    try:
        return scan.scan(connection, 100)
    finally:
        connection.close()


def surface(version):
    return {'playerCount': 2, 'rulesVersion': 'surface-v1',
        'boardDefinition': {'topology': {'movementStrategy': f'simple-rays-v{version}'}}}


def test_existing_turn_order_and_both_ranked_runtimes_are_compatible():
    result = counts(room(settings={'playerCount': 2, 'rulesVersion': 'territory-v3', 'turnOrder': ['WHITE', 'BLACK']}),
        room(rankedAI='configured', rankedContext={'runtime': scan.R4_RUNTIME}),
        room(rankedAI='configured', rankedContext={'runtime': scan.R6_RUNTIME}), room(settings=surface(3)))
    assert (result['activeOrdinary'], result['activeRankedR4'], result['activeRankedR6']) == (2, 1, 1)
    assert all(result[name] == 0 for name in scan.BLOCKING_COUNTS)


def test_new_movement_pending_configuration_and_runtime_block_rollback():
    result = counts(room(settings=surface(4)), room(settings=surface(5)),
        room(status='waiting', pendingSettings=surface(5)),
        room(rankedAI='configured', rankedContext={'runtime': 'a' * 64}))
    assert result['activeUnsupportedRules'] == 3
    assert result['activeNewRuntime'] == 1
    assert result['activeUnknown'] == 0


def test_finished_and_expired_rooms_do_not_block_active_compatibility():
    result = counts(room(status='finished', settings=surface(5)),
        room(status='closed', rankedAI='configured', rankedContext={'runtime': 'a' * 64}),
        room(expiresAt=50, settings=surface(5)))
    assert result['historicalRooms'] == 2
    assert all(result[name] == 0 for name in scan.BLOCKING_COUNTS)


def test_corruption_duplicate_fields_and_missing_ranked_context_are_unknown():
    result = counts('{broken', '{"status":"playing","status":"finished"}',
        room(rankedAI='configured'), room(status='unknown'))
    assert result['activeUnknown'] == 4
    assert 'synthetic' not in json.dumps(result)


def test_last_quiescent_gate_checks_aggregate_and_scanner_identity(monkeypatch):
    result = counts(room(settings=surface(5)))
    events = []
    adapter = SimpleNamespace(doc={'rollbackScanSha256': release.base.sha((release.HERE / 'player_feedback_rollback_scan.py').read_bytes())},
        site={'python': 'python', 'uid': 1000, 'gid': 1000}, database=Path('synthetic.sqlite3'),
        assert_quiescent=lambda: events.append('quiescent'), event=lambda name, **data: events.append((name, data)))
    monkeypatch.setattr(release.base, 'command', lambda *args, **kwargs: json.dumps(result))
    with pytest.raises(ValueError, match='R4_ROLLBACK_INCOMPATIBLE_OR_UNKNOWN_ACTIVE_ROOMS'):
        release.require_verified_rollback_safe(adapter)
    assert events[:2] == ['quiescent', 'quiescent']
    assert events[-1][1] == result
    adapter.doc['rollbackScanSha256'] = '0' * 64
    with pytest.raises(ValueError, match='ROLLBACK_SCAN_DRIFT'):
        release.require_verified_rollback_safe(adapter)


@pytest.fixture
def manifest_bundle(monkeypatch, tmp_path):
    old = tmp_path / 'old'
    r6 = old / release.shared.R6_PREFIX
    for index in range(266):
        file = r6 / 'service' / f'{index}.js'
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(f'old-{index}', encoding='utf8')
    site = {'baselineExtras': {}, 'database': {'path': '/var/lib/lifeline-wechat/wechat.sqlite3',
        'device': 64514, 'inode': 1053174}}
    r6_doc = {'schemaVersion': 1, 'kind': 'wechat-complete-runtime-release',
        'releaseId': 'wechat-service-all-20261029-r6', 'site': site, 'candidate': release.base.tree(r6 / 'service')}
    r6_raw = json.dumps(r6_doc).encode()
    (r6 / 'release-manifest.json').write_bytes(r6_raw)
    monkeypatch.setattr(release.shared, 'R6_MANIFEST_SHA256', hashlib.sha256(r6_raw).hexdigest())
    (old / 'old.js').write_text('old-current', encoding='utf8')
    previous = {'schemaVersion': 1, 'kind': 'wechat-complete-runtime-release',
        'releaseId': release.R4_RELEASE, 'site': site, 'candidate': release.base.tree(old)}
    previous_raw = json.dumps(previous).encode()
    previous_hash = hashlib.sha256(previous_raw).hexdigest()
    monkeypatch.setattr(release, 'R4_MANIFEST', previous_hash)
    monkeypatch.setattr(release, 'R4_FILES', len(previous['candidate']))
    bundle = tmp_path / 'bundle'
    shutil.copytree(old, bundle / 'service')
    r4 = bundle / 'service/ranked-predecessor-r4'
    shutil.copytree(old, r4 / 'service')
    (r4 / 'release-manifest.json').write_bytes(previous_raw)
    (bundle / 'service/old.js').write_text('new-current', encoding='utf8')
    document = {'schemaVersion': 1, 'kind': 'wechat-complete-runtime-release',
        'releaseId': 'wechat-service-all-20261113-r1', 'site': site,
        'baseline': previous['candidate'], 'candidate': release.base.tree(bundle / 'service'),
        'predecessorManifestSha256': previous_hash,
        'rollbackScanSha256': release.base.sha((release.HERE / 'player_feedback_rollback_scan.py').read_bytes())}
    return bundle, document


def load(bundle, document):
    path = bundle / 'release-manifest.json'
    raw = json.dumps(document).encode()
    path.write_bytes(raw)
    return release.load_manifest(path, hashlib.sha256(raw).hexdigest())


def test_new_manifest_preserves_exact_r4_and_r6_snapshots(manifest_bundle):
    bundle, document = manifest_bundle
    assert load(bundle, document) == document


@pytest.mark.parametrize('mutation', ['baseline', 'inode', 'nested-source', 'extra-nested', 'scanner'])
def test_manifest_drift_refuses_candidate(manifest_bundle, mutation):
    bundle, document = manifest_bundle
    if mutation == 'baseline':
        document['baseline'] = {**document['baseline'], 'unexpected.js': 'a' * 64}
    elif mutation == 'inode':
        document['site'] = {**document['site'], 'database': {**document['site']['database'], 'inode': 9}}
    elif mutation == 'nested-source':
        (bundle / 'service/ranked-predecessor-r4/service/old.js').write_text('changed', encoding='utf8')
    elif mutation == 'extra-nested':
        document['candidate']['ranked-predecessor-r4/extra.js'] = 'a' * 64
    else:
        document['rollbackScanSha256'] = 'a' * 64
    with pytest.raises(ValueError):
        load(bundle, document)
