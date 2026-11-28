"""Tests for the independent board-definition-v1 Python reference."""

from __future__ import annotations

import copy
import json
import unittest

from board_topology import (
    BoardValidationError,
    TopologyMatch,
    TopologyMatchError,
    canonical_json,
    canonicalize_board,
    compile_board,
    compute_territory,
    enumerate_connections,
    trace_ray,
    trace_straight_segment,
    validate_board_definition,
    validate_board_json,
)


def vertex_id(x: int, y: int) -> str:
    return f"v:{x},{y}"


def make_patch(width: int = 3, height: int = 3, excluded: set[tuple[int, int]] | None = None, family: str = "planar") -> dict:
    excluded = excluded or set()
    has = lambda x, y: 0 <= x <= width and 0 <= y <= height and (x, y) not in excluded
    vertices = [
        {"id": vertex_id(x, y), "coordinate": [x, y]}
        for y in range(height + 1)
        for x in range(width + 1)
        if has(x, y)
    ]
    faces = []
    for y in range(height):
        for x in range(width):
            up = [(x, y), (x + 1, y), (x, y + 1)]
            down = [(x + 1, y), (x + 1, y + 1), (x, y + 1)]
            if all(has(*point) for point in up):
                faces.append({"id": f"u:{x},{y}", "vertices": [vertex_id(*point) for point in up]})
            if all(has(*point) for point in down):
                faces.append({"id": f"d:{x},{y}", "vertices": [vertex_id(*point) for point in down]})
    return {
        "schemaVersion": 1,
        "coordinateSystem": "triangular-axial-v1",
        "topology": {
            "family": family,
            "movementStrategy": "simple-rays-v1",
            "territoryStrategy": "surface-discrete-v1",
            "specialVertexPolicy": "stop",
        },
        "vertices": vertices,
        "faces": faces,
        "seamPairs": [],
        "startingVertices": {"BLACK": vertex_id(0, 0), "WHITE": vertex_id(width, height)},
        "scoring": {"strategy": "canonical-vertices-v1"},
    }


def make_minimal_triangle() -> dict:
    """The fixed cross-language board-hash-v1 witness from the JS contract."""

    return {
        "schemaVersion": 1,
        "coordinateSystem": "triangular-axial-v1",
        "topology": {"family": "planar"},
        "vertices": [
            {"id": vertex_id(0, 0), "coordinate": [0, 0]},
            {"id": vertex_id(1, 0), "coordinate": [1, 0]},
            {"id": vertex_id(0, 1), "coordinate": [0, 1]},
        ],
        "faces": [{
            "id": "u:0,0",
            "vertices": [vertex_id(0, 0), vertex_id(1, 0), vertex_id(0, 1)],
        }],
        "seamPairs": [],
        "scoring": {"strategy": "canonical-vertices-v1"},
    }


def edge_occurrences(definition: dict) -> dict[tuple[str, str], list[str]]:
    occurrences: dict[tuple[str, str], list[str]] = {}
    for face in definition["faces"]:
        for side in range(3):
            left = face["vertices"][side]
            right = face["vertices"][(side + 1) % 3]
            key = tuple(sorted((left, right)))
            occurrences.setdefault(key, []).append(f"{face['id']}:{side}")
    return occurrences


def boundary_occurrence(definition: dict, left: str, right: str) -> str:
    matches = edge_occurrences(definition)[tuple(sorted((left, right)))]
    assert len(matches) == 1
    return matches[0]


def add_horizontal_pairs(definition: dict, endpoint_map: list[int]) -> None:
    width = max(vertex["coordinate"][0] for vertex in definition["vertices"])
    height = max(vertex["coordinate"][1] for vertex in definition["vertices"])
    for x in range(width):
        definition["seamPairs"].append(
            {
                "id": f"horizontal:{x}",
                "edgeOccurrenceA": f"u:{x},0:0",
                "edgeOccurrenceB": f"d:{x},{height - 1}:1",
                "endpointMap": endpoint_map,
            }
        )


