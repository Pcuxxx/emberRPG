# Contributing

Thanks for considering a contribution to Ember RPG.

## Before opening a change

- Describe the user-facing problem and the expected behavior.
- Keep Roleplay and D&D settings, prompt stacks and context rules independent.
- Do not silently drop stored conversations or change the meaning of token accounting.
- Do not expose API keys, authorization headers, cookies, or local data through API responses or logs.
- Keep provider-specific behavior inside `providers.py` or a dedicated adapter module.
- Prefer small, testable changes over large UI rewrites.

## Development checks

```bash
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
python -m compileall -q .
node --check static/app.js
```

## Pull requests

Include:

- a short summary of the change;
- screenshots for visible UI changes when practical;
- tests for provider parsing, memory selection, or persistence changes;
- notes about migrations if SQLite schema changes;
- explicit limitations when a provider's API does not expose a requested capability.

Never attach real chat history, API keys, database files, or `.vault.key` to an issue or pull request.
