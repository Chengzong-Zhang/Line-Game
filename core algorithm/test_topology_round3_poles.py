from __future__ import annotations
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'web' / 'web后端'))
from board_topology import compile_board, TopologyMatch
from board_validation import canonicalize_board_definition

class Round3Contract(unittest.TestCase):
    def test_compiler_hash_and_headless_boundary(self):
        script = ROOT / 'web' / 'web前端' / 'tests' / 'verify-topology-round3-poles.mjs'
        cases = json.loads(subprocess.check_output(['node', str(script), '--fixtures-json'], cwd=ROOT, text=True, encoding='utf-8'))
        for case in cases:
            definition = case['definition']
            with self.subTest(preset=definition['topology'].get('preset')):
                board = compile_board(definition)
                self.assertEqual(board.board_hash, case['boardHash'])
                self.assertEqual(list(board.vertex_links), case['vertexLinks'])
                self.assertEqual(board.euler_characteristic, case['eulerCharacteristic'])
                self.assertEqual(board.boundary_components, case['boundaryCount'])
                backend = canonicalize_board_definition(definition)
                self.assertTrue(backend['ok'], backend.get('errors'))
                self.assertEqual(backend['boardHash'],case['boardHash'])
                with self.assertRaisesRegex(ValueError, 'HEADLESS_UNSUPPORTED'):
                    TopologyMatch(definition)

if __name__ == '__main__': unittest.main()
