from __future__ import annotations

import json
import logging
import time
from contextlib import asynccontextmanager
from urllib.parse import quote, urlencode, urljoin, urlsplit
from typing import Any, AsyncIterator

import httpx

from security import decrypt_secret

TIMEOUT = httpx.Timeout(connect=15.0, read=240.0, write=45.0, pool=15.0)
HTTP_LIMITS = httpx.Limits(max_connections=40, max_keepalive_connections=20, keepalive_expiry=30.0)
logger = logging.getLogger("ember.providers")
_shared_http_client: httpx.AsyncClient | None = None


class ProviderHTTPError(RuntimeError):
    def __init__(self, status_code: int, detail: str, retry_after: float | None = None):
        super().__init__(f"HTTP {status_code}: {detail}")
        self.status_code = status_code
        self.retry_after = retry_after


def create_http_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=TIMEOUT, limits=HTTP_LIMITS)


def set_shared_http_client(client: httpx.AsyncClient | None) -> None:
    global _shared_http_client
    _shared_http_client = client


@asynccontextmanager
async def http_client_scope(timeout: httpx.Timeout | None = None):
    """Reuse the lifespan client; create a short-lived fallback for direct integrations/tests."""
    if _shared_http_client is not None:
        yield _shared_http_client
        return
    async with httpx.AsyncClient(timeout=timeout or TIMEOUT, limits=HTTP_LIMITS) as client:
        yield client


def _retry_after(response: httpx.Response) -> float | None:
    value = response.headers.get("Retry-After", "").strip()
    try:
        return max(0.0, min(30.0, float(value)))
    except (TypeError, ValueError):
        return None


async def _raise_provider_http_error(response: httpx.Response) -> None:
    body = (await response.aread()).decode("utf-8", "replace")
    try:
        parsed = json.loads(body)
        error = parsed.get("error", {}) if isinstance(parsed, dict) else {}
        detail = error.get("message") if isinstance(error, dict) else ""
    except json.JSONDecodeError:
        detail = ""
    if not detail:
        detail = body[:1200] or response.reason_phrase
    raise ProviderHTTPError(response.status_code, str(detail)[:1200], _retry_after(response))


def parse_json(value: str | None, fallback: Any) -> Any:
    try:
        return json.loads(value) if value else fallback
    except (json.JSONDecodeError, TypeError):
        return fallback


def endpoint(base_url: str, path: str) -> str:
    return base_url.rstrip("/") + "/" + path.lstrip("/")


def safe_provider(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "protocol": row["protocol"],
        "base_url": row["base_url"],
        "request_path": row["request_path"],
        "models_path": row["models_path"],
        "model": row["model"],
        "auth_mode": row["auth_mode"],
        "headers": parse_json(row.get("headers_json"), {}),
        "params": parse_json(row.get("params_json"), {}),
        "has_api_key": bool(row.get("api_key_enc")),
        "enabled": bool(row["enabled"]),
        "stream_usage": bool(row.get("stream_usage", 1)),
    }


def request_headers(provider: dict[str, Any]) -> dict[str, str]:
    api_key = decrypt_secret(provider.get("api_key_enc", ""))
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    auth_mode = provider.get("auth_mode", "bearer")
    if api_key and auth_mode == "bearer":
        headers["Authorization"] = f"Bearer {api_key}"
    elif api_key and auth_mode == "google-api-key":
        headers["x-goog-api-key"] = api_key
    elif api_key and auth_mode == "x-api-key":
        headers["x-api-key"] = api_key
        headers.setdefault("anthropic-version", "2023-06-01")
    elif api_key and auth_mode == "api-key-header":
        headers["api-key"] = api_key
    custom = parse_json(provider.get("headers_json"), {})
    if isinstance(custom, dict):
        for key, value in custom.items():
            if isinstance(value, (str, int, float)):
                rendered = str(value).replace("{{api_key}}", api_key).replace("{{model}}", provider.get("model", ""))
                headers[str(key)] = rendered
    return headers


def _provider_params(provider: dict[str, Any]) -> dict[str, Any]:
    extra = parse_json(provider.get("params_json"), {})
    return dict(extra) if isinstance(extra, dict) else {}


