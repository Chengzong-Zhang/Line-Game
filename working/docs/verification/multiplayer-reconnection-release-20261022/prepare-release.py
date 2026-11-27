"""Prepare a reconnection-only overlay from the hash-verified live Web release."""
from concurrent.futures import ThreadPoolExecutor
import difflib
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import time
from urllib.parse import quote
import zipfile

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = Path(__file__).resolve().parent
OUTPUT = ROOT / 'local_artifacts/multiplayer-reconnection-release-20261022'
SOURCE = ROOT / 'web/web前端'
PREVIOUS = ROOT / 'local_artifacts/frame-latency-release-20261021/candidate'
RELEASE_ID = 'web-multiplayer-reconnection-20261022'
VERSION = '20261022-reconnection1'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def fetch(name):
    return subprocess.check_output(['curl.exe', '--noproxy', '*', '--fail', '--silent', '--show-error',
        '--max-time', '30', '--header', 'Cache-Control: no-cache',
        'https://lifelinegame.cn/' + quote(name, safe='/') + '?verify=reconnection-20261022'])


def normalize(text):
    text = re.sub(r'(\.js|\.css)\?v=[A-Za-z0-9._-]+', r'\1?v=VERSION', text)
    return re.sub(r'const APP_ASSET_VERSION = "[^"]+";', 'const APP_ASSET_VERSION = "VERSION";', text)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=False)
    candidate = OUTPUT / 'candidate'
    candidate.mkdir()
    raw_manifest = fetch('release-manifest.json')
    previous = json.loads(raw_manifest)
    assert previous['release_id'] == 'web-frame-latency-20261021', 'Live baseline changed; inspect before release'
    (OUTPUT / 'predecessor-manifest.json').write_bytes(raw_manifest)
    for name, expected in previous['runtime_files'].items():
        raw = (PREVIOUS / name).read_bytes()
        assert sha(raw) == expected, 'Frozen predecessor changed: ' + name
        destination = candidate / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(raw)

    def check_live(item):
        name, expected = item
        actual = sha(fetch(name))
        assert actual == expected, 'Live source differs: ' + name
        return {'file': name, 'sha256': actual, 'pass': True}

    with ThreadPoolExecutor(max_workers=4) as pool:
        live_checks = list(pool.map(check_live, [(n, h) for n, h in previous['runtime_files'].items() if '/' not in n]))
    save(EVIDENCE / 'predecessor-checks.json', {'release_id': previous['release_id'],
        'manifest_sha256': sha(raw_manifest), 'verified_epoch': time.time(), 'files': live_checks})
    baseline = (SOURCE / 'tests/.test-tmp/multiplayer-reconnection/GameEngine.before.mjs').read_bytes()
    assert sha(baseline) == previous['runtime_files']['GameEngine.js']
    # Other work can continue in the shared checkout. Apply only the verified
    # ten-line fix to the live predecessor; do not pick up new unrelated edits.
    anchor = b'    this._connectAllCrawl(this.currentPlayer, crawlNodes);\n'
    fix = '''    if (isAttackingMove) {
      // Removing a blocking line/node can unlock any player's connections.
      // The attack's saved edges omit connections cut on earlier turns, so
      // rescan every other player's surviving nodes before the next move's
      // connectivity cleanup. Keep the acting player's existing priority.
      // Crawling only adds edges; one pass cannot unlock further connections.
      for (const player of this.activePlayers) {
        if (player !== this.currentPlayer) this._connectAllCrawl(player);
      }
    }
'''.encode('utf-8')
    assert baseline.count(anchor) == 1
    engine = baseline.replace(anchor, anchor + fix)
    assert sha(engine) == 'cd2409dd18d29c81cc6cb092d9b1b65d5cdb1561eddef4e3018abfe79ed4d6bb', 'Tested source changed'
    (candidate / 'GameEngine.js').write_bytes(engine)
    imports = re.compile(r"(['\"])((?:\./|\.\./)[^'\"\r\n]+?\.js)(?:\?v=[^'\"\r\n]*)?\1")
    for file in candidate.glob('*.js'):
        text = imports.sub(lambda m: f'{m[1]}{m[2]}?v={VERSION}{m[1]}', file.read_text(encoding='utf-8'))
        if file.name == 'main.js':
            text = re.sub(r'const APP_ASSET_VERSION = "[^"]+";', f'const APP_ASSET_VERSION = "{VERSION}";', text)
        file.write_text(text, encoding='utf-8', newline='\n')
    index = candidate / 'index.html'
    index.write_text(re.sub(r'(styles\.css|main\.js)\?v=[^"\s]+', lambda m: f'{m[1]}?v={VERSION}',
        index.read_text(encoding='utf-8')), encoding='utf-8', newline='\n')
    runtime = {name: sha((candidate / name).read_bytes()) for name in previous['runtime_files']}
    changed = {name: digest for name, digest in runtime.items() if previous['runtime_files'][name] != digest}
    functional, patch = [], []
    for name in changed:
        old, new = (normalize((base / name).read_text(encoding='utf-8')) for base in [PREVIOUS, candidate])
        if old != new:
            functional.append(name)
            patch.extend(difflib.unified_diff(old.splitlines(True), new.splitlines(True),
                fromfile='production/' + name, tofile='candidate/' + name))
    assert functional == ['GameEngine.js'], functional
    (EVIDENCE / 'production-overlay.patch').write_text(''.join(patch), encoding='utf-8', newline='\n')
    release = {'release_id': RELEASE_ID, 'asset_version': VERSION,
        'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
        'workspace_dirty': True, 'deployment_scope': 'multiplayer reconnection fix and module cache versions only',
        'predecessor_release_id': previous['release_id'], 'predecessor_manifest_sha256': sha(raw_manifest),
        'predecessor_files': previous['runtime_files'], 'files': changed, 'runtime_files': runtime,
        'functional_files': functional, 'backend_changed': False, 'database_changed': False,
        'service_restart_required': False, 'browser_verification': 'NOT_RUN', 'physical_mobile': 'NOT_RUN'}
    raw = (json.dumps(release, ensure_ascii=False, indent=2) + '\n').encode('utf-8')
    for file in [OUTPUT / 'release-manifest.json', candidate / 'release-manifest.json', EVIDENCE / 'release-manifest.json']:
        file.write_bytes(raw)
    archive = OUTPUT / 'frontend-overlay.zip'
    with zipfile.ZipFile(archive, 'x', compression=zipfile.ZIP_DEFLATED) as bundle:
        bundle.writestr('release-manifest.json', raw)
        for name in changed:
            bundle.write(candidate / name, name)
    receipt = {'release_id': RELEASE_ID, 'asset_version': VERSION, 'archive_sha256': sha(archive.read_bytes()),
        'archive_bytes': archive.stat().st_size, 'overlay_file_count': len(changed), 'runtime_file_count': len(runtime),
        'functional_files': functional, 'unrelated_production_features_preserved': True}
    for directory in [OUTPUT, EVIDENCE]:
        save(directory / 'bundle-receipt.json', receipt)
    shutil.copytree(SOURCE / 'tests', candidate / 'tests', ignore=shutil.ignore_patterns('.test-tmp', '*.log'))
    print(json.dumps(receipt))


if __name__ == '__main__':
    main()
