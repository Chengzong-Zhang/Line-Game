"""Deploy a frozen current-product release with separate recoverable components.

Executed as ubuntu by a detached worker. Collector activation runs under its
reviewed systemd supervisor and preserves the identity of the production DB.
No service environment or credentials are emitted into the release receipt.
"""
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
import subprocess
import time
import types
import urllib.request

ROOT = Path('/home/ubuntu/line-game')
ARTIFACTS = ROOT / '.deploy-artifacts'
RELEASE_ID = 'web-current-sync-20261023-r2'
HERE = ARTIFACTS / RELEASE_ID
LIVE = ROOT / 'web/web前端'
COLLECTOR = ARTIFACTS / 'collector-v2-current-sync-20261023-r2'
NODE = ARTIFACTS / 'web-training-data-v1-20261013-node/node'
ENGINE = 'web/web前端/GameEngine.js'
TARGET_ENGINE = '469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238'


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def save(state):
    temporary = HERE / 'deployment.pending'
    with temporary.open('w', encoding='utf-8') as handle:
        json.dump(state, handle, ensure_ascii=False, indent=2)
        handle.flush()
        os.fsync(handle.fileno())
    temporary.replace(HERE / 'deployment.json')


def run(args, timeout=90):
    result = subprocess.run(list(map(str, args)), capture_output=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError('Command failed: ' + str(args[0]) + ': ' +
                           result.stderr.decode(errors='replace')[-1800:])
    return result.stdout


def health():
    checks = {}
    for name, url in (
        ('game', 'http://127.0.0.1:8000/api/health'),
        ('collector', 'http://127.0.0.1:8005/api/training/contributions/status'),
        ('wechat', 'http://127.0.0.1:8006/api/wechat/status'),
    ):
        with urllib.request.urlopen(url, timeout=8) as response:
            value = json.load(response)
        assert value.get('status') == 'ok' if name == 'game' else value.get('enabled') is True, name
        if name == 'wechat':
            assert value.get('accountProfile') is True, 'Account profile service must remain enabled'
        checks[name] = value
    return checks


def engine_guard(receipt, phase):
    return json.loads(run(['python3', HERE / 'backend/guard-wechat-engine.py',
                          '--receipt', receipt, '--phase', phase]))


def replace_engine(path, source, expected_before, expected_after, label):
    return json.loads(run(['sudo', '-n', '/usr/bin/python3', '-B',
        HERE / 'backend/replace-wechat-engine.py', '--service-root', path.parents[2],
        '--source', source, '--expected-before', expected_before, '--expected-after', expected_after,
        '--lock-receipt', HERE / 'profile-lock.json', '--owner-pid', os.getpid()]))


def recover_frontend_switch(ops, state):
    """Recognize the two interruption windows after renameat2's exchange."""
    with (ARTIFACTS / 'frontend-release.lock').open('a') as guard:
        fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return recover_frontend_switch_locked(ops, state)


def recover_frontend_switch_locked(ops, state):
    preparation = ARTIFACTS / (RELEASE_ID + '.prepare.json')
    activation = ARTIFACTS / (RELEASE_ID + '.activation.json')
    if activation.exists():
        return True
    if not preparation.exists():
        return False
    prepared = read(preparation)
    actual = ops.tree(LIVE)
    if actual == prepared['live_tree_sha256']:
        return False
    assert actual == prepared['candidate_tree_sha256'], 'Unexpected live tree after incomplete activation'
    candidate = ARTIFACTS / (RELEASE_ID + '.candidate')
    rollback = ARTIFACTS / (RELEASE_ID + '.rollback-web前端')
    if candidate.exists() and not rollback.exists():
        assert ops.tree(candidate) == prepared['live_tree_sha256'], 'Incomplete exchange predecessor mismatch'
        candidate.rename(rollback)
    assert rollback.exists() and not candidate.exists(), 'Ambiguous incomplete activation directories'
    assert ops.tree(rollback) == prepared['live_tree_sha256'], 'Rollback tree mismatch'
    # Bind the actual tree identities before asking the existing atomic tool to
    # reverse the exchange. Never guess from a missing command response.
    ops.write_new(activation, {**prepared, 'status': 'RECOVERED_INCOMPLETE_ATOMIC_SWITCH',
        'rollback': str(rollback), 'active_tree_sha256': actual,
        'rollback_tree_sha256': prepared['live_tree_sha256'], 'time_utc_epoch': time.time()})
    state['frontend']['incompleteSwitchRecovered'] = True
    return True


def main():
    worker_guard = (HERE / 'worker.lock').open('a')
    fcntl.flock(worker_guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
    service_guard = (ARTIFACTS / 'wechat-service-release.lock').open('a')
    fcntl.flock(service_guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
    assert not (HERE / 'deployment.json').exists(), 'Attempt already exists; inspect its receipt'
    state = {'release_id': RELEASE_ID, 'status': 'RUNNING',
             'startedAtUtc': datetime.now(timezone.utc).isoformat(), 'phase': 'PREFLIGHT',
             'frontend': {'status': 'NOT_CHANGED'}, 'wechatEngine': {'status': 'NOT_CHANGED'},
             'collector': {'status': 'NOT_CHANGED'}, 'credentialsReadOrStored': False}
    save(state)
    ops = types.ModuleType('reviewed_atomic')
    exec(compile((HERE / 'atomic_frontend_release.py').read_bytes(), 'atomic_frontend_release.py', 'exec'), ops.__dict__)
    frontend_swapped = engine_attempted = product_complete = False
    engine_path = backup = engine_before = None
    profile_lock = None
    profile_lock_attempted = False
    try:
        manifest = read(HERE / 'release-manifest.json')
        receipt = read(HERE / 'bundle-receipt.json')
        assert manifest['release_id'] == RELEASE_ID
        assert sha(HERE / 'frontend-overlay.zip') == receipt['archive_sha256']
        assert sha(LIVE / 'release-manifest.json') == manifest['predecessor_manifest_sha256'], 'Production release changed'
        for name, digest in manifest['predecessor_files'].items():
            assert sha(LIVE / name) == digest, 'Production file changed: ' + name
        assert sha(HERE / 'server-GameEngine.js') == TARGET_ENGINE
        assert NODE.is_file()
        state['healthBefore'] = health()
        before_tree = ops.tree(LIVE)
        run(['python3', HERE / 'atomic_frontend_release.py', 'prepare', '--release-id', RELEASE_ID,
             '--archive', HERE / 'frontend-overlay.zip', '--archive-sha256', receipt['archive_sha256'],
             '--expected-live-tree', before_tree], timeout=180)
        candidate = ARTIFACTS / (RELEASE_ID + '.candidate')
        for name, digest in manifest['runtime_files'].items():
            assert sha(candidate / name) == digest, 'Candidate mismatch: ' + name
            if name.endswith(('.js', '.mjs')):
                run([NODE, '--check', candidate / name])
        state['frontend']['candidateFilesMatched'] = len(manifest['runtime_files'])
        run(['python3', HERE / 'backend/preflight-wechat-engine.py', '--node', NODE,
             '--candidate-engine', HERE / 'server-GameEngine.js', '--output', HERE / 'engine-preflight'], timeout=180)
        engine_receipt = HERE / 'engine-preflight/preflight.json'
        preflight = read(engine_receipt)
        state['wechatEngine']['preflight'] = preflight
        engine_path = Path(preflight['serviceRoot']) / ENGINE
        backup = Path(preflight['engineBackup'])
        engine_before = preflight['sourceHashes'][ENGINE]
        # The profile deployer uses an O_EXCL file, not flock. Claim its exact
        # lock as root, with an inode/hash receipt for owner-only release.
        profile_lock_attempted = True
        profile_lock = json.loads(run(['sudo', '-n', '/usr/bin/python3', '-B',
            HERE / 'backend/profile-release-lock.py', 'acquire', '--service-root', preflight['serviceRoot'],
            '--owner-pid', os.getpid(), '--run-directory', HERE]))
        (HERE / 'profile-lock.json').write_text(json.dumps(profile_lock), encoding='utf-8')
        state['wechatEngine']['profileLock'] = profile_lock
        # Bind the collector from current system state, never the historical template.
        state['collector']['binding'] = json.loads(run(['sudo', '-n', '/usr/bin/python3', '-B',
            HERE / 'backend/bind-collector-site.py', '--root', COLLECTOR], timeout=180))
        state['phase'] = 'PRODUCT_ACTIVATION'
        save(state)
        state['wechatEngine']['beforeGuard'] = engine_guard(engine_receipt, 'before')
        if not preflight['targetAlreadyInstalled']:
            engine_attempted = True
            replace_engine(engine_path, HERE / 'server-GameEngine.js', engine_before, TARGET_ENGINE, 'activate')
        state['wechatEngine']['status'] = 'ENGINE_INSTALLED'
        save(state)
        run(['python3', HERE / 'atomic_frontend_release.py', 'activate', '--release-id', RELEASE_ID], timeout=180)
        frontend_swapped = True
        activation = read(ARTIFACTS / (RELEASE_ID + '.activation.json'))
        assert ops.tree(LIVE) == activation['active_tree_sha256']
        for name, digest in manifest['runtime_files'].items():
            assert sha(LIVE / name) == digest, 'Live hash mismatch: ' + name
        state['wechatEngine']['afterGuard'] = engine_guard(engine_receipt, 'after')
        state['healthAfterProduct'] = health()
        state['frontend'].update(status='ACTIVATED_HASHES_HEALTH_VERIFIED',
            runtimeFilesMatched=len(manifest['runtime_files']), rollback=activation['rollback'],
            activeTreeSha256=activation['active_tree_sha256'])
        state['wechatEngine'].update(status='ACTIVATED_COMPATIBILITY_HASHES_VERIFIED',
            engineSha256=sha(engine_path), backup=str(backup), serviceRestarted=False)
        product_complete = True
        state['phase'] = 'COLLECTOR_ACTIVATION'
        save(state)
        binding = state['collector']['binding']
        assert type(binding.get('activationRequired')) is bool
        if not binding['activationRequired']:
            assert binding['status'] == 'ALREADY_ACTIVATED_EXACT_CURRENT_SYNC_R2_PACKAGE'
            state['collector'] = json.loads(run(['sudo', '-n', 'cat', COLLECTOR / 'activation-receipt.json']))
            state['collector']['alreadyActiveExactPackage'] = True
        else:
            assert binding['status'] == 'FRESH_REMOTE_SITE_BINDING'
            run(['python3', COLLECTOR / 'launch.py'])
        terminal_statuses = {'ACTIVATED_CONTRIBUTION_V2', 'RESTORED_PREVIOUS_COLLECTOR_SAME_DATABASE'}
        for _ in range(300 if binding['activationRequired'] else 0):
            result = subprocess.run(['sudo', '-n', 'cat', str(COLLECTOR / 'activation-receipt.json')], capture_output=True)
            if result.returncode == 0:
                value = json.loads(result.stdout)
                state['collector'] = value
                if value.get('status') in terminal_statuses:
                    break
            time.sleep(2)
        assert state['collector'].get('status') == 'ACTIVATED_CONTRIBUTION_V2', 'Collector did not confirm activation'
        state['healthAfter'] = health()
        assert state['healthAfter']['collector']['supported_versions'] == [1, 2]
        state['status'] = 'ACTIVATED_ALL_COMPONENTS_VERIFIED'
    except BaseException as error:
        state['error'] = type(error).__name__ + ': ' + str(error)
        if product_complete:
            # The independently recoverable collector must not undo a healthy
            # product release or replace its database after accepting new data.
            state['status'] = 'PRODUCT_ACTIVE_COLLECTOR_NEEDS_ATTENTION'
        else:
            state['status'] = 'PREFLIGHT_FAILED_LIVE_UNCHANGED'
            if engine_attempted:
                try:
                    assert sha(backup) == engine_before
                    observed = sha(engine_path)
                    if observed == TARGET_ENGINE:
                        replace_engine(engine_path, backup, TARGET_ENGINE, engine_before, 'rollback')
                        state['wechatEngine']['status'] = 'ROLLED_BACK'
                    else:
                        assert observed == engine_before, 'Engine changed outside this release'
                        state['wechatEngine']['status'] = 'NOT_CHANGED'
                except BaseException as rollback_error:
                    state['wechatEngine']['rollbackError'] = str(rollback_error)
                    state['status'] = 'ROLLBACK_NEEDS_ATTENTION'
            try:
                if recover_frontend_switch(ops, state):
                    run(['python3', HERE / 'atomic_frontend_release.py', 'rollback', '--release-id', RELEASE_ID], timeout=180)
                    state['frontend']['status'] = 'ROLLED_BACK'
                    if state['status'] != 'ROLLBACK_NEEDS_ATTENTION':
                        state['status'] = 'ROLLED_BACK_AFTER_FAILURE'
                    state['healthAfterRollback'] = health()
            except BaseException as rollback_error:
                state['frontend']['rollbackError'] = str(rollback_error)
                state['status'] = 'ROLLBACK_NEEDS_ATTENTION'
    finally:
        if profile_lock_attempted and not profile_lock:
            # The O_EXCL lock may have been created before the helper lost its
            # response. Do not delete an unbound lock or call this clean failure.
            state['wechatEngine']['profileLockAcquireUnconfirmed'] = True
            state['status'] = 'RELEASE_LOCK_NEEDS_ATTENTION'
        if profile_lock and state['status'] != 'ROLLBACK_NEEDS_ATTENTION':
            try:
                state['wechatEngine']['profileLockRelease'] = json.loads(run([
                    'sudo', '-n', '/usr/bin/python3', '-B', HERE / 'backend/profile-release-lock.py',
                    'release', '--service-root', preflight['serviceRoot'], '--owner-pid', os.getpid(),
                    '--run-directory', HERE, '--receipt', HERE / 'profile-lock.json']))
            except BaseException as lock_error:
                state['wechatEngine']['profileLockReleaseError'] = str(lock_error)
                state['status'] = 'RELEASE_LOCK_NEEDS_ATTENTION'
    state['phase'] = 'FINISHED'
    state['finishedAtUtc'] = datetime.now(timezone.utc).isoformat()
    save(state)
    print(json.dumps(state, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
