from __future__ import annotations

import unittest
from unittest.mock import patch

from google_translate import (
    GOOGLE_TRANSLATE_URL, GoogleTranslateError, _parse_google_response,
    _protect_fragments, _split_chunks, language_code, translate_with_google,
)


class GoogleTranslateTests(unittest.IsolatedAsyncioTestCase):
    def test_language_names_map_to_google_codes(self):
        self.assertEqual(language_code("Русский"), "ru")
        self.assertEqual(language_code("English"), "en")
        self.assertEqual(language_code("Čeština"), "cs")
        self.assertEqual(language_code("中文"), "zh-CN")
        self.assertEqual(language_code("en-US"), "en-US")
        with self.assertRaises(ValueError):
            language_code("Klingon")

    def test_google_response_segments_are_joined(self):
        payload = [[["Привет", "Hello", None, None, 1], [" мир", " world", None, None, 1]], None, "en"]
        self.assertEqual(_parse_google_response(payload), "Привет мир")

    def test_invalid_google_response_is_rejected(self):
        with self.assertRaises(GoogleTranslateError):
            _parse_google_response({"translation": "text"})

    def test_code_urls_and_template_variables_are_protected(self):
        text = "See `const name = 1;` and https://example.com/a plus {{char}}."
        protected, replacements = _protect_fragments(text)
        self.assertNotIn("const name", protected)
        self.assertNotIn("https://example.com/a", protected)
        self.assertNotIn("{{char}}", protected)
        self.assertEqual(len(replacements), 3)
        for token, original in replacements.items():
            protected = protected.replace(token, original)
        self.assertEqual(protected, text)

    def test_long_text_splits_without_dropping_content(self):
        text = ("A long paragraph with several words. " * 180)
        chunks = _split_chunks(text, limit=500)
        self.assertGreater(len(chunks), 1)
        self.assertEqual("".join(chunks), text)
        self.assertTrue(all(len(chunk) <= 500 for chunk in chunks))

    async def test_translate_uses_no_key_endpoint_and_restores_code(self):
        requests = []

        class FakeResponse:
            status_code = 200

            def json(self):
                return [[["Translated ZXQEMBERKEEP00000XZQ.", None]], None, "en"]

        class FakeClient:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                return None

            async def get(self, url, params):
                requests.append((url, params))
                return FakeResponse()

        source = "Some prose with `const code = 1;`."
        with patch("google_translate.httpx.AsyncClient", return_value=FakeClient()):
            result = await translate_with_google(source, "Русский")

        self.assertEqual(result, "Translated `const code = 1;`.")
        self.assertEqual(len(requests), 1)
        self.assertEqual(requests[0][0], GOOGLE_TRANSLATE_URL)
        self.assertEqual(requests[0][1]["client"], "gtx")
        self.assertEqual(requests[0][1]["sl"], "auto")
        self.assertEqual(requests[0][1]["tl"], "ru")
        self.assertNotIn("key", requests[0][1])
        self.assertNotIn("api_key", requests[0][1])


if __name__ == "__main__":
    unittest.main()
