"""Build the reviewed r2 collector locally after explicit schema freeze.

No network, systemd dispatch or production database access. Previous packages
and evidence are read-only. Raw replays and archives stay in local_artifacts.
"""
import argparse
import ast
import base64
import builtins
import contextlib
from datetime import datetime, timedelta, timezone
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import types
import unittest
import zlib

HERE = Path(__file__).resolve().parent
MAIN = HERE.parents[4]
MINI = Path('C:/Users/zcz/.codex/worktrees/wechat-minigame/line game')
OLD = MINI / 'local_artifacts/wechat-contribution-deploy-20261023-0121-02'
OUTPUT = MINI / 'local_artifacts/collector-v2-current-sync-20261023-r2'
PREVIOUS_HELPERS = HERE.parents[1] / 'release/backend'
REMOTE = '/home/ubuntu/line-game/.deploy-artifacts/collector-v2-current-sync-20261023-r2'
PREVIOUS_REMOTE = '/home/ubuntu/line-game/.deploy-artifacts/collector-v2-20261023-0121-02'
UNIT = 'lifeline-collector-v2-current-sync-20261023-r2'
OLD_BUNDLE = '22a327e876166a0c1f673815666caf4e258228351b731a8bcc9355d0625a7637'
ACTIVATION = '8ae977d5debf4890163b67d06b3375a44e5c72480b9a70db5e73c480debcd5e3'
SCHEMA = 'web/tools/training_contribution_schema.mjs'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def save(path, value):
    with path.open('x', encoding='utf-8', newline='\n') as handle:
        json.dump(value, handle, ensure_ascii=True, indent=2)
        handle.write('\n')


def replace_once(text, old, new):
    assert text.count(old) == 1, 'Unexpected source template: ' + old
    return text.replace(old, new)


