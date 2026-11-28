"""Combine complete regression and one test-support retry for the same frozen ZIP."""
import hashlib
import json
from pathlib import Path
import time

ROOT = Path(__file__).resolve().parents[4]
EVIDENCE = Path(__file__).resolve().parent
BUNDLE = ROOT / 'local_artifacts/current-sync-20261023/frontend'
sha = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
read = lambda path: json.loads(path.read_text(encoding='utf-8'))


def main():
    target = EVIDENCE / 'release-readiness.json'
    assert not target.exists(), 'Final evidence is append-only'
    base = read(EVIDENCE / 'candidate-checks.json')
    retry = read(EVIDENCE / 'candidate-checks-guide-support.json')
    manifest, receipt = read(BUNDLE / 'release-manifest.json'), read(BUNDLE / 'bundle-receipt.json')
    state = read(BUNDLE / 'prepare-state.json')
    assert len(base['checks']) == 23
    assert [row['name'] for row in base['checks'] if row['exit_code']] == ['verify-guide-content.mjs']
    assert retry['status'] == 'PASS' and len(retry['checks']) == 1
    assert retry['checks'][0]['name'] == 'verify-guide-content.mjs'
    for report in [base, retry]:
        assert report['manifest_sha256'] == sha(BUNDLE / 'release-manifest.json')
        assert report['archive_sha256'] == sha(BUNDLE / 'frontend-overlay.zip')
        assert not report['runtime_drift'] and not report['source_drift']
    for name, expected in manifest['runtime_files'].items():
        assert sha(BUNDLE / 'candidate' / name) == expected, name
    for row in state['sources']:
        assert sha(ROOT / 'web/web前端' / row['path']) == row['source_sha256'], row['path']
    checks = [retry['checks'][0] if row['name'] == 'verify-guide-content.mjs' else row for row in base['checks']]
    assert all(row['exit_code'] == 0 for row in checks)
    summary = {'status': 'PASS_LOCAL_COMPLETE_FRONTEND_CANDIDATE', 'verified_epoch': time.time(),
        **receipt, 'manifest_sha256': sha(BUNDLE / 'release-manifest.json'),
        'predecessor_release_id': manifest['predecessor_release_id'],
        'predecessor_manifest_sha256': manifest['predecessor_manifest_sha256'],
        'checks_passed': len(checks), 'checks': checks, 'syntax_checks_passed': len(retry['syntax_checks']),
        'versioned_module_references': retry['versioned_module_references'],
        'source_and_runtime_drift': [], 'input_reports': ['candidate-checks.json', 'candidate-checks-guide-support.json'],
        'retry_reason': 'New guide verifier assumed repository-relative source paths. Test-only staging now uses the frozen Web source and hash-recorded research references. No runtime or ZIP changes.',
        'archive_and_dependency_graph': 'PASS', 'secret_and_size_scan': 'PASS',
        'browser': 'root-agent-separate-evidence', 'physical_mobile': 'NOT_RUN', 'deployment': 'NOT_RUN_BY_THIS_SUBTASK'}
    target.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({key: summary[key] for key in ['status', 'archive_sha256', 'manifest_sha256', 'checks_passed', 'syntax_checks_passed', 'runtime_file_count']}))


if __name__ == '__main__':
    main()
