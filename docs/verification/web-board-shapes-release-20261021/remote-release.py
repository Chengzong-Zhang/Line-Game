"""One frozen frontend release; no backend, configuration or database changes."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
import types
import urllib.request

ROOT = Path('/home/ubuntu/line-game')
RELEASE_ID = 'web-board-shapes-20261021'
ARTIFACTS = ROOT / '.deploy-artifacts'
HERE = ARTIFACTS / RELEASE_ID
LIVE = ROOT / 'web/web前端'
CANDIDATE = ARTIFACTS / (RELEASE_ID + '.candidate')
NODE = ARTIFACTS / 'web-training-data-v1-20261013-node/node'
ATOMIC = HERE / 'atomic_frontend_release.py'
UNITS = ('lifeline-game.service', 'lifeline-training-contributions.service', 'lifeline-wechat.service')

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def read(name):
    return json.loads((HERE / name).read_text())

def save(name, data):
    destination = HERE / name
    temporary = destination.with_suffix('.pending')
    with temporary.open('w') as handle:
        json.dump(data, handle, ensure_ascii=False, indent=2)
        handle.flush(); os.fsync(handle.fileno())
    temporary.replace(destination)

def run(args, input=None, timeout=40):
    result = subprocess.run(list(map(str, args)), input=input, capture_output=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError('Command failed: ' + str(args[0]) + '; ' + result.stderr.decode(errors='replace')[-1500:])
    return result.stdout

def services():
    return {unit: run(['systemctl', 'show', unit, '-p', 'ActiveState', '-p', 'MainPID', '-p', 'NRestarts']).decode().strip() for unit in UNITS}

def health():
    result = {}
    for name, url in [('game', 'http://127.0.0.1:8000/api/health'),
                      ('collector', 'http://127.0.0.1:8005/api/training/contributions/status'),
                      ('wechat', 'http://127.0.0.1:8006/api/wechat/status')]:
        with urllib.request.urlopen(url, timeout=5) as response:
            data = json.load(response)
        passed = data.get('status') == 'ok' and data.get('sensitiveFilterReady') is True if name == 'game' else data.get('enabled') is True
        if name == 'wechat':
            passed = passed and data.get('webLogin') is True and data.get('webAuthMode') == 'password'
        if not passed:
            raise RuntimeError(name + ' health failed')
        result[name] = 'PASS'
    return result

def ops():
    module = types.ModuleType('reviewed_atomic')
    exec(compile(ATOMIC.read_bytes(), str(ATOMIC), 'exec'), module.__dict__)
    return module

def verify_helpers():
    expected = read('helper-hashes.json')
    for name, digest in expected.items():
        if sha(ROOT / name) != digest:
            raise RuntimeError('Server helper changed: ' + name)
    return expected

def runtime_checks(frontend):
    probe = HERE / 'probe'
    (probe / 'web/tools').mkdir(parents=True, exist_ok=True)
    link = probe / 'web/web前端'
    if link.is_symlink():
        link.unlink()
    elif link.exists():
        raise RuntimeError('Unexpected probe path')
    link.symlink_to(frontend, target_is_directory=True)
    for name in ('online_bot_bridge.mjs', 'validate_contribution.mjs'):
        shutil.copy2(ROOT / 'web/tools' / name, probe / 'web/tools' / name)
    colors = ['BLACK', 'WHITE', 'PURPLE', 'GREEN', 'ORANGE', 'CYAN']
    rows = []
    for count in (3, 4, 5, 6):
        request = {'settings': {'playerCount': count, 'gridSize': 5, 'rulesVersion': 'territory-v2', 'startPlayer': 'WHITE'},
                   'actions': [], 'botColors': colors[1:count]}
        value = json.loads(run([NODE, probe / 'web/tools/online_bot_bridge.mjs'], input=json.dumps(request).encode(), timeout=25))
        if not value.get('success') or value.get('fallback') or not value.get('action'):
            raise RuntimeError('Online bot compatibility failed')
        rows.append({'players': count, 'success': True, 'fallback': False})
    code = 'import{pathToFileURL}from"node:url";let u=pathToFileURL(process.argv[1]);process.argv[1]="probe";let m=await import(u);console.log(JSON.stringify(await m.engineSources()));'
    identities = json.loads(run([NODE, '--input-type=module', '-e', code, probe / 'web/tools/validate_contribution.mjs']))
    if identities['GameEngine.js'] != read('release-manifest.json')['runtime_files']['GameEngine.js']:
        raise RuntimeError('Contribution validator uses a different engine')
    return {'online_bots': rows, 'contribution_sources': identities}

def prepare():
    receipt = read('bundle-receipt.json')
    if (HERE / 'prepared.json').exists():
        raise RuntimeError('Already prepared; inspect existing evidence')
    assert ROOT.resolve(strict=True) == ROOT and LIVE.resolve(strict=True) == LIVE
    assert sha(HERE / 'frontend-overlay.zip') == receipt['archive_sha256']
    assert ops().tree(LIVE) == receipt['predecessor_tree_sha256'], 'Production changed since public snapshot'
    helpers = verify_helpers()
    previous_services = services()
    initial_health = health()
    run(['python3', ATOMIC, 'prepare', '--release-id', RELEASE_ID, '--archive', HERE / 'frontend-overlay.zip',
         '--archive-sha256', receipt['archive_sha256'], '--expected-live-tree', receipt['predecessor_tree_sha256']])
    assert ops().tree(CANDIDATE) == receipt['candidate_tree_sha256']
    checks = runtime_checks(CANDIDATE)
    save('prepared.json', {'status': 'PREPARED_AND_RUNTIME_VERIFIED', 'release_id': RELEASE_ID,
        'time': time.time(), 'health': initial_health, 'runtime': checks, 'services': previous_services, 'helpers': helpers})
    print('PREPARED_AND_RUNTIME_VERIFIED', flush=True)

def activate():
    prepared = read('prepared.json')
    if (HERE / 'deployment.json').exists():
        raise RuntimeError('Activation already attempted; inspect receipt')
    receipt = read('bundle-receipt.json')
    verify_helpers()
    health()
    state = {'status': 'ACTIVATING', 'release_id': RELEASE_ID, 'started': time.time(), 'swapped': False,
             'backend_changed': False, 'database_changed': False, 'service_restart_requested': False}
    save('deployment.json', state)
    try:
        run(['python3', ATOMIC, 'activate', '--release-id', RELEASE_ID])
        state['swapped'] = True
        save('deployment.json', state)
        assert ops().tree(LIVE) == receipt['candidate_tree_sha256']
        state['health'] = health()
        state['runtime'] = runtime_checks(LIVE)
        state['services'] = services()
        state['service_processes_unchanged'] = prepared['services'] == state['services']
        state['status'] = 'ACTIVATED_HASHES_HEALTH_AND_RUNTIME_VERIFIED'
        state['rollback_frontend'] = str(ARTIFACTS / (RELEASE_ID + '.rollback-web前端'))
        state['finished'] = time.time()
        save('deployment.json', state)
        print(state['status'], flush=True)
    except BaseException as error:
        state['error'] = type(error).__name__ + ': ' + str(error)
        try:
            if state['swapped']:
                run(['python3', ATOMIC, 'rollback', '--release-id', RELEASE_ID])
                state['rollback_health'] = health()
                state['status'] = 'ROLLED_BACK_AFTER_FAILURE'
            else:
                state['status'] = 'ACTIVATION_FAILED_CHECK_ATOMIC_RECEIPT'
        except BaseException as rollback_error:
            state['status'] = 'ROLLBACK_NEEDS_ATTENTION'
            state['rollback_error'] = str(rollback_error)
        save('deployment.json', state)
        raise

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['prepare', 'activate'])
    args = parser.parse_args()
    (prepare if args.action == 'prepare' else activate)()