def build_openai_payload(provider: dict[str, Any], messages: list[dict[str, str]], stream: bool, **overrides: Any) -> dict[str, Any]:
    payload = {
        "model": provider.get("model", ""),
        "messages": messages,
        "stream": stream,
        "temperature": 0.9,
        "top_p": 0.95,
        "max_tokens": 1800,
    }
    payload.update(_provider_params(provider))
    payload.update(overrides)
    payload["model"] = provider.get("model", "")
    payload["messages"] = [{key: value for key, value in message.items() if not key.startswith("_")} for message in messages]
    payload["stream"] = stream
    if stream and provider.get("stream_usage", True) and "openrouter.ai" not in str(provider.get("base_url", "")).casefold():
        stream_options = payload.get("stream_options", {})
        if not isinstance(stream_options, dict):
            stream_options = {}
        stream_options.setdefault("include_usage", True)
        payload["stream_options"] = stream_options
    return payload


def split_anthropic_messages(messages: list[dict[str, str]]) -> tuple[str, list[dict[str, str]]]:
    systems = [m["content"] for m in messages if m["role"] == "system" and m.get("content")]
    turns = [{"role": m["role"], "content": m["content"]} for m in messages if m["role"] in ("user", "assistant")]
    merged: list[dict[str, str]] = []
    for turn in turns:
        if merged and merged[-1]["role"] == turn["role"]:
            merged[-1]["content"] += "\n\n" + turn["content"]
        else:
            merged.append(turn)
    if not merged or merged[0]["role"] != "user":
        merged.insert(0, {"role": "user", "content": "Begin the scene."})
    return "\n\n".join(systems), merged



def build_anthropic_payload(
    provider: dict[str, Any], messages: list[dict[str, str]], generation: dict[str, Any], *, stream: bool
) -> dict[str, Any]:
    """Build a Messages API payload without combining temperature and top_p."""
    system, turns = split_anthropic_messages(messages)
    payload: dict[str, Any] = _provider_params(provider)
    payload.update({
        "model": provider.get("model", ""),
        "max_tokens": int(generation.get("max_tokens", 1800)),
        "messages": turns,
    })
    if stream:
        payload["stream"] = True
    if system:
        system_messages = [message for message in messages if message.get("role") == "system" and message.get("content")]
        try:
            cacheable_count = max(0, int(provider.get("cacheable_system_blocks", 0)))
        except (TypeError, ValueError):
            cacheable_count = 0
        cacheable_count = min(cacheable_count, len(system_messages))
        if provider.get("prompt_cache", False) and cacheable_count:
            # Break the cache after the stable prompt stack. Memory, lore, retrieved
            # excerpts and current scene state are appended later and remain dynamic.
            blocks: list[dict[str, Any]] = [
                {"type": "text", "text": str(message["content"])}
                for message in system_messages
            ]
            blocks[cacheable_count - 1]["cache_control"] = {"type": "ephemeral"}
            payload["system"] = blocks
        else:
            payload["system"] = system
    # Anthropic advises choosing temperature or top_p, not both. Temperature is
    # the primary control exposed by Ember RPG for this protocol.
    if "temperature" in generation:
        payload["temperature"] = float(generation["temperature"])
    for key, value in generation.items():
        if key not in {"temperature", "top_p", "max_tokens", "model", "messages", "stream"}:
            payload[key] = value
    return payload

def _gemini_url(provider: dict[str, Any], *, stream: bool) -> str:
    model = quote(str(provider.get("model") or ""), safe="")
    default_path = "/models/{model}:streamGenerateContent" if stream else "/models/{model}:generateContent"
    path = str(provider.get("request_path") or default_path).replace("{model}", model)
    if stream and path.endswith(":generateContent"):
        path = path[:-len(":generateContent")] + ":streamGenerateContent"
    elif not stream and path.endswith(":streamGenerateContent"):
        path = path[:-len(":streamGenerateContent")] + ":generateContent"
    url = endpoint(str(provider["base_url"]), path)
    if stream and "alt=sse" not in url:
        url += ("&" if "?" in url else "?") + "alt=sse"
    return url


