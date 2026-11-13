"""Synthetic absent-file rollback and exact legacy-upgrade drain checks."""
import hashlib
import importlib.util
import json
from pathlib import Path
import socket
import struct

import pytest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('legacy_feedback', ROOT / 'web/tools/activate_legacy_player_feedback_release.py')
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)
drain = release.drain


@pytest.fixture
def addition_adapter(monkeypatch, tmp_path):
    adapter = release.Adapter.__new__(release.Adapter)
    adapter.addition_path = tmp_path / 'generate_online_roots.mjs'
    raw = b'synthetic-roots-generator'
    pending = tmp_path / 'candidate'
    pending.write_bytes(raw)
    adapter.addition = {'beforeSha256': None, 'sha256': hashlib.sha256(raw).hexdigest()}
    adapter.pending_added = {'candidate': pending, 'baseline': None}
    adapter.guard = lambda: None
    monkeypatch.setattr(release.unified.Adapter, 'replace', lambda self, role: None)
    monkeypatch.setattr(release.base, 'fsync_directory', lambda path: None)
    return adapter, raw


def test_absent_file_installs_and_exact_code_rollback_removes_it(addition_adapter):
    adapter, raw = addition_adapter
    adapter.check_addition(None)
    adapter.replace('candidate')
    assert adapter.addition_path.read_bytes() == raw
    adapter.replace('baseline')
    assert not adapter.addition_path.exists()


def test_rollback_refuses_deleting_a_concurrently_changed_file(addition_adapter):
    adapter, _ = addition_adapter
    adapter.replace('candidate')
    adapter.addition_path.write_bytes(b'other-source')
    with pytest.raises(ValueError, match='UNOWNED_ADDITION_DRIFT'):
        adapter.replace('baseline')
    assert adapter.addition_path.read_bytes() == b'other-source'


def test_expected_absence_and_staging_hash_are_enforced(addition_adapter):
    adapter, _ = addition_adapter
    adapter.addition_path.write_bytes(b'pre-existing')
    with pytest.raises(ValueError, match='ADDITION_EXPECTED_ABSENT'):
        adapter.check_addition(None)
    adapter.addition_path.unlink()
    adapter.pending_added['candidate'].write_bytes(b'bad-stage')
    with pytest.raises(ValueError, match='ADDITION_STAGING_DRIFT'):
        adapter.replace('candidate')
    assert not adapter.addition_path.exists()


def test_reverse_transaction_can_restore_new_code_if_manual_rollback_fails(addition_adapter, tmp_path):
    adapter, raw = addition_adapter
    adapter.replace('candidate')
    pending = tmp_path / 'recover-new-source'
    pending.write_bytes(raw)
    adapter.addition = {'beforeSha256': hashlib.sha256(raw).hexdigest(), 'sha256': None}
    adapter.pending_added = {'baseline': pending, 'candidate': None}
    adapter.replace('candidate')
    assert not adapter.addition_path.exists()
    adapter.replace('baseline')
    assert adapter.addition_path.read_bytes() == raw


def test_active_legacy_connection_blocks_stop(monkeypatch, tmp_path):
    config = tmp_path / 'nginx.conf'
    config.write_bytes(b'paused')
    monkeypatch.setattr(drain, 'CONFIG', config)
    monkeypatch.setattr(release, 'PAUSED_CONFIG_SHA256', hashlib.sha256(b'paused').hexdigest())
    directory = tmp_path / 'drain'
    directory.mkdir()
    (directory / 'drain.json').write_text(json.dumps({'status': 'LEGACY_WS_UPGRADES_PAUSED',
        'beforeSha256': drain.BEFORE_SHA256, 'afterSha256': release.PAUSED_CONFIG_SHA256}))
    adapter = release.Adapter.__new__(release.Adapter)
    adapter.executing, adapter.drain_run = True, directory
    monkeypatch.setattr(drain, 'connection_snapshot', lambda: {
        'established8000': 16, 'active8000': 1, 'inertPublicTcp': 15, 'unknownTcpCounters': 0})
    with pytest.raises(ValueError, match='LEGACY_EXISTING_CONNECTIONS_STILL_ACTIVE'):
        adapter.require_drained()
    monkeypatch.setattr(drain, 'connection_snapshot', lambda: {
        'established8000': 15, 'active8000': 0, 'inertPublicTcp': 15, 'unknownTcpCounters': 0})
    adapter.require_drained()
    receipt = json.loads((directory / 'drain.json').read_text())
    assert receipt['lastConnectionCheck']['inertPublicTcp'] == 15
    assert receipt['lastConnectionCheck']['active8000'] == 0


