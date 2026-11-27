"""Freeze a performance-only overlay on the verified current production runtime.

Run from the repository root. Temporary candidates/archives stay in local_artifacts.
No credentials are read; public downloads use verified HTTPS and no proxy.
"""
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
OUTPUT = ROOT / 'local_artifacts/frame-latency-release-20261021'
SOURCE = ROOT / 'web/web前端'
PREVIOUS = ROOT / 'local_artifacts/local-undo-release-20261021/candidate'
RELEASE_ID = 'web-frame-latency-20261021'
VERSION = '20261021-frame-latency2'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def fetch(name):
    return subprocess.check_output(['curl.exe', '--noproxy', '*', '--fail', '--silent', '--show-error',
        '--max-time', '30', '--header', 'Cache-Control: no-cache',
        'https://lifelinegame.cn/' + quote(name, safe='/') + '?verify=frame-latency-20261021'])


def normalize(text):
    text = re.sub(r'(\.js|\.css)\?v=[A-Za-z0-9._-]+', r'\1?v=VERSION', text)
    return re.sub(r'const APP_ASSET_VERSION = "[^"]+";', 'const APP_ASSET_VERSION = "VERSION";', text)


def replace_once(text, before, after):
    assert text.count(before) == 1, 'Patch anchor missing or ambiguous: ' + before[:100]
    return text.replace(before, after)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=False)
    candidate = OUTPUT / 'candidate'
    candidate.mkdir()
    raw_manifest = fetch('release-manifest.json')
    manifest = json.loads(raw_manifest)
    assert manifest['release_id'] == 'web-local-undo-20261021', 'Live baseline changed; re-review required'
    (OUTPUT / 'predecessor-manifest.json').write_bytes(raw_manifest)
    # Reuse the previous frozen candidate only after checking every runtime hash.
    for name, expected in manifest['runtime_files'].items():
        raw = (PREVIOUS / name).read_bytes()
        assert sha(raw) == expected, 'Prior frozen snapshot changed: ' + name
        dest = candidate / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(raw)
    # Verify all executable/source assets against live HTTPS, not just the label.
    def check_live(item):
        name, expected = item
        actual = sha(fetch(name))
        assert actual == expected, 'Live source differs from manifest: ' + name
        return {'file': name, 'sha256': actual, 'pass': True}
    with ThreadPoolExecutor(max_workers=4) as pool:
        live_checks = list(pool.map(check_live, [(n,h) for n,h in manifest['runtime_files'].items()
            if '/' not in n]))
    save(EVIDENCE / 'predecessor-checks.json', {'release_id': manifest['release_id'],
        'manifest_sha256': sha(raw_manifest), 'verified_epoch': time.time(), 'files': live_checks})
    verified = json.loads((ROOT / 'docs/verification/frame-latency-20261021/receipt.json').read_text(encoding='utf-8'))
    for name, expected in verified['sources'].items():
        assert sha((ROOT / name).read_bytes()) == expected, 'Tested workspace source changed: ' + name
    merge_dir = OUTPUT / 'merge-inputs'
    merge_dir.mkdir()
    for name in ['GameEngine.js', 'GameController.js', 'Renderer.js', 'TerritoryWorker.js']:
        base = subprocess.check_output(['git', 'show', 'HEAD:web/web前端/' + name], cwd=ROOT).decode('utf-8')
        texts = [normalize((candidate / name).read_text(encoding='utf-8')), normalize(base),
            normalize((SOURCE / name).read_text(encoding='utf-8'))]
        paths = [merge_dir / (str(i) + '-' + name) for i in range(3)]
        for path, text in zip(paths, texts):
            path.write_text(text, encoding='utf-8', newline='\n')
        result = subprocess.run(['git', 'merge-file', '-p', *map(str, paths)], capture_output=True)
        assert result.returncode == 0, 'Three-way merge conflict: ' + name
        (candidate / name).write_bytes(result.stdout)
    for name in ['LocalUndo.js', 'TerritoryWorkerPool.js']:
        (candidate / name).write_text(normalize((SOURCE / name).read_text(encoding='utf-8')), encoding='utf-8', newline='\n')
    app = (candidate / 'OnlineApp.js').read_text(encoding='utf-8')
    app = replace_once(app, 'recordUndoAction, localUndoTimeline, planLocalUndo',
        'recordUndoAction, createLocalUndoTimeline, planLocalUndo')
    app = replace_once(app,
        '    const undoTimeline = computed(() => undoEnabled.value ? localUndoTimeline(activeLocalSettings.value, localGameActions.value) : []);',
        '    const getUndoTimeline = createLocalUndoTimeline();\n'
        '    const undoTimeline = computed(() => undoEnabled.value ? getUndoTimeline(activeLocalSettings.value, localGameActions.value) : []);')
    app = replace_once(app,
        '              else if (controller.value.engine.getLegalMoves(aiPlayer).some((legal) => legal.point.join(",") === move.point?.join(","))) controller.value._applyMove(move.point);',
        '              else if (Array.isArray(move.point) && move.point.length === 2 && move.point.every(Number.isInteger)\n'
        '                && controller.value.engine._evaluateMove(move.point, aiPlayer).legal) controller.value._applyMove(move.point);')
    (candidate / 'OnlineApp.js').write_text(app, encoding='utf-8', newline='\n')
    imports = re.compile(r"(['\"])((?:\./|\.\./)[^'\"\r\n]+?\.js)(?:\?v=[^'\"\r\n]*)?\1")
    for path in candidate.glob('*.js'):
        text = imports.sub(lambda m: f'{m[1]}{m[2]}?v={VERSION}{m[1]}', path.read_text(encoding='utf-8'))
        if path.name == 'main.js':
            text = re.sub(r'const APP_ASSET_VERSION = "[^"]+";', f'const APP_ASSET_VERSION = "{VERSION}";', text)
        path.write_text(text, encoding='utf-8', newline='\n')
    index = candidate / 'index.html'
    index.write_text(re.sub(r'(styles\.css|main\.js)\?v=[^"\s]+', lambda m: f'{m[1]}?v={VERSION}',
        index.read_text(encoding='utf-8')), encoding='utf-8', newline='\n')
    names = sorted(set(manifest['runtime_files']) | {'TerritoryWorkerPool.js'})
    runtime = {name: sha((candidate / name).read_bytes()) for name in names}
    changed = {name: digest for name, digest in runtime.items() if manifest['runtime_files'].get(name) != digest}
    functional = []
    patch = []
    for name in changed:
        old = normalize((PREVIOUS / name).read_text(encoding='utf-8')) if name in manifest['runtime_files'] else ''
        new = normalize((candidate / name).read_text(encoding='utf-8'))
        if old != new:
            functional.append(name)
            patch.extend(difflib.unified_diff(old.splitlines(True), new.splitlines(True),
                fromfile='production/' + name, tofile='candidate/' + name))
    assert set(functional) == {'GameEngine.js','GameController.js','Renderer.js','TerritoryWorker.js',
        'TerritoryWorkerPool.js','LocalUndo.js','OnlineApp.js'}, functional
    # Preserve the production-only shared-room UI and server-authoritative flow.
    assert 'import NetworkManager from "./CrossPlatformNetwork.js?' in app
    controller = (candidate / 'GameController.js').read_text(encoding='utf-8')
    for guard in ['!this.networkManager.canAct()', 'Shared Web/WeChat matches commit only a validated server snapshot.']:
        assert guard in controller
    (EVIDENCE / 'production-overlay.patch').write_text(''.join(patch), encoding='utf-8', newline='\n')
    release = {'release_id': RELEASE_ID, 'asset_version': VERSION, 'commit': verified['git']['head'],
        'workspace_dirty': True, 'deployment_scope': 'territory and main-thread performance overlay; preserve production features',
        'predecessor_release_id': manifest['release_id'], 'predecessor_manifest_sha256': sha(raw_manifest),
        'predecessor_files': manifest['runtime_files'], 'files': changed, 'runtime_files': runtime,
        'functional_files': functional, 'backend_changed': False, 'database_changed': False,
        'service_restart_required': False, 'source_verification': verified['status'],
        'browser_verification': 'NOT_RUN_TOOL_UNAVAILABLE', 'physical_mobile': 'NOT_RUN'}
    raw = (json.dumps(release, ensure_ascii=False, indent=2) + '\n').encode('utf-8')
    for path in [OUTPUT / 'release-manifest.json', candidate / 'release-manifest.json', EVIDENCE / 'release-manifest.json']:
        path.write_bytes(raw)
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
    # Validation-only files are copied after freezing the allowlisted archive.
    shutil.copytree(SOURCE / 'tests', candidate / 'tests', ignore=shutil.ignore_patterns('.test-tmp', '*.log'))
    baseline = candidate / 'tests/.test-tmp/frame-latency/GameEngine.mjs'
    baseline.parent.mkdir(parents=True)
    baseline.write_bytes((SOURCE / 'tests/.test-tmp/frame-latency/GameEngine.mjs').read_bytes())
    assert sha(baseline.read_bytes()) == verified['baseline']['engineSha256']
    print(json.dumps(receipt, ensure_ascii=False))


if __name__ == '__main__':
    main()
