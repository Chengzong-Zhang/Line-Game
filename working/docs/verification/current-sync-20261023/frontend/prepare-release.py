"""Freeze current product files over a publicly verified production snapshot.

Staging-only version stamping. No SSH, source mutation, Git mutation or deletion.
Run --phase prepare first, inspect conflicts, then --phase freeze.
"""
from concurrent.futures import ThreadPoolExecutor
import argparse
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

ROOT = Path(__file__).resolve().parents[4]
EVIDENCE = Path(__file__).resolve().parent
OUTPUT = ROOT / 'local_artifacts/current-sync-20261023/frontend'
SOURCE = ROOT / 'web/web前端'
RELEASE_ID = 'web-current-sync-20261023'
VERSION = '20261023-current1'
EXPECTED_PREDECESSOR = 'web-multiplayer-reconnection-20261022-r3'
TEXT_EXTENSIONS = {'.js', '.mjs', '.html', '.css', '.json', '.md', '.tex'}
SAFE_EXTENSIONS = TEXT_EXTENSIONS | {'.f32', '.png', '.jpg', '.jpeg', '.svg', '.webp', '.ico', '.woff', '.woff2', '.ttf'}
IMPORTS = re.compile(r"(['\"])((?:\./|\.\./)[^'\"\r\n]+?\.js)(?:\?v=[^'\"\r\n]*)?\1")
PRESERVE_PRODUCTION_FILES = {'GameController.js', 'OnlineApp.js', 'NetworkManager.js', 'OnlineAppI18n.js', 'main.js'}


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def normalize(raw):
    text = raw.decode('utf-8-sig').replace('\r\n', '\n')
    text = IMPORTS.sub(lambda m: f'{m[1]}{m[2]}?v=VERSION{m[1]}', text)
    text = re.sub(r'\?v=[A-Za-z0-9._-]+', '?v=VERSION', text)
    return re.sub(r'const APP_ASSET_VERSION = "[^"]+";', 'const APP_ASSET_VERSION = "VERSION";', text).encode('utf-8')


def fetch(name):
    return subprocess.check_output(['curl.exe', '--noproxy', '*', '--fail', '--silent', '--show-error',
        '--max-time', '45', '--header', 'Cache-Control: no-cache',
        'https://lifelinegame.cn/' + quote(name, safe='/') + '?verify=' + RELEASE_ID])


def local_files():
    included, excluded = {}, []
    for path in sorted(SOURCE.rglob('*')):
        name = path.relative_to(SOURCE).as_posix()
        if not path.is_file():
            continue
        if any(part.startswith('.') for part in path.relative_to(SOURCE).parts) or name.startswith('tests/') or path.name.startswith('smoke-test'):
            continue
        if path.name.endswith('.training-receipt.json') or path.name == 'export-receipt.json' or path.name == 'three-player-policy-v3.json':
            excluded.append({'path': name, 'reason': 'training metadata or unregistered candidate'})
            continue
        if len(path.relative_to(SOURCE).parts) > 1 and not name.startswith(('assets/', 'guide/')):
            raise ValueError('Unreviewed runtime folder: ' + name)
        assert path.suffix in SAFE_EXTENSIONS, name
        assert not path.is_symlink() and path.resolve().is_relative_to(SOURCE.resolve()), name
        for parent in path.parents:
            if parent == SOURCE:
                break
            assert not parent.is_symlink() and not (hasattr(parent, 'is_junction') and parent.is_junction()), name
        raw = path.read_bytes()
        assert len(raw) < 32 * 1024 * 1024, name
        assert not re.search(rb'-----BEGIN [A-Z0-9 ]{0,80}PRIVATE KEY', raw), name
        included[name] = raw
    return included, excluded


def prepare():
    OUTPUT.mkdir(parents=True, exist_ok=False)
    candidate, previous, inputs = [OUTPUT / name for name in ('candidate', 'predecessor', 'merge-inputs')]
    for directory in [candidate, previous, inputs]:
        directory.mkdir()
    manifest_raw = fetch('release-manifest.json')
    manifest = json.loads(manifest_raw)
    assert manifest['release_id'] == EXPECTED_PREDECESSOR, 'Live release changed: inspect before preparing'
    (OUTPUT / 'predecessor-manifest.json').write_bytes(manifest_raw)
    live_files = manifest['runtime_files']
    def retrieve(item):
        name, expected = item
        raw = fetch(name)
        assert sha(raw) == expected, 'Public bytes differ from manifest: ' + name
        for directory in [candidate, previous]:
            target = directory / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
        return {'file': name, 'sha256': expected, 'bytes': len(raw), 'pass': True}
    with ThreadPoolExecutor(max_workers=4) as pool:
        verified = list(pool.map(retrieve, live_files.items()))
    assert fetch('release-manifest.json') == manifest_raw, 'Live release changed during snapshot'
    save(EVIDENCE / 'predecessor-checks.json', {'release_id': manifest['release_id'], 'manifest_sha256': sha(manifest_raw),
        'verified_epoch': time.time(), 'files': verified, 'scope': 'all public manifest runtime files'})
    merge_current()