def add_vertical_pairs(definition: dict, reverse: bool) -> None:
    width = max(vertex["coordinate"][0] for vertex in definition["vertices"])
    height = max(vertex["coordinate"][1] for vertex in definition["vertices"])
    for y in range(height):
        right_y = height - 1 - y if reverse else y
        definition["seamPairs"].append(
            {
                "id": f"vertical:{y}",
                "edgeOccurrenceA": f"u:0,{y}:2",
                "edgeOccurrenceB": f"d:{width - 1},{right_y}:0",
                "endpointMap": [0, 1] if reverse else [1, 0],
            }
        )


def make_surface(kind: str) -> dict:
    definition = make_patch(3, 3, family="surface")
    definition["startingVertices"] = {"BLACK": vertex_id(1, 1), "WHITE": vertex_id(2, 2)}
    if kind == "cylinder":
        add_vertical_pairs(definition, reverse=False)
    elif kind == "mobius":
        add_vertical_pairs(definition, reverse=True)
    elif kind == "torus":
        add_vertical_pairs(definition, reverse=False)
        add_horizontal_pairs(definition, [1, 0])
    elif kind == "klein":
        add_vertical_pairs(definition, reverse=True)
        add_horizontal_pairs(definition, [1, 0])
    else:
        raise ValueError(kind)
    return definition


