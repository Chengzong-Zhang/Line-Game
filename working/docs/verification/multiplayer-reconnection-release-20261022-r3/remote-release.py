"""Apply one hash-bound reconnection frontend overlay; preserve the live rollback."""
import hashlib
import fcntl
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
import types
import urllib.request

ROOT = Path('/home/ubuntu/line-game')
RELEASE_ID = 'web-multiplayer-reconnection-20261022-r3'
ARTIFACTS = ROOT / '.deploy-artifacts'
HERE = ARTIFACTS / RELEASE_ID
LIVE = ROOT / 'web/web前端'
ATOMIC = HERE / 'atomic_frontend_release.py'
UNITS = ('lifeline-game.service', 'lifeline-training-contributions.service', 'lifeline-wechat.service')


def read(name):
    return json.loads((HERE / name).read_text())


def save(name, value):
    path = HERE / name
    temporary = path.with_suffix('.pending')
    with temporary.open('w') as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2)
        handle.flush()
        os.fsync(handle.fileno())
    temporary.replace(path)


def run(args):
    result = subprocess.run(list(map(str, args)), capture_output=True, timeout=50)
    if result.returncode:
        raise RuntimeError(result.stderr.decode(errors='replace')[-1000:])
    return result.stdout


def services():
    return {unit: run(['systemctl', 'show', unit, '-p', 'ActiveState', '-p', 'MainPID', '-p', 'NRestarts']).decode().strip() for unit in UNITS}


def health():
    checks = {}
    for name, url in (
        ('game', 'http://127.0.0.1:8000/api/health'),
        ('collector', 'http://127.0.0.1:8005/api/training/contributions/status'),
        ('wechat', 'http://127.0.0.1:8006/api/wechat/status'),
    ):
        with urllib.request.urlopen(url, timeout=8) as response:
            data = json.load(response)
        passed = data.get('status') == 'ok' if name == 'game' else data.get('enabled') is True
        if not passed:
            raise RuntimeError(name + ' health failed')
        checks[name] = 'PASS'
    return checks


