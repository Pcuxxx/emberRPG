import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import roll_expression
from providers import split_anthropic_messages, build_openai_payload, build_gemini_payload, build_anthropic_payload, _normalize_usage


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


class PromptCacheTests(unittest.TestCase):
    def test_anthropic_cache_breakpoint_follows_stable_system_prefix(self):
        payload = build_anthropic_payload(
            {"model": "claude-test", "prompt_cache": True, "cacheable_system_blocks": 1},
            [
                {"role": "system", "content": "Stable roleplay rules"},
                {"role": "system", "content": "Dynamic memory and scene state"},
                {"role": "user", "content": "Continue."},
            ],
            {"max_tokens": 512, "temperature": 0.7},
            stream=True,
        )
        self.assertIsInstance(payload["system"], list)
        self.assertEqual(payload["system"][0]["cache_control"], {"type": "ephemeral"})
        self.assertNotIn("cache_control", payload["system"][1])
        self.assertEqual(payload["system"][1]["text"], "Dynamic memory and scene state")

    def test_anthropic_cache_usage_keeps_read_and_write_separate(self):
        usage = _normalize_usage({
            "input_tokens": 90,
            "cache_read_input_tokens": 40,
            "cache_creation_input_tokens": 100,
            "output_tokens": 20,
        })
        self.assertEqual(usage["cached_tokens"], 40)
        self.assertEqual(usage["cache_creation_input_tokens"], 100)
        self.assertEqual(usage["input_tokens"], 230)


if __name__ == "__main__":
    unittest.main()


class GeminiProviderTests(unittest.TestCase):
    def test_gemini_payload_maps_roles_and_generation_fields(self):
        payload = build_gemini_payload(
            {"model": "gemini-test", "params_json": '{"safetySettings":[{"category":"HARM_CATEGORY_HARASSMENT","threshold":"BLOCK_NONE"}]}'},
            [
                {"role": "system", "content": "Stay in character."},
                {"role": "user", "content": "Start."},
                {"role": "assistant", "content": "The door opens."},
                {"role": "user", "content": "I enter."},
            ],
            {"temperature": 0.7, "top_p": 0.9, "max_tokens": 1024, "top_k": 40, "stop": ["END"]},
            stream=True,
        )
        self.assertEqual(payload["systemInstruction"]["parts"][0]["text"], "Stay in character.")
        self.assertEqual([turn["role"] for turn in payload["contents"]], ["user", "model", "user"])
        self.assertEqual(payload["generationConfig"]["topP"], 0.9)
        self.assertEqual(payload["generationConfig"]["maxOutputTokens"], 1024)
        self.assertEqual(payload["generationConfig"]["topK"], 40)
        self.assertEqual(payload["generationConfig"]["stopSequences"], ["END"])
        self.assertIn("safetySettings", payload)
        self.assertNotIn("stream", payload)

    def test_gemini_usage_is_normalized(self):
        usage = _normalize_usage({
            "promptTokenCount": 100, "candidatesTokenCount": 25, "totalTokenCount": 125,
            "cachedContentTokenCount": 10, "thoughtsTokenCount": 5,
        })
        self.assertEqual(usage["input_tokens"], 100)
        self.assertEqual(usage["output_tokens"], 25)
        self.assertEqual(usage["total_tokens"], 125)
        self.assertEqual(usage["cached_tokens"], 10)
        self.assertEqual(usage["reasoning_tokens"], 5)
