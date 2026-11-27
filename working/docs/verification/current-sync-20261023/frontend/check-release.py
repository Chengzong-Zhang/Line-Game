"""Verify a frozen complete frontend, without server access or source edits."""
from concurrent.futures import ThreadPoolExecutor
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import zipfile

ROOT = Path(__file__).resolve().parents[4]
EVIDENCE = Path(__file__).resolve().parent
BUNDLE = ROOT / 'local_artifacts/current-sync-20261023/frontend'
CANDIDATE = BUNDLE / 'candidate'
SOURCE = ROOT / 'web/web前端'
sha = lambda raw: hashlib.sha256(raw).hexdigest()
digest = lambda path: sha(path.read_bytes())
sys.dont_write_bytecode = True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--label', default='candidate-checks')
    parser.add_argument('--preflight', action='store_true', help='Test the unfrozen merge; no archive or cache-uniformity claim')
    parser.add_argument('--only', action='append', help='Run only these previously failing or affected suites')
    args = parser.parse_args()
    report_path = EVIDENCE / (args.label + '.json')
    assert not report_path.exists(), 'Evidence is append-only; use a new label'
    log_dir = BUNDLE / args.label
    log_dir.mkdir(exist_ok=False)
    source_state = json.loads((BUNDLE / 'prepare-state.json').read_text(encoding='utf-8'))
    if args.preflight:
        predecessor = json.loads((BUNDLE / 'predecessor-manifest.json').read_text(encoding='utf-8'))
        names = sorted(set(predecessor['runtime_files']) | {row['path'] for row in source_state['sources']})
        manifest = {'release_id': source_state['release_id'], 'asset_version': source_state['asset_version'],
            'runtime_files': {name: digest(CANDIDATE / name) for name in names}}
        shutil.copytree(SOURCE / 'tests', CANDIDATE / 'tests', dirs_exist_ok=True,
            ignore=shutil.ignore_patterns('.test-tmp', '*.log'))
    else:
        manifest = json.loads((BUNDLE / 'release-manifest.json').read_text(encoding='utf-8'))
    spec = importlib.util.spec_from_file_location('prepare_release', EVIDENCE / 'prepare-release.py')
    preparation = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(preparation)
    graph, syntax, semantics = [], [], []
    forbidden = re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|sk-proj-[A-Za-z0-9_-]{30,}')
    references = re.compile(r"(['\"])((?:\./|\.\./)[^'\"\r\n]+?\.js)(?:\?v=([^'\"\r\n]*))?\1")
    for name, expected in manifest['runtime_files'].items():
        file = CANDIDATE / name
        raw = file.read_bytes()
        assert sha(raw) == expected, 'Runtime hash drift: ' + name
        assert len(raw) < 32 * 1024 * 1024 and not forbidden.search(raw), name
        if file.suffix == '.js':
            result = subprocess.run(['node', '--check', str(file)], capture_output=True, timeout=15)
            assert result.returncode == 0, (name, result.stderr.decode(errors='replace'))
            syntax.append(name)
            for _, target, version in references.findall(raw.decode('utf-8')):
                resolved = (file.parent / target).resolve()
                assert resolved.is_relative_to(CANDIDATE.resolve()) and resolved.is_file(), (name, target)
                if not args.preflight:
                    assert version == manifest['asset_version'], (name, target, version)
                graph.append([name, target, version])
    # Current performance/AI/guide code must not be silently replaced by an old
    # production variant while preserving the five audited network/UI overlays.
    for row in source_state['sources']:
        name = row['path']
        if args.preflight and digest(SOURCE / name) != row['source_sha256']:
            continue
        assert digest(SOURCE / name) == row['source_sha256'], 'Workspace changed since freeze: ' + name
        if name not in preparation.PRESERVE_PRODUCTION_FILES:
            a, b = (SOURCE / name).read_bytes(), (CANDIDATE / name).read_bytes()
            if Path(name).suffix in preparation.TEXT_EXTENSIONS:
                a, b = preparation.normalize(a), preparation.normalize(b)
            assert a == b, 'Current product feature regressed during merge: ' + name
            semantics.append(name)
    if not args.preflight:
        with zipfile.ZipFile(BUNDLE / 'frontend-overlay.zip') as archive:
            assert archive.testzip() is None
            assert set(archive.namelist()) == set(manifest['files']) | {'release-manifest.json'}
            assert archive.read('release-manifest.json') == (BUNDLE / 'release-manifest.json').read_bytes()
            for name, expected in manifest['files'].items():
                assert sha(archive.read(name)) == expected
            assert not any(name.startswith('tests/') for name in archive.namelist())
    # Historical reference inputs are copied only to excluded test staging.
    for folder in ['web-render-r2', 'web-render-cache']:
        target = CANDIDATE / 'tests/.test-tmp' / folder
        if not target.exists():
            shutil.copytree(SOURCE / 'tests/.test-tmp' / folder, target)
    controller_test = CANDIDATE / 'tests/verify-controller-refresh-r2.mjs'
    old = '"../../../local_artifacts/parallel-performance-20261022-r2/baseline/web/GameController.js"'
    target = (ROOT / 'local_artifacts/parallel-performance-20261022-r2/baseline/web/GameController.js').as_uri()
    text = controller_test.read_text(encoding='utf-8')
    if old in text:
        controller_test.write_text(text.replace(old, json.dumps(target)), encoding='utf-8')
    # The repository-relative server validator/config inputs are validation-only.
    # Bind the validator to this candidate, rather than accidentally importing
    # the original workspace engine during release tests.
    support = BUNDLE / 'tools'
    (support / 'configs').mkdir(parents=True, exist_ok=True)
    validator = (ROOT / 'web/tools/validate_contribution.mjs').read_text(encoding='utf-8')
    validator = validator.replace('../web前端/', '../candidate/')
    (support / 'validate_contribution.mjs').write_text(validator, encoding='utf-8')
    shutil.copyfile(ROOT / 'web/tools/configs/hex-search-v5-candidate.json', support / 'configs/hex-search-v5-candidate.json')
    app = (CANDIDATE / 'OnlineApp.js').read_text(encoding='utf-8')
    worker_version = re.search(r'AIWorker\.js\?v=([A-Za-z0-9._-]+)', app).group(1)
    ui_test = CANDIDATE / 'tests/verify-multiplayer-ui-session.mjs'
    text = ui_test.read_text(encoding='utf-8').replace('20261022-multiplayer1', worker_version)
    ui_test.write_text(text, encoding='utf-8')
    guide_test = CANDIDATE / 'tests/verify-guide-content.mjs'
    text = guide_test.read_text(encoding='utf-8')
    old_source_url = 'new URL(`../../../${block.source.file}`, import.meta.url)'
    new_source_url = ('new URL(block.source.file.startsWith("web/web前端/") '
        '? "../" + block.source.file.slice("web/web前端/".length) : block.source.file, '
        'block.source.file.startsWith("web/web前端/") ? import.meta.url : '
        + json.dumps(ROOT.as_uri() + '/') + ')')
    text = text.replace(old_source_url, new_source_url)
    guide_test.write_text(text, encoding='utf-8')
    excerpt_inputs = {name: digest(ROOT / name) for name in [
        'research/iclr2027/lifeline_rl/model_free/dqn.py',
        'research/iclr2027/lifeline_rl/model_free/ppo.py',
        'research/iclr2027/scripts/train_imitation_adversarial.py']}
    if not args.preflight:
        # ESM query strings are part of module identity. A release test importing
        # a constructor must load the same versioned module as the runtime.
        for test in (CANDIDATE / 'tests').glob('*.mjs'):
            text = preparation.IMPORTS.sub(lambda m: f'{m[1]}{m[2]}?v={manifest["asset_version"]}{m[1]}',
                test.read_text(encoding='utf-8'))
            test.write_text(text, encoding='utf-8')
        validator = preparation.IMPORTS.sub(lambda m: f'{m[1]}{m[2]}?v={manifest["asset_version"]}{m[1]}', validator)
        (support / 'validate_contribution.mjs').write_text(validator, encoding='utf-8')
    scripts = [
        'verify-multiplayer-reconnection.mjs', 'verify-hexagon-engine.mjs', 'verify-territory-v2.mjs',
        'verify-starting-points.mjs', 'verify-replay-codec.mjs', 'verify-ai-control-flow.mjs',
        'verify-ai-search-15.mjs', 'verify-local-game-session.mjs', 'verify-online-recovery.mjs',
        'verify-local-undo.mjs', 'verify-hint-worker.mjs', 'verify-territory-worker.mjs',
        'verify-territory-pool.mjs', 'verify-controller-refresh-r2.mjs', 'verify-web-render-r2.mjs',
        'verify-guide-content.mjs', 'verify-local-ai-session.mjs', 'verify-hex-ai-session.mjs',
        'verify-hex-player-setup.mjs', 'verify-multiplayer-ui-session.mjs', 'verify-multiplayer-search.mjs',
        'verify-multiplayer-worker-ready.mjs', 'verify-hex-v5-runtime-loader.mjs',
    ]
    if args.only:
        assert set(args.only).issubset(scripts), 'Unknown targeted suite'
        scripts = [name for name in scripts if name in args.only]
    def run(name):
        command = ['node', '--unhandled-rejections=strict', str(CANDIDATE / 'tests' / name)]
        started = time.time()
        try:
            result = subprocess.run(command, cwd=ROOT, capture_output=True, timeout=180)
            output, code = result.stdout + result.stderr, result.returncode
        except subprocess.TimeoutExpired as error:
            output, code = (error.stdout or b'') + (error.stderr or b'') + b'\nTIMEOUT 180s', -1
        (log_dir / (name + '.log')).write_bytes(output)
        row = {'name': name, 'command': command, 'test_sha256': digest(CANDIDATE / 'tests' / name),
            'exit_code': code, 'seconds': round(time.time() - started, 3), 'output_sha256': sha(output),
            'output_tail': output.decode('utf-8', errors='replace')[-1800:]}
        print(json.dumps({'name': name, 'exit_code': code, 'seconds': row['seconds']}), flush=True)
        return row
    with ThreadPoolExecutor(max_workers=2) as pool:
        checks = list(pool.map(run, scripts))
    drift = [name for name, expected in manifest['runtime_files'].items() if digest(CANDIDATE / name) != expected]
    source_drift = [row['path'] for row in source_state['sources'] if digest(SOURCE / row['path']) != row['source_sha256']]
    assert all(digest(ROOT / name) == value for name, value in excerpt_inputs.items()), 'Guide reference source changed during check'
    report = {'status': 'PASS' if not drift and (args.preflight or not source_drift) and all(row['exit_code'] == 0 for row in checks) else 'FAIL',
        'scope': 'unfrozen merge preflight' if args.preflight else 'frozen complete runtime and archive',
        'release_id': manifest['release_id'], 'manifest_sha256': None if args.preflight else digest(BUNDLE / 'release-manifest.json'),
        'runtime_files': manifest['runtime_files'],
        'archive_sha256': None if args.preflight else digest(BUNDLE / 'frontend-overlay.zip'), 'checks': checks,
        'syntax_checks': syntax, 'versioned_module_references': len(graph),
        'current_product_semantics_preserved': semantics, 'secret_and_size_scan': 'PASS',
        'test_staging_adaptations': ['historical controller baseline bound by absolute file URI',
            'excluded server validator and hex candidate config copied into validation support',
            'validator uses candidate ReplayCodec and engine', 'UI worker URL version bound to candidate',
            'guide excerpts use staged Web source and hash-recorded read-only research source',
            'frozen-test ESM imports use the release version to preserve constructor identity'],
        'guide_research_excerpt_inputs': excerpt_inputs,
        'archive_inventory_hashes': 'NOT_RUN' if args.preflight else 'PASS', 'runtime_drift': drift, 'source_drift': source_drift,
        'browser': 'NOT_RUN', 'physical_mobile': 'NOT_RUN', 'node': subprocess.check_output(['node', '--version']).decode().strip()}
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'status': report['status'], 'checks': len(checks), 'syntax': len(syntax)}))
    assert report['status'] == 'PASS'


if __name__ == '__main__':
    main()
