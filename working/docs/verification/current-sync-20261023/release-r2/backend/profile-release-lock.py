"""Participate in the profile deployer's O_EXCL-file lock, without secrets."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
import uuid


def fsync_directory(path):
    descriptor = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=['acquire', 'release'])
    parser.add_argument('--service-root', type=Path, required=True)
    parser.add_argument('--owner-pid', type=int, required=True)
    parser.add_argument('--run-directory', type=Path, required=True)
    parser.add_argument('--receipt', type=Path)
    args = parser.parse_args()
    assert sys.platform == 'linux' and os.geteuid() == 0
    base = Path('/home/ubuntu/line-game')
    assert args.service_root.is_absolute() and args.service_root.resolve() == args.service_root
    assert base in args.service_root.parents
    assert args.run_directory.is_absolute() and args.run_directory.resolve() == args.run_directory
    assert base / '.deploy-artifacts' in args.run_directory.parents
    assert args.owner_pid > 0
    lock = args.service_root.parent / '.wechat-profile-activation.lock'
    if args.mode == 'acquire':
        payload = json.dumps({'pid': args.owner_pid, 'runDirectory': str(args.run_directory),
                              'owner': 'web-current-sync-20261023-r2', 'nonce': uuid.uuid4().hex}).encode()
        descriptor = os.open(lock, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        try:
            data = memoryview(payload)
            while data:
                written = os.write(descriptor, data)
                assert written > 0
                data = data[written:]
            os.fsync(descriptor)
            identity = os.fstat(descriptor)
        finally:
            os.close(descriptor)
        fsync_directory(lock.parent)
        print(json.dumps({'status': 'ACQUIRED_PROFILE_EXCLUSIVE_FILE_LOCK', 'path': str(lock),
            'ownerPid': args.owner_pid, 'device': identity.st_dev, 'inode': identity.st_ino,
            'sha256': hashlib.sha256(payload).hexdigest()}))
    else:
        assert args.receipt is not None
        receipt = json.loads(args.receipt.read_text())
        assert receipt['status'] == 'ACQUIRED_PROFILE_EXCLUSIVE_FILE_LOCK'
        assert receipt['path'] == str(lock) and receipt['ownerPid'] == args.owner_pid
        info = lock.lstat()
        assert not lock.is_symlink() and (info.st_dev, info.st_ino) == (receipt['device'], receipt['inode'])
        assert hashlib.sha256(lock.read_bytes()).hexdigest() == receipt['sha256']
        lock.unlink()
        fsync_directory(lock.parent)
        print(json.dumps({'status': 'RELEASED_OWNED_PROFILE_LOCK'}))


if __name__ == '__main__':
    main()
