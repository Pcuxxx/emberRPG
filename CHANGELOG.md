## 0.9.7 — 2026-12-31

- Перестроить инструкции D&D вокруг реального цикла настольной сессии и трёх столпов: исследование, социальная игра и бой.
- Добавить отдельные инструкции для постановки сцен, темпа, NPC, путешествий, тактического боя, магии, классов и агентности партии.
- Передавать активный трекер столкновения в контекст ведущего: статус боя, раунд, текущий ход, инициативу, HP, КБ и состояния.
- Разделить столкновение в подготовке и действительно активный бой; запретить модели придумывать несуществующие позиции или числа.
- Обновить D&D-пресет, Prompt Studio, документацию и тесты; увеличить версию до 0.9.7.

## 0.9.6 — 2026-12-31

- Добавить отдельную генерацию D&D-статблоков NPC и противников по целевому CR, без Point Buy и уровней персонажей игроков.
- Добавить выбор редакции D&D 5e (2014/2024), проверку структуры и диапазонов, расчёт XP и бонуса мастерства на сервере.
- Сохранять статблок в базе и передавать его модели как контекст ведущего; генерация остаётся черновиком до явного сохранения.
- Показывать боевые параметры и действия NPC в досье; автоматически подставлять HP, КБ и инициативу в трекер столкновений.
- Добавить миграцию старой базы, серверные тесты, браузерный сценарий и руководство по статблокам NPC.

## 0.9.5 — 2026-12-31

- Добавить генерацию шести характеристик D&D 5e по описанию персонажа через настроенную D&D-модель.
- Использовать официальный Point Buy с бюджетом ровно 27 очков и пределами 8–15; сервер отклоняет невалидные распределения без автоматической подгонки.
- Передавать модели класс, расу, предысторию, биографию, характер, цели, физические особенности и способности.
- Учитывать основные характеристики классов и классовую характеристику заклинаний; не создавать отдельный показатель «магия».
- Показывать краткое обоснование каждого значения и стоимость очков, позволять поправить результат до сохранения.
- Хранить происхождение генерации и удалять его, если пользователь вручную меняет базовые значения или контекст персонажа.
- Пересчитывать модификаторы на сервере и обновить документацию по базовым характеристикам.

## 0.9.4 — 2026-12-31

- Исправить схлопывание боковой панели контекста: центральная рабочая область должна занимать освободившуюся ширину без пустого столбца.
- Закрепить вкладку возврата к панели на правом краю области чата, а не на внешней сетке приложения.
- Сделать кнопку возврата заметной и подписанной в верхней панели, обновлять подпись и ARIA-состояние синхронно.
- Усилить плавность анимации ширины сетки и выезда панели; добавить короткое появление вкладки возврата.
- Сохранить настройки отключения анимаций и поддержку системного уменьшения движения.
- Добавить браузерные проверки для desktop/mobile, восстановления панели и освобождения пространства.

## 0.9.3 — 2026-12-31

- Свести основной и игровой интерфейсы к единой визуальной системе с аккуратными поверхностями, типографикой и состояниями фокуса.
- Улучшить структуру сообщений, пользовательские реплики, markdown-разметку и поле ввода без изменения протокола генерации.
- Переработать карточки персонажей, игровые панели, листы и инструменты кампании; сделать карточки персонажей доступными с клавиатуры.
- Улучшить модальные окна: контраст, глубина, прокрутка содержимого, адаптация под мобильные экраны и безопасные отступы.
- Добавить сдержанные переходы и микроанимации с поддержкой prefers-reduced-motion.
- Расширить браузерные проверки для диалогов на разных ширинах и клавиатурного доступа к карточкам.
- Исправить проверки версии, оставшиеся на 0.9.1 после обновления приложения.

## 0.9.2 — 2026-12-31

- Apply consistent border-box sizing across the main workspace so full-width buttons, fields and text areas stay inside their columns.
- Improve chat rendering for long links, code blocks, tables and imported content without forcing the whole page wider.
- Refine the main workspace surfaces, card states, modal sizing and safe-area-aware notifications.
- Keep labels visible in the compact campaign navigation and make the menu horizontally scrollable on narrow screens.
- Refresh the static asset cache keys and correct the advanced workspace version label.
- Add browser regression coverage for column bounds and compact navigation.

## 0.9.1 — 2026-12-31

