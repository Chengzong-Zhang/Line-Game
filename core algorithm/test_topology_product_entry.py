"""Product-entry boundary for the Python topology adapter.

The Pygame triangle renderer must not silently turn a surface board into a
coordinate matrix.  This checks that its public topology entry constructs the
explicit headless adapter instead.
"""

from board_topology import TopologyMatch
from triangular_game import create_topology_match


def _minimal_triangle() -> dict:
    return {
        "schemaVersion": 1,
        "coordinateSystem": "triangular-axial-v1",
        "topology": {"family": "planar"},
        "vertices": [
            {"id": "v:0,0", "coordinate": [0, 0]},
            {"id": "v:1,0", "coordinate": [1, 0]},
            {"id": "v:0,1", "coordinate": [0, 1]},
        ],
        "faces": [{"id": "u:0,0", "vertices": ["v:0,0", "v:1,0", "v:0,1"]}],
        "seamPairs": [],
        "startingVertices": {"BLACK": "v:0,0", "WHITE": "v:1,0"},
        "scoring": {"strategy": "canonical-vertices-v1"},
    }


def test_python_product_entry_returns_headless_canonical_adapter() -> None:
    match = create_topology_match(_minimal_triangle(), start_player="WHITE")
    assert isinstance(match, TopologyMatch)
    assert match.current_player == "WHITE"
    assert match.board.board_hash
    assert match.export_state()["boardHash"] == match.board.board_hash