def diag_record(peer='8.8.8.8', received=0, sent=0, info_size=208):
    payload = bytearray(72)
    payload[0:2] = bytes((socket.AF_INET, 1))
    struct.pack_into('!H', payload, 4, 8000)
    payload[24:28] = socket.inet_pton(socket.AF_INET, peer)
    if info_size is None:
        return bytes(payload)
    info = bytearray(info_size)
    if info_size >= 136:
        struct.pack_into('=Q', info, 128, received)
    if info_size >= 208:
        struct.pack_into('=Q', info, 200, sent)
    attribute = struct.pack('=HH', len(info) + 4, 2) + info
    return bytes(payload) + attribute + bytes((-len(attribute)) % 4)


def test_only_explicit_zero_byte_public_sockets_are_inert():
    records = [drain.parse_diag_record(diag_record()) for _ in range(15)]
    assert drain.summarize_connections(records) == {
        'established8000': 15, 'active8000': 0, 'inertPublicTcp': 15, 'unknownTcpCounters': 0}


@pytest.mark.parametrize('peer,inert', [
    ('2001:4860:4860::8888', 1),
    ('::ffff:8.8.8.8', 1),
    ('::ffff:127.0.0.1', 0),
])
def test_ipv6_and_mapped_peers_keep_the_same_public_socket_contract(peer, inert):
    payload = bytearray(diag_record())
    payload[0] = 10  # Linux AF_INET6, independent of the test host's constant.
    payload[24:40] = socket.inet_pton(socket.AF_INET6, peer)
    snapshot = drain.summarize_connections([drain.parse_diag_record(bytes(payload))])
    assert snapshot['inertPublicTcp'] == inert
    assert snapshot['active8000'] == 1 - inert


@pytest.mark.parametrize('peer,received,sent,info_size,unknown', [
    ('127.0.0.1', 0, 0, 208, 0),
    ('10.0.0.5', 0, 0, 208, 0),
    ('8.8.8.8', 1, 0, 208, 0),
    ('8.8.8.8', 0, 1, 208, 0),
    ('8.8.8.8', 0, 0, 136, 1),
    ('8.8.8.8', 0, 0, None, 1),
])
def test_loopback_nonzero_and_missing_tcp_counters_block(peer, received, sent, info_size, unknown):
    snapshot = drain.summarize_connections([drain.parse_diag_record(
        diag_record(peer=peer, received=received, sent=sent, info_size=info_size))])
    assert snapshot == {'established8000': 1, 'active8000': 1,
        'inertPublicTcp': 0, 'unknownTcpCounters': unknown}


def test_malformed_diag_record_cannot_authorize_a_stop():
    with pytest.raises(ValueError, match='TCP_DIAG'):
        drain.parse_diag_record(b'truncated')
    with pytest.raises(ValueError, match='TCP_DIAG'):
        drain.parse_diag_record(diag_record() + b'bad')
    duplicate = diag_record() + diag_record()[72:]
    with pytest.raises(ValueError, match='TCP_DIAG'):
        drain.parse_diag_record(duplicate)


def netlink_message(kind, payload, flags=0, sequence=1):
    raw = struct.pack('=IHHII', len(payload) + 16, kind, flags, sequence, 0) + payload
    return raw + bytes((-len(raw)) % 4)


def diag_channel(monkeypatch, messages):
    class Channel:
        def __enter__(self):
            return self

        def __exit__(self, *_):
            pass

        def settimeout(self, value):
            assert value == 10

        def bind(self, address):
            assert address == (0, 0)

        def sendto(self, raw, address):
            assert address == (0, 0)
            assert raw[18] == 2  # Explicit INET_DIAG_INFO request.

        def recvmsg(self, limit):
            assert limit >= 65536
            return messages.pop(0)

    monkeypatch.setattr(drain.socket, 'AF_NETLINK', 16, raising=False)
    monkeypatch.setattr(drain.socket, 'MSG_TRUNC', 32, raising=False)
    monkeypatch.setattr(drain.socket, 'socket', lambda *_: Channel())


