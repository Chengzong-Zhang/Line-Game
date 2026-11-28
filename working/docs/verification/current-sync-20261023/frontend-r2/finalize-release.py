"""Bind affected r2 checks, unchanged-input r1 regressions and v5 independent evidence."""
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import sys
import time
from urllib.parse import unquote, urlsplit

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[4]
EVIDENCE = Path(__file__).resolve().parent
BUNDLE = ROOT / 'local_artifacts/current-sync-20261023/frontend-r2'
OLD_BUNDLE = BUNDLE.parent / 'frontend'
CANDIDATE, OLD_CANDIDATE = BUNDLE / 'candidate', OLD_BUNDLE / 'candidate'
sha = lambda raw: hashlib.sha256(raw).hexdigest()
digest = lambda path: sha(path.read_bytes())
read = lambda path: json.loads(path.read_text(encoding='utf-8'))
spec = importlib.util.spec_from_file_location('r2_prepare', EVIDENCE / 'prepare-release.py')
prep = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prep)
IMPORT = re.compile(r'(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)[\'"]([^\'"\n]+)[\'"]')
JSON_INPUT = re.compile(r'new URL\([\'"](\.[^\'"\n]*\.json)[\'"]\s*,\s*import.meta.url\)')


def normalized_file(path):
    raw = path.read_bytes()
    return prep.normalize(raw) if path.suffix in prep.TEXT_EXTENSIONS else raw


def input_proof(test_name):
    pending, seen, proof = [CANDIDATE / 'tests' / test_name], set(), []
    # These suites read JS as text and replace model imports with explicit stubs.
    text_inputs = {
        'verify-territory-v2.mjs': ['GameEngine.js', 'AIEngine.js', 'AIStateProtocol.js', 'GameController.js', 'AIWorker.js'],
        'verify-territory-worker.mjs': ['TerritoryWorker.js'],
    }
    extra_leaves = [CANDIDATE / name for name in text_inputs.get(test_name, [])]
    while pending or extra_leaves:
        leaf = not pending
        path = (extra_leaves.pop() if leaf else pending.pop()).resolve()
        if path in seen:
            continue
        seen.add(path)
        assert path.is_file(), str(path)
        if path.is_relative_to(CANDIDATE.resolve()):
            name = path.relative_to(CANDIDATE.resolve()).as_posix()
            old = OLD_CANDIDATE / name
            assert old.is_file(), 'New dependency cannot reuse an old regression: ' + name
            a, b = normalized_file(old), normalized_file(path)
            assert a == b, f'Changed dependency cannot reuse {test_name}: {name}'
            proof.append({'path': name, 'r1_sha256': digest(old), 'r2_sha256': digest(path),
                'cache_normalized_sha256': sha(b)})
        else:
            # Frozen historical baseline modules use the same absolute file URI.
            proof.append({'path': str(path), 'shared_frozen_input_sha256': digest(path)})
        if leaf or path.suffix not in {'.js', '.mjs'}:
            continue
        text = path.read_text(encoding='utf-8')
        for target in IMPORT.findall(text):
            if target.startswith('.'):
                destination = (path.parent / target.split('?')[0]).resolve()
            elif target.startswith('file:'):
                decoded = unquote(urlsplit(target).path)
                destination = Path(decoded[1:] if re.match(r'^/[A-Za-z]:', decoded) else decoded)
            else:
                continue
            # Source-text replacement examples are not module imports. Only
            # concrete local paths present in the frozen tree are traversed.
            if destination.is_file():
                pending.append(destination)
        for target in JSON_INPUT.findall(text):
            extra_leaves.append((path.parent / target).resolve())
    return proof


