# Архитектура Ember RPG

```text
Browser (127.0.0.1)
  │ JSON / SSE
  ▼
FastAPI (app.py)
  ├─ Scene / Campaign / Prompt / Memory APIs
  ├─ providers.py: OpenAI-compatible / Anthropic / Gemini
  ├─ context_builder.py: prompt stack, memory, recall, lorebook, recent history
  └─ SQLite (database.py)
       ├─ profiles, characters, campaigns, chats
       ├─ messages, prompt blocks, lore
       ├─ per-scene game state, stats, inventory, relationships and events
       └─ model metadata and per-scene memory
```

## Компоненты
- `app.py` — локальные API, сцены, потоковая отправка и сборка ответа.
- `providers.py` — авторизация, модели, API payloads, streaming и usage.
- `context_builder.py` — контекст конкретной сцены с бюджетами и безопасным разделением инструкций и данных.
- `database.py` — SQLite-схема, миграции, стандартные промты и профили режимов.
- `game_states`, `game_stats`, `inventory_items`, `game_relationships`, `game_events` — отдельное, привязанное к сцене состояние; данные добавляются в контекст явно и не извлекаются автоматически из текста модели.
- `static/` — клиент без дополнительного build step.
- `presets/prompts/` — version-controlled наборы промтов.

Roleplay и D&D разделены через `mode_settings`, `prompt_blocks.mode` и `chats.mode`. Профили API общие, но выбор модели — независимый в каждом режиме и сцене.

## Доверие и секреты
Backend принимает только loopback Host и Origin. API-ключи шифруются локальным Fernet key. Текст карточек, истории, промтов и лорбука отправляется выбранному AI-провайдеру в составе контекста. Сохраняй всю папку данных вместе с ключом шифрования.
