"""Exercise the trainer's atomic-write implementation without importing Torch.

The trainer/controller sources are never modified: this AST-extracts the
actual trainer atomic function and writes only unique test files under
working/tmp. A real Windows sharing handle test complements injected errors.
"""
import ast
import ctypes
import errno
import os
import tempfile
import threading
import time
import types
import unittest
import uuid
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
def actual_atomic(os_api, time_api):
    path = REPO / 'web/tools/train_native_policy_value_v1.py'
    tree = ast.parse(path.read_text(encoding='utf-8'), filename=str(path))
    names = {'TransientCheckpointIOError', 'atomic'}
    nodes = [node for node in tree.body if isinstance(node, (ast.FunctionDef, ast.ClassDef)) and node.name in names]
    if {node.name for node in nodes} != names:
        raise ValueError('Trainer atomic implementation not found')
    scope = {'os': os_api, 'time': time_api, 'uuid': uuid}
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(path), 'exec'), scope)
    return scope['atomic'], scope['TransientCheckpointIOError'], tree


def win_error(code):
    error = PermissionError(errno.EACCES, 'simulated Windows replacement failure')
    error.winerror = code
    return error


class AtomicPatchTests(unittest.TestCase):
    def setUp(self):
        scratch_path = REPO / 'working/tmp'
        scratch_path.mkdir(parents=True, exist_ok=True)
        scratch = scratch_path.resolve(strict=True)
        self.assertIn(REPO.resolve(), scratch.parents)
        self.root = Path(tempfile.mkdtemp(prefix='native-atomic-io-fixture-', dir=scratch)).resolve()
        self.assertIn(scratch, self.root.parents)
        self.target = self.root / 'progress.json'
        self.old, self.new = b'old evidence\n', b'new committed bytes\x00\n'
        self.target.write_bytes(self.old)

    def tearDown(self):
        # Keep even rejected temporary writes as inspectable local evidence.
        print(f'atomic_fixture_root={self.root}', flush=True)

    def api(self, replace, *, platform='nt', sleep=lambda _: None):
        return actual_atomic(types.SimpleNamespace(name=platform, replace=replace, fsync=os.fsync),
                             types.SimpleNamespace(sleep=sleep))

    def test_two_sharing_failures_then_success_reuses_fsynced_temp(self):
        for code in (5, 32, 33):
            with self.subTest(winerror=code):
                self.target.write_bytes(self.old)
                calls, pauses = [], []
                def replace(source, target):
                    calls.append(Path(source))
                    self.assertEqual(Path(source).read_bytes(), self.new)
                    self.assertEqual(Path(target).read_bytes(), self.old)
                    if len(calls) <= 2:
                        raise win_error(code)
                    os.replace(source, target)
                atomic, _, _ = self.api(replace, sleep=pauses.append)
                atomic(self.target, self.new)
                self.assertEqual(len(calls), 3)
                self.assertEqual(len(set(calls)), 1)
                self.assertEqual(pauses, [.01, .02])
                self.assertEqual(self.target.read_bytes(), self.new)
                self.assertFalse(calls[0].exists())

    def test_exhaustion_preserves_old_and_temp(self):
        for code in (5, 32, 33):
            with self.subTest(winerror=code):
                calls, pauses = [], []
                def replace(source, target):
                    calls.append(Path(source)); raise win_error(code)
                atomic, transient, _ = self.api(replace, sleep=pauses.append)
                with self.assertRaises(transient) as caught:
                    atomic(self.target, self.new)
                self.assertEqual(getattr(caught.exception.__cause__, 'winerror', None), code)
                self.assertEqual(len(calls), 8); self.assertEqual(len(set(calls)), 1)
                self.assertEqual(len(pauses), 7); self.assertAlmostEqual(sum(pauses), .28)
                self.assertEqual(self.target.read_bytes(), self.old); self.assertEqual(calls[0].read_bytes(), self.new)

    def test_other_errors_and_non_windows_fail_immediately(self):
        for platform, code in (('nt', 87), ('posix', 5)):
            with self.subTest(platform=platform, code=code):
                calls, pauses = [], []
                def replace(source, target):
                    calls.append(Path(source)); raise win_error(code)
                atomic, _, _ = self.api(replace, platform=platform, sleep=pauses.append)
                with self.assertRaises(PermissionError) as caught:
                    atomic(self.target, self.new)
                self.assertEqual(caught.exception.winerror, code)
                self.assertEqual(len(calls), 1); self.assertEqual(pauses, [])
                self.assertEqual(self.target.read_bytes(), self.old); self.assertEqual(calls[0].read_bytes(), self.new)

    @unittest.skipUnless(os.name == 'nt', 'Actual Win32 sharing handle requires Windows')
    def test_real_windows_reader_releases_then_replace_succeeds(self):
        kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        kernel.CreateFileW.argtypes = [ctypes.c_wchar_p, ctypes.c_uint32, ctypes.c_uint32, ctypes.c_void_p,
                                       ctypes.c_uint32, ctypes.c_uint32, ctypes.c_void_p]
        kernel.CreateFileW.restype = ctypes.c_void_p
        kernel.CloseHandle.argtypes = [ctypes.c_void_p]; kernel.CloseHandle.restype = ctypes.c_int
        # GENERIC_READ, SHARE_READ|SHARE_WRITE, OPEN_EXISTING; deliberately no SHARE_DELETE.
        handle = kernel.CreateFileW(str(self.target), 0x80000000, 0x1 | 0x2, None, 3, 0x80, None)
        self.assertNotEqual(handle, ctypes.c_void_p(-1).value, f'CreateFileW: {ctypes.get_last_error()}')
        rejected = threading.Event(); failures = []
        def release():
            rejected.wait(2); time.sleep(.03); kernel.CloseHandle(handle)
        thread = threading.Thread(target=release, daemon=True); thread.start()
        def replace(source, target):
            try:
                os.replace(source, target)
            except OSError as exc:
                failures.append(getattr(exc, 'winerror', None)); rejected.set(); raise
        atomic, _, _ = self.api(replace, sleep=time.sleep)
        try:
            atomic(self.target, self.new)
        finally:
            rejected.set(); thread.join(timeout=3)
        self.assertTrue(failures, 'Expected at least one real denied replacement while handle was held')
        self.assertTrue(all(code in (5, 32, 33) for code in failures), failures)
        self.assertEqual(self.target.read_bytes(), self.new)
        print(f'real_windows_replace_failures={failures}', flush=True)

    def test_exit_marker_and_controller_propagation_are_present(self):
        _, _, tree = self.api(os.replace)
        handlers = [node for node in ast.walk(tree) if isinstance(node, ast.ExceptHandler)
                    and isinstance(node.type, ast.Name) and node.type.id == 'TransientCheckpointIOError']
        self.assertEqual(len(handlers), 1)
        handler = ast.unparse(handlers[0])
        self.assertIn('TransientCheckpointIOError:', handler); self.assertIn('sys.exit(77)', handler)
        controller = (REPO / 'web/tools/train-native-policy-value-v1.mjs').read_text(encoding='utf-8')
        self.assertIn('outcome.code===77 && outcome.stdout.length===0', controller)
        self.assertIn('^TransientCheckpointIOError:', controller)
        self.assertIn("return {status:'RETRYABLE_IO',exitCode:77}", controller)


if __name__ == '__main__':
    unittest.main()