def build_gemini_payload(
    provider: dict[str, Any], messages: list[dict[str, str]], generation: dict[str, Any], *, stream: bool
) -> dict[str, Any]:
    """Translate the internal chat format to Gemini generateContent."""
    payload = _provider_params(provider)
    contents: list[dict[str, Any]] = []
    system_parts: list[dict[str, str]] = []
    for message in messages:
        role = str(message.get("role") or "user")
        content = str(message.get("content") or "")
        if not content:
            continue
        if role == "system":
            system_parts.append({"text": content})
            continue
        gemini_role = "model" if role == "assistant" else "user"
        if contents and contents[-1]["role"] == gemini_role:
            contents[-1]["parts"].append({"text": content})
        else:
            contents.append({"role": gemini_role, "parts": [{"text": content}]})
    if not contents or contents[0]["role"] != "user":
        contents.insert(0, {"role": "user", "parts": [{"text": "Begin the scene."}]})

    generation_config = dict(payload.get("generationConfig") or {})
    aliases = {
        "temperature": "temperature", "top_p": "topP", "top_k": "topK",
        "max_tokens": "maxOutputTokens", "max_output_tokens": "maxOutputTokens",
        "stop": "stopSequences", "stop_sequences": "stopSequences",
        "frequency_penalty": "frequencyPenalty", "presence_penalty": "presencePenalty",
        "candidate_count": "candidateCount", "response_mime_type": "responseMimeType",
        "response_schema": "responseSchema", "thinking_config": "thinkingConfig",
    }
    direct_fields = {
        "temperature", "topP", "topK", "maxOutputTokens", "stopSequences", "seed",
        "frequencyPenalty", "presencePenalty", "candidateCount", "responseMimeType",
        "responseSchema", "thinkingConfig", "mediaResolution",
    }
    for key, value in generation.items():
        target = aliases.get(key, key if key in direct_fields else None)
        if target:
            generation_config[target] = value
    if isinstance(generation_config.get("stopSequences"), str):
        generation_config["stopSequences"] = [generation_config["stopSequences"]]

    payload["contents"] = contents
    if system_parts:
        payload["systemInstruction"] = {"parts": system_parts}
    if generation_config:
        payload["generationConfig"] = generation_config
    return payload


def _gemini_text(body: dict[str, Any]) -> str:
    candidates = body.get("candidates") or []
    if not candidates or not isinstance(candidates[0], dict):
        return ""
    content = candidates[0].get("content") or {}
    parts = content.get("parts") or []
    return "".join(str(part.get("text") or "") for part in parts if isinstance(part, dict))


def _extract_error(response: httpx.Response) -> str:
    detail = response.text[:1200]
    try:
        parsed = response.json()
        if isinstance(parsed, dict):
            err = parsed.get("error", {})
            if isinstance(err, dict):
                detail = str(err.get("message") or err.get("type") or parsed.get("message") or detail)
            else:
                detail = str(err or parsed.get("message") or detail)
    except (ValueError, TypeError):
        pass
    return detail


