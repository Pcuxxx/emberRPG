# Матрица API-провайдеров

Ember использует общий OpenAI-compatible адаптер и нативные адаптеры для API с отличающимся форматом.

| Сервис | Протокол Ember | Base URL |
|---|---|---|
| OpenAI | OpenAI-compatible | `https://api.openai.com/v1` |
| OpenRouter | OpenAI-compatible | `https://openrouter.ai/api/v1` |
| DeepSeek | OpenAI-compatible | `https://api.deepseek.com` |
| Groq | OpenAI-compatible | `https://api.groq.com/openai/v1` |
| Mistral | OpenAI-compatible | `https://api.mistral.ai/v1` |
| Together AI | OpenAI-compatible | `https://api.together.ai/v1` |
| Fireworks AI | OpenAI-compatible | `https://api.fireworks.ai/inference/v1` |
| SambaNova | OpenAI-compatible | `https://api.sambanova.ai/v1` |
| SiliconFlow | OpenAI-compatible | `https://api.siliconflow.com/v1` |
| Cerebras | OpenAI-compatible | `https://api.cerebras.ai/v1` |
| xAI / Grok | OpenAI-compatible | `https://api.x.ai/v1` |
| Anthropic | Anthropic Messages | `https://api.anthropic.com/v1` |
| Google Gemini | Gemini generateContent | `https://generativelanguage.googleapis.com/v1beta` |
| Ollama | OpenAI-compatible | `http://127.0.0.1:11434/v1` |
| LM Studio | OpenAI-compatible | `http://127.0.0.1:1234/v1` |
| vLLM | OpenAI-compatible | `http://127.0.0.1:8000/v1` |
| Custom | OpenAI-compatible | По выбору пользователя |

Endpoint — стартовое значение, а не гарантия доступности аккаунта, модели или каталога. Проверяй документацию и панель выбранного провайдера.

## OpenAI-compatible

Настраиваются Base URL, путь запроса, путь каталога, bearer token, заголовки, профильные параметры и ID модели. Понимаются распространённые `data[]` и `models[]` форматы каталога. Если каталог недоступен, модель можно ввести вручную. OpenRouter имеет отдельную пагинацию каталога.

## Anthropic

Сообщения system переводятся в поле `system`, роли объединяются по требованиям Messages API, streaming разбирается по событиям Anthropic. Специфичные поля задаются только если их принимает используемая версия API.

## Google Gemini

Нативные маршруты:
- `/models/{model}:generateContent`;
- `/models/{model}:streamGenerateContent?alt=sse`;
- `/models` с постраничной загрузкой `nextPageToken`.

Системные блоки переводятся в `systemInstruction`, роли assistant — в `model`, параметры генерации — в `generationConfig`.

## Usage

Нормализуются OpenAI `prompt_tokens`/`completion_tokens`, Anthropic `input_tokens`/`output_tokens` и Gemini `promptTokenCount`/`candidatesTokenCount`. Стоимость показывается только если провайдер прислал числовую сумму.
