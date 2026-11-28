"""Hash-check installed profile service and test an engine-only staged copy.

Writes only --output (a new artifact directory). Does not alter installed code,
units, configuration, databases, accounts or environment. No secret files read.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import urllib.request

HERE = Path(__file__).resolve().parent
ENGINE = 'web/web前端/GameEngine.js'
TARGET_SHA = '469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238'


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(args, timeout=60):
    result = subprocess.run([str(x) for x in args], capture_output=True, timeout=timeout)
    if result.returncode:
        # Module errors can contain data URLs. Store a bounded local diagnostic,
        # never arbitrary subprocess state or service environment.
        raise RuntimeError('COMMAND_FAILED: ' + str(args[0]) + ': ' + result.stderr.decode(errors='replace')[-1600:])
    return result.stdout.decode().strip()


def file_at(root, relative):
    path = root / relative
    assert not Path(relative).is_absolute() and '..' not in Path(relative).parts
    assert path.is_file() and not path.is_symlink(), 'Missing/linked reviewed source: ' + relative
    assert path.resolve() == path, 'Linked parent in reviewed source: ' + relative
    return path


def unit_state():
    names = ['WorkingDirectory', 'MainPID', 'ActiveState', 'SubState']
    return {name: run(['systemctl', 'show', 'lifeline-wechat.service', '-p', name, '--value']) for name in names}


def health():
    with urllib.request.urlopen('http://127.0.0.1:8006/api/wechat/status', timeout=8) as response:
        value = json.load(response)
    assert value.get('enabled') is True and value.get('accountProfile') is True
    return value


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--node', type=Path, required=True)
    parser.add_argument('--candidate-engine', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--local-service-root', type=Path,
                        help='Local verification only; disables systemd/HTTP and emits LOCAL status')
    args = parser.parse_args()
    assert args.node.is_file() and args.node.is_absolute()
    assert args.candidate_engine.is_file() and sha(args.candidate_engine) == TARGET_SHA
    local = args.local_service_root is not None
    if local:
        service = args.local_service_root.resolve()
        unit = None
    else:
        assert sys.platform == 'linux'
        unit = unit_state()
        assert unit['ActiveState'] == 'active' and unit['SubState'] == 'running' and int(unit['MainPID']) > 0
        service = Path(unit['WorkingDirectory'])
        assert service.is_absolute() and service.resolve() == service
        assert Path('/home/ubuntu/line-game') in service.parents, 'Unexpected service location'
        assert Path('/proc/' + unit['MainPID'] + '/cwd').resolve() == service
    output = args.output.resolve()
    assert output != service and service not in output.parents, 'Artifacts must not be inside installed service'
    assert not output.exists(), 'Use a new output directory; do not overwrite prior evidence'
    historical = json.loads((HERE / 'profile-source-baseline.json').read_text(encoding='utf-8'))
    expected = historical['files']
    actual = {name: sha(file_at(service, name)) for name in expected}
    for name, digest in expected.items():
        allowed = {digest, TARGET_SHA} if name == ENGINE else {digest}
        assert actual[name] in allowed, 'Installed profile source drift: ' + name
    health_before = None if local else health()
    output.mkdir(parents=True, mode=0o755)
    candidate = output / 'candidate'
    for name in expected:
        target = candidate / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(file_at(service, name), target)
    backup = output / 'GameEngine.before.mjs'
    shutil.copyfile(file_at(service, ENGINE), backup)
    shutil.copyfile(args.candidate_engine, candidate / ENGINE)
    staged = {name: sha(candidate / name) for name in expected}
    changed = [name for name in expected if staged[name] != actual[name]]
    assert changed in ([], [ENGINE])
    assert staged[ENGINE] == TARGET_SHA
    run([args.node, '--check', candidate / ENGINE])
    verification = json.loads(run([args.node, HERE / 'compare-service-engine.mjs', service,
                                  candidate, HERE / 'server-regression.json'], timeout=90))
    assert verification['status'] == 'PASS_SERVICE_ENGINE_EXACT_COMPATIBILITY'
    assert {name: sha(file_at(service, name)) for name in expected} == actual, 'Live source changed during preflight'
    if not local:
        assert unit_state() == unit, 'Service process changed during preflight'
        assert health() == health_before
    result = {'status': 'PASS_LOCAL_ENGINE_PREFLIGHT' if local else 'PASS_FRESH_REMOTE_ENGINE_PREFLIGHT',
              'observedAtUtc': datetime.now(timezone.utc).isoformat(), 'serviceRoot': str(service),
              'unit': unit, 'health': health_before, 'sourceHashes': actual, 'candidateHashes': staged,
              'candidateRoot': str(candidate), 'engineBackup': str(backup), 'engineOnlyChanges': changed,
              'targetAlreadyInstalled': actual[ENGINE] == TARGET_SHA, 'verification': verification,
              'node': str(args.node.resolve()), 'nodeSha256': sha(args.node),
              'toolHashes': {name: sha(HERE / name) for name in ('preflight-wechat-engine.py',
                'compare-service-engine.mjs', 'profile-source-baseline.json', 'server-regression.json')},
              'productionModified': False, 'databasesOpened': False, 'credentialsRead': False}
    (output / 'preflight.json').write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(json.dumps({'status': result['status'], 'receipt': str(output / 'preflight.json'),
                      'engineOnlyChanges': changed, 'stateComparisons': verification['stateComparisons'],
                      'validatorChecks': len(verification['validatorChecks'])}, ensure_ascii=False))


if __name__ == '__main__':
    main()