- Strengthen D&D adjudication: player declarations are treated as attempts, not established outcomes; add a concrete resolution order for impossible, trivial and risky actions.
- Make the server authoritative for check modifiers. Ability checks, 5e skill proficiency/expertise and saving-throw proficiency are derived from the selected character sheet; model-supplied bonuses are ignored.
- Extend the private check protocol with check kind and actor selection, including party-aware resolution and a safe +0 fallback when the sheet or actor is unresolved.
- Preserve user-edited prompt blocks while refreshing untouched v0.9.0 D&D defaults and adding an independent adjudication prompt.
- Improve context-panel discoverability with a persistent edge tab when collapsed.
- Finish page transitions after asynchronous rendering and ignore stale render completions.
- Add global interface settings for message timestamps, Enter-to-send behavior and chat text size.
- Add browser coverage for the context reopen tab, keyboard preferences and responsive widths around 684–820px.
- Bump application and frontend cache-busting versions to 0.9.1.

## 0.9.0 — 2026-12-31

- Replace player-directed D&D outcomes with independent world adjudication: player declarations are treated as attempts, not guaranteed success.
- Add server-side automatic d20 checks. The model proposes whether a check is required, the ability, skill, DC and modifier; the local engine generates the random roll and calculates the result.
- Keep the private check protocol out of visible chat output, then ask the model to narrate consequences using the actual server result.
- Add D&D campaign difficulty and automatic-check controls, while preserving manual /roll as an option.
- Add global application preferences for animation, compact density, context-panel default state and destructive-action confirmations.
- Make the context panel collapse the desktop grid without leaving an empty column, and expose a persistent reopen control with a responsive drawer on narrow screens.
- Add animated page transitions, motion-preference handling and layout overflow guards.
- Refresh the D&D prompt defaults and both D&D preset packs; add regression tests for dice adjudication, settings and sidebar behavior.
- Bump application and frontend cache-busting versions to 0.9.0.
## 0.8.3 — 2026-12-30

- Prevent character editor from closing on backdrop clicks.
- Autosave character form drafts to browser local storage and restore them when the editor is reopened, including after a page reload.
- Add an in-dialog close warning with an explicit option to keep the draft.
- Keep the draft until the character is successfully saved or deleted.
- Add Playwright coverage for backdrop clicks, draft recovery, reload persistence, and successful save.
- Bump application and frontend cache-busting versions to 0.8.3.

## 0.8.2 — 2026-12-30

- Extract API profile validation, persistence, secret handling, model metadata, connection testing, and model catalogue routes into `provider_routes.py`.
- Keep existing `/api/providers` endpoints and response contracts unchanged.
- Keep provider profile lookup helpers importable from `app.py` for internal compatibility.
- Bump application and frontend cache-busting versions to 0.8.2.

## 0.8.1 — 2026-12-30

- Add heartbeat timestamps to generation leases through a versioned SQLite migration.
- Renew active generation leases while their streaming response is alive.
- Recover only orphaned or expired streams; fresh streams in another local Ember process are no longer interrupted during startup.
- Reclaim an expired lease for the current scene before rejecting a new generation.
- Add a periodic lease reaper and regression coverage for fresh-versus-stale generation recovery.
- Bump application and cache-busting versions to 0.8.1.

## 0.8.0 — 2026-12-30

### Performance
- Reuse one lifespan-managed HTTPX client with bounded connection pooling across provider tests, model catalogues, streaming generation and maintenance requests.
- Load only the configured recent history tail from SQLite instead of materializing an entire scene on each send. A 5,000-message safety cap applies when the recent-message limit is set to unlimited.
- Summarize only rows after the last stored memory cursor.
- Cache 512 prepared SQLite statements per connection and add indexes for descending per-chat lookups.
- Batch typewriter/Markdown DOM updates at 20 FPS instead of recalculating the entire visible message for every single character.

### Reliability and data safety
- Add versioned, transactional SQLite migration records and `PRAGMA user_version`.
- Create automatic, integrity-checked database snapshots before pending migrations, retaining the newest three.
- Add an atomic per-scene generation lease, reject overlapping sends with HTTP 409, release leases on every stream completion path, and mark orphaned streams interrupted at startup.
- Retry 429, 500, 502, 503, 504 and transport failures once only before the first text fragment. Honor numeric `Retry-After` within a bounded delay; never replay partial output.
- Export SQLite snapshots to a temporary file and stream the file to the browser.
- Upload restore files in chunks, validate integrity and required tables, preserve a pre-restore snapshot, reject restore while a generation is active, and roll back if restoration fails.

