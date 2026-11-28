"""Bind collector activation to a freshly observed Linux site; never activate.

Only whitelisted process configuration is retained. Synthetic acceptance uses a
temporary inbox as the service user. The production database is stat'ed only.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import stat
import subprocess
import sys
import urllib.request

ROOT = Path('/home/ubuntu/line-game/.deploy-artifacts/collector-v2-current-sync-20261023-r2')
UNIT = 'lifeline-training-contributions.service'
DROPIN = Path('/etc/systemd/system/lifeline-training-contributions.service.d/90-wechat-contribution-v2.conf')
PINS = {'activate.py': '8ae977d5debf4890163b67d06b3375a44e5c72480b9a70db5e73c480debcd5e3',
        'manifest.json': '3749bfa3c585c61986cdfd3e713b295aec8e013d1b4afb078af9cdc43fe241d3',
        'synthetic-fixtures.json': 'edfb2f3b8a3d11649983018fee243438a0eb388030a5ac18a6bf2a4b440d40f0',
        'launch.py': '0ca1a4f8a9c607c0dd24a8b5f5b7f606fe3ad48e4252f14678ff5f0ba32ba1eb'}
PREFLIGHT = r'''
import json,sys,tempfile,sqlite3
from pathlib import Path
sys.path.insert(0,sys.argv[1])
from training_contributions import ContributionStore
payloads=json.loads(Path(sys.argv[3]).read_text())
assert len(payloads)==32 and sorted(p['version'] for p in payloads)==[1]+[2]*31
with tempfile.TemporaryDirectory(prefix='lifeline-collector-binding-') as target:
    first=ContributionStore(target,node=sys.argv[2])
    accepted=[first.accept(p) for p in payloads]
    assert all(v['status']=='awaiting_review' for v in accepted)
    second=ContributionStore(target,node=sys.argv[2])
    repeated=[second.accept(p) for p in payloads]
    assert all(v['status']=='duplicate' for v in repeated)
    assert [v['game_id'] for v in accepted]==[v['game_id'] for v in repeated]
    with second.connect() as db:
        counts=[db.execute('select count(*) from '+name).fetchone()[0] for name in ('inbox','inbox_v2')]
        assert counts==[1,31]
        assert db.execute('pragma quick_check').fetchall()==[('ok',)]
print(json.dumps({'status':'PASS_ACTUAL_RUNTIME_SYNTHETIC_RESTART_DEDUP','fixtures':32,'inboxRows':counts}))
'''


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(args, *, user=None, timeout=20):
    kwargs = {} if user is None else {'user': user, 'group': user, 'extra_groups': []}
    result = subprocess.run([str(x) for x in args], capture_output=True, timeout=timeout,
                            env={'PATH': '/usr/local/bin:/usr/bin:/bin', 'PYTHONIOENCODING': 'utf-8',
                                 'PYTHONDONTWRITEBYTECODE': '1'}, **kwargs)
    if result.returncode:
        # Keep errors finite and do not echo full service commands/environment.
        raise RuntimeError('CHECK_FAILED: ' + Path(str(args[0])).name + ' exit=' + str(result.returncode))
    return result.stdout.decode().strip()


def configuration():
    properties = ('WorkingDirectory', 'MainPID', 'ActiveState', 'SubState', 'User', 'FragmentPath', 'DropInPaths')
    return {name: run(['systemctl', 'show', UNIT, '-p', name, '--value']) for name in properties}


def selected_environment(raw):
    allowed = {b'LIFELINE_CONTRIBUTIONS_DIR', b'LIFELINE_NODE', b'PATH'}
    return {key.decode(): value.decode() for item in raw.split(b'\0')
            for key, separator, value in [item.partition(b'=')] if separator and key in allowed}


def status():
    with urllib.request.urlopen('http://127.0.0.1:8005/api/training/contributions/status', timeout=8) as response:
        value = json.load(response)
    assert value.get('enabled') is True, 'Collector is not enabled'
    return value


def identity(path):
    value = path.stat()
    assert stat.S_ISREG(value.st_mode) and path.resolve() == path
    return {'path': str(path), 'device': value.st_dev, 'inode': value.st_ino}


def checked_file(path):
    assert path.is_file() and not path.is_symlink() and path.resolve() == path
    return sha(path)


def write_new_or_archive(root, name, value, stamp):
    target = root / name
    if target.exists():
        archive = root / (name + '.superseded-' + stamp)
        assert not archive.exists()
        target.rename(archive)
    pending = root / (name + '.pending-' + stamp)
    with pending.open('x', encoding='utf-8') as handle:
        json.dump(value, handle, indent=2, ensure_ascii=False)
        handle.write('\n'); handle.flush(); os.fsync(handle.fileno())
    os.chmod(pending, 0o644)
    os.replace(pending, target)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', type=Path, default=ROOT)
    args = parser.parse_args()
    root = args.root
    assert sys.platform == 'linux' and os.geteuid() == 0
    assert root == ROOT and root.resolve() == root
    for name, expected in PINS.items():
        assert checked_file(root / name) == expected, 'Package pin mismatch: ' + name
    manifest = json.loads((root / 'manifest.json').read_text())
    package = root / 'service'
    assert len(manifest['files']) == 9
    for name, expected in manifest['files'].items():
        assert not Path(name).is_absolute() and '..' not in Path(name).parts
        assert checked_file(package / name) == expected, 'Service source mismatch: ' + name
    unit = configuration()
    assert unit['ActiveState'] == 'active' and unit['SubState'] == 'running'
    assert unit['User'] == 'ubuntu' and run(['id', '-u', 'ubuntu']) == '1000'
    pid = int(unit['MainPID']); assert pid > 0
    proc = Path('/proc') / str(pid)
    cwd = Path(unit['WorkingDirectory'])
    assert cwd.is_absolute() and proc.joinpath('cwd').resolve() == cwd
    env = selected_environment(proc.joinpath('environ').read_bytes())
    directory = Path(env['LIFELINE_CONTRIBUTIONS_DIR'])
    assert directory.is_absolute() and directory.resolve() == directory
    assert Path('/home/ubuntu/line-game-data') in directory.parents
    database = directory / 'contributions.sqlite3'
    original_identity = identity(database)
    command = [part.decode() for part in proc.joinpath('cmdline').read_bytes().split(b'\0') if part]
    python = Path(command[0])
    assert python.is_absolute() and python.is_file() and re.fullmatch(r'python(?:\d+(?:\.\d+)*)?', python.name)
    assert python.resolve() == proc.joinpath('exe').resolve()
    node_setting = env.get('LIFELINE_NODE', 'node')
    node = Path(node_setting if Path(node_setting).is_absolute() else shutil.which(node_setting, path=env.get('PATH', '')) or '')
    assert node.is_absolute() and node.is_file()
    run([python, '-B', '-c', 'import fastapi,uvicorn,sqlite3; print("OK")'], user=1000)
    assert run([node, '-e', 'console.log("OK")'], user=1000) == 'OK'
    unit_paths = [unit['FragmentPath'], *shlex.split(unit['DropInPaths'])]
    assert unit_paths and all(Path(p).is_absolute() for p in unit_paths)
    unit_files = {p: checked_file(Path(p)) for p in unit_paths}
    current_status = status()
    assert not (root / 'activation.lock').exists(), 'Activation is already pending; inspect existing receipt'
    if current_status.get('supported_versions') == [1, 2]:
        assert cwd == package / 'web/backend', 'V2 is active from another release; inspect before replacing'
        activated = json.loads((root / 'activation-receipt.json').read_text())
        assert activated['status'] == 'ACTIVATED_CONTRIBUTION_V2'
        assert DROPIN.is_file() and sha(DROPIN) == activated['dropinSha256']
        assert configuration() == unit and identity(database) == original_identity
        print(json.dumps({'status': 'ALREADY_ACTIVATED_EXACT_CURRENT_SYNC_R2_PACKAGE', 'filesMatched': 9,
                          'databaseIdentity': original_identity, 'pid': pid, 'activationRequired': False}))
        return
    assert not DROPIN.exists(), 'Unowned activation dropin exists'
    synthetic = json.loads(run([python, '-B', '-c', PREFLIGHT, package / 'web/backend', node,
                               root / 'synthetic-fixtures.json'], user=1000, timeout=90))
    assert synthetic['status'] == 'PASS_ACTUAL_RUNTIME_SYNTHETIC_RESTART_DEDUP'
    assert configuration() == unit, 'Unit changed during fresh preflight'
    assert identity(database) == original_identity, 'Database identity changed during preflight'
    assert {p: checked_file(Path(p)) for p in unit_paths} == unit_files
    assert status() == current_status
    assert not (root / 'activation.lock').exists() and not DROPIN.exists()
    site = {'python': str(python), 'node': str(node), 'database': original_identity,
            'unitFiles': unit_files, 'originalPid': pid}
    now = datetime.now(timezone.utc)
    stamp = now.strftime('%Y%m%dT%H%M%S%fZ')
    write_new_or_archive(root, 'site.json', site, stamp)
    review = {'status': 'FRESH_REMOTE_SITE_BINDING', 'remoteRoot': str(root),
              'siteSha256': sha(root / 'site.json'), 'manifestSha256': PINS['manifest.json'],
              'observedAtUtc': now.isoformat(), 'checks': {'activeUnit': True, 'unitHashes': True,
                'databaseIdentity': True, 'runtimePaths': True, 'noActivationLockOrDropin': True,
                'syntheticPreflight': True},
              'evidence': {'unit': unit, 'pythonSha256': sha(python), 'nodeSha256': sha(node),
                'synthetic': synthetic, 'statusBefore': current_status,
                'retainedEnvironmentNames': sorted(env), 'productionDatabaseOpened': False,
                'productionModified': False, 'externalWriteRequests': 0}}
    write_new_or_archive(root, 'site-review.json', review, stamp)
    print(json.dumps({'status': review['status'], 'remoteRoot': str(root), 'siteSha256': review['siteSha256'],
                      'synthetic': synthetic, 'activationRequired': True}))


if __name__ == '__main__':
    main()
