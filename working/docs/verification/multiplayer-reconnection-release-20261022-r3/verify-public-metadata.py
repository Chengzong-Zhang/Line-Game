"""Verify the public entry page, release identity, and WeChat service availability."""
import hashlib
import json
from pathlib import Path
import subprocess
import time

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = Path(__file__).resolve().parent
BUNDLE = ROOT / 'local_artifacts/multiplayer-reconnection-release-20261022-r3'


def fetch(path):
    return subprocess.check_output(['curl.exe', '--noproxy', '*', '--fail', '--silent', '--show-error',
        '--max-time', '30', '--header', 'Cache-Control: no-cache', 'https://lifelinegame.cn/' + path])


manifest_raw = fetch('release-manifest.json?verify=reconnection-r3')
manifest = json.loads(manifest_raw)
expected = (BUNDLE / 'release-manifest.json').read_bytes()
assert manifest_raw == expected
entry = fetch('?verify=reconnection-r3')
assert hashlib.sha256(entry).hexdigest() == manifest['runtime_files']['index.html']
assert manifest['asset_version'].encode() in entry
wechat = json.loads(fetch('api/wechat/status'))
assert wechat['enabled'] is True
report = {'status': 'PASS_PUBLIC_ENTRY_MANIFEST_AND_WECHAT', 'release_id': manifest['release_id'],
    'asset_version': manifest['asset_version'], 'manifest_sha256': hashlib.sha256(manifest_raw).hexdigest(),
    'entry_sha256': hashlib.sha256(entry).hexdigest(), 'wechat_enabled': True,
    'verified_epoch': time.time(), 'browser_interaction': 'NOT_RUN', 'physical_mobile': 'NOT_RUN'}
(EVIDENCE / 'public-metadata.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
print(json.dumps(report))
