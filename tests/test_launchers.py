from __future__ import annotations

import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class LauncherTests(unittest.TestCase):
    def test_linux_launcher_is_a_valid_shell_script(self):
        script = ROOT / "start_linux.sh"
        source = script.read_text(encoding="utf-8")
        self.assertTrue(source.startswith("#!/usr/bin/env bash"))
        self.assertNotIn("name: Release", source)
        checked = subprocess.run(["bash", "-n", str(script)], capture_output=True, text=True)
        self.assertEqual(checked.returncode, 0, checked.stderr)

    def test_release_builder_includes_every_root_python_module(self):
        from scripts.build_release import collect_files

        included = {path.relative_to(ROOT).as_posix() for path in collect_files()}
        runtime_modules = {path.name for path in ROOT.glob("*.py")}
        self.assertTrue(runtime_modules.issubset(included))
        self.assertIn("advanced_features.py", included)

    def test_release_builder_includes_migration_modules_and_tooling_config(self):
        from scripts.build_release import collect_files

        included = {path.relative_to(ROOT).as_posix() for path in collect_files()}
        self.assertTrue({"migrations.py", "generation_manager.py", "pyrightconfig.json"}.issubset(included))

    def test_ci_runs_browser_and_static_analysis_checks(self):
        source = (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")
        self.assertIn("ruff check .", source)
        self.assertIn("pyright", source)
        self.assertIn("playwright install --with-deps chromium", source)
        browser_tests = (ROOT / "tests/test_browser.py").read_text(encoding="utf-8")
        self.assertIn("test_main_workspace_loads_without_uncaught_javascript_errors", browser_tests)
        self.assertIn("test_main_and_advanced_pages_have_no_horizontal_overflow_at_common_widths", browser_tests)

    def test_streaming_reveal_batches_dom_updates_at_twenty_fps(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertIn("const STREAM_REVEAL_FRAME_MS = 50;", source)
        self.assertIn("schedule(STREAM_REVEAL_FRAME_MS);", source)

    def test_launchers_skip_package_install_when_dependencies_import(self):
        windows = (ROOT / "start_windows.bat").read_text(encoding="utf-8")
        linux = (ROOT / "start_linux.sh").read_text(encoding="utf-8")
        imports = "import fastapi, uvicorn, httpx, cryptography, multipart"
        self.assertIn(imports, windows)
        self.assertIn(imports, linux)
        self.assertIn("pip install", windows)
        self.assertIn("pip install", linux)

    def test_launcher_configures_console_logs_and_health_ping(self):
        source = (ROOT / "run.py").read_text(encoding="utf-8")
        self.assertIn("def configure_logging()", source)
        self.assertIn("logging.INFO", source)
        self.assertIn("PING %s/api/health -> HTTP %d", source)
        self.assertIn('log_level="info"', source)
        self.assertIn("log_config=None", source)

    def test_chat_stream_reveals_text_and_uses_svg_message_controls(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertIn("const STREAM_REVEAL_CHARS_PER_SECOND = 58;", source)
        self.assertIn("function createMessageRevealer(message)", source)
        self.assertIn("revealer.append(payload.text || '')", source)
        self.assertIn("await revealer.finish();", source)
        self.assertIn("revealer.cancel();", source)
        self.assertIn("function messageAvatar(message)", source)
        self.assertIn("data-copy-id=", source)
        self.assertIn("async function writeClipboard(text)", source)
        self.assertNotIn("slice(0, 1).toUpperCase()", source)

    def test_finished_provider_hides_stop_button_while_text_reveal_drains(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertIn("active.providerFinished = true;", source)
        self.assertIn("if (stopButton) stopButton.hidden = true;", source)
        self.assertIn("await revealer.finish();", source)

    def test_translation_restarts_punctuation_pause_tracking(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertIn("lastPauseAtLength = -1;", source)
        self.assertIn("revealer.replace(generated);", source)

    def test_application_collection_selectors_never_call_array_methods_on_query_selector(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        bad = re.findall(
            r"(?<!\$)\$\([^)]*\)\.(?:forEach|map|filter|reduce|some|every|find|flatMap)",
            source,
        )
        self.assertEqual(bad, [])

    def test_game_systems_entry_previews_its_tool_count_and_scope(self):
        html = (ROOT / "static/index.html").read_text(encoding="utf-8")
        self.assertIn('class="nav-item nav-item--feature"', html)
        self.assertIn('aria-label="Игровые системы, 10 инструментов"', html)
        self.assertIn("Листы · NPC · бои · лор", html)
        self.assertIn('<span class="nav-feature-count">10</span>', html)

    def test_advanced_overview_exposes_all_ten_tool_destinations(self):
        source = (ROOT / "static/advanced.js").read_text(encoding="utf-8")
        for destination in ("state", "characters", "npcs", "lore", "knowledge", "encounter", "proposals", "history", "context", "backup"):
            self.assertIn(f"id: '{destination}'", source)
        self.assertIn("Все инструменты раздела", source)
        self.assertIn("10 инструментов", source)

    def test_game_systems_tool_directory_keeps_backup_available_without_a_scene(self):
        source = (ROOT / "static/advanced.js").read_text(encoding="utf-8")
        self.assertIn("!state.chatId && tool.id !== 'backup'", source)
        self.assertIn("${renderToolDirectory()}", source)
        self.assertIn("Резервные копии", source)
        self.assertIn("Сначала создай игровую сцену", source)

    def test_advanced_encounter_page_handles_missing_active_encounter(self):
        source = (ROOT / "static/advanced.js").read_text(encoding="utf-8")
        self.assertIn("state.data.encounter = null;", source)
        self.assertIn("const currentIndex = encounter && members.length", source)
        self.assertIn("const currentMember = currentIndex >= 0 ? members[currentIndex] : null;", source)
        self.assertNotIn("Math.min(encounter.current_index || 0", source)

    def test_advanced_layout_defines_all_grid_spans_used_by_pages(self):
        source = (ROOT / "static/advanced.css").read_text(encoding="utf-8")
        self.assertIn(".col-5 { grid-column: span 5; }", source)
        self.assertIn(".col-7 { grid-column: span 7; }", source)
        self.assertIn(".col-8,.col-7,.col-6,.col-5,.col-4 { grid-column: span 12; }", source)

    def test_api_profile_save_uses_html_form_for_checkbox_and_blocks_duplicate_submit(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        handler = source.split("async function saveApiProfile(event) {", 1)[1].split(
            "\n  async function testApiProfile", 1
        )[0]
        self.assertIn("const formElement = event.currentTarget;", handler)
        self.assertIn("const formData = new FormData(formElement);", handler)
        self.assertIn("payload.stream_usage = formElement.querySelector(", handler)
        self.assertNotIn("form.querySelector(", handler)
        self.assertIn("formElement.dataset.saving === 'true'", handler)
        self.assertIn("submitButton.disabled = true;", handler)

    def test_new_api_draft_is_not_overwritten_by_first_saved_profile(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertIn("if (!state.apiEditId && !state.apiDraft && providers.length)", source)

    def test_deleting_a_chat_keeps_the_current_mode(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertIn("const remaining = state.data.chats.find((chat) => (chat.mode || 'roleplay') === state.currentMode)", source)
        self.assertIn("else await createDefaultChat(state.currentMode);", source)

    def test_async_page_requests_do_not_update_replaced_views(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertIn("select?.isConnected || state.page !== 'prompts'", source)
        self.assertIn("feedback.isConnected || state.page !== 'api'", source)
        self.assertIn("state.apiEditId !== profileId", source)

    def test_streaming_respects_manual_scroll_position(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertIn("const wasNearBottom = stream.scrollHeight - stream.scrollTop - stream.clientHeight < 120;", source)
        self.assertIn("if (wasNearBottom) stream.scrollTop = stream.scrollHeight;", source)

    def test_user_actions_do_not_use_native_browser_dialogs(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertNotIn("prompt(", source)
        self.assertNotIn("confirm(", source)
        self.assertIn("function confirmInApp(", source)
        self.assertIn("function openDiceModal(", source)

    def test_browser_launcher_waits_for_health_endpoint(self):
        source = (ROOT / "run.py").read_text(encoding="utf-8")
        self.assertIn("/api/health", source)
        self.assertIn("time.monotonic() + 30", source)
        self.assertNotIn("time.sleep(1.2)", source)

    def test_modal_listener_is_removed_on_every_close_path(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertIn("document.removeEventListener('keydown', escapeModalOnce);", source)
        self.assertIn('aria-labelledby="modal-title"', source)
        self.assertIn("modalReturnFocus", source)

    def test_collection_selectors_use_query_selector_all(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        accidental_single_selectors = re.findall(
            r"(?<!\$)\$\([^\n)]*\)\.(?:forEach|map|filter|reduce|some|every|find|flatMap)",
            source,
        )
        self.assertEqual(
            accidental_single_selectors,
            [],
            "Use $$() / querySelectorAll for collection operations.",
        )

    def test_chat_generation_can_be_stopped_and_scene_export_is_available(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertIn("new AbortController()", source)
        self.assertIn("signal: controller.signal", source)
        self.assertIn("function stopCurrentGeneration(", source)
        self.assertIn('id="stop-generation"', source)
        self.assertIn('id="chat-export-button"', source)
        self.assertIn("/export", source)

    def test_character_editor_autosaves_drafts_and_ignores_backdrop_dismissal(self):
        source = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertIn("ember:character-draft:new", source)
        self.assertIn("function readCharacterDraft(", source)
        self.assertIn("function clearCharacterDraft(", source)
        self.assertIn("dismissOnBackdrop: false", source)
        self.assertIn("character-close-confirm", source)
        self.assertIn("modalCloseGuard", source)

    def test_mobile_and_reduced_motion_styles_exist(self):
        source = (ROOT / "static/styles.css").read_text(encoding="utf-8")
        self.assertIn("@media (max-width:820px)", source)
        self.assertIn("@media (prefers-reduced-motion:reduce)", source)

    def test_application_loads_one_versioned_stylesheet(self):
        html = (ROOT / "static/index.html").read_text(encoding="utf-8")
        stylesheets = [line for line in html.splitlines() if 'rel="stylesheet"' in line]
        self.assertEqual(len(stylesheets), 1)
        self.assertIn("styles.css?v=0.8.2", stylesheets[0])
        self.assertNotIn("theme-022.css", html)
        self.assertNotIn("ember-polish.css", html)

    def test_current_brand_asset_is_the_svg_monogram(self):
        html = (ROOT / "static/index.html").read_text(encoding="utf-8")
        self.assertIn('href="/static/icon.svg?v=0.8.2"', html)
        self.assertIn('src="/static/icon.svg?v=0.8.2"', html)


if __name__ == "__main__":
    unittest.main()