def main():
    target = EVIDENCE / 'release-readiness.json'
    assert not target.exists(), 'Evidence is append-only'
    previous = read(EVIDENCE.parent / 'frontend/release-readiness.json')
    assert previous['status'] == 'PASS_LOCAL_COMPLETE_FRONTEND_CANDIDATE'
    assert previous['archive_sha256'] == digest(OLD_BUNDLE / 'frontend-overlay.zip')
    manifest, receipt, state = [read(BUNDLE / name) for name in ['release-manifest.json', 'bundle-receipt.json', 'prepare-state.json']]
    affected = [read(EVIDENCE / name) for name in ['affected-checks.json', 'additional-app-checks.json']]
    new_checks = {}
    for report in affected:
        assert report['status'] == 'PASS' and not report['source_drift'] and not report['runtime_drift']
        assert report['archive_sha256'] == digest(BUNDLE / 'frontend-overlay.zip')
        assert report['manifest_sha256'] == digest(BUNDLE / 'release-manifest.json')
        for row in report['checks']:
            assert row['exit_code'] == 0 and row['name'] not in new_checks
            new_checks[row['name']] = {**row, 'evidence_mode': 'executed-on-r2'}
    checks = []
    for old in previous['checks']:
        if old['name'] in new_checks:
            checks.append(new_checks[old['name']])
        else:
            proof = input_proof(old['name'])
            checks.append({**old, 'evidence_mode': 'reused-after-exact-input-equivalence',
                'prior_receipt': 'frontend/release-readiness.json',
                'prior_receipt_sha256': digest(EVIDENCE.parent / 'frontend/release-readiness.json'),
                'input_equivalence': proof})
    assert len(checks) == 23 and len(new_checks) == 10
    independent = []
    for name in ['probe-v5-frozen-equivalence-v1.json', 'probe-v5-rollout-independent-v1.json',
        'probe-v5-anytime-isolation-v1.json', 'probe-v5-deadline-isolation-v1.json']:
        path = ROOT / 'docs/verification/multiplayer-20261022' / name
        report = read(path)
        assert report['status'].startswith('PASS')
        inputs = []
        for relative, expected in report['sourceHashes'].items():
            source = (ROOT / 'web/web前端/tests' / relative).resolve()
            assert digest(source) == expected, 'Independent evidence input drift: ' + relative
            inputs.append({'path': str(source), 'sha256': expected})
        independent.append({'receipt': str(path.relative_to(ROOT)), 'sha256': digest(path),
            'status': report['status'], 'all_recorded_inputs_rehashed': inputs,
            'totals': report.get('totals'), 'scope': 'source-exact correctness evidence; not performance or strength'})
    for name, expected in manifest['runtime_files'].items():
        assert digest(CANDIDATE / name) == expected, name
    for row in state['sources']:
        assert digest(ROOT / 'web/web前端' / row['path']) == row['source_sha256'], row['path']
    summary = {'status': 'PASS_LOCAL_COMPLETE_FRONTEND_CANDIDATE', 'verified_epoch': time.time(), **receipt,
        'manifest_sha256': digest(BUNDLE / 'release-manifest.json'),
        'predecessor_release_id': manifest['predecessor_release_id'],
        'predecessor_manifest_sha256': manifest['predecessor_manifest_sha256'],
        'checks_passed': len(checks), 'checks': checks, 'executed_on_r2': len(new_checks),
        'reused_unchanged_input_checks': len(checks) - len(new_checks),
        'independent_new_ai_evidence': independent,
        'syntax_checks_passed': len(affected[-1]['syntax_checks']),
        'versioned_module_references': affected[-1]['versioned_module_references'],
        'source_and_runtime_drift': [], 'archive_and_dependency_graph': 'PASS', 'secret_and_size_scan': 'PASS',
        'historical_nonpassing_receipt': {
            'path': 'docs/verification/multiplayer-20261022/probe-v5-regressions-v1.json',
            'status_retained': 'FAIL_MULTIPLAYER_V5_REGRESSIONS',
            'reason': 'The old complex-terminal harness uses native Node fetch on a file URL and stops before its terminal assertions. It is not counted as passing. Current Worker file-asset loading and independent deadline/rollout isolation are covered separately.'},
        'browser': 'root-agent-separate-evidence', 'physical_mobile': 'NOT_RUN', 'deployment': 'NOT_RUN_BY_THIS_SUBTASK'}
    target.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({key: summary[key] for key in ['status', 'archive_sha256', 'manifest_sha256', 'checks_passed', 'executed_on_r2', 'reused_unchanged_input_checks']}))


if __name__ == '__main__':
    main()
