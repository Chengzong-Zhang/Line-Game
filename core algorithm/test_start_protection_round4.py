"""Actual first-player protection and legacy fallback in the desktop game."""
import os
import unittest

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
os.environ.setdefault("SDL_AUDIODRIVER", "dummy")

from triangular_game import (Player, TriangularGame, PROTECTION_RULE_SYMMETRIC,
                             PROTECTION_RULE_DUEL_FIRST_UNPROTECTED)


class ProtectionRuleTests(unittest.TestCase):
    def test_both_first_players_and_real_placement(self):
        for first, second, first_neighbor, second_neighbor in (
            (Player.BLACK, Player.WHITE, (1, 0), (7, 0)),
            (Player.WHITE, Player.BLACK, (7, 0), (1, 0)),
        ):
            with self.subTest(first=first):
                game = TriangularGame(start_player=first)
                self.assertEqual(game.current_player, first)
                self.assertIn(game._compute_state_hash(first), game.history_hashes)
                self.assertFalse(game._is_in_protection_zone(first_neighbor, second))
                self.assertTrue(game._is_in_protection_zone(second_neighbor, first))
                game.current_player = second
                self.assertTrue(game._add_node(first_neighbor))
                legacy = TriangularGame(start_player=first, protection_rule=PROTECTION_RULE_SYMMETRIC)
                legacy.current_player = second
                self.assertFalse(legacy._add_node(first_neighbor))

    def test_legacy_object_and_invalid_configuration(self):
        game = TriangularGame()
        self.assertEqual(game.protection_rule, PROTECTION_RULE_DUEL_FIRST_UNPROTECTED)
        del game.protection_rule
        self.assertTrue(game._is_in_protection_zone((1, 0), Player.WHITE))
        with self.assertRaises(ValueError):
            TriangularGame(protection_rule="unknown")
        with self.assertRaises(TypeError):
            TriangularGame(start_player="WHITE")


if __name__ == "__main__":
    unittest.main()
