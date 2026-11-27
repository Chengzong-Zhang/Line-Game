"""Root-only hash-guarded swap of the isolated WeChat service's one JS engine.

The caller owns orchestration/recovery. This helper never restarts a service,
reads environment, opens a DB, changes directory permissions or deploys Python.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
import uuid

TARGET = '469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238'
PREVIOUS = '9d88e2716134355b1388a98f9a36679e3f68f370c6cb00e4501d4cf8cdf3758e'
ARTIFACTS = Path('/home/ubuntu/line-game/.deploy-artifacts')
RUN = ARTIFACTS / 'web-current-sync-20261023-r2'


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def regular(path):
    info = path.lstat()
    assert stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and path.resolve() == path
    return info


def check_lock(service, receipt_path, owner_pid):
    assert receipt_path == RUN / 'profile-lock.json'
    regular(receipt_path)
    receipt = json.loads(receipt_path.read_text())
    lock = service.parent / '.wechat-profile-activation.lock'
    assert receipt['status'] == 'ACQUIRED_PROFILE_EXCLUSIVE_FILE_LOCK'
    assert receipt['path'] == str(lock) and receipt['ownerPid'] == owner_pid
    info = regular(lock)
    assert (info.st_dev, info.st_ino) == (receipt['device'], receipt['inode'])
    assert sha(lock) == receipt['sha256']
    payload = json.loads(lock.read_text())
    assert payload['pid'] == owner_pid and payload['runDirectory'] == str(RUN)


def replace_one(target, source, expected_before, expected_after, recheck):
    """Testable low-level operation; validate ownership and hashes again at swap."""
    before = regular(target)
    regular(source)
    data = source.read_bytes()
    assert hashlib.sha256(data).hexdigest() == expected_after
    assert sha(target) == expected_before
    recheck()
    pending = target.with_name('.GameEngine.current-sync-' + uuid.uuid4().hex + '.pending')
    descriptor = os.open(pending, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_NOFOLLOW', 0), 0o600)
    owned = os.fstat(descriptor)
    swapped = False
    try:
        if hasattr(os, 'fchown'):
            os.fchown(descriptor, before.st_uid, before.st_gid)
        os.fchmod(descriptor, stat.S_IMODE(before.st_mode))
        remaining = memoryview(data)
        while remaining:
            count = os.write(descriptor, remaining)
            assert count > 0
            remaining = remaining[count:]
        os.fsync(descriptor)
        current = regular(target)
        assert (current.st_dev, current.st_ino) == (before.st_dev, before.st_ino)
        assert (current.st_uid, current.st_gid, stat.S_IMODE(current.st_mode)) == (before.st_uid, before.st_gid, stat.S_IMODE(before.st_mode))
        assert sha(target) == expected_before and sha(pending) == expected_after
        recheck()
        os.close(descriptor); descriptor = None
        os.replace(pending, target)
        swapped = True
        directory = os.open(target.parent, os.O_RDONLY | getattr(os, 'O_DIRECTORY', 0))
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
        after = regular(target)
        assert sha(target) == expected_after
        assert (after.st_uid, after.st_gid, stat.S_IMODE(after.st_mode)) == (before.st_uid, before.st_gid, stat.S_IMODE(before.st_mode))
        return {'status': 'ATOMIC_ENGINE_REPLACED', 'beforeSha256': expected_before,
                'afterSha256': expected_after, 'uid': after.st_uid, 'gid': after.st_gid,
                'mode': oct(stat.S_IMODE(after.st_mode)), 'oldInode': before.st_ino,
                'newInode': after.st_ino, 'serviceRestarted': False, 'databaseModified': False}
    finally:
        if descriptor is not None:
            os.close(descriptor)
        if not swapped and pending.exists():
            pending_info = pending.lstat()
            if (pending_info.st_dev, pending_info.st_ino) == (owned.st_dev, owned.st_ino):
                pending.unlink()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--service-root', type=Path, required=True)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--expected-before', required=True)
    parser.add_argument('--expected-after', required=True)
    parser.add_argument('--lock-receipt', type=Path, required=True)
    parser.add_argument('--owner-pid', type=int, required=True)
    args = parser.parse_args()
    assert sys.platform == 'linux' and os.geteuid() == 0
    service = args.service_root
    assert service.is_absolute() and service.resolve() == service and ARTIFACTS in service.parents
    assert args.source.is_absolute() and RUN in args.source.parents
    assert {args.expected_before, args.expected_after} == {TARGET, PREVIOUS}
    assert args.owner_pid > 0
    result = replace_one(service / 'web/web前端/GameEngine.js', args.source,
                         args.expected_before, args.expected_after,
                         lambda: check_lock(service, args.lock_receipt, args.owner_pid))
    print(json.dumps(result))


if __name__ == '__main__':
    main()