def main():
    guard = (HERE / 'worker.lock').open('a')
    fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
    service_guard = (ARTIFACTS / 'wechat-service-release.lock').open('a')
    fcntl.flock(service_guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
    if (HERE / 'deployment.json').exists():
        raise RuntimeError('Release already attempted; inspect the durable receipt')
    receipt = read('bundle-receipt.json')
    manifest = read('release-manifest.json')
    ops = types.ModuleType('reviewed_atomic')
    exec(compile(ATOMIC.read_bytes(), str(ATOMIC), 'exec'), ops.__dict__)
    state = {'release_id': RELEASE_ID, 'status': 'PREFLIGHT', 'started': time.time(),
             'backend_changed': False, 'database_changed': False, 'service_restart_requested': False, 'swapped': False}
    spec = read('server-patch-manifest.json')
    service = Path(spec['service_root'])
    server_engine = service / spec['engine_relative']
    backup = HERE / 'server-GameEngine.before.mjs'
    server_swapped = False
    save('deployment.json', state)
    try:
        assert ops.sha(HERE / 'frontend-overlay.zip') == receipt['archive_sha256']
        assert ops.sha(LIVE / 'release-manifest.json') == manifest['predecessor_manifest_sha256'], 'Production manifest changed'
        for name, expected in manifest['predecessor_files'].items():
            assert ops.sha(LIVE / name) == expected, 'Production source changed: ' + name
        previous_services = services()
        # This independent WeChat service uses its own engine copy, not LIVE.
        working_directory = run(['systemctl', 'show', 'lifeline-wechat.service', '-p', 'WorkingDirectory', '--value']).decode().strip()
        assert working_directory == str(service), 'Installed service root changed'
        assert server_engine.resolve(strict=True) == server_engine
        assert ops.sha(server_engine) == spec['before_sha256'], 'Server engine changed'
        assert ops.sha(HERE / 'server-GameEngine.js') == spec['after_sha256']
        assert ops.sha(service / spec['validator_relative']) == spec['validator_sha256']
        assert ops.sha(service / 'wechat/minigame/src/state.js') == spec['settings_validator_sha256']
        state['health_before'] = health()
        baseline = ops.tree(LIVE)
        run(['python3', ATOMIC, 'prepare', '--release-id', RELEASE_ID, '--archive', HERE / 'frontend-overlay.zip',
             '--archive-sha256', receipt['archive_sha256'], '--expected-live-tree', baseline])
        candidate = ARTIFACTS / (RELEASE_ID + '.candidate')
        for name, expected in manifest['runtime_files'].items():
            assert ops.sha(candidate / name) == expected, 'Candidate mismatch: ' + name
        # Parse every changed JS file using the already-installed Node runtime.
        node = ARTIFACTS / 'web-training-data-v1-20261013-node/node'
        assert node.is_file(), 'Reviewed server Node runtime is unavailable'
        for name in manifest['files']:
            if name.endswith('.js'):
                run([node, '--check', candidate / name])
        state['candidate_rule_probe'] = json.loads(run([node, HERE / 'verify-server-rules.mjs', candidate, HERE / 'cross-target-checks.json']))
        # Mirror code only for a pre-activation probe; never copy DBs or config secrets.
        server_candidate = HERE / 'server-candidate'
        server_candidate.mkdir()
        service_sources = {}
        for relative in ('wechat/minigame', 'web/web前端'):
            for source in (service / relative).rglob('*'):
                parts = source.relative_to(service).parts
                if not source.is_file() or any(part in ('node_modules', 'dist', 'tests') for part in parts):
                    continue
                if source.suffix not in ('.js', '.mjs', '.json'):
                    continue
                assert not source.is_symlink()
                name = source.relative_to(service).as_posix()
                service_sources[name] = ops.sha(source)
                destination = server_candidate / name
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, destination)
        save('server-predecessor-sources.json', service_sources)
        modules = service / 'wechat/minigame/node_modules'
        assert modules.is_dir() and modules.resolve(strict=True) == modules
        (server_candidate / 'wechat/minigame/node_modules').symlink_to(modules, target_is_directory=True)
        state['candidate_dependencies'] = 'Existing installed node_modules referenced read-only'
        shutil.copyfile(server_engine, backup)
        shutil.copyfile(HERE / 'server-GameEngine.js', server_candidate / spec['engine_relative'])
        run([node, '--check', server_candidate / spec['engine_relative']])
        state['candidate_service_probe'] = json.loads(run([node, HERE / 'verify-installed-validator.mjs', server_candidate,
            HERE / 'server-regression.json', backup]))
        state['runtime_files_verified'] = len(manifest['runtime_files'])
        state['overlay_files_verified'] = len(manifest['files'])
        state['status'] = 'PREPARED_HASHES_SYNTAX_HEALTH_VERIFIED'
        state['predecessor_tree_sha256'] = baseline
        save('deployment.json', state)
        for name, expected in service_sources.items():
            assert ops.sha(service / name) == expected, 'Service code changed before activation: ' + name
        replacement = server_engine.with_name('GameEngine.reconnection.pending')
        assert not replacement.exists()
        with replacement.open('xb') as handle:
            handle.write((HERE / 'server-GameEngine.js').read_bytes())
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(replacement, server_engine.stat().st_mode & 0o777)
        os.replace(replacement, server_engine)
        server_swapped = True
        state['server_engine_swapped'] = True
        save('deployment.json', state)
        run(['python3', ATOMIC, 'activate', '--release-id', RELEASE_ID])
        state['swapped'] = True
        save('deployment.json', state)
        activation = json.loads((ARTIFACTS / (RELEASE_ID + '.activation.json')).read_text())
        assert ops.tree(LIVE) == activation['active_tree_sha256']
        for name, expected in manifest['runtime_files'].items():
            assert ops.sha(LIVE / name) == expected
        state['live_rule_probe'] = json.loads(run([node, HERE / 'verify-server-rules.mjs', LIVE, HERE / 'cross-target-checks.json']))
        state['live_service_probe'] = json.loads(run([node, HERE / 'verify-installed-validator.mjs', service,
            HERE / 'server-regression.json', backup]))
        assert ops.sha(server_engine) == spec['after_sha256']
        state['server_engine_sha256'] = ops.sha(server_engine)
        state['server_engine_backup'] = str(backup)
        state['health_after'] = health()
        state['services'] = services()
        state['service_processes_unchanged'] = previous_services == state['services']
        state['active_tree_sha256'] = activation['active_tree_sha256']
        state['rollback_frontend'] = activation['rollback']
        state['status'] = 'ACTIVATED_HASHES_HEALTH_VERIFIED'
    except BaseException as error:
        state['error'] = type(error).__name__ + ': ' + str(error)
        if server_swapped:
            try:
                assert ops.sha(server_engine) == spec['after_sha256'], 'Server engine changed before rollback'
                assert ops.sha(backup) == spec['before_sha256']
                replacement = server_engine.with_name('GameEngine.reconnection-rollback.pending')
                with replacement.open('xb') as handle:
                    handle.write(backup.read_bytes()); handle.flush(); os.fsync(handle.fileno())
                os.chmod(replacement, server_engine.stat().st_mode & 0o777)
                os.replace(replacement, server_engine)
                state['server_engine_rolled_back'] = True
            except BaseException as rollback_error:
                state['server_rollback_error'] = str(rollback_error)
        # An SSH disconnect cannot interrupt this detached release worker.
        # Inspect activation evidence even when its command lost its response.
        activation = ARTIFACTS / (RELEASE_ID + '.activation.json')
        if state['swapped'] or activation.exists():
            try:
                run(['python3', ATOMIC, 'rollback', '--release-id', RELEASE_ID])
                state['health_after_rollback'] = health()
                state['status'] = 'ROLLED_BACK_AFTER_FAILURE'
            except BaseException as rollback_error:
                state['status'] = 'ROLLBACK_NEEDS_ATTENTION'
                state['rollback_error'] = str(rollback_error)
        else:
            state['status'] = 'PREFLIGHT_OR_PREPARATION_FAILED_LIVE_UNCHANGED'
        if 'server_rollback_error' in state:
            state['status'] = 'ROLLBACK_NEEDS_ATTENTION'
    state['finished'] = time.time()
    save('deployment.json', state)
    print(json.dumps(state, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
