"""Validate the frozen Web overlay, its imports, archive, and rule regressions."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import subprocess
import time
import zipfile

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = Path(__file__).resolve().parent
BUNDLE = ROOT / 'local_artifacts/multiplayer-reconnection-release-20261022-r3'
CANDIDATE = BUNDLE / 'candidate'
manifest = json.loads((BUNDLE / 'release-manifest.json').read_text(encoding='utf-8'))
digest = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()


def run(name):
    command = ['node', '--unhandled-rejections=strict', str(CANDIDATE / 'tests' / name)]
    started = time.time()
    result = subprocess.run(command, cwd=ROOT, capture_output=True, timeout=60)
    output = (result.stdout + result.stderr).decode('utf-8', errors='replace')
    (BUNDLE / (name + '.log')).write_text(output, encoding='utf-8')
    row = {'name': name, 'command': command, 'exit_code': result.returncode,
        'seconds': round(time.time() - started, 3), 'output': output[-1800:]}
    print(json.dumps({k: row[k] for k in ['name', 'exit_code', 'seconds']}), flush=True)
    return row


def main():
    for name, expected in manifest['runtime_files'].items():
        assert digest(CANDIDATE / name) == expected, name
    references = re.compile(r"(['\"])((?:\./|\.\./)[^'\"\r\n]+?\.js)(?:\?v=([^'\"\r\n]*))?\1")
    forbidden = re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|sk-proj-[A-Za-z0-9_-]{30,}')
    graph, syntax = [], []
    for name in manifest['files']:
        file = CANDIDATE / name
        source = file.read_text(encoding='utf-8')
        assert file.stat().st_size < 2_000_000 and not forbidden.search(source), name
        if file.suffix == '.js':
            result = subprocess.run(['node', '--check', str(file)], capture_output=True, timeout=15)
            assert result.returncode == 0, name
            syntax.append(name)
            for _, target, version in references.findall(source):
                resolved = (file.parent / target).resolve()
                assert resolved.is_relative_to(CANDIDATE.resolve()) and resolved.is_file(), target
                assert version == manifest['asset_version'], (name, target, version)
                graph.append([name, target, version])
    with zipfile.ZipFile(BUNDLE / 'frontend-overlay.zip') as archive:
        assert set(archive.namelist()) == set(manifest['files']) | {'release-manifest.json'}
        for name, expected in manifest['files'].items():
            assert hashlib.sha256(archive.read(name)).hexdigest() == expected
    scripts = ['verify-multiplayer-reconnection.mjs', 'verify-hexagon-engine.mjs',
        'verify-territory-v2.mjs', 'verify-starting-points.mjs', 'verify-replay-codec.mjs',
        'verify-ai-control-flow.mjs', 'verify-local-game-session.mjs', 'verify-online-recovery.mjs']
    with ThreadPoolExecutor(max_workers=2) as pool:
        checks = list(pool.map(run, scripts))
    drift = [name for name, expected in manifest['runtime_files'].items() if digest(CANDIDATE / name) != expected]
    report = {'status': 'PASS' if not drift and all(r['exit_code'] == 0 for r in checks) else 'FAIL',
        'release_id': manifest['release_id'], 'candidate_manifest_sha256': digest(BUNDLE / 'release-manifest.json'),
        'checks': checks, 'syntax_checks': syntax, 'versioned_module_references': len(graph),
        'secret_and_size_scan': 'PASS', 'archive_inventory_hashes': 'PASS', 'runtime_drift': drift,
        'browser': 'NOT_RUN', 'physical_mobile': 'NOT_RUN'}
    (EVIDENCE / 'candidate-checks.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'status': report['status'], 'checks': len(checks), 'syntax': len(syntax)}))
    assert report['status'] == 'PASS'


if __name__ == '__main__':
    main()
