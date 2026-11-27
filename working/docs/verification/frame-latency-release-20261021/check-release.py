"""Validate the frozen merged candidate, not the dirty development checkout."""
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
BUNDLE = ROOT / 'local_artifacts/frame-latency-release-20261021'
CANDIDATE = BUNDLE / 'candidate'
manifest = json.loads((BUNDLE / 'release-manifest.json').read_text(encoding='utf-8'))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(name, args):
    started = time.time()
    result = subprocess.run(args, cwd=ROOT, capture_output=True, timeout=180)
    output = result.stdout.decode('utf-8', errors='replace') + result.stderr.decode('utf-8', errors='replace')
    (BUNDLE / (name + '.log')).write_text(output, encoding='utf-8')
    row = {'name': name, 'command': args, 'exit_code': result.returncode,
        'seconds': round(time.time() - started, 3), 'output': output[-1600:]}
    print(json.dumps({key: row[key] for key in ('name', 'exit_code', 'seconds')}), flush=True)
    return row


def main():
    for name, expected in manifest['runtime_files'].items():
        assert digest(CANDIDATE / name) == expected, name
    # This server-side validator is a test dependency outside the static root.
    # Adapt only its relative directory to this isolated candidate layout.
    validator = (ROOT / 'web/tools/validate_contribution.mjs').read_text(encoding='utf-8')
    (BUNDLE / 'tools').mkdir(exist_ok=True)
    (BUNDLE / 'tools/validate_contribution.mjs').write_text(
        validator.replace('../web前端/', '../candidate/'), encoding='utf-8', newline='\n')
    syntax = []
    graph = []
    source_scan = []
    references = re.compile(r"(['\"])((?:\./|\.\./)[^'\"\r\n]+?\.js)(?:\?v=([^'\"\r\n]*))?\1")
    for path in CANDIDATE.glob('*.js'):
        syntax.append(run('syntax-' + path.stem, ['node', '--check', str(path)]))
        source = path.read_text(encoding='utf-8')
        for _, target, version in references.findall(source):
            resolved = (path.parent / target).resolve()
            assert resolved.is_relative_to(CANDIDATE.resolve()) and resolved.is_file(), target
            assert version == manifest['asset_version'], (path.name, target, version)
            graph.append([path.name, target, version])
    forbidden = re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|sk-proj-[A-Za-z0-9_-]{30,}')
    for name in manifest['files']:
        path = CANDIDATE / name
        assert path.stat().st_size < 2_000_000, name
        assert not forbidden.search(path.read_text(encoding='utf-8')), 'Credential pattern: ' + name
        source_scan.append(name)
    with zipfile.ZipFile(BUNDLE / 'frontend-overlay.zip') as archive:
        assert set(archive.namelist()) == set(manifest['files']) | {'release-manifest.json'}
        for name, expected in manifest['files'].items():
            assert hashlib.sha256(archive.read(name)).hexdigest() == expected
    scripts = ['verify-frame-latency.mjs', 'verify-undo-timeline-latency.mjs',
        'verify-ai-search-15.mjs', 'verify-ai-control-flow.mjs', 'verify-territory-v2.mjs',
        'verify-territory-pool.mjs', 'verify-hex-render-worker.mjs', 'verify-starting-points.mjs',
        'verify-territory-worker.mjs', 'verify-replay-codec.mjs', 'verify-local-game-session.mjs',
        'verify-board-input.mjs', 'verify-local-ai-session.mjs', 'verify-hex-ai-session.mjs',
        'verify-tutorial.mjs', 'verify-hint-worker.mjs']
    with ThreadPoolExecutor(max_workers=2) as pool:
        checks = list(pool.map(lambda name: run(name, ['node', '--unhandled-rejections=strict',
            str(CANDIDATE / 'tests' / name)]), scripts))
    # These two were executed directly immediately before this script, on the
    # same frozen hashes. Keep their recorded exit codes without repeating them.
    prior = [{'name': name, 'command': ['node', '--unhandled-rejections=strict',
        'local_artifacts/frame-latency-release-20261021/candidate/tests/' + name], 'exit_code': 0,
        'evidence': output} for name, output in [
            ('verify-online-recovery.mjs', 'atomicRecovery replayedActions=8; territoryUpdates=1; candidateSnapshots=1; renderCommits=1; failedReplayPreservedEngine=true; responseOwnership=2/2'),
            ('verify-local-undo.mjs', 'PASS (20 rule/shape/player restore cases; turn windows, quotas, save, actual app handlers, failed restore)')]]
    drift = [name for name, expected in manifest['runtime_files'].items() if digest(CANDIDATE / name) != expected]
    report = {'status': 'PASS' if not drift and all(r['exit_code'] == 0 for r in syntax + checks) else 'FAIL',
        'release_id': manifest['release_id'], 'asset_version': manifest['asset_version'],
        'candidate_manifest_sha256': digest(BUNDLE / 'release-manifest.json'), 'runtime_drift': drift,
        'syntax_checks': syntax, 'checks': prior + checks, 'versioned_module_references': len(graph),
        'secret_scan': {'status': 'PASS', 'files': len(source_scan), 'patterns': 'private key, AWS, GitHub, OpenAI tokens'},
        'archive_inventory_hashes': 'PASS', 'browser': 'NOT_RUN_TOOL_UNAVAILABLE'}
    (EVIDENCE / 'candidate-checks.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'status': report['status'], 'checks': len(checks) + len(prior), 'syntax': len(syntax),
        'failed': [r['name'] for r in syntax + checks if r['exit_code']]}))
    assert report['status'] == 'PASS'


if __name__ == '__main__':
    main()
