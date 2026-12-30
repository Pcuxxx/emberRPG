from __future__ import annotations

import unittest
from unittest.mock import patch

from dnd_engine import (
    CHECK_END,
    CHECK_START,
    contains_dnd_check_marker,
    format_dnd_check_result,
    parse_dnd_check,
    resolve_dnd_check,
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
            '{"kind":"skill","ability":"Ловкость","skill":"Скрытность","dc":15,'
            '"modifier":99,"advantage":"normal","reason":"Патруль рядом","stakes":"Шум поднимет тревогу"}'
        ))
        self.assertEqual(result["ability"], "dexterity")
        self.assertEqual(result["kind"], "skill")
        self.assertEqual(result["dc"], 15)
        self.assertEqual(result["modifier"], 0)
        self.assertEqual(result["skill"], "Скрытность")

    def test_skill_uses_its_ruleset_ability_not_the_model_pairing(self):
        result = parse_dnd_check(self.marker(
            '{"kind":"skill","ability":"wisdom","skill":"Stealth","dc":14}'
        ))
        self.assertEqual(result["ability"], "dexterity")

    def test_parser_accepts_one_private_block_surrounded_by_model_chatter(self):
        result = parse_dnd_check(
            "Нужна проверка.\n" + self.marker('{"ability":"strength","dc":12}') + "\nСлужебное пояснение."
        )
        self.assertEqual(result["ability"], "strength")

    def test_rejects_malformed_or_unsafe_check_data(self):
        with self.assertRaises(ValueError):
            parse_dnd_check(f"{CHECK_START}not-json{CHECK_END}")
        with self.assertRaises(ValueError):
            parse_dnd_check(self.marker('{"ability":"telepathy","dc":15}'))
        with self.assertRaises(ValueError):
            parse_dnd_check(self.marker('{"ability":"strength","dc":99}'))
        with self.assertRaises(ValueError):
            parse_dnd_check(self.marker('{"ability":"strength","dc":15,"advantage":"triple"}'))
        with self.assertRaises(ValueError):
            parse_dnd_check(self.marker('{"kind":"skill_check_typo","ability":"strength","skill":"Athletics","dc":15}'))
        with self.assertRaises(ValueError):
            parse_dnd_check(self.marker('{"kind":"skill","ability":"strength","dc":15}'))
        with self.assertRaises(ValueError):
            parse_dnd_check(self.marker('{"ability":"strength","dc":15}') + self.marker('{"ability":"dexterity","dc":15}'))

    def test_server_uses_sheet_ability_and_skill_proficiency_not_model_modifier(self):
        check = parse_dnd_check(self.marker(
            '{"kind":"skill","ability":"wisdom","skill":"Stealth","dc":15,"modifier":20}'
        ))
        resolved = resolve_dnd_check(check, [{
            "id": "c1", "name": "Лира", "is_primary": True,
            "sheet": {
                "abilities": {"dex": 16, "wis": 8},
                "proficiency_bonus": 3,
                "skills": {"stealth": "proficient"},
            },
        }])
        self.assertEqual(resolved["ability"], "dexterity")
        self.assertEqual(resolved["modifier"], 6)
        self.assertEqual(resolved["actor_name"], "Лира")
        self.assertIn("владение навыком +3", resolved["modifier_source"])

    def test_expertise_and_saving_throw_proficiency_are_calculated_locally(self):
        actor = {
            "id": "c1", "name": "Мира", "is_primary": True,
            "sheet": {
                "abilities": {"str": 8, "con": 14},
                "proficiency_bonus": 2,
                "skills": {"athletics": "expertise"},
                "saving_throws": ["constitution"],
            },
        }
        skill = resolve_dnd_check(
            parse_dnd_check(self.marker('{"kind":"skill","ability":"strength","skill":"Athletics","dc":14}')),
            [actor],
        )
        save = resolve_dnd_check(
            parse_dnd_check(self.marker('{"kind":"saving_throw","ability":"constitution","dc":13}')),
            [actor],
        )
        self.assertEqual(skill["modifier"], 3)  # STR -1 + expertise +4
        self.assertEqual(save["modifier"], 4)  # CON +2 + proficiency +2
        self.assertEqual(save["kind"], "saving_throw")

    def test_missing_or_ambiguous_sheet_never_uses_model_supplied_modifier(self):
        check = parse_dnd_check(self.marker('{"ability":"strength","dc":12,"modifier":18}'))
        no_sheet = resolve_dnd_check(check, [{"id": "c1", "name": "Лира", "is_primary": True, "sheet": None}])
        ambiguous = resolve_dnd_check(check, [
            {"id": "c1", "name": "Лира", "sheet": {"abilities": {"str": 20}}},
            {"id": "c2", "name": "Тор", "sheet": {"abilities": {"str": 20}}},
        ])
        self.assertEqual(no_sheet["modifier"], 0)
        self.assertEqual(ambiguous["modifier"], 0)
        self.assertIn("не найден", no_sheet["modifier_source"])
        self.assertIn("несколько персонажей", ambiguous["modifier_source"])

    def test_requested_actor_must_be_in_the_active_party(self):
        check = parse_dnd_check(self.marker('{"ability":"strength","dc":12,"actor":"Несуществующий"}'))
        result = resolve_dnd_check(check, [
            {"id": "c1", "name": "Лира", "is_primary": True, "sheet": {"abilities": {"str": 20}}},
        ])
        self.assertEqual(result["modifier"], 0)
        self.assertEqual(result["actor_name"], "")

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
        result = {"ability_name":"Ловкость","skill":"Скрытность","kind":"skill","dice":[12],"chosen":12,
                  "modifier":2,"total":14,"dc":13,"success":True,"advantage":"normal",
                  "reason":"Патруль рядом","stakes":"Тревога","actor_name":"Лира",
                  "modifier_source":"Ловкость +2, владение навыком +0"}
        rendered = format_dnd_check_result(result)
        self.assertIn("12 +2 = **14** против СЛ 13", rendered)
        self.assertIn("**УСПЕХ**", rendered)
        self.assertIn("Персонаж: Лира", rendered)
        self.assertIn("Патруль рядом", rendered)


if __name__ == "__main__":
    unittest.main()
