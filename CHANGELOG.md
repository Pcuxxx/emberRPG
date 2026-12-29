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