### Engineering quality
- Add Playwright Chromium smoke tests for the main and advanced workspaces, uncaught page errors, and horizontal overflow at desktop, tablet and mobile widths.
- Add Ruff lint and focused Pyright checks to CI.
- Extract versioned schema migrations and generation lease management into dedicated modules.
- Add an isolated `EMBER_DATA_DIR` override for reproducible integration/browser tests.
- Update developer documentation and cache-busting versions to 0.8.0.

## 0.7.6 — 2026-12-30

### Fixed
- Hide the Stop button once the provider stream has finished, while the typewriter animation is still revealing already-saved text. This prevents a completed server message from appearing locally as interrupted.
- Reset punctuation pause tracking when the visible answer is replaced by an automatic translation.

### Validation
- Add regression tests for completed-stream UI state and translation reveal reset.
- Advance frontend cache-busting versions and application version to 0.7.6.

## 0.7.5 — 2026-12-30

### Runtime diagnostics
- Configure a readable timestamped console log for launcher, Uvicorn and Ember runtime messages.
- Log local HTTP method/path/status/timing and the startup health ping. Query strings, request bodies, roleplay text and secrets are deliberately excluded.
- Log explicit provider connection checks with host, model, HTTP status and latency, without printing endpoint paths or credentials.
- Log generation start, first visible model text, completion, token/cache usage, cancellation, retry and failures.

### Chat presentation
- Add a paced text-reveal animation at approximately 58 characters per second with short punctuation pauses. The saved response remains the exact provider output.
- Replace text-initial avatars with small inline SVG symbols for the player, narrator and dice roller.
- Integrate the copy action as a compact icon-and-label control with a copied state and a fallback for browsers without Clipboard API access.

### Reliability
- Retry a provider stream once when it completes without any non-whitespace text.
- If the retry is also empty, persist a visible failed status rather than a blank completed response.
- Preserve partial text if a provider stream fails or is cancelled after sending content.

### Validation
- Add tests for empty-stream retry, privacy-safe request logs, launcher diagnostics, streaming UI controls and asset versioning.

## 0.7.4 — 2026-12-30

### Fixed
- Prevent the encounter tracker from reading `current_index` when a scene has no active encounter.
- Clear stale encounter state when the selected scene has no encounters.
- Define the missing 5-column and 7-column grid spans used by the history and knowledge pages.
- Collapse all split grid layouts to a single column at tablet/mobile widths.

### Validation
- Add regression tests for null encounter state and every grid span used by advanced pages.
- Advance the asset cache-busting version to 0.7.4.

## 0.7.3 — 2026-12-30

### Changed
- Translate all built-in Roleplay and D&D system instructions and block labels into Russian.
- Localize the names and descriptions of all five bundled prompt presets; preset instructions were already Russian.
- Migrate untouched English v2 defaults to Russian while preserving user-edited prompt bodies. Removed prompt blocks remain removed.

### Validation
- Add tests for the v2-to-v3 prompt migration, stock prompt localization, preservation of custom prompt text and intentionally deleted blocks.
- Expose the 10 tools inside the Game Systems entry and add a clickable feature directory to the advanced workspace overview.

## 0.7.2 — 2026-12-30

### Fixed
- Fix API profile saving: read the streaming-usage checkbox from the HTML form element instead of calling `querySelector` on a `FormData` object.
- Disable the submit button while saving and ignore duplicate submissions, preventing repeated failure notifications from rapid clicks.
- Restore the submit button when validation or the API request fails.

### Validation
- Add a regression test for the API profile save handler and duplicate-submit guard.

## 0.7.1 — 2026-12-30

### Fixed
- Include all root-level Python modules in release archives. This fixes the v0.7.0 ZIP, which omitted `advanced_features.py` and failed at startup with `ModuleNotFoundError`.
- Move SQLite WAL configuration to database initialization instead of repeating it for every short-lived connection.
- Backfill the SQLite FTS index once per database instead of running a correlated full-history scan on every launch.
- Bound chat-list previews and remove unused global token-usage aggregation from the initial bootstrap request.