def merge_current():
    """Refresh only an unfrozen candidate from the immutable verified predecessor."""
    assert not (OUTPUT / 'frontend-overlay.zip').exists(), 'Frozen release is append-only'
    candidate, previous, inputs = [OUTPUT / name for name in ('candidate', 'predecessor', 'merge-inputs')]
    manifest = json.loads((OUTPUT / 'predecessor-manifest.json').read_text(encoding='utf-8'))
    live_files = manifest['runtime_files']
    current, excluded = local_files()
    records, conflicts = [], []
    for name, raw in current.items():
        dest = candidate / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        method = 'new-runtime-file'
        output = raw
        if name in live_files:
            old = (previous / name).read_bytes()
            base = subprocess.run(['git', 'show', 'HEAD:web/web前端/' + name], cwd=ROOT, capture_output=True)
            if name not in PRESERVE_PRODUCTION_FILES:
                output, method = raw, 'current-product-source-authoritative'
            elif Path(name).suffix in TEXT_EXTENSIONS:
                theirs, ours = normalize(raw), normalize(old)
                if ours == theirs:
                    output, method = theirs, 'identical-after-cache-normalization'
                elif base.returncode == 0:
                    ancestor = normalize(base.stdout)
                    if theirs == ancestor:
                        output, method = ours, 'preserve-production-only-change'
                    elif ours == ancestor:
                        output, method = theirs, 'current-source-only-change'
                    else:
                        paths = [inputs / (str(i) + '-' + name.replace('/', '__')) for i in range(3)]
                        for path, content in zip(paths, [ours, ancestor, theirs]):
                            path.write_bytes(content)
                        merged = subprocess.run(['git', 'merge-file', '-p', *map(str, paths)], capture_output=True)
                        output, method = merged.stdout, 'normalized-three-way-merge'
                        if merged.returncode:
                            # Reviewed controller conflict: current renderer batches
                            # partial territory updates; the legacy force flag
                            # invalidates the new board cache on every progress event.
                            if name == 'GameController.js':
                                text = output.decode()
                                pattern = r'^<<<<<<< [^\n]*\n            this.renderer.render\(\{ \.\.\.snapshot, renderTerritories: response.territories \}, \{ force: true \}\);\n=======\n(            this.renderer.render\(\{ \.\.\.snapshot, renderTerritories: response.territories \}\);\n)>>>>>>> [^\n]*\n'
                                text, count = re.subn(pattern, r'\1', text, flags=re.M)
                                assert count == 1 and '<<<<<<< ' not in text, 'Unexpected controller merge conflict'
                                output, method = text.encode(), 'reviewed-merge-retain-current-progress-cache-and-production-network-flow'
                            else:
                                conflicts.append(name)
                                method = 'REQUIRES_REVIEWED_CONFLICT_RESOLUTION'
                else:
                    output, method = theirs, 'current-untracked-runtime-replaces-previous-release-copy'
            elif old == raw:
                method = 'unchanged-binary'
            else:
                method = 'current-runtime-binary'
        dest.write_bytes(output)
        records.append({'path': name, 'source_sha256': sha(raw), 'method': method, 'candidate_pre_stamp_sha256': sha(output)})
    for name, raw in current.items():
        assert sha((SOURCE / name).read_bytes()) == sha(raw), 'Source changed while preparing: ' + name
    save(OUTPUT / 'prepare-state.json', {'release_id': RELEASE_ID, 'asset_version': VERSION, 'git': {
        'head': git('rev-parse', 'HEAD').decode().strip(), 'branch': git('branch', '--show-current').decode().strip(), 'workspace_dirty': True},
        'sources': records, 'excluded': excluded, 'conflicts': conflicts})
    print(json.dumps({'phase': 'prepared', 'source_files': len(current), 'public_runtime_files': len(live_files), 'conflicts': conflicts}))