def module_at(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def isolated_store_checks(fixtures):
    old = module_at('frozen_collector', OLD / 'service/web/backend/training_contributions.py')
    current = module_at('current_collector', OUTPUT / 'service/web/backend/training_contributions.py')
    with tempfile.TemporaryDirectory(prefix='lifeline-collector-tier-old-') as directory:
        store = old.ContributionStore(directory)
        for payload in fixtures[:6]:
            assert store.accept(payload)['status'] == 'awaiting_review'
        for payload in fixtures[6:]:
            try:
                store.accept(payload)
                raise AssertionError('Old collector accepted a new tier')
            except ValueError as error:
                assert str(error) == 'Replay validation failed'
        with store.connect() as db:
            assert [db.execute('select count(*) from ' + table).fetchone()[0]
                    for table in ('inbox', 'inbox_v2')] == [1, 5]
    with tempfile.TemporaryDirectory(prefix='lifeline-collector-tier-current-') as directory:
        store = current.ContributionStore(directory)
        accepted = [store.accept(payload) for payload in fixtures]
        assert all(row['status'] == 'awaiting_review' for row in accepted)
        store = current.ContributionStore(directory)
        repeated = [store.accept(payload) for payload in fixtures]
        assert all(row['status'] == 'duplicate' for row in repeated)
        assert [row['game_id'] for row in accepted] == [row['game_id'] for row in repeated]
        conflict = json.loads(json.dumps(fixtures[6]))
        conflict['context']['actors']['WHITE']['profile'] = 'multiplayer-hard-v1'
        try:
            store.accept(conflict)
            raise AssertionError('Conflicting AI identity was deduplicated')
        except ValueError as error:
            assert str(error) == 'Conflicting gameplay metadata'
        private = json.loads(json.dumps(fixtures[6]))
        private['context']['actors']['WHITE']['nickname'] = 'PRIVATE'
        try:
            store.accept(private)
            raise AssertionError('Private metadata was accepted')
        except ValueError:
            pass
        with store.connect() as db:
            counts = [db.execute('select count(*) from ' + table).fetchone()[0]
                      for table in ('inbox', 'inbox_v2')]
            assert counts == [1, 31]
            assert db.execute('pragma quick_check').fetchall() == [('ok',)]
            rows = [json.loads(row[0]) for row in db.execute('select document from inbox_v2')]
            assert all(row['status'] == 'awaiting_review' and row['protocol_version'] == 2 for row in rows)
        assert store.export(Path(directory) / 'v1-export') == 1
        assert store.export(Path(directory) / 'v2-export', version=2) == 31
    return {'status': 'PASS_ISOLATED_OLD_REJECTION_NEW_ACCEPTANCE_RESTART_DEDUP',
            'oldAcceptedLegacy': 6, 'oldRejectedNewTiers': 26, 'newAccepted': 32,
            'newRestartDuplicates': 32, 'inboxRows': counts,
            'conflictingActorMetadataRejected': True, 'privateMetadataRejected': True,
            'defaultExportOnlyV1': True}


def package_gates(artifacts, expected):
    def redirected(filename, directory):
        tree = ast.parse((OUTPUT / filename).read_text(encoding='utf-8'))
        nodes = [node for node in ast.walk(tree) if isinstance(node, ast.Constant) and node.value == REMOTE]
        assert len(nodes) == 1
        nodes[0].value = str(directory)
        return compile(tree, filename, 'exec')
    calls = []
    def fake_import(name, *args, **kwargs):
        if name == 'sys': return types.SimpleNamespace(platform='linux')
        if name == 'subprocess': return types.SimpleNamespace(run=lambda *a, **kw: calls.append((a, kw)))
        return builtins.__import__(name, *args, **kwargs)
    with tempfile.TemporaryDirectory(prefix='lifeline-collector-r2-unpack-') as directory:
        root = Path(directory)
        (root / 'bundle.zlib').write_bytes((OUTPUT / 'bundle.zlib').read_bytes())
        with contextlib.redirect_stdout(io.StringIO()):
            exec(redirected('unpack.py', root), {})
        assert not (root / 'site.json').exists() and not (root / 'site-review.json').exists()
        assert {p.relative_to(root / 'service').as_posix(): sha(p.read_bytes())
                for p in (root / 'service').rglob('*') if p.is_file()} == expected
        for name in ('manifest.json', 'synthetic-fixtures.json', 'site.last-observed.json'):
            assert (root / name).read_bytes() == (OUTPUT / name).read_bytes()
        (root / 'activate.py').write_bytes((OUTPUT / 'activate.py').read_bytes())
        code = redirected('launch.py', root)
        def launch():
            with contextlib.redirect_stdout(io.StringIO()):
                exec(code, {'__builtins__': {**vars(builtins), '__import__': fake_import}})
        try: launch(); raise AssertionError('Missing binding accepted')
        except FileNotFoundError: pass
        (root / 'site.json').write_bytes((root / 'site.last-observed.json').read_bytes())
        review = {'status': 'FRESH_REMOTE_SITE_BINDING', 'remoteRoot': str(root),
                  'siteSha256': sha((root / 'site.json').read_bytes()),
                  'manifestSha256': artifacts['manifest.json'],
                  'observedAtUtc': (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat(),
                  'checks': dict.fromkeys(['activeUnit', 'unitHashes', 'databaseIdentity', 'runtimePaths',
                      'noActivationLockOrDropin', 'syntheticPreflight'], True)}
        (root / 'site-review.json').write_text(json.dumps(review))
        try: launch(); raise RuntimeError('Stale binding accepted')
        except AssertionError: pass
        review['observedAtUtc'] = datetime.now(timezone.utc).isoformat()
        (root / 'site-review.json').write_text(json.dumps(review))
        original = (root / 'manifest.json').read_bytes()
        (root / 'manifest.json').write_bytes(original + b' ')
        try: launch(); raise RuntimeError('Modified manifest accepted')
        except AssertionError: pass
        assert not calls
        (root / 'manifest.json').write_bytes(original)
        launch()
        assert len(calls) == 1 and '--unit=' + UNIT in calls[0][0][0]
    return {'status': 'PASS_LOCAL_EXTRACTION_AND_MOCKED_LAUNCH_GATES',
            'missingBindingRejected': True, 'expiredBindingRejected': True, 'modifiedManifestRejected': True,
            'exactNineFileExtraction': True, 'realSystemdCalls': 0}


def write_helpers(artifacts):
    prior_receipt = json.loads((HERE.parents[1] / 'backend-delivery-receipt.json').read_text(encoding='utf-8'))
    copies = ('preflight-wechat-engine.py', 'guard-wechat-engine.py', 'compare-service-engine.mjs',
              'profile-source-baseline.json', 'server-regression.json', 'profile-release-lock.py',
              'replace-wechat-engine.py', 'bind-collector-site.py')
    hashes = {}
    for name in copies:
        raw = (PREVIOUS_HELPERS / name).read_bytes()
        assert sha(raw) == prior_receipt['sourceHashes'][name], 'Reviewed helper drift: ' + name
        text = raw.decode('utf-8')
        if name in ('profile-release-lock.py', 'replace-wechat-engine.py'):
            text = text.replace('web-current-sync-20261023', 'web-current-sync-20261023-r2')
        if name == 'bind-collector-site.py':
            text = replace_once(text, PREVIOUS_REMOTE, REMOTE)
            old_pins = module_at('previous_binder', PREVIOUS_HELPERS / name).PINS
            for artifact, previous in old_pins.items():
                text = replace_once(text, previous, artifacts[artifact])
            text = replace_once(text, "len(payloads)==6 and sorted(p['version'] for p in payloads)==[1,2,2,2,2,2]",
                                "len(payloads)==32 and sorted(p['version'] for p in payloads)==[1]+[2]*31")
            text = replace_once(text, 'counts==[1,5]', 'counts==[1,31]')
            text = replace_once(text, "'fixtures':6", "'fixtures':32")
            text = replace_once(text, 'ALREADY_ACTIVATED_EXACT_0121_PACKAGE',
                                'ALREADY_ACTIVATED_EXACT_CURRENT_SYNC_R2_PACKAGE')
        if name.endswith('.py'): compile(text, name, 'exec')
        data = text.encode('utf-8')
        with (HERE / name).open('xb') as handle: handle.write(data)
        hashes[name] = sha(data)
    return hashes


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--frozen-schema-sha256', required=True)
    args = parser.parse_args()
    assert len(args.frozen_schema_sha256) == 64
    assert not OUTPUT.exists(), 'Never overwrite an old package or partial attempt'
    before = {p.name: sha(p.read_bytes()) for p in OLD.iterdir() if p.is_file()}
    assert before['bundle.zlib'] == OLD_BUNDLE and before['activate.py'] == ACTIVATION
    old = json.loads(zlib.decompress((OLD / 'bundle.zlib').read_bytes()))
    expected, files = dict(old['manifest']['files']), {}
    for name, previous in expected.items():
        raw = base64.b64decode(old['files'][name], validate=True)
        assert sha(raw) == previous and sha((OLD / 'service' / name).read_bytes()) == previous
        if name == SCHEMA:
            raw = (MINI / name).read_bytes()
            assert sha(raw) == args.frozen_schema_sha256 and sha(raw) != previous
        elif name != 'web/package.json':
            assert sha((MINI / name.replace('web/backend/', 'web/web后端/')).read_bytes()) == previous
        expected[name] = sha(raw); files[name] = base64.b64encode(raw).decode('ascii')
    assert sha((MINI / 'wechat/tools/activate_contribution_v2.py').read_bytes()) == ACTIVATION
    result = subprocess.run(['node', str(HERE / 'collector-tier-fixtures.mjs'), str(MINI), str(OLD)],
                            capture_output=True, encoding='utf-8', timeout=150)
    assert result.returncode == 0, result.stderr[-2400:]
    comparison = json.loads(result.stdout); fixtures = comparison['fixtures']
    assert len(fixtures) == 32 and fixtures[:6] == old['fixtures']
    assert sha((MINI / SCHEMA).read_bytes()) == args.frozen_schema_sha256, 'Schema changed during tests'
    payload = {'site': old['site'], 'manifest': {'files': expected}, 'fixtures': fixtures, 'files': files}
    raw_bundle = zlib.compress(json.dumps(payload, separators=(',', ':')).encode(), 9)
    OUTPUT.mkdir(parents=True)
    (OUTPUT / 'bundle.zlib').write_bytes(raw_bundle)
    save(OUTPUT / 'manifest.json', payload['manifest']); save(OUTPUT / 'synthetic-fixtures.json', fixtures)
    save(OUTPUT / 'site.last-observed.json', old['site'])
    (OUTPUT / 'activate.py').write_bytes((OLD / 'activate.py').read_bytes())
    for name, encoded in files.items():
        target = OUTPUT / 'service' / name
        target.parent.mkdir(parents=True, exist_ok=True); target.write_bytes(base64.b64decode(encoded, validate=True))
    unpack = replace_once((OLD / 'unpack.py').read_text(encoding='utf-8'), PREVIOUS_REMOTE, REMOTE)
    unpack = replace_once(unpack, OLD_BUNDLE, sha(raw_bundle))
    (OUTPUT / 'unpack.py').write_text(unpack, encoding='utf-8', newline='\n')
    launch = replace_once((OLD / 'launch.py').read_text(encoding='utf-8'), PREVIOUS_REMOTE, REMOTE)
    launch = replace_once(launch, 'lifeline-collector-v2-upgrade-20261023-0121-02', UNIT)
    for name in ('manifest.json', 'synthetic-fixtures.json'):
        launch = replace_once(launch, before[name], sha((OUTPUT / name).read_bytes()))
    (OUTPUT / 'launch.py').write_text(launch, encoding='utf-8', newline='\n')
    for name in ('activate.py', 'unpack.py', 'launch.py'): compile((OUTPUT / name).read_bytes(), name, 'exec')
    artifacts = {p.name: sha(p.read_bytes()) for p in OUTPUT.iterdir() if p.is_file()}
    stores = isolated_store_checks(fixtures)
    gates = package_gates(artifacts, expected)
    # Reuse unchanged migration/import checks with explicit local candidate pins.
    tests = module_at('collector_release_tests', MINI / 'web/tests/test_training_collector_release_v2.py')
    tests.PACKAGE, tests.EXPECTED_BUNDLE_SHA256, tests.EXPECTED_FILES = OUTPUT, sha(raw_bundle), expected
    class ClosedConnection(sqlite3.Connection):
        def __exit__(self, *arguments):
            try: return super().__exit__(*arguments)
            finally: self.close()
    tests.sqlite3 = types.SimpleNamespace(connect=lambda *a, **kw: sqlite3.connect(*a, factory=ClosedConnection, **kw))
    tested = unittest.TextTestRunner(verbosity=1).run(unittest.defaultTestLoader.loadTestsFromTestCase(tests.CollectorReleaseV2Tests))
    assert tested.wasSuccessful() and tested.testsRun == 3
    for name, digest in expected.items():
        if name != 'web/package.json':
            assert sha((MINI / name.replace('web/backend/', 'web/web后端/')).read_bytes()) == digest
    assert before == {p.name: sha(p.read_bytes()) for p in OLD.iterdir() if p.is_file()}
    helper_hashes = write_helpers(artifacts)
    binder = module_at('new_binder', HERE / 'bind-collector-site.py')
    assert binder.PINS == {name: artifacts[name] for name in binder.PINS}
    check = subprocess.run([sys.executable, '-B', '-c', binder.PREFLIGHT, str(OUTPUT / 'service/web/backend'),
                            'node', str(OUTPUT / 'synthetic-fixtures.json')], capture_output=True,
                           encoding='utf-8', timeout=90)
    assert check.returncode == 0, check.stderr[-1800:]
    binder_check = json.loads(check.stdout)
    assert binder_check['fixtures'] == 32 and binder_check['inboxRows'] == [1, 31]
    for name, digest in expected.items():
        if name != 'web/package.json':
            assert sha((MINI / name.replace('web/backend/', 'web/web后端/')).read_bytes()) == digest
    assert before == {p.name: sha(p.read_bytes()) for p in OLD.iterdir() if p.is_file()}
    receipt = {'status': 'PASS_LOCAL_COLLECTOR_R2_PREPARED_NOT_ACTIVATED',
        'observedAtUtc': datetime.now(timezone.utc).isoformat(), 'localPackageDirectory': str(OUTPUT),
        'remoteRoot': REMOTE, 'supervisorUnit': UNIT, 'artifactHashes': artifacts,
        'manifestSha256': artifacts['manifest.json'], 'fixturesSha256': artifacts['synthetic-fixtures.json'],
        'files': expected, 'sourceDelta': [SCHEMA], 'oldSchemaSha256': old['manifest']['files'][SCHEMA],
        'newSchemaSha256': expected[SCHEMA], 'fixtureCounts': {'total': 32, 'v1': 1, 'v2': 31},
        'sharedSchemaAndReplayChecks': comparison['checks'], 'isolatedStoreChecks': stores,
        'packageGates': gates, 'migrationAndImportTestsPassed': 3, 'binderLocalPreflight': binder_check,
        'helperHashes': helper_hashes, 'sourceUnchangedDuringPreparation': True,
        'oldPackageUnchanged': True, 'activationLogicUnchanged': True,
        'historicalSiteNotCurrentBinding': True, 'remoteStaged': False, 'remoteActivated': False,
        'realLinuxPreflight': 'NOT_RUN', 'productionWrites': 0, 'trainingRuns': 0}
    save(OUTPUT / 'preparation-receipt.json', receipt)
    save(HERE / 'collector-package.json', receipt)
    print(json.dumps({'status': receipt['status'], 'localPackageDirectory': str(OUTPUT),
                      'artifactHashes': artifacts, 'fixtures': 32, 'sourceDelta': [SCHEMA]}))


if __name__ == '__main__': main()
