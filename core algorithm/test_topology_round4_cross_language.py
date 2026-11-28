from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'web' / 'web后端'))
from board_topology import compile_board, trace_ray, TopologyMatch
from board_validation import canonicalize_board_definition


class Round4DirectionContract(unittest.TestCase):
    def test_full_atlas_ray_cross_language(self):
        fixture = ROOT / 'web' / 'web前端' / 'tests' / 'fixtures' / 'topology-round4-cross-language.mjs'
        cases = json.loads(subprocess.check_output(['node', str(fixture)], cwd=ROOT, text=True, encoding='utf-8'))
        self.assertEqual(len(cases), 8)
        for case in cases:
            definition = case['definition']
            name = definition['topology'].get('preset')
            strategy = definition['topology']['movementStrategy']
            with self.subTest(preset=name, strategy=strategy):
                board = compile_board(definition)
                self.assertEqual(board.board_hash, case['boardHash'])
                self.assertEqual(list(board.vertex_links), case['vertexLinks'])
                self.assertEqual(board.euler_characteristic, case['eulerCharacteristic'])
                self.assertEqual(board.boundary_components, case['boundaryCount'])
                backend = canonicalize_board_definition(definition)
                self.assertTrue(backend['ok'], backend.get('errors'))
                self.assertEqual(backend['boardHash'], case['boardHash'])
                for trace in case['traces']:
                    actual = trace_ray(board, trace['position'], trace['from'], trace['direction'])
                    self.assertEqual(actual, trace['result'], (name, strategy, trace['direction']))
                with self.assertRaisesRegex(ValueError, 'HEADLESS_UNSUPPORTED'):
                    TopologyMatch(definition)


if __name__ == '__main__':
    unittest.main()
