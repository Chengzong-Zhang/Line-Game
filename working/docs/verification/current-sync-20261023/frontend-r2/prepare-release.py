"""Prepare an independent r2; never mutate the retained r1 candidate or evidence."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import time

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[4]
EVIDENCE = Path(__file__).resolve().parent
OUTPUT = ROOT / 'local_artifacts/current-sync-20261023/frontend-r2'
PREVIOUS_OUTPUT = ROOT / 'local_artifacts/current-sync-20261023/frontend'
PREVIOUS_EVIDENCE = EVIDENCE.parent / 'frontend'
spec = importlib.util.spec_from_file_location('current_sync_frontend_r1_preparer', PREVIOUS_EVIDENCE / 'prepare-release.py')
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
base.EVIDENCE, base.OUTPUT = EVIDENCE, OUTPUT
base.RELEASE_ID, base.VERSION = 'web-current-sync-20261023-r2', '20261023-current2'
normalize, IMPORTS = base.normalize, base.IMPORTS
PRESERVE_PRODUCTION_FILES, TEXT_EXTENSIONS = base.PRESERVE_PRODUCTION_FILES, base.TEXT_EXTENSIONS
sha = lambda data: hashlib.sha256(data).hexdigest()


def record_drift():
    previous = json.loads((PREVIOUS_OUTPUT / 'prepare-state.json').read_text(encoding='utf-8'))
    current = json.loads((OUTPUT / 'prepare-state.json').read_text(encoding='utf-8'))
    old = {row['path']: row['source_sha256'] for row in previous['sources']}
    new = {row['path']: row['source_sha256'] for row in current['sources']}
    rows = [{'path': name, 'r1_source_sha256': old.get(name), 'r2_source_sha256': new.get(name)}
        for name in sorted(set(old) | set(new)) if old.get(name) != new.get(name)]
    base.save(OUTPUT / 'source-drift-from-r1.json', {'r1_release_id': previous['release_id'],
        'r2_release_id': current['release_id'], 'recorded_epoch': time.time(), 'changes': rows,
        'same_source_count': sum(old.get(name) == value for name, value in new.items())})
    print(json.dumps({'r2_source_changes': [row['path'] for row in rows]}))


def prepare():
    assert not OUTPUT.exists(), 'Use a new output directory; r2 already exists'
    raw = base.fetch('release-manifest.json')
    old_raw = (PREVIOUS_OUTPUT / 'predecessor-manifest.json').read_bytes()
    assert raw == old_raw, 'Public predecessor changed since r1; a new production audit is required'
    manifest = json.loads(raw)
    assert manifest['release_id'] == base.EXPECTED_PREDECESSOR
    OUTPUT.mkdir(parents=True)
    for folder in ['candidate', 'predecessor', 'merge-inputs']:
        (OUTPUT / folder).mkdir()
    (OUTPUT / 'predecessor-manifest.json').write_bytes(raw)
    reused = []
    for name, digest in manifest['runtime_files'].items():
        content = (PREVIOUS_OUTPUT / 'predecessor' / name).read_bytes()
        assert sha(content) == digest, 'Verified public snapshot changed locally: ' + name
        for folder in ['candidate', 'predecessor']:
            dest = OUTPUT / folder / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(content)
        reused.append({'file': name, 'sha256': digest})
    base.save(EVIDENCE / 'predecessor-checks.json', {'status': 'PASS_LIVE_MANIFEST_AND_VERIFIED_SNAPSHOT_REUSE',
        'release_id': manifest['release_id'], 'manifest_sha256': sha(raw), 'live_manifest_verified_epoch': time.time(),
        'original_full_https_receipt': 'frontend/predecessor-checks.json',
        'original_full_https_receipt_sha256': sha((PREVIOUS_EVIDENCE / 'predecessor-checks.json').read_bytes()),
        'all_snapshot_files_rehashed': reused})
    base.merge_current()
    record_drift()


def refresh():
    assert base.fetch('release-manifest.json') == (OUTPUT / 'predecessor-manifest.json').read_bytes(), 'Live predecessor changed'
    base.merge_current()
    record_drift()


def freeze():
    base.freeze()
    (EVIDENCE / 'source-drift-from-r1.json').write_bytes((OUTPUT / 'source-drift-from-r1.json').read_bytes())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--phase', choices=['prepare', 'refresh', 'freeze'], required=True)
    args = parser.parse_args()
    {'prepare': prepare, 'refresh': refresh, 'freeze': freeze}[args.phase]()
