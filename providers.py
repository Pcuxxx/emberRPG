from __future__ import annotations

import json
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit, urlunsplit
from typing import Any, AsyncIterator

import httpx

from security import decrypt_secret

TIMEOUT = httpx.Timeout(connect=15.0, read=240.0, write=45.0, pool=15.0)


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
    payload["messages"] = messages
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
        payload["system"] = system
    # Anthropic advises choosing temperature or top_p, not both. Temperature is
    # the primary control exposed by Ember RPG for this protocol.
    if "temperature" in generation:
        payload["temperature"] = float(generation["temperature"])
    return payload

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
    if protocol == "anthropic":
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
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.post(url, headers=headers, json=payload)
        if response.is_success:
            body = response.json() if response.content else {}
            usage = _normalize_usage(body.get("usage", {}) if isinstance(body, dict) else {})
            return {
                "ok": True,
                "message": "Соединение подтверждено. Тестовый запрос выполнен.",
                "status": response.status_code,
                "model": body.get("model", provider["model"]) if isinstance(body, dict) else provider["model"],
                "usage": usage,
            }
        return {"ok": False, "message": f"HTTP {response.status_code}: {_extract_error(response)}", "status": response.status_code}
    except httpx.TimeoutException:
        return {"ok": False, "message": "Превышено время ожидания. Проверь адрес и доступность сервера."}
    except httpx.RequestError as exc:
        return {"ok": False, "message": f"Не удалось подключиться: {exc.__class__.__name__}: {exc}"}
    except ValueError:
        return {"ok": False, "message": "Сервер ответил невалидным JSON."}


def _model_entry(item: dict[str, Any]) -> dict[str, Any] | None:
    model_id = item.get("id") or item.get("name") or item.get("model")
    if not model_id:
        return None
    pricing = item.get("pricing") if isinstance(item.get("pricing"), dict) else {}
    architecture = item.get("architecture") if isinstance(item.get("architecture"), dict) else {}
    top_provider = item.get("top_provider") if isinstance(item.get("top_provider"), dict) else {}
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
    models_by_id: dict[str, dict[str, Any]] = {}
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(30.0)) as client:
            url = base
            if protocol == "anthropic":
                # Anthropic's catalogue uses cursor pagination.
                headers.setdefault("anthropic-version", "2023-06-01")
                params: dict[str, str] = {"limit": "1000"}
                for _ in range(5):
                    separator = "&" if "?" in url else "?"
                    response = await client.get(url + separator + urlencode(params), headers=headers)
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
                    response = await client.get(url, headers=headers)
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
    prompt = usage.get("prompt_tokens", usage.get("input_tokens"))
    completion = usage.get("completion_tokens", usage.get("output_tokens"))
    cached = None
    reasoning = None
    prompt_details = usage.get("prompt_tokens_details") or usage.get("input_tokens_details") or {}
    completion_details = usage.get("completion_tokens_details") or usage.get("output_tokens_details") or {}
    if isinstance(prompt_details, dict):
        cached = prompt_details.get("cached_tokens", prompt_details.get("cache_read_input_tokens"))
    if isinstance(completion_details, dict):
        reasoning = completion_details.get("reasoning_tokens")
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
        "total_tokens": usage.get("total_tokens") or (prompt + completion if isinstance(prompt, int) and isinstance(completion, int) else None),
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
    if protocol == "anthropic":
        url = endpoint(provider["base_url"], provider.get("request_path") or "/messages")
        payload = build_anthropic_payload(provider, messages, generation, stream=True)
        headers.setdefault("anthropic-version", "2023-06-01")
        usage: dict[str, Any] = {}
        saw_message_stop = False
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            async with client.stream("POST", url, headers=headers, json=payload) as response:
                if response.status_code >= 400:
                    detail = (await response.aread()).decode("utf-8", "replace")[:1200]
                    raise RuntimeError(f"HTTP {response.status_code}: {detail}")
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
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        async with client.stream("POST", url, headers=headers, json=payload) as response:
            if response.status_code >= 400:
                detail = (await response.aread()).decode("utf-8", "replace")[:1200]
                raise RuntimeError(f"HTTP {response.status_code}: {detail}")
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
    if protocol == "anthropic":
        url = endpoint(provider["base_url"], provider.get("request_path") or "/messages")
        payload = build_anthropic_payload(provider, messages, generation, stream=False)
    else:
        url = endpoint(provider["base_url"], provider.get("request_path") or "/chat/completions")
        payload = build_openai_payload(provider, messages, False, **generation)
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        response = await client.post(url, headers=headers, json=payload)
    if response.status_code >= 400:
        raise RuntimeError(f"HTTP {response.status_code}: {_extract_error(response)}")
    body = response.json()
    if protocol == "anthropic":
        content = "".join(block.get("text", "") for block in body.get("content", []) if block.get("type") == "text")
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
    return {"text": content, "model": body.get("model", provider.get("model", "")), "usage": _normalize_usage(body.get("usage", {}))}