async def test_provider(provider: dict[str, Any]) -> dict[str, Any]:
    if not provider.get("model"):
        return {"ok": False, "message": "Укажи идентификатор модели перед проверкой."}
    protocol = provider.get("protocol", "openai")
    headers = request_headers(provider)
    if protocol == "gemini":
        url = _gemini_url(provider, stream=False)
        payload = build_gemini_payload(provider, [
            {"role": "system", "content": "Return the exact text OK."},
            {"role": "user", "content": "Return exactly: OK"},
        ], {"max_tokens": 12, "temperature": 0}, stream=False)
    elif protocol == "anthropic":
        url = endpoint(provider["base_url"], provider.get("request_path") or "/messages")
        headers.setdefault("anthropic-version", "2023-06-01")
        payload = {
            **_provider_params(provider),
            "model": provider["model"], "max_tokens": 12,
            "system": "Return the exact text OK.",
            "messages": [{"role": "user", "content": "Return exactly: OK"}],
        }
    else:
        url = endpoint(provider["base_url"], provider.get("request_path") or "/chat/completions")
        payload = build_openai_payload(provider, [{"role": "user", "content": "Return exactly: OK"}], False,
                                       max_tokens=12, temperature=0, top_p=1)
    ping_started = time.perf_counter()
    host = urlsplit(url).hostname or "unknown"
    logger.info(
        "PROVIDER PING START | provider=%s | protocol=%s | host=%s | model=%s",
        str(provider.get("id") or "unknown")[:8],
        protocol,
        host,
        provider["model"],
    )
    try:
        async with http_client_scope() as client:
            response = await client.post(url, headers=headers, json=payload)
        elapsed_ms = (time.perf_counter() - ping_started) * 1000
        if response.is_success:
            body = response.json() if response.content else {}
            usage = _normalize_usage(body.get("usage", {}) if isinstance(body, dict) else {})
            response_model = body.get("model", provider["model"]) if isinstance(body, dict) else provider["model"]
            logger.info(
                "PROVIDER PING OK | provider=%s | model=%s | HTTP %d | %.1f ms",
                str(provider.get("id") or "unknown")[:8],
                response_model,
                response.status_code,
                elapsed_ms,
            )
            return {
                "ok": True,
                "message": "Соединение подтверждено. Тестовый запрос выполнен.",
                "status": response.status_code,
                "model": response_model,
                "usage": usage,
            }
        logger.warning(
            "PROVIDER PING FAILED | provider=%s | host=%s | HTTP %d | %.1f ms",
            str(provider.get("id") or "unknown")[:8],
            host,
            response.status_code,
            elapsed_ms,
        )
        return {"ok": False, "message": f"HTTP {response.status_code}: {_extract_error(response)}", "status": response.status_code}
    except httpx.TimeoutException:
        logger.warning(
            "PROVIDER PING TIMEOUT | provider=%s | host=%s | %.1f ms",
            str(provider.get("id") or "unknown")[:8],
            host,
            (time.perf_counter() - ping_started) * 1000,
        )
        return {"ok": False, "message": "Превышено время ожидания. Проверь адрес и доступность сервера."}
    except httpx.RequestError as exc:
        logger.warning(
            "PROVIDER PING ERROR | provider=%s | host=%s | type=%s | %.1f ms",
            str(provider.get("id") or "unknown")[:8],
            host,
            exc.__class__.__name__,
            (time.perf_counter() - ping_started) * 1000,
        )
        return {"ok": False, "message": f"Не удалось подключиться: {exc.__class__.__name__}: {exc}"}
    except ValueError:
        logger.warning(
            "PROVIDER PING INVALID JSON | provider=%s | host=%s | %.1f ms",
            str(provider.get("id") or "unknown")[:8],
            host,
            (time.perf_counter() - ping_started) * 1000,
        )
        return {"ok": False, "message": "Сервер ответил невалидным JSON."}


def _model_entry(item: dict[str, Any]) -> dict[str, Any] | None:
    model_id = item.get("id") or item.get("name") or item.get("model")
    if not model_id:
        return None
    pricing = item.get("pricing") if isinstance(item.get("pricing"), dict) else {}
    architecture_value = item.get("architecture")
    architecture: dict[str, Any] = (
        architecture_value if isinstance(architecture_value, dict) else {}
    )
    top_provider_value = item.get("top_provider")
    top_provider: dict[str, Any] = (
        top_provider_value if isinstance(top_provider_value, dict) else {}
    )
    return {
        "id": str(model_id),
        "name": str(item.get("name") or item.get("display_name") or model_id),
        "context_length": item.get("context_length") or item.get("context_window") or top_provider.get("context_length"),
        "max_output_tokens": item.get("max_output_tokens") or item.get("max_completion_tokens") or top_provider.get("max_completion_tokens"),
        "pricing": pricing,
        "supported_parameters": item.get("supported_parameters", []),
        "input_modalities": architecture.get("input_modalities", item.get("input_modalities", [])),
        "output_modalities": architecture.get("output_modalities", item.get("output_modalities", [])),
        "description": str(item.get("description", ""))[:500],
        "created": item.get("created"),
        "deprecated": item.get("deprecated", False),
    }