### Performance
- Load the latest 100 messages when opening a scene and fetch older messages in chronological pages on demand.
- Preserve the reader's scroll position when earlier transcript pages are prepended.
- Keep the complete transcript in SQLite; generation context, memory retrieval and Markdown export are not truncated by UI pagination.

### Validation
- Add regression tests for release archive contents, one-time FTS backfill and complete paginated transcript retrieval.

## 0.7.0 — 2026-12-30

### Memory and context
- Replace simple lexical overlap with local BM25 retrieval using inverse document frequency, message-length normalization and a restrained recency boost.
- Suppress near-duplicate recalled excerpts and restore selected references to chronological order.
- Add retrieval/context metrics for memory, recalled tokens and stable cacheable system blocks.
- Bound memory-summary batches without advancing the cursor over messages that were not sent to the summarizer. Oversized single messages retain both ends with an explicit omission marker; the complete original remains stored.

### Provider caching and usage
- Preserve a stable system-prompt prefix before dynamic memory, lore and scene state.
- Add an explicit Anthropic prompt-cache breakpoint after the stable system prompt stack, controlled independently for Roleplay and D&D.
- Persist and display provider-reported cache-read and cache-creation token counts.
- Keep existing automatic cache behaviour of providers such as OpenAI and Gemini; no unsupported cache fields are injected into OpenAI-compatible requests.

### Validation
- Add tests for BM25-oriented memory retrieval, bounded summary batches, Anthropic cache breakpoints and cache usage normalization.

## 0.6.0 — 2026-12-30

### Added
- Added persistent campaign-, character-, NPC- and scene-scoped state, with revision tracking and additive SQLite migrations.
- Added structured character sheets with bounded validation, derived ability modifiers and passive perception.
- Added multi-character scene rosters, NPC dossiers and an encounter tracker for initiative, rounds, HP, AC and timed conditions.
- Added AI state proposals with manual per-change acceptance, rejection history and stale-revision protection.
- Added non-destructive history snapshots and branches, message editing, rollback and safe response regeneration.
- Added campaign/character/scene-scoped lore, local document indexing and lexical retrieval for TXT, Markdown, CSV, JSON, LOG, DOCX and PDF.
- Added a full context inspector, local character image gallery, and SQLite backup/restore.
- Added a dedicated campaign workspace at `/advanced` and linked it from the main interface.

### Changed
- Include accepted campaign, character, NPC, scene, lore and retrieved document context in generation requests.
- Bump the application and frontend cache version to 0.6.0.
- Expand README, architecture notes, roadmap and the advanced workspace guide.

### Validation
- Add integration coverage for scoped state, sheet validation, stale AI proposals, regeneration, document retrieval and SQLite backup validation.
- CI checks Python compilation, JavaScript syntax and the full unittest suite.

### Boundaries
- Character sheets provide validated structured data and basic derived values, not a complete rules engine.
- Document retrieval is local and lexical; scanned PDF OCR and vector search are not included.
- Character gallery images remain local and are not passed to multimodal models.
- AI changes require individual manual confirmation.

## 0.5.0 — 2026-12-30

### Added
- Per-scene game state with location, in-world time and GM notes.
- Editable custom stats, item inventory with quantity/equipped status, NPC relationships and event journal.
- Recorded state is added to the model context as canonical scene facts and included in Markdown exports.
- Scene-local state tables, indexes and cascading cleanup when a scene is deleted.

### Changed
- Add a dedicated Game State workspace page with focused editors for each record type.
- Update the roadmap and documentation to distinguish scene state from a full D&D character sheet or VTT.

### Validation
- Add API tests for per-scene isolation, all state record types, scoped updates, export and model-context injection.

## 0.4.3 — 2026-12-30

### Added
- Stop control for a running response. The partial answer is saved instead of being discarded.
- Cancel an in-flight response automatically when switching to another scene or mode.
- Export a complete scene to Markdown, including timestamps, character/campaign metadata, incomplete/interrupted entries and original text for translated replies.

### Fixed
- Persist interrupted streams when a browser tab closes, a request is cancelled or the user presses Stop. Interrupted messages no longer remain stuck in the streaming state.
- Preserve partial generated text when a provider fails after sending some chunks.
- Treat an empty provider response as a failed generation instead of a successful blank message.
- Calculate the old-message retrieval recency boost from message timestamps, not the FTS relevance rank.

