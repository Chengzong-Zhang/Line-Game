"""Retry the unchanged, verified r2 package with installed hash-library dependencies."""
import hashlib
import json
from pathlib import Path
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = Path(__file__).resolve().parent
PREVIOUS_EVIDENCE = EVIDENCE.parent / 'multiplayer-reconnection-release-20261022-r2'
PREVIOUS = ROOT / 'local_artifacts/multiplayer-reconnection-release-20261022-r2'
OUTPUT = ROOT / 'local_artifacts/multiplayer-reconnection-release-20261022-r3'
digest = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()


def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main():
    OUTPUT.mkdir(exist_ok=False)
    manifest = json.loads((PREVIOUS / 'release-manifest.json').read_text(encoding='utf-8'))
    shutil.copytree(PREVIOUS / 'candidate', OUTPUT / 'candidate')
    for name, expected in manifest['runtime_files'].items():
        assert digest(OUTPUT / 'candidate' / name) == expected
    manifest['release_id'] = 'web-multiplayer-reconnection-20261022-r3'
    manifest['retry_of'] = 'web-multiplayer-reconnection-20261022-r2'
    for folder in [OUTPUT, EVIDENCE, OUTPUT / 'candidate']:
        save(folder / 'release-manifest.json', manifest)
    with zipfile.ZipFile(OUTPUT / 'frontend-overlay.zip', 'x', compression=zipfile.ZIP_DEFLATED) as bundle:
        bundle.write(OUTPUT / 'release-manifest.json', 'release-manifest.json')
        for name in manifest['files']:
            bundle.write(OUTPUT / 'candidate' / name, name)
    receipt = json.loads((PREVIOUS / 'bundle-receipt.json').read_text(encoding='utf-8'))
    receipt.update(release_id=manifest['release_id'], archive_sha256=digest(OUTPUT / 'frontend-overlay.zip'),
        archive_bytes=(OUTPUT / 'frontend-overlay.zip').stat().st_size)
    for folder in [OUTPUT, EVIDENCE]: save(folder / 'bundle-receipt.json', receipt)
    for name in ['server-GameEngine.js', 'server-patch-manifest.json']:
        shutil.copyfile(PREVIOUS / name, OUTPUT / name)
    for name in ['server-engine.patch', 'server-patch-manifest.json', 'server-regression.json',
        'cross-target-checks.json', 'production-overlay.patch', 'verify-installed-validator.mjs', 'verify-server-rules.mjs']:
        shutil.copyfile(PREVIOUS_EVIDENCE / name, EVIDENCE / name)
    for name in ['check-release.py', 'prepare-transport.py', 'remote-release.py']:
        source = (PREVIOUS_EVIDENCE / name).read_text(encoding='utf-8').replace('20261022-r2', '20261022-r3')
        if name == 'remote-release.py':
            anchor = "        save('server-predecessor-sources.json', service_sources)\n"
            assert source.count(anchor) == 1
            source = source.replace(anchor, anchor + "        modules = service / 'wechat/minigame/node_modules'\n"
                "        assert modules.is_dir() and modules.resolve(strict=True) == modules\n"
                "        (server_candidate / 'wechat/minigame/node_modules').symlink_to(modules, target_is_directory=True)\n"
                "        state['candidate_dependencies'] = 'Existing installed node_modules referenced read-only'\n")
        (EVIDENCE / name).write_text(source, encoding='utf-8')
    print(json.dumps({'status': 'PREPARED_R3', 'runtime_changes_since_r2': 0}))


if __name__ == '__main__': main()