def test_complete_kernel_dump_preserves_explicit_counters(monkeypatch):
    raw = netlink_message(20, diag_record(received=31, sent=47))
    raw += netlink_message(3, struct.pack('=i', 0))
    diag_channel(monkeypatch, [(raw, [], 0, (0, 0))])
    assert drain.read_diag_connections(socket.AF_INET) == [
        {'peer': '8.8.8.8', 'received': 31, 'sent': 47}]


@pytest.mark.parametrize('raw,flags,sender', [
    (b'truncated', 0, (0, 0)),
    (netlink_message(20, diag_record(), flags=0x10), 0, (0, 0)),
    (netlink_message(20, diag_record(), sequence=2), 0, (0, 0)),
    (netlink_message(3, struct.pack('=i', -1)), 0, (0, 0)),
    (netlink_message(3, struct.pack('=i', 0)), 32, (0, 0)),
    (netlink_message(3, struct.pack('=i', 0)), 0, (2, 0)),
])
def test_incomplete_or_foreign_diag_dump_cannot_authorize_a_stop(monkeypatch, raw, flags, sender):
    diag_channel(monkeypatch, [(raw, [], flags, sender)])
    with pytest.raises(ValueError, match='TCP_DIAG'):
        drain.read_diag_connections(socket.AF_INET)


@pytest.fixture
def nginx_baseline(monkeypatch, tmp_path):
    raw = b'server {\n    location /api/wechat/ { proxy_pass http://127.0.0.1:8006; }\n    location / {\n        proxy_pass http://127.0.0.1:8000;\n    }\n}\n'
    config = tmp_path / 'nginx.conf'
    config.write_bytes(raw)
    monkeypatch.setattr(drain, 'CONFIG', config)
    monkeypatch.setattr(drain, 'BEFORE_SHA256', hashlib.sha256(raw).hexdigest())
    return config, raw


def test_drain_changes_only_exact_legacy_upgrade_location(nginx_baseline):
    _, raw = nginx_baseline
    proposed = drain.propose(raw)
    assert proposed.replace(drain.PAUSE, b'', 1) == raw
    assert b'location = /ws' in proposed
    assert b'if ($http_upgrade ~* "^websocket$") { return 503; }' in proposed
    assert proposed.count(b'location /api/wechat/') == 1
    with pytest.raises(ValueError):
        drain.propose(raw + b'changed')


def test_failed_nginx_reload_restores_original_configuration(monkeypatch, nginx_baseline, tmp_path):
    config, raw = nginx_baseline
    monkeypatch.setattr(drain, 'write_private', lambda path, content: path.write_bytes(content))
    monkeypatch.setattr(drain, 'replace_config', lambda content: config.write_bytes(content))
    calls = []

    def reload():
        calls.append(config.read_bytes())
        if len(calls) == 1:
            raise RuntimeError('synthetic reload failure')

    monkeypatch.setattr(drain, 'reload_nginx', reload)
    with pytest.raises(RuntimeError, match='synthetic reload failure'):
        drain.pause(tmp_path / 'transaction')
    assert config.read_bytes() == raw
    assert len(calls) == 2
    assert json.loads((tmp_path / 'transaction/drain.json').read_text())['status'] == 'RESTORED_ORIGINAL_UPGRADE_ENTRY'


def test_restore_preserves_concurrent_config(monkeypatch, nginx_baseline, tmp_path):
    config, raw = nginx_baseline
    directory = tmp_path / 'transaction'
    directory.mkdir()
    (directory / 'nginx-before.conf').write_bytes(raw)
    (directory / 'drain.json').write_text(json.dumps({'config': str(config),
        'beforeSha256': hashlib.sha256(raw).hexdigest(), 'afterSha256': hashlib.sha256(drain.propose(raw)).hexdigest()}))
    config.write_bytes(b'other-owned-change')
    monkeypatch.setattr(drain, 'reload_nginx', lambda: pytest.fail('concurrent config must survive'))
    with pytest.raises(ValueError, match='REFUSE_OVERWRITE_CONCURRENT_NGINX_CONFIG'):
        drain.restore(directory)
    assert config.read_bytes() == b'other-owned-change'
