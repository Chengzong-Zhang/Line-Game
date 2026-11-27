"""Independent Python-to-Web compiler and territory contract witnesses.

The fixture is emitted by the Node Web implementation in a separate process.
This deliberately checks shared definitions rather than importing a second
copy of the JavaScript rules.  It is limited to BoardDefinition/Compiler and
the discrete-territory contract; seam-ray, attack/cut, and complete state
codec parity have their own outstanding scope.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
import shutil
import subprocess
import unittest

from board_topology import (
    TopologyMatch,
    canonicalize_board,
    compile_board,
    compute_territory,
    enumerate_connections,
)


REPOSITORY_ROOT = Path(__file__).resolve().parents[1]
FIXTURE_SCRIPT = REPOSITORY_ROOT / "web" / "web前端" / "tests" / "fixtures" / "board-topology-cross-language-v1.mjs"


def _node_fixture() -> dict:
    node = shutil.which("node")
    if node is None:
        raise unittest.SkipTest("Node.js is required for the cross-language topology contract test.")
    completed = subprocess.run(
        [node, str(FIXTURE_SCRIPT)],
        cwd=REPOSITORY_ROOT,
        capture_output=True,
        check=False,
        text=True,
        encoding="utf-8",
        errors="strict",
    )
    if completed.returncode:
        raise AssertionError("Web fixture export failed:\n" + completed.stderr)
    try:
        return json.loads(completed.stdout)
    except json.JSONDecodeError as error:
        raise AssertionError("Web fixture did not emit one JSON document:\n" + completed.stdout) from error


def _python_structure(definition: dict) -> dict:
    board = compile_board(definition)
    canonical_definition = canonicalize_board(definition)["definition"]
    return {
        "definition": canonical_definition,
        "boardHash": board.board_hash,
        "canonicalVertices": [
            {"id": canonical_id, "sourceVertexIds": list(board.canonical_members[canonical_id])}
            for canonical_id in board.canonical_vertices
        ],
        "rawVertexToCanonical": dict(board.vertex_to_canonical),
        "sampleIds": list(board.sample_ids),
        "sampleWeights": dict(board.sample_weights),
        "sampleAdjacency": {
            canonical_id: sorted(neighbors)
            for canonical_id, neighbors in board.sample_adjacency.items()
        },
        "realBoundarySampleIds": sorted(board.real_boundary_vertex_ids),
        "realBoundaryEdgeClassIds": sorted(board.real_boundary_edge_ids),
        # Python exposes the count rather than the component members; the
        # boundary membership above prevents a count-only comparison.
        "boundaryComponentCount": board.boundary_components,
        "eulerCharacteristic": board.euler_characteristic,
        "orientable": board.orientable,
    }


def _python_territory(definition: dict, position: dict, player_id: str) -> dict:
    result = compute_territory(compile_board(definition), position, player_id)
    components = sorted((
        {
            "sampleIds": sorted(component["sampleIds"]),
            "weight": component["weight"],
            "touchesRealBoundary": component["touchesRealBoundary"],
            "containsEnemy": component["containsEnemy"],
            "counted": component["counted"],
        }
        for component in result["components"]
    ), key=lambda item: "|".join(item["sampleIds"]))
    return {
        "area": result["area"],
        "ownedSampleIds": sorted(result["ownedSampleIds"]),
        "enclosedSampleIds": sorted(result["enclosedSampleIds"]),
        "components": components,
    }


class CrossLanguageTopologyContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.fixture = _node_fixture()

    def test_board_definition_compiler_contract_matches_web(self) -> None:
        self.assertEqual(self.fixture["contractVersion"], "board-topology-v1")
        expected_surfaces = {
            "cylinder": (2, 0, True),
            "mobius": (1, 0, False),
            "torus": (0, 0, True),
            "klein-bottle": (0, 0, False),
        }
        for witness in self.fixture["cases"]:
            with self.subTest(witness=witness["id"]):
                actual = _python_structure(witness["definition"])
                self.assertEqual(actual["definition"], witness["definition"])
                self.assertEqual(actual["boardHash"], witness["boardHash"])
                self.assertEqual(actual["canonicalVertices"], witness["canonicalVertices"])
                self.assertEqual(actual["rawVertexToCanonical"], witness["rawVertexToCanonical"])
                self.assertEqual(actual["sampleIds"], witness["sampleIds"])
                self.assertEqual(actual["sampleWeights"], witness["sampleWeights"])
                self.assertEqual(actual["sampleAdjacency"], witness["sampleAdjacency"])
                self.assertEqual(actual["realBoundarySampleIds"], witness["realBoundarySampleIds"])
                self.assertEqual(actual["realBoundaryEdgeClassIds"], witness["realBoundaryEdgeClassIds"])
                self.assertEqual(actual["boundaryComponentCount"], len(witness["boundaryComponents"]))
                self.assertEqual(actual["eulerCharacteristic"], witness["eulerCharacteristic"])
                self.assertEqual(actual["orientable"], witness["orientable"])
                if witness["id"] in expected_surfaces:
                    self.assertEqual(
                        (actual["boundaryComponentCount"], actual["eulerCharacteristic"], actual["orientable"]),
                        expected_surfaces[witness["id"]],
                    )

    def test_discrete_territory_contract_matches_web_and_hand_examples(self) -> None:
        expected_areas = {
            "planar-donut-without-enemy": 7,
            "planar-donut-with-enemy": 6,
            "closed-torus-without-enemy": None,
            "closed-torus-with-enemy": 0,
        }
        for witness in self.fixture["territoryCases"]:
            with self.subTest(witness=witness["id"]):
                actual = _python_territory(witness["definition"], witness["position"], witness["playerId"])
                self.assertEqual(actual, witness["result"])
                expected_area = expected_areas[witness["id"]]
                if expected_area is None:
                    expected_area = len(compile_board(witness["definition"]).sample_ids)
                self.assertEqual(actual["area"], expected_area)

    def test_missing_starts_freeze_to_the_same_cross_language_identity(self) -> None:
        """Web and Python materialize omitted starts into board gameplay identity."""
        witness = self.fixture["defaultStartWitness"]
        python_match = TopologyMatch(witness["inputDefinition"])
        self.assertEqual(python_match.starting_vertices, witness["selectedStarts"])
        self.assertEqual(python_match.board.definition, witness["boardDefinition"])
        self.assertEqual(python_match.board.board_hash, witness["boardHash"])

    def test_web_generated_seam_path_is_independently_reproduced_and_restore_is_strict(self) -> None:
        """A frozen Web seam witness must match Python's bounded ray reference."""
        witness = self.fixture["seamPathWitness"]
        match = TopologyMatch(witness["definition"])
        self.assertEqual(match.board.board_hash, witness["boardHash"])
        self.assertEqual(match.starting_vertices["BLACK"], witness["existingVertexId"])

        reproduced = [
            path for path in enumerate_connections(
                match.board,
                {"coverageByPlayer": {"BLACK": [witness["existingVertexId"]]}},
                witness["newVertexId"],
                "BLACK",
            )
            if path["pathId"] == witness["path"]["pathId"]
        ]
        self.assertEqual(reproduced, [witness["path"]])

        action = match.apply_move(witness["newVertexId"], verified_paths=[witness["path"]])
        self.assertEqual(action["paths"][0]["pathId"], witness["path"]["pathId"])
        self.assertGreater(len(action["paths"][0]["seamCrossings"]), 0)

        exported = match.export_state()
        self.assertEqual(TopologyMatch.restore_state(exported).export_state(), exported)

        unknown_occurrence = copy.deepcopy(exported)
        unknown_occurrence["logicPaths"]["BLACK"][0]["edgeOccurrences"] = ["not:a:real:edge"]
        with self.assertRaisesRegex(ValueError, "UNKNOWN_EDGE_OCCURRENCE"):
            TopologyMatch.restore_state(unknown_occurrence)

        invalid_direction = copy.deepcopy(exported)
        invalid_direction["logicPaths"]["BLACK"][0]["directionState"] = 6
        with self.assertRaisesRegex(ValueError, "INVALID_DIRECTION_STATE"):
            TopologyMatch.restore_state(invalid_direction)

        discontinuous = copy.deepcopy(exported)
        path = discontinuous["logicPaths"]["BLACK"][0]
        board = compile_board(witness["definition"])
        non_neighbor = next(
            vertex for vertex in board.sample_ids
            if vertex != path["vertices"][0] and vertex not in board.adjacency[path["vertices"][0]]
        )
        path["vertices"] = [path["vertices"][0], non_neighbor, *path["vertices"][2:]]
        with self.assertRaisesRegex(ValueError, "PATH_DISCONTINUITY"):
            TopologyMatch.restore_state(discontinuous)


if __name__ == "__main__":
    unittest.main()
