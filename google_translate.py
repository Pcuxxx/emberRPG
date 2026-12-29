from __future__ import annotations

import re
from typing import Any

import httpx

GOOGLE_TRANSLATE_URL = "https://translate.googleapis.com/translate_a/single"
MAX_QUERY_CHARS = 3500

LANGUAGE_CODES = {
    "Русский": "ru", "English": "en", "Čeština": "cs", "Українська": "uk",
    "Polski": "pl", "Deutsch": "de", "Français": "fr", "Español": "es",
    "Italiano": "it", "Português": "pt", "日本語": "ja", "中文": "zh-CN", "한국어": "ko",
}

PROTECTED_PATTERN = re.compile(
    r"```[\s\S]*?```|`[^`\n]+`|https?://[^\s)\]>]+"
    r"|\{\{[^{}]+\}\}|<[^>\n]+>|\\\[[\s\S]*?\\\]|\\\([^\n]*?\\\)"
)


class GoogleTranslateError(RuntimeError):
    """The public Google Translate web endpoint did not return usable text."""


def language_code(language: str) -> str:
    label = str(language or "").strip()
    if label in LANGUAGE_CODES:
        return LANGUAGE_CODES[label]
    lowered = label.casefold()
    for name, code in LANGUAGE_CODES.items():
        if lowered == name.casefold():
            return code
    if re.fullmatch(r"[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?", label):
        return label
    raise ValueError(f"Неподдерживаемый язык перевода: {label or '(не указан)'}")


def _protect_fragments(text: str) -> tuple[str, dict[str, str]]:
    replacements: dict[str, str] = {}

    def replace(match: re.Match[str]) -> str:
        token = f"ZXQEMBERKEEP{len(replacements):05d}XZQ"
        replacements[token] = match.group(0)
        return token

    return PROTECTED_PATTERN.sub(replace, text), replacements


def _split_chunks(text: str, limit: int = MAX_QUERY_CHARS, protected_tokens: tuple[str, ...] = ()) -> list[str]:
    chunks: list[str] = []
    remaining = text
    while len(remaining) > limit:
        cut = max(
            remaining.rfind("\n\n", 0, limit + 1),
            remaining.rfind("\n", 0, limit + 1),
            remaining.rfind(" ", 0, limit + 1),
        )
        cut = cut + 1 if cut >= limit // 2 else limit
        for token in protected_tokens:
            token_start = remaining.find(token)
            if token_start >= 0 and token_start < cut < token_start + len(token):
                cut = token_start if token_start >= limit // 2 else token_start + len(token)
                break
        cut = max(1, min(cut, len(remaining)))
        chunks.append(remaining[:cut])
        remaining = remaining[cut:]
    if remaining:
        chunks.append(remaining)
    return chunks


def _parse_google_response(payload: Any) -> str:
    if not isinstance(payload, list) or not payload or not isinstance(payload[0], list):
        raise GoogleTranslateError("Google Translate вернул неожиданный формат ответа.")
    pieces = [
        segment[0] for segment in payload[0]
        if isinstance(segment, list) and segment and isinstance(segment[0], str)
    ]
    translated = "".join(pieces)
    if not translated.strip():
        raise GoogleTranslateError("Google Translate вернул пустой перевод.")
    return translated


async def translate_with_google(text: str, target_language: str) -> str:
    """Use the public Google Translate web endpoint (no Cloud API key).

    This is an undocumented web interface, not the supported Google Cloud
    Translation API. It may change or rate-limit requests at Google's discretion.
    """
    source_text = str(text or "")
    if not source_text:
        return ""
    target_code = language_code(target_language)
    protected_text, replacements = _protect_fragments(source_text)
    chunks = _split_chunks(protected_text, protected_tokens=tuple(replacements))
    translated_chunks: list[str] = []
    timeout = httpx.Timeout(connect=10.0, read=35.0, write=10.0, pool=10.0)
    headers = {
        "Accept": "application/json,text/plain,*/*",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
    }
    async with httpx.AsyncClient(timeout=timeout, headers=headers, follow_redirects=True) as client:
        for chunk in chunks:
            response = await client.get(
                GOOGLE_TRANSLATE_URL,
                params={"client": "gtx", "sl": "auto", "tl": target_code, "dt": "t", "q": chunk},
            )
            if response.status_code == 429:
                raise GoogleTranslateError("Google Translate временно ограничил частоту запросов. Оригинал ответа сохранён.")
            if response.status_code >= 400:
                raise GoogleTranslateError(f"Google Translate ответил HTTP {response.status_code}. Оригинал ответа сохранён.")
            try:
                payload = response.json()
            except ValueError as exc:
                raise GoogleTranslateError("Google Translate вернул не JSON. Возможно, изменился веб-интерфейс.") from exc
            translated_chunks.append(_parse_google_response(payload))
    translated = "".join(translated_chunks)
    for token, original in replacements.items():
        occurrences = len(re.findall(re.escape(token), translated, flags=re.IGNORECASE))
        if occurrences != 1:
            raise GoogleTranslateError("Google Translate изменил защищённую вставку. Оригинал ответа сохранён.")
        translated = re.sub(re.escape(token), lambda _match, value=original: value, translated, count=1, flags=re.IGNORECASE)
    return translated
