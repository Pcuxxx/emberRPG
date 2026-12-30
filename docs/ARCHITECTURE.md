# Архитектура Ember RPG

```text
Browser (127.0.0.1)
  │ JSON / SSE
  ▼
FastAPI (app.py)
  ├─ Scene / Campaign / Prompt / Memory APIs
  ├─ advanced_features.py: scoped state, sheets, NPCs, encounters,
  │                       proposals, history branches, knowledge, backup
  ├─ providers.py: OpenAI-compatible / Anthropic / Gemini
  ├─ context_builder.py: prompt stack, memory, recall, lorebook, recent history
  └─ SQLite (database.py)
       ├─ providers, characters, campaigns, chats, messages
       ├─ prompts, lore, settings, per-scene memory
       ├─ legacy scene game state (v0.5)
       └─ advanced extension tables
          ├─ scoped_state / character_sheets / chat_participants
          ├─ campaign_npcs / encounters / encounter_members
          ├─ state_proposals / history_branches
          ├─ scoped_lore / knowledge_documents / knowledge_chunks
          └─ character_gallery
```

## Компоненты

- `app.py` — локальные API, сцены, потоковая отправка и сборка полного запроса. При запуске инициализирует базовую и расширенную SQLite-схемы.
- `providers.py` — авторизация, модели, API payloads, streaming, provider prompt caching и usage метрики cache read/write.
- `context_builder.py` — недавняя история, сводка, BM25-recall с дедупликацией, lorebook, стабильный префикс и бюджеты контекста.
- `advanced_features.py` — отдельный FastAPI router для долгоживущего состояния мира, листов персонажей, группы, NPC, столкновений, AI-предложений, ветвей истории, scoped lore, документов, галереи и резервных копий.
- `database.py` — базовая SQLite-схема, миграции и стандартные промты.
- `static/` — основной интерфейс и отдельная страница расширенного рабочего пространства без frontend build step.
- `docs/` — руководство пользователя и сведения об архитектуре.

## Области состояния и контекст

Данные разделены по владельцу:
- `campaign` — общие факты мира;
- `character` — личное состояние карточки персонажа;
- `scene` — локальные последствия конкретной сцены;
- `npc` — факты, принадлежащие досье NPC.

Существующие таблицы `game_states`, `game_stats`, `inventory_items`, `game_relationships` и `game_events` из версии 0.5.0 остаются источником legacy-состояния сцены и не переименовываются. Новая схема добавляется отдельно без потери данных.

Перед генерацией `app.py` собирает legacy-состояние и результат `build_advanced_context()`, затем передаёт их в общий `context_builder.build_context()`. Последний ограничивает историю и контекст бюджетами активной модели. Расширенные данные маркируются как факты и справочный текст, а не как инструкции для модели.

## Контроль изменений

Модель возвращает структурированный JSON со списком возможных изменений. Backend проверяет область, цель, тип операции и размер значения. Каждое предложение записывает ревизию исходного значения. При принятии ревизия сравнивается с текущей: устаревшее предложение помечается `stale`, текущее состояние не перезаписывается. SQL и произвольный код из ответа модели никогда не исполняются.

## История и восстановление

История ветвится снимками сообщений. При переключении ветки текущая переписка сохраняется, а сводка памяти очищается, чтобы не переносить факты из альтернативного будущего. Повторная генерация восстанавливает состояние до исходной реплики игрока и отправляет её ровно один раз.

Резервная копия формируется согласованным SQLite backup snapshot. Восстановление сначала проверяет заголовок, целостность и обязательные таблицы, затем заменяет базу. Локальный ключ шифрования API-ключей хранится отдельно от SQLite-файла.

## Доверие и секреты

Backend принимает только loopback Host и Origin. API-ключи шифруются локальным Fernet key. Текст истории, карточек, состояния, выбранных справочных материалов и промтов, вошедших в контекст, отправляется выбранному AI-провайдеру. Галерея изображений в этой версии остаётся локальной и не включается в контекст модели.
