# API-провайдеры

## Протоколы
- **OpenAI-compatible Chat Completions** — общий адаптер для большинства облачных шлюзов и локальных серверов.
- **Anthropic Messages** — нативный формат `/messages` и SSE-события Anthropic.
- **Google Gemini** — нативные `generateContent`, `streamGenerateContent`, `systemInstruction`, `generationConfig` и модельный каталог.

## Шаблоны подключения
В UI доступны OpenAI, OpenRouter, DeepSeek, Anthropic, Google Gemini, Groq, Mistral, Together AI, Fireworks, SambaNova, SiliconFlow, Cerebras, xAI, Ollama, LM Studio, vLLM и Custom. Адреса смотри в [матрице провайдеров](PROVIDER_MATRIX.md).

Шаблон задаёт стартовый endpoint, но не гарантирует, что модель или каталог доступны аккаунту. Если `/models` не работает, введи model ID вручную.

## Дополнительные параметры
Параметры профиля применяются ко всем запросам через профиль; параметры в mode settings — к генерации выбранного режима. Транспортные поля `model`, `messages`, `stream`, API keys и headers нельзя переопределить из advanced generation JSON.

## Usage
Нормализуются OpenAI `prompt_tokens`/`completion_tokens`, Anthropic `input_tokens`/`output_tokens` и Gemini `promptTokenCount`/`candidatesTokenCount`. Точная стоимость отображается только при наличии числового значения от API.

## Новый адаптер
Он должен нормализовать успешный ответ, ошибки, SSE, каталог моделей и usage; не раскрывать ключи в bootstrap payload; покрываться тестами. Не объявляй поддержку нового сервиса готовой только по совпадению URL.
