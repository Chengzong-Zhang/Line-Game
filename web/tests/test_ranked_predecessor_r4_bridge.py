"""Existing r4/r6 ranked rooms use only complete, pinned predecessor trees."""
import hashlib
import json
import subprocess
from pathlib import Path

import pytest
from test_wechat_ladder import wx

R4_FINGERPRINT = '6e8f99d6e218a33c6363d1efe1ee827954da269eee3854d61bfdc846946cf331'
R6_FINGERPRINT = '4d36330909bacc0f2e69657da168b01194a617536d8589048b45c26de013ab6a'


def configure(monkeypatch, root, version):
    directory = root / f'ranked-predecessor-{version}'
    tree = directory / 'service'
    validator = tree / 'wechat/minigame/tools/validate-action.mjs'
    validator.parent.mkdir(parents=True)
    validator.write_text(f'{version} validator', encoding='utf8')
    asset = tree / 'web/data/model.json'
    asset.parent.mkdir(parents=True)
    asset.write_text(f'{version} model', encoding='utf8')
    if version == 'r4':
        nested = tree / 'ranked-predecessor-r6/service/web/data/model.json'
        nested.parent.mkdir(parents=True)
        nested.write_text('nested r6 model', encoding='utf8')
    hashes = {source.relative_to(tree).as_posix(): hashlib.sha256(source.read_bytes()).hexdigest()
              for source in tree.rglob('*') if source.is_file()}
    release_id = 'wechat-service-all-20261030-r4' if version == 'r4' else 'wechat-service-all-20261029-r6'
    document = {'releaseId': release_id, 'kind': 'wechat-complete-runtime-release', 'candidate': hashes}
    raw = json.dumps(document).encode()
    (directory / 'release-manifest.json').write_bytes(raw)
    monkeypatch.setattr(wx, 'ROOT', root)
    monkeypatch.setattr(wx, f'RANKED_PREDECESSOR_{version.upper()}_MANIFEST_SHA256',
                        hashlib.sha256(raw).hexdigest(), raising=False)
    monkeypatch.setattr(wx, f'RANKED_PREDECESSOR_{version.upper()}_FILES', len(hashes), raising=False)
    return directory, validator, asset


def test_both_exact_predecessors_dispatch_and_new_setup_uses_current(monkeypatch, tmp_path):
    _, r4_validator, _ = configure(monkeypatch, tmp_path, 'r4')
    _, r6_validator, _ = configure(monkeypatch, tmp_path, 'r6')
    calls = []

    def run(argv, **kwargs):
        calls.append((argv, json.loads(kwargs['input'])))
        return subprocess.CompletedProcess(argv, 0, stdout=b'{"currentPlayer":"BLACK"}', stderr=b'')

    monkeypatch.setattr(wx.subprocess, 'run', run)
    for fingerprint, validator in [(R4_FINGERPRINT, r4_validator), (R6_FINGERPRINT, r6_validator)]:
        wx.verify_rules({}, [], ai_profile='greedy', ai_runtime=fingerprint)
        assert Path(calls[-1][0][1]) == validator
        assert calls[-1][1]['aiRuntime'] == fingerprint
        wx.verify_rules({}, [], {'type': 'skip'}, ai_runtime=fingerprint)
        assert Path(calls[-1][0][1]) == validator
    wx.verify_rules({}, [], ranked_setup={'profile': 'greedy'})
    assert Path(calls[-1][0][1]) == wx.VALIDATOR


def test_unknown_runtime_keeps_the_existing_node_rejection(monkeypatch, tmp_path):
    configure(monkeypatch, tmp_path, 'r4')
    assert wx.ranked_predecessor_validator('../ranked-predecessor-r4') is None

    def run(argv, **kwargs):
        assert Path(argv[1]) == wx.VALIDATOR
        return subprocess.CompletedProcess(argv, 1, stdout=b'', stderr=b'AI_VERSION_CHANGED')

    monkeypatch.setattr(wx.subprocess, 'run', run)
    with pytest.raises(wx.HTTPException) as error:
        wx.verify_rules({}, [], ai_profile='greedy', ai_runtime='0' * 64)
    assert error.value.status_code == 409 and error.value.detail == 'AI_VERSION_CHANGED'


@pytest.mark.parametrize('runtime', ['', 0, [], {}, '../runtime', 'A' * 64])
def test_malformed_runtime_never_bypasses_current_fingerprint_check(monkeypatch, runtime):
    monkeypatch.setattr(wx.subprocess, 'run', lambda argv, **kwargs:
        subprocess.CompletedProcess(argv, 0, stdout=b'{"currentPlayer":"BLACK"}', stderr=b''))
    with pytest.raises(wx.HTTPException) as error:
        wx.verify_rules({}, [], ai_profile='greedy', ai_runtime=runtime)
    assert error.value.status_code == 409 and error.value.detail == 'AI_VERSION_CHANGED'


@pytest.mark.parametrize('mutation', ['asset', 'extra', 'missing', 'manifest', 'nested-r6'])
def test_r4_partial_or_changed_tree_fails_closed(monkeypatch, tmp_path, mutation):
    directory, validator, asset = configure(monkeypatch, tmp_path, 'r4')
    assert wx.ranked_predecessor_validator(R4_FINGERPRINT) == validator
    if mutation == 'asset':
        asset.write_text('changed', encoding='utf8')
    elif mutation == 'extra':
        (directory / 'service/unlisted.js').write_text('extra', encoding='utf8')
    elif mutation == 'missing':
        validator.unlink()
    elif mutation == 'manifest':
        (directory / 'release-manifest.json').write_text('{}', encoding='utf8')
    else:
        (directory / 'service/ranked-predecessor-r6/service/web/data/model.json').write_text('changed', encoding='utf8')
    with pytest.raises(wx.HTTPException) as error:
        wx.ranked_predecessor_validator(R4_FINGERPRINT)
    assert error.value.status_code == 409 and error.value.detail == 'AI_VERSION_CHANGED'


def test_missing_r4_installation_uses_existing_current_guard(monkeypatch, tmp_path):
    monkeypatch.setattr(wx, 'ROOT', tmp_path)
    assert wx.ranked_predecessor_validator(R4_FINGERPRINT) is None


def test_r4_hardlinks_are_rejected(monkeypatch, tmp_path):
    directory, validator, asset = configure(monkeypatch, tmp_path, 'r4')
    linked = directory / 'service/unlisted.json'
    try:
        linked.hardlink_to(asset)
    except OSError:
        pytest.skip('Hard links are unavailable')
    with pytest.raises(wx.HTTPException):
        wx.ranked_predecessor_validator(R4_FINGERPRINT)


def test_r4_symlinks_are_rejected(monkeypatch, tmp_path):
    _, validator, asset = configure(monkeypatch, tmp_path, 'r4')
    try:
        asset.unlink()
        asset.symlink_to(validator)
    except OSError:
        pytest.skip('Symbolic links are unavailable')
    with pytest.raises(wx.HTTPException):
        wx.ranked_predecessor_validator(R4_FINGERPRINT)
