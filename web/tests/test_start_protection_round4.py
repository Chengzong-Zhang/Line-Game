"""Protection version survives room setup, join and starter updates."""
from copy import deepcopy
from pathlib import Path
from types import SimpleNamespace
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web后端"))
import server
from web.tests.test_topology_settings import _make_patch


class SocketProbe:
    def __init__(self, name):
        self.state = SimpleNamespace(username=name)
        self.messages = []

    async def send_json(self, payload):
        self.messages.append(deepcopy(payload))


class ProtectionRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.manager = server.ConnectionManager()

    async def asyncTearDown(self):
        await self.manager.stop()

    def test_legacy_invalid_and_explicit_version(self):
        normalize = self.manager._normalize_room_settings
        self.assertEqual(normalize({})["protectionRule"], "symmetric-v1")
        for invalid in (None, "unknown", 1, []):
            self.assertEqual(normalize({"protectionRule": invalid})["protectionRule"], "symmetric-v1")
        for first in ("BLACK", "WHITE"):
            settings = normalize({"startPlayer": first, "protectionRule": "duel-first-unprotected-v1"})
            self.assertEqual(settings["startPlayer"], first)
            self.assertEqual(settings["protectionRule"], "duel-first-unprotected-v1")
        # The field remains match configuration; the rules engine limits its
        # effect to two-player triangles rather than changing other shapes.
        for config in ({"playerCount": 4, "boardShape": "hexagon"}, {"playerCount": 3, "boardShape": "triangle"}):
            settings = normalize({**config, "protectionRule": "duel-first-unprotected-v1"})
            self.assertEqual(settings["boardShape"], config["boardShape"])
            self.assertEqual(settings["playerCount"], config["playerCount"])

    def test_topology_settings_do_not_inherit_duel_rule(self):
        settings = self.manager._normalize_room_settings({
            "playerCount": 2, "boardShape": "custom", "rulesVersion": "surface-v1",
            "boardDefinition": _make_patch(),
            "protectionRule": "duel-first-unprotected-v1",
        })
        self.assertEqual(settings["rulesVersion"], "surface-v1")
        self.assertNotIn("protectionRule", settings)

    async def test_room_join_and_starter_update_preserve_rule(self):
        host, guest = SocketProbe("protection-host"), SocketProbe("protection-guest")
        await self.manager.create_room(host, host.state.username, {
            "playerCount": 2, "gridSize": 5, "boardShape": "triangle",
            "startPlayer": "BLACK", "protectionRule": "duel-first-unprotected-v1",
        })
        room_id = host.messages[-1]["roomId"]
        await self.manager.join_room(guest, room_id, guest.state.username)
        self.assertEqual(guest.messages[-1]["settings"]["protectionRule"], "duel-first-unprotected-v1")
        await self.manager.update_start_player(host, "WHITE")
        settings = self.manager.rooms[room_id].settings
        self.assertEqual(settings["startPlayer"], "WHITE")
        self.assertEqual(settings["protectionRule"], "duel-first-unprotected-v1")


if __name__ == "__main__":
    unittest.main()
