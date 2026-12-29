# Подключения и API-провайдеры

## Поддерживаемые протоколы

### OpenAI-compatible Chat Completions

Адаптер отправляет запрос на настраиваемый `request_path` (по умолчанию `/chat/completions`) и ожидает совместимый Chat Completions SSE stream. Это общий вариант для OpenAI, OpenRouter, DeepSeek, Groq, Mistral, Together AI и многих локальных серверов вроде Ollama или LM Studio, если включён совместимый endpoint.

При включённом `stream_usage` приложение добавляет `stream_options.include_usage`, кроме OpenRouter, который передаёт usage отдельным chunk автоматически. Поддержка этого флага зависит от сервиса и модели; если кастомный сервер возвращает ошибку, отключи флаг в профиле.

### Anthropic Messages

Anthropic работает через `/messages` и отдельную структуру system/messages. Адаптер сливает подряд идущие сообщения одной роли, преобразует системные блоки в поле `system`, разбирает SSE `message_start`, `content_block_delta`, `message_delta` и `message_stop`.

Для Anthropic одновременно отправляется `temperature`, но не `top_p`: API-модели этого протокола рекомендуют выбирать один из двух параметров.

## Шаблоны провайдеров

Интерфейс содержит шаблоны для:

- OpenAI;
- OpenRouter;
- DeepSeek;
- Anthropic;
- Groq;
- Mistral;
- Together AI;
- Ollama local;
- Custom / OpenAI-compatible.

Шаблон задаёт начальные endpoint, протокол и настройки usage. Это не означает, что приложение гарантирует актуальность каждого model ID: список моделей загружай из самого сервиса или указывай вручную.

## Каталоги моделей

- Anthropic: каталог `/v1/models` с cursor pagination (`has_more`, `last_id`, `after_id`).
- OpenRouter: каталог `/api/v1/models`, пагинация через ссылку `links.next`.
- Остальные совместимые серверы: одиночный GET к настроенному `models_path`; понимается распространённый формат `data[]` или `models[]`.

Общие поля нормализуются в ID, название, context length, max output, pricing, supported parameters, modalities и описание. Не все провайдеры возвращают все поля. Поля `pricing` не интерпретируются как контракт тарификации, а просто отображаются как полученные метаданные.

## Usage и биллинг

Адаптер понимает OpenAI-style `prompt_tokens`/`completion_tokens`, Anthropic `input_tokens`/`output_tokens` и дополнительные поля кэширования и reasoning, если они приходят. Для Anthropic учитываются отдельно показанные cache-read/cache-creation input tokens; для OpenAI-style `prompt_tokens` cached tokens уже входят в prompt count и не прибавляются повторно.

Стоимость сохраняется только когда API прислал числовую стоимость. Если её нет, Ember RPG не делает вид, будто знает точный тариф: пользователь может посмотреть цену модели в каталоге, но фактическую стоимость нужно сверять с биллингом провайдера.

## Авторизация

Поддерживаются Bearer, `x-api-key`, `api-key` и отсутствие встроенной авторизации. Ключ из поля API key шифруется локально. Дополнительные заголовки могут использовать `{{api_key}}` и `{{model}}`.

Не помещай реальные credential значения в произвольные поля JSON. Заголовки с именами, содержащими `auth`, `key`, `token`, `secret`, `credential`, `cookie` или `signature`, принимаются только при использовании `{{api_key}}`.

## Добавление нового протокола

Для API, несовместимого с обоими текущими форматами, добавь отдельную ветку адаптера, а не серию случайных if-условий для конкретного бренда. Новый адаптер должен:

1. строить запрос из provider profile и generation settings;
2. обрабатывать HTTP error и timeout с понятным сообщением;
3. преобразовывать stream в внутренние `meta`, `delta`, `usage` events;
4. нормализовать token usage, не удваивая кэшированные токены;
5. иметь мок-тесты для успешного потока, ошибок и отсутствующего usage;
6. не возвращать API key в UI/bootstrap payload.
