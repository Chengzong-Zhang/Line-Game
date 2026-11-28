"""Reissue the tested Web overlay and add the independently installed service engine."""
import difflib
import hashlib
import json
from pathlib import Path
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = Path(__file__).resolve().parent
FIRST = ROOT / 'local_artifacts/multiplayer-reconnection-release-20261022'
OUTPUT = ROOT / 'local_artifacts/multiplayer-reconnection-release-20261022-r2'
RELEASE_ID = 'web-multiplayer-reconnection-20261022-r2'
digest = lambda raw: hashlib.sha256(raw).hexdigest()


def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main():
    OUTPUT.mkdir(exist_ok=True)
    assert not (OUTPUT / 'deployment.json').exists(), 'Do not replace attempted releases'
    shutil.copytree(FIRST / 'candidate', OUTPUT / 'candidate', dirs_exist_ok=True)
    manifest = json.loads((FIRST / 'release-manifest.json').read_text(encoding='utf-8'))
    assert json.loads((EVIDENCE.parent / 'multiplayer-reconnection-release-20261022/candidate-checks.json').read_text(encoding='utf-8'))['status'] == 'PASS'
    for name, expected in manifest['runtime_files'].items():
        assert digest((OUTPUT / 'candidate' / name).read_bytes()) == expected, name
    manifest['release_id'] = RELEASE_ID
    manifest['retry_of'] = 'web-multiplayer-reconnection-20261022'
    manifest['server_rule_copy_also_patched'] = True
    for folder in [OUTPUT, EVIDENCE, OUTPUT / 'candidate']:
        save(folder / 'release-manifest.json', manifest)
    archive = OUTPUT / 'frontend-overlay.zip'
    with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED) as bundle:
        bundle.write(OUTPUT / 'release-manifest.json', 'release-manifest.json')
        for name in manifest['files']:
            bundle.write(OUTPUT / 'candidate' / name, name)
    receipt = json.loads((FIRST / 'bundle-receipt.json').read_text(encoding='utf-8'))
    receipt.update(release_id=RELEASE_ID, archive_sha256=digest(archive.read_bytes()), archive_bytes=archive.stat().st_size)
    for folder in [OUTPUT, EVIDENCE]:
        save(folder / 'bundle-receipt.json', receipt)
    baseline = (ROOT / 'local_artifacts/reconnection-ssh-session/server-GameEngine.before.mjs').read_bytes()
    web_source = (OUTPUT / 'candidate/GameEngine.js').read_bytes()
    begin = web_source.index(b'    if (isAttackingMove) {', web_source.index(b'this._connectAllCrawl(this.currentPlayer, crawlNodes)'))
    fix = web_source[begin:web_source.index(b'    return true;', begin)]
    anchor = b'    this._connectAllCrawl(this.currentPlayer);\n'
    assert baseline.count(anchor) == 1
    fixed = baseline.replace(anchor, anchor + fix)
    assert digest(baseline) == '8db6b7a516dfb63efe4ca3abe7adaf35d563b48cfbc49130e71f03bcf0591b12'
    # Exactly the same reconnection block, applied to the older 2/3-player engine.
    assert len(fixed) - len(baseline) > 0
    (OUTPUT / 'server-GameEngine.js').write_bytes(fixed)
    patch = ''.join(difflib.unified_diff(baseline.decode().splitlines(True), fixed.decode().splitlines(True),
        fromfile='installed-service/GameEngine.js', tofile='candidate-service/GameEngine.js'))
    assert patch.count('\n+') == 11 and '\n-' not in patch[patch.index('@@'):]
    (EVIDENCE / 'server-engine.patch').write_text(patch, encoding='utf-8')
    spec = {'service_root': '/home/ubuntu/line-game/.deploy-artifacts/wechat-service-20261021/release',
        'engine_relative': 'web/web前端/GameEngine.js', 'before_sha256': digest(baseline),
        'after_sha256': digest(fixed), 'validator_relative': 'wechat/minigame/tools/validate-action.mjs',
        'validator_sha256': '151879914022054b4a7e57770e66134082f726a75181002300725689c327f851',
        'settings_validator_sha256': 'c29738d482c6686f7b1764c82889bf5ce1e34ca3bf82ea793488e30d54357fca',
        'scope': 'Ten-line reconnection fix only; preserve the installed service settings and protocol'}
    for folder in [OUTPUT, EVIDENCE]: save(folder / 'server-patch-manifest.json', spec)
    shutil.copyfile(ROOT / 'local_artifacts/reconnection-ssh-session/server-regression.json', EVIDENCE / 'server-regression.json')
    for name in ['cross-target-checks.json', 'production-overlay.patch']:
        shutil.copyfile(EVIDENCE.parent / 'multiplayer-reconnection-release-20261022' / name, EVIDENCE / name)
    for name in ['check-release.py', 'prepare-transport.py', 'remote-release.py', 'verify-server-rules.mjs']:
        source = (EVIDENCE.parent / 'multiplayer-reconnection-release-20261022' / name).read_text(encoding='utf-8')
        (EVIDENCE / name).write_text(source.replace('reconnection-release-20261022', 'reconnection-release-20261022-r2')
            .replace("'web-multiplayer-reconnection-20261022'", "'web-multiplayer-reconnection-20261022-r2'"), encoding='utf-8')
    print(json.dumps({'status': 'PREPARED_R2', 'web_runtime_unchanged_from_tested_candidate': True, 'server_patch': spec}))


if __name__ == '__main__': main()