### Validation
- Add tests for Markdown export, interrupted-message persistence and empty provider responses.
## 0.4.2 — 2026-12-30

### Fixed
- Fix application startup crash caused by calling array methods on a single-element DOM query.
- Keep API-profile drafts intact when saved profiles already exist.
- Keep scene deletion within the current Roleplay or D&D mode.
- Prevent stale prompt-catalog and model-catalog requests from writing into replaced pages.
- Bind streaming responses to the scene and provider that started the request; late responses no longer replace a newly selected scene.
- Avoid forcing the transcript to the bottom while the user is reading earlier messages.
- Replace native browser prompts and confirmations with in-app dialogs.

### Changed
- Consolidate the interface into one stylesheet. Remove the old overlapping theme and polish layers.
- Simplify surfaces, typography, spacing and controls; remove decorative glow, gradients, sparkle labels and unnecessary card treatments.
- Replace the previous icon with a compact typographic Ember mark.
- Use clearer Russian labels for the prompt and API sections.

### Validation
- Add regression tests for selector errors, stale page updates, API draft creation, mode-safe scene deletion, transcript scrolling, in-app dialogs and the single stylesheet.
## 0.4.1 — 2026-12-30

### Changed
- Automatic reply translation now uses Google's public web Translate endpoint instead of sending a second request to the configured AI model.
- Translation no longer consumes AI-provider tokens or adds model cost. The original reply remains stored and visible.
- Replaced the previous generated-looking icon with a hand-refined, compact Ember mark in SVG; the browser icon and in-app brand use the same asset.
- Updated static asset cache keys.

### Notes
- The no-key Google web endpoint is an undocumented interface, not the supported Cloud Translation API. It may change or rate-limit requests; failed translation leaves the original answer intact.
- Google Cloud Translation separately lists a free monthly quota for its supported API, but that service requires a Google Cloud project and credentials.

## 0.4.0 — 2026-12-30

### Added
- AI field generator for characters and worlds. Each field has its own focused instruction and receives the other filled fields as context.
- Structured character details: race, class/role, abilities, backstory, goals and equipment.
- Structured world details: genre, tone, geography, factions, magic system, setting, rules and campaign notes.
- Optional automatic response translation. Translated text is stored alongside the original; translation usage is added to token and cost accounting.
- Custom dark mode switcher, keyboard navigation, scrollable menu and refined modal/page scroll handling.
- Minimal Temperature and Top P sliders with live values.
- New Ember icon and cache-busted 0.4.0 frontend assets.

### Changed
- New installations no longer receive demo characters, campaigns or lore entries. Existing installations remove only the known built-in demo IDs; user-created records remain untouched.
- New scenes start without automatically attaching the first character or campaign.
- Character and world editors use field-specific generation popovers and keep the edit form open while generating.
- README updated with the new workflow and translation cost behaviour.

### Fixed
- Old v0.2.2 theme cache key and stale frontend cache references.
- Scroll handling for long pages and modal forms.

### Notes
- Automatic translation makes a second API call through the same provider and model. It is optional and disabled by default.
- AI-generated fields are not saved automatically; review them and save the card yourself.

# Changelog

## 0.3.0 — 2026-12-30

### Added
- Native Google Gemini generateContent / streamGenerateContent adapter, model catalog pagination, Google API-key auth and usage normalization.
- More provider presets: Fireworks AI, SambaNova, SiliconFlow, Cerebras, xAI, LM Studio and vLLM.
- Importable D&D, OSR, immersive roleplay, modern drama and adult romance prompt packs.
- Prompt preset catalog and import endpoints, integrated with Prompt Studio.
- Per-mode advanced generation JSON settings.
- Per-mode caps for recent history and recalled old messages; configurable summary tail.
- Provider matrix, configuration guide, prompt source notes and roadmap.

### Changed
- Together AI template uses the current documented API hostname.
- README reworked as a concise project guide.
- Release builder includes prompt preset files.

### Boundaries
- Availability of API parameters depends on provider and model.
- Adult romance pack is adult-only, consent-focused and non-graphic.
- Structured D&D sheets, encounter tracker, group scenes and vector RAG remain planned.

## 0.2.2
- Reworked interface, launcher startup and modal accessibility.
