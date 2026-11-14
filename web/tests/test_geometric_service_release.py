"""Regressions for the dated ranked route, v5 rollback boundary and stage paths."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import subprocess
import zipfile

import pytest
from test_wechat_ladder import wx

ROOT = Path(__file__).resolve().parents[2]


def tool(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'web/tools' / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


scan = tool('geometric_service_rollback_scan')
stage = tool('stage_geometric_service_release')


def dated_predecessor(monkeypatch, root):
    directory = root / 'ranked-predecessor-20261113'
    validator = directory / 'service/wechat/minigame/tools/validate-action.mjs'
    validator.parent.mkdir(parents=True)
    validator.write_text('fixture-validator')
    nested = directory / 'service/ranked-predecessor-r4/service/model.json'
    nested.parent.mkdir(parents=True)
    nested.write_text('fixture-model')
    files = {file.relative_to(directory / 'service').as_posix(): hashlib.sha256(file.read_bytes()).hexdigest()
        for file in (directory / 'service').rglob('*') if file.is_file()}
    manifest = json.dumps({'releaseId': 'wechat-service-all-20261113-r1',
        'kind': 'wechat-complete-runtime-release', 'candidate': files}).encode()
    (directory / 'release-manifest.json').write_bytes(manifest)
    monkeypatch.setattr(wx, 'ROOT', root)
    monkeypatch.setattr(wx, 'RANKED_PREDECESSOR_20261113_MANIFEST_SHA256', hashlib.sha256(manifest).hexdigest())
    monkeypatch.setattr(wx, 'RANKED_PREDECESSOR_20261113_FILES', len(files))
    return directory, validator, nested


def test_dated_route_dispatch_and_current_new_setup(monkeypatch, tmp_path):
    _, validator, _ = dated_predecessor(monkeypatch, tmp_path)
    calls = []
    def run(argv, **kwargs):
        calls.append(argv)
        return subprocess.CompletedProcess(argv, 0, stdout=b'{"currentPlayer":"BLACK"}', stderr=b'')
    monkeypatch.setattr(wx.subprocess, 'run', run)
    for arguments in [{'ai_runtime': wx.RANKED_PREDECESSOR_20261113_FINGERPRINT},
        {'ai_runtime': wx.RANKED_PREDECESSOR_20261113_FINGERPRINT, 'ai_profile': 'greedy'}]:
        wx.verify_rules({}, [], **arguments)
        assert Path(calls[-1][1]) == validator
    wx.verify_rules({}, [], ranked_setup={'profile': 'greedy'})
    assert Path(calls[-1][1]) == wx.VALIDATOR


@pytest.mark.parametrize('mutation', ['manifest', 'extra', 'missing', 'nested', 'hardlink'])
def test_dated_partial_tree_is_rejected(monkeypatch, tmp_path, mutation):
    directory, validator, nested = dated_predecessor(monkeypatch, tmp_path)
    assert wx.ranked_predecessor_validator(wx.RANKED_PREDECESSOR_20261113_FINGERPRINT) == validator
    if mutation == 'manifest':
        (directory / 'release-manifest.json').write_text('{}')
    elif mutation == 'extra':
        (directory / 'service/unlisted.js').write_text('extra')
    elif mutation == 'missing':
        validator.unlink()
    elif mutation == 'nested':
        nested.write_text('changed nested model')
    else:
        (tmp_path / 'linked-model.json').hardlink_to(nested)
    with pytest.raises(wx.HTTPException) as error:
        wx.ranked_predecessor_validator(wx.RANKED_PREDECESSOR_20261113_FINGERPRINT)
    assert error.value.status_code == 409


@pytest.mark.parametrize(('movement', 'pending', 'runtime', 'blocked'), [
    *[('simple-rays-v' + str(version), None, None, None) for version in range(1, 6)],
    ('simple-rays-v6', None, None, 'activeUnsupportedRules'),
    ('simple-rays-v5', 'simple-rays-v6', None, 'activeUnsupportedRules'),
    *[('simple-rays-v5', None, runtime, None) for runtime in sorted(scan.SUPPORTED_RUNTIMES)],
    ('simple-rays-v5', None, '2ac7f22aa48075d5f0ea72a6fff3dd0cd1f6abbe8003c9e4d9cf6b5b6ffd56d0', 'activeNewRuntime'),
    ('simple-rays-v5', None, 'unknown', 'activeNewRuntime'),
])
def test_rollback_uses_the_previous_rules_and_ranked_boundary(movement, pending, runtime, blocked):
    settings = {'playerCount': 2, 'rulesVersion': 'surface-v1',
        'boardDefinition': {'topology': {'movementStrategy': movement}}}
    room = {'expiresAt': 100, 'status': 'playing', 'settings': settings,
        'state': {'currentPlayer': 'BLACK', 'stateHash': 'sha256:fixture', 'gameOver': False},
        'players': {'BLACK': 'fixture-user'}, 'actions': [], 'seq': 0, 'matchId': 'fixture-match'}
    if pending:
        room['pendingSettings'] = copy.deepcopy(settings)
        room['pendingSettings']['boardDefinition']['topology']['movementStrategy'] = pending
    if runtime:
        room.update(rankedAI='greedy', rankedContext={'runtime': runtime})
    with sqlite3.connect(':memory:') as connection:
        connection.execute('PRAGMA user_version=6')
        connection.execute('CREATE TABLE wx_rooms (expires INTEGER, document TEXT)')
        connection.execute('INSERT INTO wx_rooms VALUES (?,?)', (100, json.dumps(room)))
        counts = scan.scan(connection, 1)
    assert all(counts[name] == (1 if name == blocked else 0) for name in scan.BLOCKING_COUNTS)


def test_stage_manifest_uses_linux_paths_on_every_build_host(tmp_path):
    previous, candidate = tmp_path / 'previous', tmp_path / 'candidate'
    for root in (previous, candidate):
        for role in stage.ROOTS:
            (root / role).mkdir(parents=True)
        (root / 'tools/helper.py').write_text('fixture-helper')
    (candidate / 'preparation.json').write_text('{}')
    archive = tmp_path / 'delta.zip'
    stage.build(previous, candidate, archive)
    with zipfile.ZipFile(archive) as bundle:
        document = json.loads(bundle.read('release-stage.json'))
    assert document['oldStage'].startswith('/home/ubuntu/') and '\\' not in document['oldStage']
    assert document['newStage'].startswith('/home/ubuntu/') and '\\' not in document['newStage']