class BoardTopologyReferenceTests(unittest.TestCase):
    def test_concave_gap_does_not_skip_missing_lattice_vertex(self) -> None:
        definition = make_patch(5, 3, excluded={(3, 0)})
        checked = validate_board_definition(definition)
        self.assertTrue(checked["ok"], checked["errors"])
        board = compile_board(definition)
        trace = trace_straight_segment(board, vertex_id(2, 0), vertex_id(4, 0))
        self.assertFalse(trace["ok"])
        self.assertEqual(trace["stopReason"], "OUTSIDE_BOARD")
        self.assertEqual(len(trace["vertices"]), 1)

    def test_arbitrary_and_reversed_seams_compile_to_canonical_vertices(self) -> None:
        definition = make_patch(4, 3, family="surface")
        left = boundary_occurrence(definition, vertex_id(0, 0), vertex_id(1, 0))
        right = boundary_occurrence(definition, vertex_id(4, 1), vertex_id(4, 2))
        definition["seamPairs"] = [
            {
                "id": "nonadjacent",
                "edgeOccurrenceA": left,
                "edgeOccurrenceB": right,
                "endpointMap": [1, 0],
            }
        ]
        board = compile_board(definition)
        self.assertLess(len(board.canonical_vertices), len(definition["vertices"]))
        original_boundary_edges = sum(1 for uses in edge_occurrences(definition).values() if len(uses) == 1)
        self.assertEqual(len(board.real_boundary_edge_ids), original_boundary_edges - 2)
        self.assertTrue(board.vertex_to_canonical[vertex_id(0, 0)] in board.canonical_vertices)

    def test_self_duplicate_and_nonboundary_seams_are_rejected(self) -> None:
        definition = make_patch()
        top = boundary_occurrence(definition, vertex_id(0, 0), vertex_id(1, 0))
        side = boundary_occurrence(definition, vertex_id(3, 1), vertex_id(3, 2))
        self_pair = copy.deepcopy(definition)
        self_pair["seamPairs"] = [{
            "id": "self",
            "edgeOccurrenceA": top,
            "edgeOccurrenceB": top,
            "endpointMap": [0, 1],
        }]
        self.assertIn("SELF_SEAM", {item["code"] for item in validate_board_definition(self_pair)["errors"]})

        duplicate = copy.deepcopy(definition)
        duplicate["seamPairs"] = [
            {"id": "one", "edgeOccurrenceA": top, "edgeOccurrenceB": side, "endpointMap": [0, 1]},
            {"id": "two", "edgeOccurrenceA": top, "edgeOccurrenceB": boundary_occurrence(definition, vertex_id(0, 2), vertex_id(0, 3)), "endpointMap": [1, 0]},
        ]
        self.assertIn("DUPLICATE_SEAM_OCCURRENCE", {item["code"] for item in validate_board_definition(duplicate)["errors"]})

        nonboundary = copy.deepcopy(definition)
        nonboundary["seamPairs"] = [{
            "id": "internal",
            "edgeOccurrenceA": "u:0,0:1",
            "edgeOccurrenceB": side,
            "endpointMap": [0, 1],
        }]
        self.assertIn("SEAM_REQUIRES_BOUNDARY_EDGE", {item["code"] for item in validate_board_definition(nonboundary)["errors"]})

        bad_map = copy.deepcopy(definition)
        bad_map["seamPairs"] = [{
            "id": "boolean-map",
            "edgeOccurrenceA": top,
            "edgeOccurrenceB": side,
            "endpointMap": [0, True],
        }]
        self.assertIn("INVALID_ENDPOINT_MAP", {item["code"] for item in validate_board_definition(bad_map)["errors"]})

    def test_standard_surface_invariants_are_independent_of_display_coordinates(self) -> None:
        expected = {
            "cylinder": (2, 0, True),
            "mobius": (1, 0, False),
            "torus": (0, 0, True),
            "klein": (0, 0, False),
        }
        for name, invariant in expected.items():
            with self.subTest(name=name):
                board = compile_board(make_surface(name))
                self.assertEqual(
                    (board.boundary_components, board.euler_characteristic, board.orientable),
                    invariant,
                )

    def test_canonical_json_round_trip_and_hash_ignore_list_order(self) -> None:
        definition = make_surface("torus")
        first = canonicalize_board(definition)
        reordered = copy.deepcopy(definition)
        reordered["vertices"].reverse()
        reordered["faces"].reverse()
        reordered["seamPairs"].reverse()
        second = canonicalize_board(reordered)
        self.assertEqual(first["boardHash"], second["boardHash"])
        self.assertEqual(first["definition"], second["definition"])
        encoded = canonical_json(definition)
        decoded = validate_board_json(encoded)
        self.assertTrue(decoded["ok"], decoded["errors"])
        self.assertEqual(canonicalize_board(decoded["value"])["boardHash"], first["boardHash"])
        self.assertFalse(validate_board_json("{not valid")["ok"])

    def test_board_hash_v1_matches_js_for_missing_starts_generator_and_display(self) -> None:
        definition = make_minimal_triangle()
        result = canonicalize_board(definition)
        self.assertEqual(
            result["boardHash"],
            "942eb7c562e15612ef71083286578f482252133275230dc15428cc90e436f0cc",
        )
        self.assertNotIn("startingVertices", result["definition"])

        display_only = copy.deepcopy(definition)
        display_only["display"] = {"camera": {"zoom": 2}, "cut": "presentation-only"}
        self.assertEqual(canonicalize_board(display_only)["boardHash"], result["boardHash"])

        generated = copy.deepcopy(definition)
        generated["generator"] = {"version": "random-boundary-v1", "seed": 17, "ignored": {"z": 1, "a": 2}}
        generated_hash = canonicalize_board(generated)["boardHash"]
        self.assertNotEqual(generated_hash, result["boardHash"])
        self.assertEqual(generated_hash, canonicalize_board(copy.deepcopy(generated))["boardHash"])

    def test_compiled_start_collision_is_rejected_after_endpoint_identification(self) -> None:
        definition = make_patch(3, 3, family="surface")
        top = boundary_occurrence(definition, vertex_id(0, 0), vertex_id(1, 0))
        bottom = boundary_occurrence(definition, vertex_id(0, 3), vertex_id(1, 3))
        definition["seamPairs"] = [{
            "id": "join",
            "edgeOccurrenceA": top,
            "edgeOccurrenceB": bottom,
            "endpointMap": [1, 0],
        }]
        definition["startingVertices"] = {"BLACK": vertex_id(0, 0), "WHITE": vertex_id(0, 3)}
        with self.assertRaises(BoardValidationError) as context:
            compile_board(definition)
        self.assertEqual(context.exception.errors[0]["code"], "DUPLICATE_START_VERTEX")

    def test_discrete_territory_uses_true_boundary_and_closed_surface_semantics(self) -> None:
        planar = compile_board(make_patch(5, 5))
        center = planar.vertex_to_canonical[vertex_id(2, 2)]
        ring = set(planar.adjacency[center])
        self.assertEqual(len(ring), 6)
        no_enemy = compute_territory(planar, {"owners": {"BLACK": ring}}, "BLACK")
        self.assertEqual(no_enemy["area"], 7)
        with_enemy = compute_territory(
            planar,
            {"owners": {"BLACK": ring, "WHITE": {center}}},
            "BLACK",
        )
        self.assertEqual(with_enemy["area"], 6)
        self.assertFalse(any(component["counted"] for component in compute_territory(planar, {"owners": {}}, "BLACK")["components"]))

        torus = compile_board(make_surface("torus"))
        all_safe = compute_territory(torus, {"owners": {}}, "BLACK")
        self.assertEqual(all_safe["area"], len(torus.sample_ids))
        one_enemy = next(iter(torus.sample_ids))
        blocked = compute_territory(torus, {"owners": {"WHITE": {one_enemy}}}, "BLACK")
        self.assertEqual(blocked["area"], 0)
        with self.assertRaisesRegex(ValueError, "POSITION_OVERLAP"):
            compute_territory(torus, {"owners": {"BLACK": {one_enemy}, "WHITE": {one_enemy}}}, "BLACK")

    def test_nonmanifold_edge_and_raw_input_limits_are_rejected(self) -> None:
        definition = make_patch()
        duplicate_face = copy.deepcopy(definition["faces"][0])
        duplicate_face["id"] = "extra"
        definition["faces"].append(duplicate_face)
        errors = validate_board_definition(definition)["errors"]
        self.assertIn("DUPLICATE_FACE", {item["code"] for item in errors})
        too_small = validate_board_definition(make_patch(), {"vertices": 2})
        self.assertIn("LIMIT_EXCEEDED", {item["code"] for item in too_small["errors"]})

    def test_ascii_identifier_contract_matches_the_web_hash_boundary(self) -> None:
        unicode_vertex = make_minimal_triangle()
        unicode_vertex["vertices"][0]["id"] = "顶点"
        self.assertIn("INVALID_VERTEX_ID", {item["code"] for item in validate_board_definition(unicode_vertex)["errors"]})

        unicode_generator = make_minimal_triangle()
        unicode_generator["generator"] = {"种子": 17}
        self.assertIn("INVALID_GENERATOR_KEY", {item["code"] for item in validate_board_definition(unicode_generator)["errors"]})

        unicode_player = make_minimal_triangle()
        unicode_player["startingVertices"] = {"黑": vertex_id(0, 0)}
        self.assertIn("INVALID_STARTING_PLAYER_ID", {item["code"] for item in validate_board_definition(unicode_player)["errors"]})

    def test_headless_match_preserves_canonical_state_paths_and_isolated_restore(self) -> None:
        match = TopologyMatch(make_patch(3, 3))
        black_start = match.starting_vertices["BLACK"]
        move = None
        verified_path = None
        position = {"coverageByPlayer": {
            player: sorted(coverage) for player, coverage in match._coverage_by_player().items()
        }}
        for candidate in match.board.sample_ids:
            if match._owner_of(candidate) is not None:
                continue
            candidates = [
                path for path in enumerate_connections(match.board, position, candidate, "BLACK")
                if path["endVertexId"] == black_start
            ]
            if candidates:
                move = candidate
                verified_path = candidates[0]
                break
        self.assertIsNotNone(move)
        self.assertIsNotNone(verified_path)
        action = match.apply_move(move, verified_paths=[verified_path])
        self.assertEqual(action["vertexId"], move)
        self.assertEqual(match.territory("BLACK")["area"], 2)
        self.assertEqual(match.logic_paths["BLACK"][0]["vertices"], [move, black_start])

        before_error = match.export_state()
        with self.assertRaisesRegex(TopologyMatchError, "OCCUPIED_TOPOLOGY_VERTEX"):
            match.apply_move(black_start, player="WHITE")
        self.assertEqual(match.export_state(), before_error)

        restored = TopologyMatch.restore_state(before_error)
        self.assertEqual(restored.export_state(), before_error)
        corrupted = copy.deepcopy(before_error)
        corrupted["nodeSampleIds"]["BLACK"].append("cv:999")
        with self.assertRaisesRegex(TopologyMatchError, "UNKNOWN_TOPOLOGY_VERTEX"):
            TopologyMatch.restore_state(corrupted)

        forged_occurrence = copy.deepcopy(before_error)
        forged_occurrence["logicPaths"]["BLACK"][0]["edgeOccurrences"] = ["not:a:real:edge"]
        with self.assertRaisesRegex(TopologyMatchError, "UNKNOWN_EDGE_OCCURRENCE"):
            TopologyMatch.restore_state(forged_occurrence)

        forged_direction = copy.deepcopy(before_error)
        forged_direction["logicPaths"]["BLACK"][0]["directionState"] = 6
        with self.assertRaisesRegex(TopologyMatchError, "INVALID_DIRECTION_STATE"):
            TopologyMatch.restore_state(forged_direction)

        non_neighbor = next(
            vertex for vertex in match.board.sample_ids
            if vertex != black_start and vertex not in match.board.adjacency[black_start]
        )
        forged_route = copy.deepcopy(before_error)
        forged_route["logicPaths"]["BLACK"][0]["vertices"] = [black_start, non_neighbor, move]
        forged_route["logicPaths"]["BLACK"][0]["startVertexId"] = black_start
        forged_route["logicPaths"]["BLACK"][0]["endVertexId"] = move
        with self.assertRaisesRegex(TopologyMatchError, "PATH_DISCONTINUITY"):
            TopologyMatch.restore_state(forged_route)
        self.assertEqual(match.export_state(), before_error)

    def test_simple_ray_reference_preserves_seam_transport_and_stops_finitely(self) -> None:
        definition = make_surface("torus")
        board = compile_board(definition)
        black_start = board.vertex_to_canonical[vertex_id(1, 1)]
        position = {"coverageByPlayer": {"BLACK": [black_start]}}
        seam_connections = []
        for candidate in board.sample_ids:
            if candidate == black_start:
                continue
            seam_connections.extend(
                path for path in enumerate_connections(board, position, candidate, "BLACK")
                if path["endVertexId"] == black_start and path["seamCrossings"]
            )
        self.assertTrue(seam_connections)
        path = seam_connections[0]
        trace = trace_ray(board, {"coverageByPlayer": {"BLACK": [black_start]}},
                          path["startVertexId"], path["directionState"])
        self.assertEqual(trace["stopReason"], "BLOCKED")
        self.assertEqual(trace["blockedVertexId"], black_start)
        self.assertEqual(trace["vertices"], path["vertices"])
        self.assertEqual(trace["edgeOccurrences"], path["edgeOccurrences"])
        self.assertEqual(trace["seamCrossings"], path["seamCrossings"])

        # A closed surface needs no artificial outside point.  The explicit
        # budget guards a malformed or future transport table independently.
        bounded = trace_ray(board, {"coverageByPlayer": {}}, path["startVertexId"], {
            "directionIndex": path["directionState"], "maxSteps": 1,
        })
        self.assertIn(bounded["stopReason"], {"BUDGET_EXCEEDED", "SPECIAL_VERTEX", "REAL_BOUNDARY", "NO_CONTINUATION"})

    def test_headless_match_freezes_partial_start_layout_into_board_identity(self) -> None:
        definition = make_minimal_triangle()
        definition["startingVertices"] = {"BLACK": vertex_id(0, 0)}
        match = TopologyMatch(definition)
        self.assertEqual(set(match.board.definition["startingVertices"]), {"BLACK", "WHITE"})
        self.assertEqual(
            match.board.board_hash,
            canonicalize_board(match.export_state()["boardDefinition"])["boardHash"],
        )
        self.assertEqual(match.board.vertex_to_canonical[vertex_id(0, 0)], match.starting_vertices["BLACK"])
        self.assertNotEqual(match.starting_vertices["BLACK"], match.starting_vertices["WHITE"])


if __name__ == "__main__":
    unittest.main()
