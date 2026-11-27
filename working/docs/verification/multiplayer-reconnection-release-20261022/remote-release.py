"""Apply one hash-bound reconnection frontend overlay; preserve the live rollback."""
import hashlib
import fcntl
import json
import os
from pathlib import Path
import subprocess
import time
import types
import urllib.request

ROOT = Path('/home/ubuntu/line-game')
RELEASE_ID = 'web-multiplayer-reconnection-20261022'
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
    if (HERE / 'deployment.json').exists():
        raise RuntimeError('Release already attempted; inspect the durable receipt')
    receipt = read('bundle-receipt.json')
    manifest = read('release-manifest.json')
    ops = types.ModuleType('reviewed_atomic')
    exec(compile(ATOMIC.read_bytes(), str(ATOMIC), 'exec'), ops.__dict__)
    state = {'release_id': RELEASE_ID, 'status': 'PREFLIGHT', 'started': time.time(),
             'backend_changed': False, 'database_changed': False, 'service_restart_requested': False, 'swapped': False}
    save('deployment.json', state)
    try:
        assert ops.sha(HERE / 'frontend-overlay.zip') == receipt['archive_sha256']
        assert ops.sha(LIVE / 'release-manifest.json') == manifest['predecessor_manifest_sha256'], 'Production manifest changed'
        for name, expected in manifest['predecessor_files'].items():
            assert ops.sha(LIVE / name) == expected, 'Production source changed: ' + name
        previous_services = services()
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
        state['runtime_files_verified'] = len(manifest['runtime_files'])
        state['overlay_files_verified'] = len(manifest['files'])
        state['status'] = 'PREPARED_HASHES_SYNTAX_HEALTH_VERIFIED'
        state['predecessor_tree_sha256'] = baseline
        save('deployment.json', state)
        run(['python3', ATOMIC, 'activate', '--release-id', RELEASE_ID])
        state['swapped'] = True
        save('deployment.json', state)
        activation = json.loads((ARTIFACTS / (RELEASE_ID + '.activation.json')).read_text())
        assert ops.tree(LIVE) == activation['active_tree_sha256']
        for name, expected in manifest['runtime_files'].items():
            assert ops.sha(LIVE / name) == expected
        state['live_rule_probe'] = json.loads(run([node, HERE / 'verify-server-rules.mjs', LIVE, HERE / 'cross-target-checks.json', ROOT / 'wechat/minigame/tools/validate-action.mjs']))
        state['health_after'] = health()
        state['services'] = services()
        state['service_processes_unchanged'] = previous_services == state['services']
        state['active_tree_sha256'] = activation['active_tree_sha256']
        state['rollback_frontend'] = activation['rollback']
        state['status'] = 'ACTIVATED_HASHES_HEALTH_VERIFIED'
    except BaseException as error:
        state['error'] = type(error).__name__ + ': ' + str(error)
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
    state['finished'] = time.time()
    save('deployment.json', state)
    print(json.dumps(state, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