async def fetch_models(provider: dict[str, Any]) -> dict[str, Any]:
    """Fetch and normalize a provider's catalogue, following known pagination contracts."""
    headers = request_headers(provider)
    base = endpoint(provider["base_url"], provider.get("models_path") or "/models")
    protocol = provider.get("protocol", "openai")
    is_openrouter = "openrouter.ai" in str(provider.get("base_url", "")).casefold()
    is_gemini = protocol == "gemini"
    models_by_id: dict[str, dict[str, Any]] = {}
    try:
        async with http_client_scope(timeout=httpx.Timeout(30.0)) as client:
            url = base
            if is_gemini:
                # Gemini model names use "models/" prefixes and page tokens.
                params: dict[str, str] = {"pageSize": "1000"}
                for _ in range(10):
                    response = await client.get(url, headers=headers, params=params, timeout=httpx.Timeout(30.0))
                    response.raise_for_status()
                    body = response.json()
                    items = body.get("models", []) if isinstance(body, dict) else []
                    if not isinstance(items, list):
                        break
                    for item in items:
                        if not isinstance(item, dict):
                            continue
                        methods = item.get("supportedGenerationMethods") or []
                        if methods and "generateContent" not in methods:
                            continue
                        raw_id = str(item.get("name") or item.get("id") or "")
                        model_id = raw_id.removeprefix("models/")
                        if not model_id:
                            continue
                        models_by_id[model_id] = {
                            "id": model_id,
                            "name": str(item.get("displayName") or model_id),
                            "context_length": item.get("inputTokenLimit"),
                            "max_output_tokens": item.get("outputTokenLimit"),
                            "description": str(item.get("description") or "")[:500],
                            "supported_parameters": methods,
                            "deprecated": False,
                        }
                    page_token = body.get("nextPageToken") if isinstance(body, dict) else None
                    if not page_token:
                        break
                    params = {"pageSize": "1000", "pageToken": str(page_token)}
            elif protocol == "anthropic":
                # Anthropic's catalogue uses cursor pagination:
                headers.setdefault("anthropic-version", "2023-06-01")
                params: dict[str, str] = {"limit": "1000"}
                for _ in range(5):
                    separator = "&" if "?" in url else "?"
                    response = await client.get(url + separator + urlencode(params), headers=headers, timeout=httpx.Timeout(30.0))
                    response.raise_for_status()
                    body = response.json()
                    items = body.get("data", []) if isinstance(body, dict) else []
                    if not isinstance(items, list):
                        break
                    for item in items:
                        if isinstance(item, dict) and (entry := _model_entry(item)):
                            models_by_id[entry["id"]] = entry
                    if not body.get("has_more") or not items:
                        break
                    last_id = body.get("last_id") or items[-1].get("id")
                    if not last_id:
                        break
                    params = {"limit": "1000", "after_id": str(last_id)}
                    # `url` remains the configured endpoint; only cursor parameters change.
            elif is_openrouter:
                # OpenRouter can return a very large catalogue; cap each request and follow its next link.
                separator = "&" if "?" in url else "?"
                url = url + separator + urlencode({"limit": 500, "offset": 0})
                for _ in range(5):
                    response = await client.get(url, headers=headers, timeout=httpx.Timeout(30.0))
                    response.raise_for_status()
                    body = response.json()
                    items = body.get("data", []) if isinstance(body, dict) else []
                    if not isinstance(items, list):
                        break
                    for item in items:
                        if isinstance(item, dict) and (entry := _model_entry(item)):
                            models_by_id[entry["id"]] = entry
                    next_link = (body.get("links") or {}).get("next") if isinstance(body, dict) else None
                    if not next_link:
                        break
                    url = urljoin(str(response.request.url), str(next_link))
            else:
                response = await client.get(url, headers=headers)
                response.raise_for_status()
                body = response.json()
                items = body.get("data", body.get("models", [])) if isinstance(body, dict) else body
                if not isinstance(items, list):
                    return {"ok": False, "models": [], "message": "Каталог вернул неизвестный формат. Введи ID модели вручную."}
                for item in items:
                    if isinstance(item, dict) and (entry := _model_entry(item)):
                        models_by_id[entry["id"]] = entry
        models = sorted(models_by_id.values(), key=lambda x: x["id"].casefold())
        return {"ok": True, "models": models, "message": f"Получено моделей: {len(models)}"}
    except httpx.HTTPStatusError as exc:
        return {"ok": False, "models": [], "message": f"HTTP {exc.response.status_code}. У сервиса может не быть совместимого каталога моделей; ID можно указать вручную."}
    except (httpx.RequestError, ValueError) as exc:
        return {"ok": False, "models": [], "message": f"Не удалось получить список моделей: {exc.__class__.__name__}. ID можно указать вручную."}


