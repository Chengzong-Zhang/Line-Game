"""Exercise component failure recovery locally; no SSH or production access."""
import contextlib
import hashlib
import io
import json
from pathlib import Path
import shutil
import sys
import tempfile
import types
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def scenario(failure=None, already=False):
    with tempfile.TemporaryDirectory(prefix='lifeline-release-recovery-') as temporary:
        root = Path(temporary)
        module = types.ModuleType('release_under_test')
        fcntl = types.SimpleNamespace(flock=lambda *a: None, LOCK_EX=1, LOCK_NB=2)
        with patch.dict(sys.modules, {'fcntl': fcntl}):
            exec(compile((HERE / 'remote-release.py').read_bytes(), 'remote-release.py', 'exec'), module.__dict__)
        module.ROOT = root
        module.ARTIFACTS = root / '.deploy-artifacts'
        module.HERE = module.ARTIFACTS / module.RELEASE_ID
        module.LIVE = root / 'web/web前端'
        module.COLLECTOR = module.ARTIFACTS / 'collector'
        module.NODE = root / 'node'
        for directory in (module.HERE, module.LIVE, module.COLLECTOR):
            directory.mkdir(parents=True)
        module.NODE.write_text('fake-node')
        (module.HERE / 'atomic_frontend_release.py').write_bytes((ROOT / 'web/tools/atomic_frontend_release.py').read_bytes())
        old, new = b'previous engine', b'current engine'
        module.TARGET_ENGINE = digest(new)
        engine = root / 'profile/service' / module.ENGINE
        engine.parent.mkdir(parents=True)
        engine.write_bytes(old)
        (module.HERE / 'server-GameEngine.js').write_bytes(new)
        (module.LIVE / 'main.js').write_bytes(b'old web')
        (module.LIVE / 'release-manifest.json').write_bytes(b'previous manifest')
        manifest = {'release_id': module.RELEASE_ID, 'predecessor_manifest_sha256': digest(b'previous manifest'),
            'predecessor_files': {'main.js': digest(b'old web')}, 'runtime_files': {'main.js': digest(b'new web')}}
        (module.HERE / 'release-manifest.json').write_text(json.dumps(manifest))
        (module.HERE / 'frontend-overlay.zip').write_bytes(b'fixture archive')
        (module.HERE / 'bundle-receipt.json').write_text(json.dumps({'archive_sha256': digest(b'fixture archive')}))
        candidate = module.ARTIFACTS / (module.RELEASE_ID + '.candidate')
        rollback = module.ARTIFACTS / (module.RELEASE_ID + '.rollback-web前端')
        events = []

        def health():
            events.append('health')
            if failure == 'after-health' and events.count('health') == 2:
                raise RuntimeError('injected health failure')
            return {'game': {'status': 'ok'}, 'wechat': {'enabled': True, 'accountProfile': True},
                    'collector': {'enabled': True, 'supported_versions': [1, 2]}}

        def run(args, timeout=90):
            args = [str(x) for x in args]
            joined = ' '.join(args)
            if 'atomic_frontend_release.py' in joined:
                mode = args[2]
                events.append(mode)
                if mode == 'prepare':
                    candidate.mkdir()
                    (candidate / 'main.js').write_bytes(b'new web')
                    (module.ARTIFACTS / (module.RELEASE_ID + '.prepare.json')).write_text(json.dumps({
                        'live_tree_sha256': 'beforetree', 'candidate_tree_sha256': 'aftertree'}))
                elif mode == 'activate':
                    if failure == 'activate-before':
                        raise RuntimeError('injected activation failure')
                    module.LIVE.rename(module.ARTIFACTS / 'exchange-pending')
                    candidate.rename(module.LIVE)
                    (module.ARTIFACTS / 'exchange-pending').rename(candidate)
                    if failure == 'activate-after-exchange':
                        raise RuntimeError('injected failure after exchange before rename')
                    candidate.rename(rollback)
                    if failure == 'activate-after-rename':
                        raise RuntimeError('injected failure before activation receipt')
                    record = {'active_tree_sha256': 'aftertree', 'rollback': str(rollback)}
                    (module.ARTIFACTS / (module.RELEASE_ID + '.activation.json')).write_text(json.dumps(record))
                    if failure == 'activate-response':
                        raise RuntimeError('injected lost activation response')
                elif mode == 'rollback':
                    module.LIVE.rename(candidate)
                    rollback.rename(module.LIVE)
                return b'{}'
            if 'preflight-wechat-engine.py' in joined:
                directory = module.HERE / 'engine-preflight'
                directory.mkdir()
                backup = directory / 'GameEngine.before.mjs'
                backup.write_bytes(old)
                value = {'serviceRoot': str(root / 'profile/service'), 'engineBackup': str(backup),
                         'sourceHashes': {module.ENGINE: digest(old)}, 'targetAlreadyInstalled': False}
                (directory / 'preflight.json').write_text(json.dumps(value))
                return b'{}'
            if 'profile-release-lock.py' in joined:
                events.append('lock-release' if 'release' in args else 'lock-acquire')
                if failure == 'lock-lost-response' and 'acquire' in args:
                    raise RuntimeError('injected lock response failure')
                return b'{"status":"LOCK_FIXTURE"}'
            if 'bind-collector-site.py' in joined:
                if failure == 'collector-preflight':
                    raise RuntimeError('injected collector preflight failure')
                return json.dumps({'activationRequired': not already, 'status':
                    'ALREADY_ACTIVATED_EXACT_CURRENT_SYNC_R2_PACKAGE' if already else 'FRESH_REMOTE_SITE_BINDING'}).encode()
            if 'launch.py' in joined:
                events.append('collector-launch')
                if failure == 'collector-launch':
                    raise RuntimeError('injected collector activation failure')
                return b'{}'
            if 'activation-receipt.json' in joined:
                return b'{"status":"ACTIVATED_CONTRIBUTION_V2"}'
            if '--check' in args:
                return b''
            raise AssertionError('Unexpected local fixture command: ' + joined)

        def guard(receipt, phase):
            events.append('guard-' + phase)
            if failure == 'after-guard' and phase == 'after':
                raise RuntimeError('injected guard failure')
            return {'status': 'PASS_' + phase}

        def replace_engine(path, source, expected_before, expected_after, label):
            assert digest(path.read_bytes()) == expected_before
            assert digest(source.read_bytes()) == expected_after
            path.write_bytes(source.read_bytes())
            if failure == 'engine-lost-response' and label == 'activate':
                raise RuntimeError('injected engine swap response failure')

        module.run, module.health, module.engine_guard = run, health, guard
        module.replace_engine = replace_engine
        # Real file hashes/replacement run in the temporary tree. The atomic
        # Linux exchange is represented by directory renames; only recovery
        # decisions, never renameat2 or real systemd, are claimed by this test.
        atomic = module.HERE / 'atomic_frontend_release.py'
        atomic.write_text('import json\ndef tree(path): return "aftertree" if (path/"main.js").read_bytes()==b"new web" else "beforetree"\ndef write_new(path, value):\n with path.open("x") as handle: json.dump(value,handle)\n')
        subprocess_result = types.SimpleNamespace(returncode=0, stdout=b'{"status":"ACTIVATED_CONTRIBUTION_V2"}')
        with patch.object(module.subprocess, 'run', return_value=subprocess_result), contextlib.redirect_stdout(io.StringIO()):
            module.main()
        result = json.loads((module.HERE / 'deployment.json').read_text(encoding='utf-8'))
        product_active = failure in (None, 'collector-launch')
        assert engine.read_bytes() == (new if product_active else old), failure
        assert (module.LIVE / 'main.js').read_bytes() == (b'new web' if product_active else b'old web'), failure
        assert ('lock-release' in events) == (failure != 'lock-lost-response'), failure
        if already:
            assert 'collector-launch' not in events
        expected = {
            None: 'ACTIVATED_ALL_COMPONENTS_VERIFIED',
            'collector-preflight': 'PREFLIGHT_FAILED_LIVE_UNCHANGED',
            'activate-before': 'PREFLIGHT_FAILED_LIVE_UNCHANGED',
            'activate-response': 'ROLLED_BACK_AFTER_FAILURE',
            'activate-after-exchange': 'ROLLED_BACK_AFTER_FAILURE',
            'activate-after-rename': 'ROLLED_BACK_AFTER_FAILURE',
            'engine-lost-response': 'PREFLIGHT_FAILED_LIVE_UNCHANGED',
            'lock-lost-response': 'RELEASE_LOCK_NEEDS_ATTENTION',
            'after-guard': 'ROLLED_BACK_AFTER_FAILURE',
            'after-health': 'ROLLED_BACK_AFTER_FAILURE',
            'collector-launch': 'PRODUCT_ACTIVE_COLLECTOR_NEEDS_ATTENTION',
        }[failure]
        assert result['status'] == expected, result
        return {'scenario': failure or ('already-active' if already else 'success'), 'status': 'PASS',
                'observedReleaseStatus': result['status']}


if __name__ == '__main__':
    checks = [scenario(failure) for failure in (None, 'collector-preflight', 'activate-before',
              'activate-response', 'activate-after-exchange', 'activate-after-rename',
              'engine-lost-response', 'lock-lost-response', 'after-guard', 'after-health', 'collector-launch')]
    checks.append(scenario(already=True))
    result = {'status': 'PASS_LOCAL_ORCHESTRATION_RECOVERY', 'checks': checks,
              'sourceHashes': {name: digest((HERE / name).read_bytes()) for name in
                               ('remote-release.py', 'verify-orchestration.py')},
              'scope': 'Temporary filesystem and simulated Linux/service operations; no production access'}
    (HERE / 'orchestration-checks.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(result))
