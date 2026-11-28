"""Verify every deployed runtime asset and public service status over HTTPS."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
BUNDLE = ROOT / 'local_artifacts/current-sync-20261023/frontend-r2'
BASE = 'https://lifelinegame.cn/'


def fetch(name):
    return subprocess.check_output(['curl.exe', '--noproxy', '*', '--fail', '--silent', '--show-error',
        '--max-time', '45', '--header', 'Cache-Control: no-cache', BASE + name])


def main():
    raw_manifest = (BUNDLE / 'release-manifest.json').read_bytes()
    manifest = json.loads(raw_manifest)
    query = '?v=' + manifest['asset_version']
    assert fetch('release-manifest.json' + query) == raw_manifest, 'Public release manifest differs'

    def check(item):
        name, expected = item
        raw = fetch(quote(name, safe='/') + query)
        actual = hashlib.sha256(raw).hexdigest()
        return {'file': name, 'bytes': len(raw), 'sha256': actual, 'pass': actual == expected}

    with ThreadPoolExecutor(max_workers=4) as pool:
        rows = list(pool.map(check, manifest['runtime_files'].items()))
    statuses = {name: json.loads(fetch(path)) for name, path in (
        ('game', 'api/health'), ('collector', 'api/training/contributions/status'),
        ('wechat', 'api/wechat/status'))}
    passed = (all(row['pass'] for row in rows) and statuses['game'].get('status') == 'ok'
        and statuses['collector'].get('supported_versions') == [1, 2]
        and statuses['collector'].get('enabled') is True
        and statuses['wechat'].get('enabled') is True and statuses['wechat'].get('accountProfile') is True)
    assert fetch('release-manifest.json' + query) == raw_manifest, 'Release changed during verification'
    result = {'status': 'PASS_PUBLIC_RUNTIME_AND_SERVICES' if passed else 'FAIL',
        'release_id': manifest['release_id'], 'asset_version': manifest['asset_version'],
        'verifiedAtUtc': datetime.now(timezone.utc).isoformat(), 'files': rows, 'services': statuses,
        'scope': 'Certificate-checked HTTPS bytes/status only; browser and real device checks are separate'}
    (HERE / 'public-after.json').write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    assert passed, 'Public runtime or service check failed'
    print(json.dumps({'status': result['status'], 'runtimeFilesMatched': len(rows),
                      'release_id': manifest['release_id']}))


if __name__ == '__main__':
    main()
