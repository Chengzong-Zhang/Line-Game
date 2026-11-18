"""Windows-only helper for the bounded real progress-file sharing violation test."""
import ctypes
from ctypes import wintypes
import json
import os
import sys
import time

if len(sys.argv) == 4 and sys.argv[1] == '--compare':
    import torch
    import train_native_policy_value_v1 as trainer
    from verify_native_policy_value_training_v1 import assert_tree_equal
    import unittest
    from pathlib import Path
    left, right = map(Path, sys.argv[2:])
    env = trainer.read_sealed(left)
    one = trainer._load_checkpoint(left, env['identity'], 6)
    two = trainer._load_checkpoint(right, env['identity'], 6)
    assert_tree_equal(unittest.TestCase(), one, two)
    print('FULL_STATE_EQUAL', flush=True)
    sys.exit(0)

path, deadline = sys.argv[1], int(sys.argv[2])
if os.name != 'nt':
    raise RuntimeError('Windows sharing test only')
k = ctypes.WinDLL('kernel32', use_last_error=True)
k.CreateFileW.argtypes = (wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID,
                          wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE)
k.CreateFileW.restype = wintypes.HANDLE
k.CloseHandle.argtypes = (wintypes.HANDLE,)
k.CloseHandle.restype = wintypes.BOOL
invalid = ctypes.c_void_p(-1).value
print('READY', flush=True)
while time.time() * 1000 < deadline:
    try:
        with open(path, encoding='utf-8') as f:
            progress = json.load(f)
        if progress.get('stage') != 'train' or progress.get('status') != 'RUNNING':
            time.sleep(.002)
            continue
        # FILE_SHARE_READ | FILE_SHARE_WRITE; deliberately omit DELETE.
        handle = k.CreateFileW(path, 0x80000000, 3, None, 3, 0x80, None)
        if handle == invalid:
            time.sleep(.002)
            continue
        try:
            print('LOCKED', flush=True)
            time.sleep(.9)
        finally:
            k.CloseHandle(handle)
        print('UNLOCKED', flush=True)
        sys.exit(0)
    except (FileNotFoundError, PermissionError, json.JSONDecodeError):
        time.sleep(.002)
raise TimeoutError('No lockable train-stage progress before deadline')