def _normalize_usage(usage: Any) -> dict[str, Any]:
    if not isinstance(usage, dict):
        return {}
    prompt = usage.get("prompt_tokens", usage.get("input_tokens", usage.get("promptTokenCount")))
    completion = usage.get("completion_tokens", usage.get("output_tokens", usage.get("candidatesTokenCount")))
    cached = None
    reasoning = None
    prompt_details = usage.get("prompt_tokens_details") or usage.get("input_tokens_details") or {}
    completion_details = usage.get("completion_tokens_details") or usage.get("output_tokens_details") or {}
    if isinstance(prompt_details, dict):
        cached = prompt_details.get("cached_tokens", prompt_details.get("cache_read_input_tokens"))
    if cached is None:
        cached = usage.get("cachedContentTokenCount")
    if isinstance(completion_details, dict):
        reasoning = completion_details.get("reasoning_tokens")
    if reasoning is None:
        reasoning = usage.get("thoughtsTokenCount")
    # Anthropic reports cache accounting on the usage object itself.
    if cached is None:
        cached = usage.get("cache_read_input_tokens")
    cache_created = usage.get("cache_creation_input_tokens")
    uncached_prompt = prompt
    # Anthropic reports cache-read and cache-creation tokens separately from input_tokens.
    # OpenAI-compatible prompt_tokens already includes cached_tokens, so never add them twice.
    anthropic_usage_shape = "prompt_tokens" not in usage and "input_tokens" in usage
    if anthropic_usage_shape and isinstance(prompt, int):
        prompt = prompt + int(cached or 0) + int(cache_created or 0)
    result: dict[str, Any] = {
        "input_tokens": prompt,
        "reported_input_tokens": uncached_prompt,
        "output_tokens": completion,
        "total_tokens": usage.get("total_tokens", usage.get("totalTokenCount")) or (prompt + completion if isinstance(prompt, int) and isinstance(completion, int) else None),
        "cached_tokens": cached,
        "cache_creation_input_tokens": cache_created,
        "reasoning_tokens": reasoning,
        "cost_usd": usage.get("cost", usage.get("total_cost")),
        "raw": usage,
    }
    return {key: value for key, value in result.items() if value is not None}


async def stream_completion_events(
    provider: dict[str, Any], messages: list[dict[str, str]], generation: dict[str, Any]
) -> AsyncIterator[dict[str, Any]]:
    protocol = provider.get("protocol", "openai")
    headers = request_headers(provider)
    if protocol == "gemini":
        url = _gemini_url(provider, stream=True)
        payload = build_gemini_payload(provider, messages, generation, stream=True)
        async with http_client_scope() as client:
            async with client.stream("POST", url, headers=headers, json=payload) as response:
                if response.status_code >= 400:
                    await _raise_provider_http_error(response)
                usage: dict[str, Any] = {}
                async for line in response.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    raw = line[5:].strip()
                    if not raw:
                        continue
                    try:
                        event = json.loads(raw)
                    except json.JSONDecodeError:
                        continue
                    if isinstance(event.get("error"), dict):
                        raise RuntimeError(event["error"].get("message", "Gemini stream error"))
                    text = _gemini_text(event)
                    if text:
                        yield {"type": "delta", "text": text}
                    if isinstance(event.get("usageMetadata"), dict):
                        usage.update(event["usageMetadata"])
                if usage:
                    yield {"type": "usage", "usage": _normalize_usage(usage)}
        return
    if protocol == "anthropic":
        url = endpoint(provider["base_url"], provider.get("request_path") or "/messages")
        payload = build_anthropic_payload(provider, messages, generation, stream=True)
        headers.setdefault("anthropic-version", "2023-06-01")
        usage: dict[str, Any] = {}
        saw_message_stop = False
        async with http_client_scope() as client:
            async with client.stream("POST", url, headers=headers, json=payload) as response:
                if response.status_code >= 400:
                    await _raise_provider_http_error(response)
                event_type = ""
                async for line in response.aiter_lines():
                    if line.startswith("event:"):
                        event_type = line[6:].strip()
                        continue
                    if not line.startswith("data:"):
                        continue
                    raw = line[5:].strip()
                    if not raw:
                        continue
                    try:
                        event = json.loads(raw)
                    except json.JSONDecodeError:
                        continue
                    kind = event.get("type") or event_type
                    if isinstance(event.get("error"), dict):
                        raise RuntimeError(event["error"].get("message", "Anthropic stream error"))
                    if kind == "message_start":
                        message = event.get("message", {})
                        if message.get("model"):
                            yield {"type": "meta", "model": message["model"]}
                        if isinstance(message.get("usage"), dict):
                            usage.update(message["usage"])
                    elif kind == "content_block_delta":
                        delta = event.get("delta", {})
                        if delta.get("type") == "text_delta" and delta.get("text"):
                            yield {"type": "delta", "text": delta["text"]}
                    elif kind == "message_delta":
                        if isinstance(event.get("usage"), dict):
                            usage.update(event["usage"])
                    elif kind == "message_stop":
                        saw_message_stop = True
                        if usage:
                            yield {"type": "usage", "usage": _normalize_usage(usage)}
                    elif kind == "error":
                        raise RuntimeError(event.get("error", {}).get("message", "Anthropic stream error"))
        if not saw_message_stop:
            raise RuntimeError("Поток Anthropic завершился до message_stop; ответ может быть неполным.")
        if usage and not saw_message_stop:
            yield {"type": "usage", "usage": _normalize_usage(usage)}
        return

    url = endpoint(provider["base_url"], provider.get("request_path") or "/chat/completions")
    payload = build_openai_payload(provider, messages, True, **generation)
    usage: dict[str, Any] = {}
    async with http_client_scope() as client:
        async with client.stream("POST", url, headers=headers, json=payload) as response:
            if response.status_code >= 400:
                await _raise_provider_http_error(response)
            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue
                raw = line[5:].strip()
                if not raw:
                    continue
                if raw == "[DONE]":
                    break
                try:
                    event = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                if event.get("model"):
                    yield {"type": "meta", "model": event["model"]}
                if isinstance(event.get("usage"), dict):
                    usage.update(event["usage"])
                for choice in event.get("choices", []):
                    delta = choice.get("delta", {})
                    content = delta.get("content")
                    if isinstance(content, str) and content:
                        yield {"type": "delta", "text": content}
                    elif isinstance(content, list):
                        for part in content:
                            if isinstance(part, dict) and part.get("type") == "text" and part.get("text"):
                                yield {"type": "delta", "text": part["text"]}
    if usage:
        yield {"type": "usage", "usage": _normalize_usage(usage)}


