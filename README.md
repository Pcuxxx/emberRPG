# Ember RPG

**Локальная мастерская для AI Roleplay и настольных RPG.** Персонажи, кампании, история, память, лорбук и API-модели собраны в одном рабочем пространстве на твоём компьютере.

[Быстрый старт](#быстрый-старт) · [Возможности](#возможности) · [API](#подключение-моделей) · [Документация](#документация) · [Скачать v0.3.0](https://github.com/Pcuxxx/emberRPG/releases/download/v0.3.0/EmberRPG-v0.3.0.zip) · [Все релизы](https://github.com/Pcuxxx/emberRPG/releases)

## Что это

Ember RPG — локальное веб-приложение на Python/FastAPI, HTML/CSS/JavaScript и SQLite. Node.js-сборка не требуется. Запросы отправляются только к выбранному пользователем AI API или локальному inference-серверу.

Режимы **Roleplay** и **D&D** независимы: у каждого свои промты, модель по умолчанию, параметры генерации и бюджеты истории.

## Возможности

| Раздел | Возможности |
|---|---|
| Roleplay | Карточки персонажей, сценарии, первые реплики, примеры диалогов, отдельные сцены |
| D&D | Кампании, сеттинг, правила, заметки, промт Dungeon Master и броски костей |
| Prompt Studio | Модульные system/user/assistant-блоки, порядок, включение и готовые наборы |
| Персонажи | Импорт/экспорт основных текстовых полей Character Card v2 |
| Лорбук | Ключевые слова, приоритеты, автоматическая активация |
| История | Полный локальный архив, сводки, закреплённые факты, поиск старых фрагментов |
| Модели | OpenAI-compatible, Anthropic Messages и нативный Google Gemini |
| Настройки | Отдельная генерация и лимиты контекста/истории для каждого режима |
| Статистика | Usage и цена от API; приблизительная оценка, если usage не предоставлен |

## Быстрый старт

**Windows:** скачай ZIP из [страницы релизов](https://github.com/Pcuxxx/emberRPG/releases), распакуй и запусти `start_windows.bat`.

**Linux:**
```bash
chmod +x start_linux.sh
./start_linux.sh
```

Скрипты создают виртуальное окружение и устанавливают отсутствующие зависимости. Требуется Python 3.11+.

**Ручной запуск:**
```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux:   source .venv/bin/activate
python -m pip install -r requirements.txt
python run.py
```

Интерфейс откроется на `http://127.0.0.1:8765`.

## Подключение моделей

В разделе **Подключения API** выбери готовый профиль, вставь ключ и загрузи каталог моделей.

- **OpenAI-compatible Chat Completions:** OpenAI, OpenRouter, DeepSeek, Groq, Mistral, Together AI, Fireworks, SambaNova, SiliconFlow, Cerebras, xAI и совместимые локальные серверы.
- **Anthropic Messages:** нативный Messages API и SSE.
- **Google Gemini:** нативные `generateContent` / `streamGenerateContent`, авторизация Google API key и каталог моделей.

Совместимость протокола не означает, что каждая модель поддерживает каждый параметр. Точные адреса описаны в [матрице провайдеров](docs/PROVIDER_MATRIX.md).

API-ключи шифруются локально и не возвращаются браузеру. При резервном копировании сохраняй всю папку данных Ember, включая файл ключа шифрования.

## Настройки и память

Для каждого режима можно выбрать основную модель и отдельную модель памяти, настроить temperature, Top P, максимальный вывод, бюджет контекста, размер недавней истории, лимит старых найденных фрагментов, лорбук, частоту и размер сводки. Дополнительные поля конкретного API задаются JSON-объектом.

Полная переписка остаётся в SQLite. В запрос передаётся только контекст в пределах установленных бюджетов: промты, карточка/кампания, сводка, релевантные старые фрагменты, лорбук и последние сообщения.

## Готовые игровые промты

Prompt Studio умеет загружать наборы одним действием: Fantasy Campaign DM, OSR Sandbox Referee, Immersive Character Roleplay, Modern Dramatic Roleplay и Adult Romance. Последний предназначен для совершеннолетних персонажей, уважает согласие и использует non-graphic fade-to-black.

Это оригинальные Ember-промты, а не копии сторонних паков. Источники и идеи: [Prompt Library](docs/PROMPT_LIBRARY.md), [источники и лицензии](docs/PROMPT_SOURCES.md).

## Структура репозитория

```text
emberRPG/
├── app.py                    # FastAPI и игровая логика
├── database.py               # SQLite, миграции, стандартные промты
├── providers.py              # API-протоколы, модели, streaming, usage
├── context_builder.py        # История, память, recall, lorebook
├── security.py               # Локальное шифрование секретов
├── run.py                    # Запуск сервера
├── static/                   # HTML, CSS, JavaScript интерфейса
├── presets/prompts/           # Импортируемые игровые prompt-паки
├── docs/                     # Документация и справочники
├── tests/                    # Автоматические тесты
├── scripts/                  # Сборка релизов
└── .github/workflows/         # CI и релизная автоматизация
```

## Документация

- [Архитектура](docs/ARCHITECTURE.md) · [Настройки](docs/CONFIGURATION.md)
- [Провайдеры](docs/PROVIDERS.md) · [Матрица API](docs/PROVIDER_MATRIX.md)
- [Память](docs/MEMORY.md)
- [Prompt Studio](docs/PROMPTS.md) · [Библиотека промтов](docs/PROMPT_LIBRARY.md) · [Источники](docs/PROMPT_SOURCES.md)
- [Roadmap](docs/ROADMAP.md) · [Changelog](CHANGELOG.md)

## Приватность

Backend слушает loopback-интерфейс и отклоняет внешние Host/Origin. SQLite и ключи находятся на устройстве пользователя. Текст истории, промтов, карточек и лорбука отправляется выбранному AI-провайдеру в составе запроса. Подробности: [SECURITY.md](SECURITY.md) и [MEMORY.md](docs/MEMORY.md).

## Разработка

```bash
python -m pip install -r requirements-dev.txt
python -m unittest discover -s tests -v
node --check static/app.js
python -m compileall -q .
```

CI проверяет синтаксис Python/JavaScript и запускает тесты.

## Текущие границы

Ember — не полноценный VTT. D&D-режим пока не заменяет лист персонажа, карту боя, автоматическую инициативу, управление HP/слотами и проверку правил. Импорт Character Card v2 покрывает основные текстовые поля, не все расширения формата. Групповые сцены, ветвление истории и векторный RAG остаются планами, а не готовыми функциями.

## Лицензия

MIT. См. [LICENSE](LICENSE).
