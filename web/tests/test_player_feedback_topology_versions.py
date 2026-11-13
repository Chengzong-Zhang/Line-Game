"""Versioned JS replay definitions at the current local room boundary."""

from copy import deepcopy
import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest

import pytest


REPOSITORY = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOSITORY / "web" / "web后端"))
import server
from board_validation import canonicalize_board_definition, canonicalize_topology_room_settings


FIXTURES = REPOSITORY / "working" / "docs" / "verification" / "player-feedback-20261112" / "fixtures"
NAMES = [
    "F03-cylinder-corner-simple-rays-v3.json",
    "F03-cylinder-corner-simple-rays-v4.json",
    "F06-torus-territory-61-v4.json",
]


def load_fixture(name):
    document = json.loads((FIXTURES / name).read_text(encoding="utf-8"))
    return document, document["initialState"]["topologyState"]["boardDefinition"]


@pytest.mark.parametrize("name", NAMES)
def test_js_versioned_definition_retains_its_canonical_hash_and_roots(name):
    document, definition = load_fixture(name)
    before = deepcopy(definition)
    canonical = canonicalize_board_definition(definition)
    assert canonical["ok"], canonical.get("errors")
    assert canonical["boardHash"] == document["boardHash"]
    assert canonical["definition"] == definition
    room = canonicalize_topology_room_settings({
        "boardShape": "custom", "rulesVersion": "surface-v1",
        "boardDefinition": definition, "boardHash": document["boardHash"],
        "botCount": 0,
    }, ["BLACK", "WHITE"])
    assert room["ok"], room.get("errors")
    assert room["settings"]["boardDefinition"] == definition
    assert room["settings"]["boardHash"] == document["boardHash"]
    assert definition == before


class SocketProbe:
    def __init__(self, name):
        self.state = SimpleNamespace(username=name)
        self.messages = []

    async def send_json(self, payload):
        self.messages.append(deepcopy(payload))


class VersionedRoomIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def test_v3_and_v4_rooms_preserve_the_selected_definition_through_reconnect(self):
        for name in NAMES[:2]:
            manager = server.ConnectionManager()
            try:
                document, definition = load_fixture(name)
                host, guest, reconnect = SocketProbe("version-host"), SocketProbe("version-guest"), SocketProbe("version-guest")
                await manager.handle_message(host, {
                    "type": "create_room", "topologyCapabilities": ["board-topology-v1"],
                    "settings": {"playerCount": 2, "gridSize": 5, "startPlayer": "BLACK",
                        "boardShape": "custom", "rulesVersion": "surface-v1", "botCount": 0,
                        "boardDefinition": definition, "boardHash": document["boardHash"]},
                })
                created = host.messages[-1]
                self.assertEqual(created["type"], "ROOM_CREATED", created)
                room_id = created["roomId"]
                await manager.handle_message(guest, {"type": "join_room", "roomId": room_id,
                    "topologyCapabilities": ["board-topology-v1"]})
                self.assertEqual(guest.messages[-1]["type"], "ROOM_JOINED")
                room = manager.rooms[room_id]
                room.match_started = True
                vertex_id = document["actions"][0]["vertexId"]
                await manager.handle_message(host, {"type": "player_move", "vertexId": vertex_id,
                    "boardHash": document["boardHash"]})
                self.assertEqual(guest.messages[-1]["type"], "OPPONENT_MOVE")
                self.assertEqual(room.actions[0]["vertexId"], vertex_id)
                await manager.handle_message(reconnect, {"type": "join_room", "roomId": room_id,
                    "topologyCapabilities": ["board-topology-v1"]})
                restored = reconnect.messages[-1]
                self.assertEqual(restored["type"], "ROOM_JOINED")
                self.assertTrue(restored["reconnected"])
                self.assertEqual(restored["settings"]["boardDefinition"], definition)
                self.assertEqual(restored["settings"]["boardHash"], document["boardHash"])
                self.assertEqual(restored["matchState"]["actions"], room.actions)
            finally:
                await manager.stop()
