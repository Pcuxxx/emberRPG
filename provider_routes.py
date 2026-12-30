from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from database import MODES, db, new_id, row_dict, utc_now
from providers import fetch_models, safe_provider, test_provider
from security import encrypt_secret

router = APIRouter()


class ProviderInput(BaseModel):
    id: str | None = None
    name: str = "Новый API"
    protocol: str = "openai"
    base_url: str = "https://api.openai.com/v1"
    request_path: str = "/chat/completions"
    models_path: str = "/models"
    model: str = ""
    auth_mode: str = "bearer"
    api_key: str = ""
    clear_key: bool = False
    headers: dict[str, Any] = Field(default_factory=dict)
    params: dict[str, Any] = Field(default_factory=dict)
    enabled: bool = True
    stream_usage: bool = True


def _parse_json(value: str | None, fallback: Any) -> Any:
    try:
        return json.loads(value) if value else fallback
    except (json.JSONDecodeError, TypeError):
        return fallback


def get_provider(provider_id: str | None) -> dict[str, Any] | None:
    if not provider_id:
        return None
    with db() as conn:
        return row_dict(conn.execute("SELECT * FROM providers WHERE id=?", (provider_id,)).fetchone())


def get_model_metadata(provider_id: str | None, model_id: str | None) -> dict[str, Any] | None:
    if not provider_id or not model_id:
        return None
    with db() as conn:
        row = conn.execute(
            "SELECT metadata_json FROM provider_models WHERE provider_id=? AND model_id=?",
            (provider_id, model_id),
        ).fetchone()
    return _parse_json(row["metadata_json"], {}) if row else None


@router.post("/api/providers")
def save_provider(item: ProviderInput) -> dict[str, Any]:
    if item.protocol not in {"openai", "anthropic", "gemini"}:
        raise HTTPException(400, "Неподдерживаемый протокол")
    if not item.base_url.startswith(("http://", "https://")):
        raise HTTPException(400, "Endpoint должен начинаться с http:// или https://")
    if item.auth_mode not in {"bearer", "x-api-key", "api-key-header", "google-api-key", "none"}:
        raise HTTPException(400, "Неподдерживаемый способ авторизации")
    if len(item.name) > 100 or len(item.base_url) > 2000:
        raise HTTPException(400, "Слишком длинное название или URL")

    secret_header_words = ("auth", "key", "token", "secret", "credential", "cookie", "signature")
    for header_name, header_value in item.headers.items():
        if any(word in str(header_name).casefold() for word in secret_header_words):
            if "{{api_key}}" not in str(header_value):
                raise HTTPException(
                    400,
                    f"Заголовок {header_name} похож на секретный. Сохрани значение в API key и используй {{{{api_key}}}} в заголовке.",
                )

    now = utc_now()
    provider_id = item.id or new_id()
    existing = get_provider(provider_id)
    encrypted = existing["api_key_enc"] if existing else ""
    if item.clear_key:
        encrypted = ""
    elif item.api_key.strip():
        encrypted = encrypt_secret(item.api_key.strip())

    with db() as conn:
        conn.execute(
            """INSERT INTO providers(
                   id,name,protocol,base_url,request_path,models_path,model,auth_mode,
                   api_key_enc,headers_json,params_json,enabled,stream_usage,created_at,updated_at
               )
               VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
               ON CONFLICT(id) DO UPDATE SET
                 name=excluded.name,protocol=excluded.protocol,base_url=excluded.base_url,
                 request_path=excluded.request_path,models_path=excluded.models_path,
                 model=excluded.model,auth_mode=excluded.auth_mode,
                 api_key_enc=excluded.api_key_enc,headers_json=excluded.headers_json,
                 params_json=excluded.params_json,enabled=excluded.enabled,
                 stream_usage=excluded.stream_usage,updated_at=excluded.updated_at""",
            (
                provider_id, item.name.strip() or "API", item.protocol, item.base_url.rstrip("/"),
                item.request_path or (
                    "/messages" if item.protocol == "anthropic"
                    else ("/models/{model}:generateContent" if item.protocol == "gemini" else "/chat/completions")
                ),
                item.models_path or "/models", item.model.strip(), item.auth_mode, encrypted,
                json.dumps(item.headers, ensure_ascii=False), json.dumps(item.params, ensure_ascii=False),
                int(item.enabled), int(item.stream_usage), existing["created_at"] if existing else now, now,
            ),
        )

    saved = get_provider(provider_id)
    if saved is None:
        raise RuntimeError("Сохранённый API-профиль не найден после записи.")
    return safe_provider(saved)


@router.delete("/api/providers/{provider_id}")
def delete_provider(provider_id: str) -> dict[str, bool]:
    with db() as conn:
        conn.execute("DELETE FROM providers WHERE id=?", (provider_id,))
        for mode in MODES:
            row = conn.execute("SELECT config_json FROM mode_settings WHERE mode=?", (mode,)).fetchone()
            if row:
                config = _parse_json(row["config_json"], {})
                changed = False
                for key in ("provider_id", "memory_provider_id"):
                    if config.get(key) == provider_id:
                        config[key] = ""
                        changed = True
                if changed:
                    conn.execute(
                        "UPDATE mode_settings SET config_json=?,updated_at=? WHERE mode=?",
                        (json.dumps(config, ensure_ascii=False), utc_now(), mode),
                    )
    return {"ok": True}


@router.post("/api/providers/{provider_id}/test")
async def provider_test(provider_id: str) -> dict[str, Any]:
    provider = get_provider(provider_id)
    if not provider:
        raise HTTPException(404, "Профиль API не найден")
    return await test_provider(provider)


@router.get("/api/providers/{provider_id}/models")
async def provider_models(provider_id: str) -> dict[str, Any]:
    provider = get_provider(provider_id)
    if not provider:
        raise HTTPException(404, "Профиль API не найден")
    result = await fetch_models(provider)
    if result.get("ok"):
        with db() as conn:
            for model in result.get("models", []):
                conn.execute(
                    "INSERT INTO provider_models(provider_id,model_id,metadata_json,fetched_at) VALUES(?,?,?,?) "
                    "ON CONFLICT(provider_id,model_id) DO UPDATE SET metadata_json=excluded.metadata_json,fetched_at=excluded.fetched_at",
                    (provider_id, model["id"], json.dumps(model, ensure_ascii=False), utc_now()),
                )
    return result
