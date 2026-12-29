import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import roll_expression
from providers import split_anthropic_messages, build_openai_payload


class DiceTests(unittest.TestCase):
    def test_roll_expression_basic(self):
        result = roll_expression("1d20+5")
        self.assertGreaterEqual(result["total"], 6)
        self.assertLessEqual(result["total"], 25)
        self.assertEqual(result["expression"], "1d20+5")

    def test_roll_expression_multi_dice(self):
        result = roll_expression("2d6+1d4+3")
        self.assertGreaterEqual(result["total"], 6)
        self.assertLessEqual(result["total"], 19)

    def test_roll_rejects_bad_expression(self):
        with self.assertRaises(ValueError):
            roll_expression("20d0")


class ProviderFormatTests(unittest.TestCase):
    def test_anthropic_system_split_and_merge(self):
        system, turns = split_anthropic_messages([
            {"role": "system", "content": "Rules"},
            {"role": "user", "content": "Hello"},
            {"role": "user", "content": "Again"},
            {"role": "assistant", "content": "Hi"},
        ])
        self.assertEqual(system, "Rules")
        self.assertEqual(len(turns), 2)
        self.assertIn("Again", turns[0]["content"])

    def test_openai_payload_uses_selected_model_and_stream(self):
        payload = build_openai_payload(
            {"model": "model-x", "params_json": '{"temperature":0.4}'},
            [{"role": "user", "content": "Hi"}], True, max_tokens=50,
        )
        self.assertEqual(payload["model"], "model-x")
        self.assertTrue(payload["stream"])
        self.assertEqual(payload["max_tokens"], 50)
        self.assertEqual(payload["temperature"], 0.4)


if __name__ == "__main__":
    unittest.main()
