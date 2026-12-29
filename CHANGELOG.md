# Changelog

## 0.2.2 — Interface and startup overhaul

- Reworked the desktop and mobile layout with clearer hierarchy, more readable typography and consistent SVG iconography.
- Added restrained page, message, modal, toast and control animations with reduced-motion support.
- Improved form focus, modal keyboard navigation, responsive navigation and message spacing.
- Fixed the Linux launcher, which previously contained GitHub Actions YAML instead of a shell script.
- Windows and Linux launchers now skip package installation when dependencies are already available locally.
- Browser opening now waits for the local health endpoint instead of relying on a fixed delay.

## 0.2.1 — 2026-12-30

### Fixed
- Replaced deprecated FastAPI startup event hooks with an application lifespan handler.
- Included tests, release tooling, project metadata and GitHub workflows in source release archives.
- Kept the release archives reproducible and verifiable with SHA-256 checksums.

## 0.2.0 — 2026-12-29

### Added
- Two independent modes: Roleplay and D&D, with per-mode settings and prompt stacks.
- OpenAI-compatible and Anthropic Messages protocol adapters.
- Provider profiles with custom endpoints, headers, request parameters, model catalogues and connection tests.
- Streaming events for generated text, model metadata and provider usage.
- Token and cost persistence, with approximate estimates clearly separated from provider-reported usage.
- Layered scene memory: persistent summary, user-pinned facts, recent window, SQLite FTS5 recall and lorebook activation.
- Separate model profile for periodic memory summarization.
- Local dice commands and basic campaign/character libraries.
- Tests, docs, CI workflow and tagged release workflow.

### Fixed
- Avoid duplicate OpenAI cached-token accounting.
- Avoid sending both temperature and top_p to Anthropic Messages.
- Keep API secrets out of browser bootstrap data and reject plaintext secret-like custom headers.
- Keep roleplay and D&D configuration isolated.
