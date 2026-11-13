"""Extend the existing guarded legacy transaction with one exact absent file."""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import signal
import time

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('legacy_unified', HERE / 'activate_legacy_unified_release.py')
unified = importlib.util.module_from_spec(spec)
spec.loader.exec_module(unified)
legacy, base, require = unified.legacy, unified.base, unified.require
spec = importlib.util.spec_from_file_location('legacy_drain', HERE / 'legacy_websocket_drain.py')
drain = importlib.util.module_from_spec(spec)
spec.loader.exec_module(drain)
ADDITION = 'web/tools/generate_online_roots.mjs'
PAUSED_CONFIG_SHA256 = '256ad649df98922b68bff021ea0911faaff8f931c85606b2dbea56ff52b27cb5'


class Adapter(unified.Adapter):
    def __init__(self, manifest, payload, run_dir, frontend, node, executing=False, drain_run=None):
        require(set(manifest.get('additions', {})) == {ADDITION}, 'ONLY_REVIEWED_ADDITION_ALLOWED')
        self.addition = manifest['additions'][ADDITION]
        require(set(self.addition) == {'beforeSha256', 'sha256'}, 'ADDITION_CONTRACT')
        before, after = self.addition['beforeSha256'], self.addition['sha256']
        require((before is None) != (after is None)
            and all(value is None or isinstance(value, str) and re.fullmatch(r'[a-f0-9]{64}', value)
                for value in (before, after)), 'EXACT_ABSENT_TO_PRESENT_TRANSITION_REQUIRED')
        self.executing, self.drain_run = executing, drain_run
        self.pending_added = {}
        self.addition_path = base.safe_path(legacy.LIVE / ADDITION, exists=before is not None)
        self.check_addition(before)
        self.addition_before = self.addition_path.read_bytes() if before is not None else None
        super().__init__(manifest, payload, run_dir, frontend, node)

    def check_addition(self, expected):
        if expected is None:
            require(not self.addition_path.exists() and not self.addition_path.is_symlink(), 'ADDITION_EXPECTED_ABSENT')
        else:
            base.regular(base.safe_path(self.addition_path))
            require(base.sha(self.addition_path.read_bytes()) == expected, 'ADDITION_SOURCE_DRIFT')

    def guard(self):
        super().guard()
        if self.addition_path.exists() or self.addition_path.is_symlink():
            base.regular(base.safe_path(self.addition_path))
            require(base.sha(self.addition_path.read_bytes()) in self.addition.values(), 'UNOWNED_ADDITION_DRIFT')

    def check_payload(self):
        super().check_payload()
        candidate = self.addition['sha256']
        source = self.payload / ADDITION
        if candidate is not None:
            base.regular(base.safe_path(source))
            require(base.sha(source.read_bytes()) == candidate, 'ADDITION_PAYLOAD_DRIFT')
        for role, path in self.pending_added.items():
            if path is not None and path.exists():
                key = 'sha256' if role == 'candidate' else 'beforeSha256'
                require(base.sha(path.read_bytes()) == self.addition[key], 'ADDITION_STAGING_DRIFT')

    def prepare(self):
        super().prepare()
        for role, raw in [('baseline', self.addition_before),
                ('candidate', (self.payload / ADDITION).read_bytes() if self.addition['sha256'] is not None else None)]:
            target = self.run_dir / ('roots-addition-' + role) if raw is not None else None
            if target is not None:
                with target.open('xb') as handle:
                    os.fchown(handle.fileno(), 0, 1000)
                    os.fchmod(handle.fileno(), 0o640)
                    handle.write(raw)
                    handle.flush()
                    os.fsync(handle.fileno())
            self.pending_added[role] = target
        if self.addition['sha256'] is not None:
            staged = self.stage.parent / ADDITION
            staged.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(self.payload / ADDITION, staged)
            os.chown(staged, 0, 1000)
            os.chmod(staged, 0o640)
        rollback = self.run_dir / 'rollback-payload' / ADDITION
        if self.addition_before is not None:
            rollback.parent.mkdir(parents=True, exist_ok=True)
            rollback.write_bytes(self.addition_before)
        self.rollback_doc['additions'] = {ADDITION: {'beforeSha256': self.addition['sha256'],
            'sha256': self.addition['beforeSha256']}}
        (self.run_dir / 'rollback-manifest.json').write_text(json.dumps(self.rollback_doc, indent=2))

    def require_drained(self):
        if not self.executing:
            return
        require(self.drain_run is not None, 'LEGACY_UPGRADE_DRAIN_REQUIRED')
        directory = base.safe_path(self.drain_run)
        receipt = json.loads((directory / 'drain.json').read_text())
        require(receipt.get('status') == 'LEGACY_WS_UPGRADES_PAUSED'
            and receipt.get('beforeSha256') == drain.BEFORE_SHA256
            and receipt.get('afterSha256') == PAUSED_CONFIG_SHA256
            and base.sha(drain.CONFIG.read_bytes()) == PAUSED_CONFIG_SHA256, 'LEGACY_UPGRADE_DRAIN_NOT_ACTIVE')
        snapshot = drain.connection_snapshot()
        receipt.update(lastConnectionCheck=snapshot, lastConnectionCheckAtEpoch=time.time())
        (directory / 'drain.json').write_text(json.dumps(receipt, indent=2) + '\n')
        require(snapshot['active8000'] == 0, 'LEGACY_EXISTING_CONNECTIONS_STILL_ACTIVE')

    def before_stop(self):
        super().before_stop()
        self.check_addition(self.addition['beforeSha256'])
        self.require_drained()

    def stop(self):
        self.require_drained()
        super().stop()

    def replace(self, role):
        super().replace(role)
        self.guard()
        desired = self.addition['sha256' if role == 'candidate' else 'beforeSha256']
        if desired is None:
            if self.addition_path.exists():
                base.regular(base.safe_path(self.addition_path))
                require(base.sha(self.addition_path.read_bytes()) in self.addition.values(), 'UNOWNED_ADDITION_DRIFT')
                self.addition_path.unlink()
        elif not self.addition_path.exists() or base.sha(self.addition_path.read_bytes()) != desired:
            pending = self.pending_added[role]
            require(pending is not None and base.sha(pending.read_bytes()) == desired, 'ADDITION_STAGING_DRIFT')
            os.replace(pending, self.addition_path)
        base.fsync_directory(self.addition_path.parent)
        self.check_addition(desired)

    def verify(self, role):
        super().verify(role)
        self.check_addition(self.addition['sha256' if role == 'candidate' else 'beforeSha256'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('manifest', 'payload', 'run-dir', 'frontend'):
        parser.add_argument('--' + name, type=Path, required=True)
    parser.add_argument('--manifest-sha256', required=True)
    parser.add_argument('--node', required=True)
    parser.add_argument('--drain-run', type=Path)
    parser.add_argument('--check-only', action='store_true')
    parser.add_argument('--execute', action='store_true')
    args = parser.parse_args()
    require(args.check_only != args.execute, 'CHOOSE_CHECK_ONLY_OR_EXECUTE')
    raw = args.manifest.read_bytes()
    require(base.sha(raw) == args.manifest_sha256, 'LEGACY_MANIFEST_HASH_MISMATCH')
    for sig in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
        signal.signal(sig, lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))
    adapter = Adapter(json.loads(raw), args.payload, args.run_dir, args.frontend, args.node,
        executing=args.execute, drain_run=args.drain_run)
    result = {'status': 'STARTING', 'databaseRestored': False}
    try:
        if args.check_only:
            adapter.acquire()
            try:
                adapter.prepare(); adapter.preflight(); adapter.before_stop()
                result = {'status': 'PASS_LEGACY_FIVE_FILE_PREFLIGHT'}
            finally:
                adapter.release()
        else:
            result = legacy.transact(adapter)
            result['status'] = 'ACTIVATED_LEGACY_FIVE_FILE_RELEASE'
        result.update(databaseRestored=False, changedFiles=[*legacy.TARGETS, ADDITION],
            manifestSha256=args.manifest_sha256, rollbackManifestSha256=base.sha((adapter.run_dir / 'rollback-manifest.json').read_bytes()),
            rollbackPayload=str(adapter.run_dir / 'rollback-payload'))
    except BaseException as error:
        result = {'status': 'FAILED_INSPECT_TRANSACTION', 'errorType': type(error).__name__,
            'errorCode': str(error) if isinstance(error, base.GateError) else 'DETAILS_OMITTED',
            'databaseRestored': False}
        raise
    finally:
        (adapter.run_dir / 'activation.json').write_text(json.dumps(result, indent=2))
    print(json.dumps(result))


if __name__ == '__main__':
    main()
