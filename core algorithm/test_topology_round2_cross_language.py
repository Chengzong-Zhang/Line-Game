from __future__ import annotations
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'web' / 'web后端'))
from board_validation import canonicalize_board_definition, canonicalize_topology_room_settings
from board_topology import compile_board, canonicalize_board, TopologyMatch

class Round2CrossLanguage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        fixture = ROOT / 'web' / 'web前端' / 'tests' / 'fixtures' / 'board-topology-round2-cross-language.mjs'
        cls.cases = json.loads(subprocess.check_output(['node', str(fixture)], cwd=ROOT, text=True, encoding='utf-8'))

    def test_web_python_backend_contract(self):
        for case in self.cases:
            with self.subTest(hash=case['boardHash']):
                definition = case['definition']
                board = compile_board(definition)
                self.assertEqual(canonicalize_board(definition)['definition'], definition)
                self.assertEqual(board.board_hash, case['boardHash'])
                self.assertEqual(list(board.vertex_links), case['vertexLinks'])
                self.assertEqual(sorted(board.special_vertex_ids), case['specialVertices'])
                self.assertEqual({k:list(v) for k,v in board.starting_roots.items()}, case['startingRoots'])
                self.assertEqual(board.euler_characteristic, case['eulerCharacteristic'])
                backend = canonicalize_board_definition(definition)
                self.assertTrue(backend['ok'], backend.get('errors'))
                self.assertEqual(backend['definition'], definition)
                self.assertEqual(backend['boardHash'], case['boardHash'])
                room = canonicalize_topology_room_settings({'rulesVersion':'surface-v1','boardShape':'custom','boardDefinition':definition}, ['BLACK','WHITE'])
                self.assertTrue(room['ok'], room.get('errors'))
                self.assertEqual(room['definition']['startingVertices'], definition['startingVertices'])
                self.assertEqual(room['boardHash'], case['boardHash'])

    def test_headless_explicitly_rejects_array_roots(self):
        with self.assertRaisesRegex(ValueError, 'MULTI_ROOT_HEADLESS_UNSUPPORTED'):
            TopologyMatch(self.cases[0]['definition'])
        with self.assertRaisesRegex(ValueError, 'SPECIAL_LINK_HEADLESS_UNSUPPORTED'):
            TopologyMatch(self.cases[2]['definition'])

if __name__ == '__main__': unittest.main()