async def stream_completion(provider: dict[str, Any], messages: list[dict[str, str]], generation: dict[str, Any]) -> AsyncIterator[str]:
    """Backward-compatible text-only iterator used by small integrations and tests."""
    async for event in stream_completion_events(provider, messages, generation):
        if event.get("type") == "delta":
            yield str(event.get("text", ""))


async def complete_text(provider: dict[str, Any], messages: list[dict[str, str]], generation: dict[str, Any]) -> dict[str, Any]:
    """Non-stream request for memory summarization and maintenance tasks."""
    protocol = provider.get("protocol", "openai")
    headers = request_headers(provider)
    if protocol == "gemini":
        url = _gemini_url(provider, stream=False)
        payload = build_gemini_payload(provider, messages, generation, stream=False)
    elif protocol == "anthropic":
        url = endpoint(provider["base_url"], provider.get("request_path") or "/messages")
        payload = build_anthropic_payload(provider, messages, generation, stream=False)
    else:
        url = endpoint(provider["base_url"], provider.get("request_path") or "/chat/completions")
        payload = build_openai_payload(provider, messages, False, **generation)
    async with http_client_scope() as client:
        response = await client.post(url, headers=headers, json=payload)
    if response.status_code >= 400:
        raise RuntimeError(f"HTTP {response.status_code}: {_extract_error(response)}")
    body = response.json()
    if protocol == "gemini":
        content = _gemini_text(body)
        usage = _normalize_usage(body.get("usageMetadata", {}))
    elif protocol == "anthropic":
        content = "".join(block.get("text", "") for block in body.get("content", []) if block.get("type") == "text")
        usage = _normalize_usage(body.get("usage", {}))
    else:
        choices = body.get("choices", [])
        content = ""
        if choices:
            message = choices[0].get("message", {})
            content_value = message.get("content", "")
            if isinstance(content_value, str):
                content = content_value
            elif isinstance(content_value, list):
                content = "".join(part.get("text", "") for part in content_value if isinstance(part, dict))
    normalized_usage = usage if protocol in {"anthropic", "gemini"} else _normalize_usage(body.get("usage", {}))
    return {"text": content, "model": body.get("model", provider.get("model", "")), "usage": normalized_usage}
