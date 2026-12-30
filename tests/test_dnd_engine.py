from __future__ import annotations

import unittest
from unittest.mock import patch

from dnd_engine import (
    CHECK_END,
    CHECK_START,
    contains_dnd_check_marker,
    format_dnd_check_result,
    parse_dnd_check,
    roll_dnd_check,
)


class DndEngineTests(unittest.TestCase):
    def marker(self, payload: str) -> str:
        return f"{CHECK_START}\n{payload}\n{CHECK_END}"

    def test_normal_scene_response_has_no_check(self):
        self.assertIsNone(parse_dnd_check("Дверь скрипит и медленно открывается."))
        self.assertFalse(contains_dnd_check_marker("Обычная сцена."))

    def test_parses_valid_check_and_localized_ability(self):
        result = parse_dnd_check(self.marker(
            '{"ability":"Ловкость","skill":"Скрытность","dc":15,"modifier":3,'
            '"advantage":"normal","reason":"Патруль рядом","stakes":"Шум поднимет тревогу"}'
        ))
        self.assertEqual(result["ability"], "dexterity")
        self.assertEqual(result["dc"], 15)
        self.assertEqual(result["modifier"], 3)
        self.assertEqual(result["skill"], "Скрытность")

    def test_rejects_malformed_or_unsafe_check_data(self):
        with self.assertRaises(ValueError):
            parse_dnd_check(f"{CHECK_START}not-json{CHECK_END}")
        with self.assertRaises(ValueError):
            parse_dnd_check(self.marker('{"ability":"telepathy","dc":15}'))
        with self.assertRaises(ValueError):
            parse_dnd_check(self.marker('{"ability":"strength","dc":99}'))
        with self.assertRaises(ValueError):
            parse_dnd_check(self.marker('{"ability":"strength","dc":15,"modifier":100}'))

    def test_server_roll_uses_advantage_and_compares_total_to_dc(self):
        check = {"ability":"dexterity","skill":"Stealth","dc":15,"modifier":3,
                 "advantage":"advantage","reason":"","stakes":""}
        with patch("dnd_engine.secrets.randbelow", side_effect=[6, 14]) as random_roll:
            result = roll_dnd_check(check)
        self.assertEqual(random_roll.call_count, 2)
        self.assertEqual(result["dice"], [7, 15])
        self.assertEqual(result["chosen"], 15)
        self.assertEqual(result["total"], 18)
        self.assertTrue(result["success"])

    def test_disadvantage_keeps_lower_roll(self):
        check = {"ability":"wisdom","skill":"Perception","dc":12,"modifier":1,
                 "advantage":"disadvantage","reason":"","stakes":""}
        with patch("dnd_engine.secrets.randbelow", side_effect=[17, 3]):
            result = roll_dnd_check(check)
        self.assertEqual(result["chosen"], 4)
        self.assertFalse(result["success"])

    def test_result_is_readable_and_transparent(self):
        result = {"ability_name":"Ловкость","skill":"Скрытность","dice":[12],"chosen":12,
                  "modifier":2,"total":14,"dc":13,"success":True,"advantage":"normal",
                  "reason":"Патруль рядом","stakes":"Тревога"}
        rendered = format_dnd_check_result(result)
        self.assertIn("12 +2 = **14** против СЛ 13", rendered)
        self.assertIn("**УСПЕХ**", rendered)
        self.assertIn("Патруль рядом", rendered)


if __name__ == "__main__":
    unittest.main()
