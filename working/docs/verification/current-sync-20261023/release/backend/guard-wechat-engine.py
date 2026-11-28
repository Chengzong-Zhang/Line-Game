"""Read-only immediate before/after guard for parent-owned atomic engine swap."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import urllib.request


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--receipt', type=Path, required=True)
    parser.add_argument('--phase', choices=['before', 'after'], required=True)
    args = parser.parse_args()
    assert sys.platform == 'linux'
    receipt = json.loads(args.receipt.read_text(encoding='utf-8'))
    assert receipt['status'] == 'PASS_FRESH_REMOTE_ENGINE_PREFLIGHT'
    age = (datetime.now(timezone.utc) - datetime.fromisoformat(receipt['observedAtUtc'])).total_seconds()
    assert 0 <= age <= 900, 'Preflight expired; perform a new one'
    root = Path(receipt['serviceRoot'])
    assert root.is_absolute() and root.resolve() == root and Path('/home/ubuntu/line-game') in root.parents
    expected = receipt['sourceHashes'] if args.phase == 'before' else receipt['candidateHashes']
    assert set(expected) == set(receipt['sourceHashes'])
    for name, digest in expected.items():
        path = root / name
        assert not Path(name).is_absolute() and '..' not in Path(name).parts
        assert path.resolve() == path and path.is_file() and not path.is_symlink()
        assert sha(path) == digest, 'Source drift: ' + name
    assert sha(Path(receipt['engineBackup'])) == receipt['sourceHashes']['web/web前端/GameEngine.js']
    for name, value in receipt['unit'].items():
        live = subprocess.check_output(['systemctl', 'show', 'lifeline-wechat.service', '-p', name, '--value'], timeout=10).decode().strip()
        assert live == value, 'Service identity changed: ' + name
    assert Path('/proc/' + receipt['unit']['MainPID'] + '/cwd').resolve() == root
    with urllib.request.urlopen('http://127.0.0.1:8006/api/wechat/status', timeout=8) as response:
        status = json.load(response)
    assert status == receipt['health']
    print(json.dumps({'status': 'PASS_ENGINE_' + args.phase.upper() + '_GUARD', 'filesMatched': len(expected),
                      'productionModified': False, 'databasesOpened': False, 'credentialsRead': False}))


if __name__ == '__main__':
    main()
