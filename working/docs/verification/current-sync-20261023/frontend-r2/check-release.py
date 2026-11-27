"""Reuse the frozen verifier implementation against the independent r2 directory."""
import importlib.util
from pathlib import Path
import sys

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[4]
EVIDENCE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('current_sync_frontend_r1_checker', EVIDENCE.parent / 'frontend/check-release.py')
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)
checker.ROOT, checker.EVIDENCE = ROOT, EVIDENCE
checker.BUNDLE = ROOT / 'local_artifacts/current-sync-20261023/frontend-r2'
checker.CANDIDATE = checker.BUNDLE / 'candidate'
checker.SOURCE = ROOT / 'web/web前端'

if __name__ == '__main__':
    checker.main()
