"""Exercise real file swaps/failures locally; POSIX metadata on Linux only."""
import hashlib
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('replace_engine', Path(__file__).with_name('replace-wechat-engine.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class EngineSwapTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name).resolve()
        self.target = self.root / 'GameEngine.js'
        self.source = self.root / 'source.js'
        self.target.write_bytes(b'old engine')
        self.source.write_bytes(b'new engine')
        self.old = module.sha(self.target)
        self.new = module.sha(self.source)
        if os.name == 'nt':
            # Windows cannot open a directory for POSIX fsync or fchmod a fd.
            # Keep actual file creation/rename/hash/cleanup, substituting only
            # those platform calls. Linux executes the real calls unchanged.
            real_open = os.open
            def compatible_open(path, flags, *args):
                if Path(path) == self.root:
                    return real_open(self.root / 'directory-fsync-placeholder', os.O_CREAT | os.O_RDWR, 0o600)
                return real_open(path, flags, *args)
            self.enterContext(patch.object(module.os, 'open', side_effect=compatible_open))
            self.enterContext(patch.object(module.os, 'fchmod', create=True))

    def invoke(self, recheck=lambda: None):
        return module.replace_one(self.target, self.source, self.old, self.new, recheck)

    def assert_no_pending(self):
        self.assertEqual(list(self.root.glob('.GameEngine.current-sync-*.pending')), [])

    def test_success_and_reverse_swap(self):
        result = self.invoke()
        self.assertEqual(result['status'], 'ATOMIC_ENGINE_REPLACED')
        self.assertEqual(self.target.read_bytes(), b'new engine')
        self.source.write_bytes(b'old engine')
        module.replace_one(self.target, self.source, self.new, self.old, lambda: None)
        self.assertEqual(self.target.read_bytes(), b'old engine')
        self.assert_no_pending()

    def test_rejects_changed_expected_source(self):
        self.source.write_bytes(b'other engine')
        with self.assertRaises(AssertionError):
            self.invoke()
        self.assertEqual(self.target.read_bytes(), b'old engine')
        self.assert_no_pending()

    def test_changed_lock_before_swap_leaves_old_file(self):
        attempts = []
        def recheck():
            attempts.append(True)
            if len(attempts) == 2:
                raise AssertionError('lock changed')
        with self.assertRaises(AssertionError):
            self.invoke(recheck)
        self.assertEqual(self.target.read_bytes(), b'old engine')
        self.assert_no_pending()

    def test_failed_rename_cleans_only_owned_pending(self):
        other = self.root / '.GameEngine.current-sync-unowned.pending'
        other.write_bytes(b'unowned')
        with patch.object(module.os, 'replace', side_effect=OSError('rename failed')):
            with self.assertRaises(OSError):
                self.invoke()
        self.assertEqual(self.target.read_bytes(), b'old engine')
        self.assertEqual(other.read_bytes(), b'unowned')
        self.assertEqual(list(self.root.glob('.GameEngine.current-sync-*.pending')), [other])

    def test_error_after_swap_requires_hash_based_parent_recovery(self):
        real_fsync = os.fsync
        calls = []
        def fault(descriptor):
            calls.append(True)
            if len(calls) == 2:
                raise OSError('directory fsync failed after swap')
            return real_fsync(descriptor)
        with patch.object(module.os, 'fsync', side_effect=fault):
            with self.assertRaises(OSError):
                self.invoke()
        self.assertEqual(self.target.read_bytes(), b'new engine')
        self.assert_no_pending()


if __name__ == '__main__':
    unittest.main()