def freeze():
    state = json.loads((OUTPUT / 'prepare-state.json').read_text(encoding='utf-8'))
    candidate, previous = OUTPUT / 'candidate', OUTPUT / 'predecessor'
    for row in state['sources']:
        assert sha((SOURCE / row['path']).read_bytes()) == row['source_sha256'], 'Source changed; prepare a fresh candidate: ' + row['path']
    manifest_raw = (OUTPUT / 'predecessor-manifest.json').read_bytes()
    manifest = json.loads(manifest_raw)
    assert fetch('release-manifest.json') == manifest_raw, 'Production changed before freezing'
    names = sorted(set(manifest['runtime_files']) | {row['path'] for row in state['sources']})
    for name in names:
        path = candidate / name
        if path.suffix not in TEXT_EXTENSIONS:
            continue
        text = path.read_text(encoding='utf-8')
        assert not re.search(r'^(?:<<<<<<< |=======|>>>>>>> )', text, flags=re.M), 'Unresolved merge conflict: ' + name
        if path.suffix == '.js':
            text = IMPORTS.sub(lambda m: f'{m[1]}{m[2]}?v={VERSION}{m[1]}', text)
            text = re.sub(r'\?v=[A-Za-z0-9._-]+', '?v=' + VERSION, text)
        if name == 'main.js':
            text = re.sub(r'const APP_ASSET_VERSION = "[^"]+";', f'const APP_ASSET_VERSION = "{VERSION}";', text)
        if name == 'index.html':
            text = re.sub(r'(styles\.css|main\.js)\?v=[^"\s]+', lambda m: f'{m[1]}?v={VERSION}', text)
        path.write_text(text, encoding='utf-8', newline='\n')
    app = (candidate / 'OnlineApp.js').read_text(encoding='utf-8')
    controller = (candidate / 'GameController.js').read_text(encoding='utf-8')
    assert 'import NetworkManager from "./CrossPlatformNetwork.js?' in app
    for guard in ['!this.networkManager.canAct()', 'Shared Web/WeChat matches commit only a validated server snapshot.']:
        assert guard in controller, guard
    runtime = {name: sha((candidate / name).read_bytes()) for name in names}
    changed = {name: value for name, value in runtime.items() if manifest['runtime_files'].get(name) != value}
    functional, patch = [], []
    for name in changed:
        old = (previous / name).read_bytes() if name in manifest['runtime_files'] else b''
        new = (candidate / name).read_bytes()
        if Path(name).suffix in TEXT_EXTENSIONS:
            old, new = normalize(old), normalize(new)
        if old != new:
            functional.append(name)
            if Path(name).suffix in {'.js', '.html', '.css', '.md'}:
                patch.extend(difflib.unified_diff(old.decode().splitlines(True), new.decode().splitlines(True),
                    fromfile='production/' + name, tofile='candidate/' + name))
    (EVIDENCE / 'production-overlay.patch').write_text(''.join(patch), encoding='utf-8')
    release = {'release_id': RELEASE_ID, 'asset_version': VERSION, 'commit': state['git']['head'], 'workspace_dirty': True,
        'deployment_scope': 'complete current Web product runtime; production-only shared-room features preserved',
        'predecessor_release_id': manifest['release_id'], 'predecessor_manifest_sha256': sha(manifest_raw),
        'predecessor_files': manifest['runtime_files'], 'files': changed, 'runtime_files': runtime,
        'functional_files': functional, 'backend_changed': False, 'database_changed': False,
        'service_restart_required': False, 'browser_verification': 'NOT_RUN', 'physical_mobile': 'NOT_RUN'}
    raw = (json.dumps(release, ensure_ascii=False, indent=2) + '\n').encode()
    for directory in [OUTPUT, candidate, EVIDENCE]:
        (directory / 'release-manifest.json').write_bytes(raw)
    archive = OUTPUT / 'frontend-overlay.zip'
    with zipfile.ZipFile(archive, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as bundle:
        bundle.writestr('release-manifest.json', raw)
        for name in changed:
            bundle.write(candidate / name, name)
    receipt = {'release_id': RELEASE_ID, 'asset_version': VERSION, 'archive_sha256': sha(archive.read_bytes()),
        'archive_bytes': archive.stat().st_size, 'overlay_file_count': len(changed), 'runtime_file_count': len(runtime),
        'functional_files': functional, 'production_features_preserved': True}
    for directory in [OUTPUT, EVIDENCE]:
        save(directory / 'bundle-receipt.json', receipt)
    save(EVIDENCE / 'source-inventory.json', state)
    shutil.copytree(SOURCE / 'tests', candidate / 'tests', dirs_exist_ok=True, ignore=shutil.ignore_patterns('.test-tmp', '*.log'))
    print(json.dumps(receipt))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--phase', choices=['prepare', 'refresh', 'freeze'], required=True)
    args = parser.parse_args()
    {'prepare': prepare, 'refresh': merge_current, 'freeze': freeze}[args.phase]()
