from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

try:
    from playwright.sync_api import Browser, sync_playwright
except ImportError:  # requirements-dev.txt installs Playwright for CI and local browser testing
    Browser = None
    sync_playwright = None


ROOT = Path(__file__).resolve().parents[1]


@unittest.skipIf(sync_playwright is None, "Install requirements-dev.txt to run browser smoke tests.")
class BrowserSmokeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="ember-browser-test-")
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            cls.port = sock.getsockname()[1]
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        env = os.environ.copy()
        env["EMBER_DATA_DIR"] = str(Path(cls.temp.name) / "data")
        env["PYTHONDONTWRITEBYTECODE"] = "1"
        cls.log_path = Path(cls.temp.name) / "uvicorn.log"
        cls.log_handle = cls.log_path.open("w", encoding="utf-8")
        cls.process = subprocess.Popen(
            [
                sys.executable, "-m", "uvicorn", "app:app",
                "--host", "127.0.0.1", "--port", str(cls.port),
                "--log-level", "warning", "--no-access-log",
            ],
            cwd=ROOT,
            env=env,
            stdout=cls.log_handle,
            stderr=subprocess.STDOUT,
        )
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            if cls.process.poll() is not None:
                cls.log_handle.flush()
                details = cls.log_path.read_text(encoding="utf-8", errors="replace")
                raise RuntimeError(f"Ember test server exited early:\n{details[-5000:]}")
            try:
                with urllib.request.urlopen(f"{cls.base_url}/api/health", timeout=1) as response:
                    if response.status == 200:
                        break
            except (urllib.error.URLError, TimeoutError, OSError):
                time.sleep(0.2)
        else:
            cls.process.terminate()
            cls.process.wait(timeout=5)
            cls.log_handle.flush()
            details = cls.log_path.read_text(encoding="utf-8", errors="replace")
            raise RuntimeError(f"Ember test server did not start:\n{details[-5000:]}")

        cls.playwright = sync_playwright().start()
        cls.browser: Browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        browser = getattr(cls, "browser", None)
        if browser:
            browser.close()
        playwright = getattr(cls, "playwright", None)
        if playwright:
            playwright.stop()
        process = getattr(cls, "process", None)
        if process and process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=8)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)
        handle = getattr(cls, "log_handle", None)
        if handle:
            handle.close()
        temp = getattr(cls, "temp", None)
        if temp:
            temp.cleanup()

    def new_page(self, width: int = 1365, height: int = 900):
        page = self.browser.new_page(viewport={"width": width, "height": height})
        page.set_default_timeout(10_000)
        page_errors: list[str] = []
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        page.on(
            "console",
            lambda message: page_errors.append(f"console.error: {message.text}")
            if message.type == "error" else None,
        )
        return page, page_errors

    def test_main_workspace_loads_without_uncaught_javascript_errors(self):
        page, errors = self.new_page()
        try:
            response = page.goto(self.base_url, wait_until="domcontentloaded")
            self.assertIsNotNone(response)
            self.assertEqual(response.status, 200)
            page.locator(".sidebar").wait_for()
            page.get_by_text("Игровые системы", exact=True).wait_for()
            page.wait_for_timeout(250)
            self.assertEqual(errors, [])
            self.assertEqual(page.title(), "Ember — RPG workspace")
        finally:
            page.close()

    def test_advanced_workspace_exposes_all_tools_and_loads_without_errors(self):
        page, errors = self.new_page()
        try:
            response = page.goto(f"{self.base_url}/advanced", wait_until="domcontentloaded")
            self.assertIsNotNone(response)
            self.assertEqual(response.status, 200)
            page.locator(".tool-directory-card").first.wait_for()
            self.assertEqual(page.locator(".tool-directory-card").count(), 10)
            self.assertEqual(errors, [])
        finally:
            page.close()

    def test_api_profile_can_be_created_and_saved_from_the_real_browser_form(self):
        page, errors = self.new_page()
        profile_name = "Playwright API profile"
        try:
            page.goto(self.base_url, wait_until="domcontentloaded")
            page.locator(".chat-page").wait_for()
            page.locator('[data-page="api"]').click()
            page.locator("#add-api-profile").click()

            form = page.locator("#api-profile-form")
            form.locator('input[name="name"]').fill(profile_name)
            form.locator('input[name="base_url"]').fill("http://127.0.0.1:9999/v1")
            form.locator('input[name="model"]').fill("browser-test-model")
            form.locator('select[name="auth_mode"]').select_option("none")
            form.locator('input[name="stream_usage"]').uncheck()
            form.locator('textarea[name="headers"]').fill("{}")
            form.locator('textarea[name="params"]').fill("{}")
            form.get_by_role("button", name="Сохранить профиль").click()

            page.locator(".toast").filter(has_text="API-профиль сохранён.").wait_for()
            saved_profiles = page.evaluate(
                """async () => {
                    const response = await fetch('/api/bootstrap');
                    if (!response.ok) throw new Error('Bootstrap returned HTTP ' + response.status);
                    const data = await response.json();
                    return data.providers || [];
                }"""
            )
            saved = next((item for item in saved_profiles if item["name"] == profile_name), None)
            self.assertIsNotNone(saved, "API profile was not persisted by the backend")
            self.assertEqual(saved["model"], "browser-test-model")
            self.assertFalse(saved["stream_usage"], "Unchecked stream_usage must be saved as false")
            self.assertEqual(page.locator("[data-api-profile]").count(), 1)
            self.assertEqual(errors, [])
        finally:
            page.close()

    def test_character_editor_keeps_backdrop_clicks_and_restores_autosaved_draft_after_reload(self):
        page, errors = self.new_page()
        character_name = "Playwright Draft Character"
        backstory = "Raised in the northern watchtower; remembers every winter."
        try:
            page.goto(self.base_url, wait_until="domcontentloaded")
            page.locator(".sidebar").wait_for()
            page.locator('[data-page="characters"]').click()
            page.locator("#new-character").click()

            form = page.locator("#character-form")
            form.locator('input[name="name"]').fill(character_name)
            form.locator('textarea[name="backstory"]').fill(backstory)
            page.wait_for_function(
                "() => (localStorage.getItem('ember:character-draft:new') || '').includes('northern watchtower')"
            )

            # A stray click outside the form must not close the editor.
            page.locator("#modal-backdrop").click(position={"x": 4, "y": 4})
            self.assertTrue(form.is_visible())
            self.assertEqual(form.locator('input[name="name"]').input_value(), character_name)

            # The close button asks first, and explicitly keeps the local draft.
            page.locator("#modal-close").click()
            page.locator("#character-close-warning").wait_for(state="visible")
            page.locator("#character-close-confirm").click()
            self.assertEqual(page.locator("#character-form").count(), 0)

            # The draft survives a full page reload and is restored in a fresh editor.
            page.reload(wait_until="domcontentloaded")
            page.locator(".sidebar").wait_for()
            page.locator('[data-page="characters"]').click()
            page.locator("#new-character").click()
            restored = page.locator("#character-form")
            self.assertEqual(restored.locator('input[name="name"]').input_value(), character_name)
            self.assertEqual(restored.locator('textarea[name="backstory"]').input_value(), backstory)
            self.assertIn("Восстановлен предыдущий черновик", page.locator("#character-draft-note").inner_text())

            restored.locator('button[type="submit"]').click()
            page.locator(".toast").filter(has_text="Карточка сохранена.").wait_for()
            saved_characters = page.evaluate(
                """async () => {
                    const response = await fetch('/api/bootstrap');
                    if (!response.ok) throw new Error('Bootstrap returned HTTP ' + response.status);
                    const data = await response.json();
                    return data.characters || [];
                }"""
            )
            saved = next((item for item in saved_characters if item["name"] == character_name), None)
            self.assertIsNotNone(saved, "Restored character draft was not saved to the backend")
            self.assertEqual(saved["backstory"], backstory)
            self.assertIsNone(page.evaluate("localStorage.getItem('ember:character-draft:new')"))

            # Saved character cards must be reachable and operable without a mouse.
            card = page.locator("[data-edit-character]").filter(has_text=character_name)
            self.assertEqual(card.get_attribute("role"), "button")
            self.assertEqual(card.get_attribute("tabindex"), "0")
            card.focus()
            page.keyboard.press("Enter")
            reopened = page.locator("#character-form")
            reopened.wait_for(state="visible")
            self.assertEqual(reopened.locator('input[name="name"]').input_value(), character_name)
            page.locator("#character-cancel").click()
            self.assertEqual(errors, [])
        finally:
            page.close()

    def test_character_modal_stays_inside_the_viewport_at_responsive_widths(self):
        for width, height in ((1440, 900), (768, 850), (390, 844)):
            page, errors = self.new_page(width, height)
            try:
                page.goto(self.base_url, wait_until="domcontentloaded")
                page.locator(".sidebar").wait_for()
                page.locator('[data-page="characters"]').click()
                page.locator("#new-character").click()
                modal = page.locator(".modal")
                modal.wait_for(state="visible")
                geometry = page.evaluate("""() => {
                    const modal = document.querySelector(".modal");
                    const body = modal?.querySelector(".modal-body");
                    if (!modal || !body) return null;
                    const rect = modal.getBoundingClientRect();
                    return {
                        viewportWidth: document.documentElement.clientWidth,
                        viewportHeight: document.documentElement.clientHeight,
                        left: rect.left, right: rect.right, width: rect.width, height: rect.height,
                        bodyClientHeight: body.clientHeight, bodyScrollHeight: body.scrollHeight,
                        bodyOverflowY: getComputedStyle(body).overflowY
                    };
                }""")
                self.assertIsNotNone(geometry)
                self.assertGreaterEqual(geometry["left"], -1, f"Modal starts outside the viewport at {width}px: {geometry}")
                self.assertLessEqual(geometry["right"], geometry["viewportWidth"] + 1, f"Modal escapes the viewport at {width}px: {geometry}")
                self.assertLessEqual(geometry["height"], geometry["viewportHeight"] + 1, f"Modal exceeds the viewport height at {width}px: {geometry}")
                self.assertIn(geometry["bodyOverflowY"], ("auto", "scroll"), f"Modal body must own vertical scrolling: {geometry}")
                self.assertEqual(errors, [], f"JavaScript errors at {width}px")
            finally:
                page.close()

    def test_context_panel_uses_full_width_and_has_reliable_reopen_controls(self):
        page, errors = self.new_page(width=1440, height=900)
        try:
            page.emulate_media(reduced_motion="no-preference")
            page.goto(self.base_url, wait_until="domcontentloaded")
            page.locator(".chat-page").wait_for()
            page.wait_for_function("() => document.documentElement.dataset.animations === 'on'")

            before = page.evaluate("""() => {
                const shell = document.querySelector("#app-shell");
                const main = document.querySelector(".main-area");
                const panel = document.querySelector("#inspector");
                const shellStyle = getComputedStyle(shell);
                const panelStyle = getComputedStyle(panel);
                return {
                    viewport: document.documentElement.clientWidth,
                    mainWidth: main.getBoundingClientRect().width,
                    mainRight: main.getBoundingClientRect().right,
                    panelWidth: panel.getBoundingClientRect().width,
                    gridDuration: parseFloat(shellStyle.transitionDuration) || 0,
                    panelDuration: Math.max(...panelStyle.transitionDuration.split(",").map(value => parseFloat(value) || 0))
                };
            }""")
            self.assertGreater(before["panelWidth"], 180, f"Context panel should be visible before closing: {before}")
            self.assertGreaterEqual(before["gridDuration"], 0.3, f"Workspace grid must animate when UI motion is enabled: {before}")
            self.assertGreaterEqual(before["panelDuration"], 0.3, f"Context panel must animate when UI motion is enabled: {before}")

            with page.expect_response(lambda response: response.url.endswith("/api/settings") and response.request.method == "POST") as hide_response:
                page.locator("#toggle-inspector").click()
            self.assertTrue(hide_response.value.ok)
            page.wait_for_function(
                "() => document.getElementById('inspector').getAttribute('aria-hidden') === 'true'"
            )
            page.wait_for_timeout(400)
            after = page.evaluate("""() => {
                const main = document.querySelector(".main-area");
                const panel = document.querySelector("#inspector");
                const reopen = document.querySelector("#inspector-reopen").getBoundingClientRect();
                const mainRect = main.getBoundingClientRect();
                return {
                    viewport: document.documentElement.clientWidth,
                    mainWidth: mainRect.width,
                    mainRight: mainRect.right,
                    panelWidth: panel.getBoundingClientRect().width,
                    reopenRight: reopen.right,
                    reopenWidth: reopen.width
                };
            }""")
            self.assertGreater(
                after["mainWidth"], before["mainWidth"] + 180,
                f"Closing context should give the inspector's width back to the chat: before={before}, after={after}",
            )
            self.assertLessEqual(
                abs(after["mainRight"] - after["viewport"]), 1,
                f"Collapsed chat should reach the viewport edge with no unused column: {after}",
            )
            self.assertLessEqual(
                abs(after["reopenRight"] - (after["mainRight"] - 8)), 2,
                f"Reopen tab must be anchored to the main chat column: {after}",
            )
            self.assertTrue(page.locator("#inspector-reopen").is_visible())
            self.assertTrue(page.locator(".context-toggle-label").is_visible())
            self.assertEqual(page.locator("#chat-context-button").inner_text(), "Показать контекст")
            self.assertEqual(page.locator("#toggle-inspector").get_attribute("aria-label"), "Показать контекст сцены")

            with page.expect_response(lambda response: response.url.endswith("/api/settings") and response.request.method == "POST") as show_response:
                page.locator("#inspector-reopen").click()
            self.assertTrue(show_response.value.ok)
            page.wait_for_function(
                "() => document.getElementById('inspector').getAttribute('aria-hidden') === 'false'"
            )
            page.wait_for_timeout(400)
            restored = page.locator(".main-area").bounding_box()
            self.assertIsNotNone(restored)
            self.assertLess(restored["width"], after["mainWidth"] - 180)
            self.assertEqual(errors, [])
        finally:
            page.close()

        # The compact layout must keep both recovery controls inside the viewport.
        page, errors = self.new_page(width=390, height=844)
        try:
            page.emulate_media(reduced_motion="no-preference")
            page.goto(self.base_url, wait_until="domcontentloaded")
            page.locator(".chat-page").wait_for()
            toggle = page.locator("#toggle-inspector")
            self.assertTrue(toggle.is_visible())
            with page.expect_response(lambda response: response.url.endswith("/api/settings") and response.request.method == "POST") as mobile_hide_response:
                toggle.click()
            self.assertTrue(mobile_hide_response.value.ok)
            page.wait_for_function(
                "() => document.getElementById('inspector').getAttribute('aria-hidden') === 'true'"
            )
            reopen = page.locator("#inspector-reopen")
            reopen.wait_for(state="visible")
            page.wait_for_timeout(350)
            bounds = reopen.bounding_box()
            self.assertIsNotNone(bounds)
            self.assertGreaterEqual(bounds["x"], 0)
            self.assertLessEqual(bounds["x"] + bounds["width"], 390)
            self.assertTrue(page.locator(".context-toggle-label").is_visible())
            with page.expect_response(lambda response: response.url.endswith("/api/settings") and response.request.method == "POST") as mobile_show_response:
                toggle.click()
            self.assertTrue(mobile_show_response.value.ok)
            page.wait_for_function(
                "() => document.getElementById('inspector').getAttribute('aria-hidden') === 'false'"
            )
            self.assertEqual(errors, [])
        finally:
            page.close()

    def test_dnd_ability_generator_fills_sheet_and_manual_edits_clear_ai_provenance(self):
        page, errors = self.new_page()
        character_name = "Playwright Wizard"
        scores = {"str": 8, "dex": 13, "con": 14, "int": 15, "wis": 12, "cha": 10}
        rationale = {
            "str": "Не тренируется с тяжёлым оружием.",
            "dex": "Уверенно управляется с компонентами заклинаний.",
            "con": "Привык к долгим экспедициям.",
            "int": "Много лет изучал структуру магии.",
            "wis": "Наблюдателен, но слишком полагается на теорию.",
            "cha": "Сдержан и не любит публичные выступления.",
        }
        try:
            page.goto(self.base_url, wait_until="domcontentloaded")
            created = page.evaluate("""async (name) => {
                const characterResponse = await fetch('/api/characters', {
                    method: 'POST', headers: {'Content-Type':'application/json'},
                    body: JSON.stringify({
                        name, race: 'Человек', character_class: 'Wizard',
                        description: 'Худощавый исследователь арканной магии.',
                        personality: 'Сдержанный и любознательный.',
                        backstory: 'Десять лет изучал магические трактаты.'
                    })
                });
                if (!characterResponse.ok) throw new Error(await characterResponse.text());
                const character = await characterResponse.json();
                const chatResponse = await fetch('/api/chats', {
                    method: 'POST', headers: {'Content-Type':'application/json'},
                    body: JSON.stringify({mode:'dnd', character_id:character.id, title:'Тестовая D&D сессия'})
                });
                if (!chatResponse.ok) throw new Error(await chatResponse.text());
                return {character, chat: await chatResponse.json()};
            }""", character_name)
            sheet = page.evaluate("""async (id) => {
                const response = await fetch('/api/advanced/characters/' + id + '/sheet', {
                    method: 'PUT', headers: {'Content-Type':'application/json'},
                    body: JSON.stringify({sheet:{system:'D&D 5e', class:'Wizard', race:'Человек'}})
                });
                if (!response.ok) throw new Error(await response.text());
                return response.json();
            }""", created["character"]["id"])
            self.assertEqual(sheet["sheet"]["system"], "D&D 5e")
            mocked_generation = {
                "method": "dnd5e_point_buy_27",
                "ruleset": "D&D 5e · Point Buy",
                "points_spent": 27,
                "scores": scores,
                "point_costs": {"str": 0, "dex": 5, "con": 7, "int": 9, "wis": 4, "cha": 2},
                "rationale": rationale,
                "summary": "Волшебник силён в Интеллекте, вынослив и ловок, но уступает в силе и харизме.",
                "model": "browser-test-model",
                "generated_at": "2026-12-31T12:00:00Z",
            }
            page.route(
                "**/api/advanced/characters/*/generate-abilities",
                lambda route: route.fulfill(
                    status=200,
                    content_type="application/json",
                    body=json.dumps({"generation": mocked_generation, "usage": {}}, ensure_ascii=False),
                ),
            )
            page.goto(f"{self.base_url}/advanced", wait_until="domcontentloaded")
            page.locator('.side-item[data-view="characters"]').click()
            page.locator('[data-action="generate-abilities"]').wait_for()
            page.locator('[data-action="generate-abilities"]').click()
            page.locator(".toast").filter(has_text="Характеристики прошли проверку").wait_for()
            for key, value in scores.items():
                self.assertEqual(page.locator(f'[data-ability="{key}"]').input_value(), str(value))
            page.locator("#ability-generation-result").get_by_text("27 / 27 очков").wait_for()
            self.assertIn("Много лет изучал", page.locator("#ability-generation-result").inner_text())
            page.locator('[data-action="save-sheet"]').click()
            page.locator(".toast").filter(has_text="Лист персонажа сохранён.").wait_for()
            saved = page.evaluate(
                """async (id) => (await fetch('/api/advanced/characters/' + id + '/sheet')).json()""",
                created["character"]["id"],
            )
            self.assertEqual(saved["sheet"]["ability_generation"]["points_spent"], 27)

            page.locator('[data-ability="str"]').fill("9")
            self.assertIn("изменены вручную", page.locator("#ability-generation-result").inner_text())
            page.locator('[data-action="save-sheet"]').click()
            page.locator(".toast").filter(has_text="Лист персонажа сохранён.").wait_for()
            edited = page.evaluate(
                """async (id) => (await fetch('/api/advanced/characters/' + id + '/sheet')).json()""",
                created["character"]["id"],
            )
            self.assertIsNone(edited["sheet"]["ability_generation"])
            self.assertEqual(edited["sheet"]["abilities"]["str"], 9)
            self.assertEqual(errors, [])
        finally:
            page.close()

    def test_context_sidebar_toggle_persists_and_global_preferences_apply(self):
        page, errors = self.new_page(width=768, height=850)
        try:
            page.goto(self.base_url, wait_until="domcontentloaded")
            page.locator(".chat-page").wait_for()
            toggle = page.locator("#toggle-inspector")
            self.assertTrue(toggle.is_visible())
            self.assertIn("inspector-open", page.locator("#app-shell").get_attribute("class") or "")

            toggle.click()
            page.wait_for_function(
                "() => document.getElementById('inspector').getAttribute('aria-hidden') === 'true'"
            )
            self.assertTrue(toggle.is_visible(), "The panel must remain reopenable after closing.")
            reopen = page.locator("#inspector-reopen")
            self.assertTrue(reopen.is_visible(), "A visible edge tab must explain how to restore the panel.")
            reopen.click()
            page.wait_for_function(
                "() => document.getElementById('inspector').getAttribute('aria-hidden') === 'false'"
            )
            self.assertIn("inspector-open", page.locator("#app-shell").get_attribute("class") or "")

            page.locator("#open-settings").click()
            form = page.locator("#app-preferences-form")
            form.wait_for()
            self.assertFalse(toggle.is_visible(), "The context toggle is only relevant to a chat scene.")
            self.assertTrue(page.locator("#page-content").evaluate("(node) => node.classList.contains('page-enter')"))

            form.locator('select[name="ui_density"]').select_option("compact")
            form.locator('select[name="chat_text_size"]').select_option("large")
            form.locator('input[name="show_message_timestamps"]').check()
            form.locator('input[name="send_on_enter"]').uncheck()
            animations = form.locator('input[name="ui_animations"]')
            if animations.is_checked():
                animations.uncheck()
            form.get_by_role("button", name="Сохранить параметры приложения").click()
            page.locator(".toast").filter(has_text="Настройки сохранены.").wait_for()
            self.assertEqual(page.locator("html").get_attribute("data-density"), "compact")
            self.assertEqual(page.locator("html").get_attribute("data-chat-size"), "large")
            self.assertEqual(page.locator("html").get_attribute("data-animations"), "off")

            page.locator('[data-page="chat"]').click()
            composer = page.locator("#message-input")
            composer.wait_for()
            keyboard_result = composer.evaluate("""(node) => {
              const plain = new KeyboardEvent('keydown', {key:'Enter', bubbles:true, cancelable:true});
              node.dispatchEvent(plain);
              const modified = new KeyboardEvent('keydown', {key:'Enter', ctrlKey:true, bubbles:true, cancelable:true});
              node.dispatchEvent(modified);
              return {plainPrevented: plain.defaultPrevented, modifiedPrevented: modified.defaultPrevented};
            }""")
            self.assertFalse(keyboard_result["plainPrevented"])
            self.assertTrue(keyboard_result["modifiedPrevented"])

            page.locator("#toggle-inspector").click()
            page.wait_for_function(
                "() => document.getElementById('inspector').getAttribute('aria-hidden') === 'true'"
            )
            enabled = page.evaluate("""async () => {
                const response = await fetch('/api/mode-settings/dnd', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({values: {auto_dice_checks: true}})
                });
                return response.ok;
            }""")
            self.assertTrue(enabled)
            page.reload(wait_until="domcontentloaded")
            page.locator(".chat-page").wait_for()
            if page.locator("#inspector").get_attribute("aria-hidden") != "true":
                page.locator("#toggle-inspector").click()
            page.locator("#active-mode-trigger").click()
            page.locator('[data-mode-option="dnd"]').click()
            page.wait_for_function(
                "() => document.getElementById('active-mode-label')?.textContent.includes('D&D')"
            )
            page.locator("#roll-button").wait_for(state="hidden")
            self.assertFalse(
                page.locator("#roll-button").is_visible(),
                "The manual dice button should be hidden while D&D automatic checks are enabled.",
            )
            self.assertEqual(errors, [])
        finally:
            page.close()

    def test_main_and_advanced_pages_have_no_horizontal_overflow_at_common_widths(self):
        for width, height in ((1440, 900), (1024, 768), (820, 900), (768, 900), (684, 850), (390, 844)):
            for route in ("/", "/advanced"):
                page, errors = self.new_page(width, height)
                try:
                    page.goto(f"{self.base_url}{route}", wait_until="domcontentloaded")
                    page.wait_for_timeout(150)
                    dimensions = page.evaluate(
                        """() => ({
                            viewport: document.documentElement.clientWidth,
                            document: document.documentElement.scrollWidth,
                            body: document.body.scrollWidth,
                            pageContent: (() => {
                                const node = document.querySelector("#page-content");
                                return node ? {
                                    client: node.clientWidth,
                                    scroll: node.scrollWidth,
                                    overflowX: getComputedStyle(node).overflowX
                                } : null;
                            })()
                        })"""
                    )
                    self.assertLessEqual(
                        max(dimensions["document"], dimensions["body"]),
                        dimensions["viewport"] + 2,
                        f"Horizontal overflow on {route} at {width}px: {dimensions}",
                    )
                    if route == "/" and dimensions["pageContent"]:
                        self.assertEqual(
                            dimensions["pageContent"]["overflowX"],
                            "hidden",
                            f"Chat horizontal overflow must be clipped at {width}px: {dimensions['pageContent']}",
                        )
                        self.assertLessEqual(
                            dimensions["pageContent"]["scroll"],
                            dimensions["pageContent"]["client"] + 18,
                            f"Chat content exceeds its viewport beyond scrollbar tolerance at {width}px: {dimensions['pageContent']}",
                        )
                    self.assertEqual(errors, [], f"JavaScript errors on {route} at {width}px")
                finally:
                    page.close()


    def test_main_controls_stay_inside_columns_and_compact_navigation_keeps_labels(self):
        for width in (1440, 1024, 768, 390):
            page, errors = self.new_page(width, 850)
            try:
                page.goto(self.base_url, wait_until="domcontentloaded")
                page.locator(".chat-page").wait_for()
                bounds = page.evaluate("""() => {
                    const rect = (selector) => {
                        const node = document.querySelector(selector);
                        if (!node) return null;
                        const box = node.getBoundingClientRect();
                        return {left: box.left, right: box.right, width: box.width};
                    };
                    return {
                        viewport: document.documentElement.clientWidth,
                        sidebar: rect(".sidebar"),
                        newScene: rect("#new-scene"),
                        main: rect(".main-area"),
                        topbarActions: rect(".topbar-actions"),
                        composer: rect(".composer-inner"),
                        messageInput: rect("#message-input")
                    };
                }""")
                self.assertIsNotNone(bounds["sidebar"])
                self.assertLessEqual(
                    bounds["newScene"]["right"],
                    bounds["sidebar"]["right"] + 1,
                    f"New-scene button escapes its sidebar at {width}px: {bounds}",
                )
                self.assertLessEqual(
                    bounds["topbarActions"]["right"],
                    bounds["main"]["right"] + 1,
                    f"Topbar actions escape the main column at {width}px: {bounds}",
                )
                self.assertLessEqual(
                    bounds["messageInput"]["right"],
                    bounds["composer"]["right"] + 1,
                    f"Composer input escapes its frame at {width}px: {bounds}",
                )
                self.assertEqual(errors, [], f"JavaScript errors at {width}px")
            finally:
                page.close()

        page, errors = self.new_page(390, 844)
        try:
            page.goto(f"{self.base_url}/advanced", wait_until="domcontentloaded")
            label = page.locator('.side-item[data-view="overview"] span:not(.side-symbol):not(.side-badge)')
            label.wait_for()
            self.assertTrue(label.is_visible(), "Compact navigation should retain readable labels.")
            self.assertEqual(errors, [])
        finally:
            page.close()



    def test_npc_statblock_preview_save_and_encounter_autofill(self):
        page, errors = self.new_page()
        try:
            page.goto(self.base_url, wait_until="domcontentloaded")
            created = page.evaluate("""async () => {
                const c = await fetch('/api/characters', {
                    method:'POST', headers:{'Content-Type':'application/json'},
                    body:JSON.stringify({name:'NPC test anchor'})
                }).then(r => r.json());
                const campaign = await fetch('/api/campaigns', {
                    method:'POST', headers:{'Content-Type':'application/json'},
                    body:JSON.stringify({name:'NPC statblock test'})
                }).then(r => r.json());
                const chat = await fetch('/api/chats', {
                    method:'POST', headers:{'Content-Type':'application/json'},
                    body:JSON.stringify({mode:'dnd',character_id:c.id,campaign_id:campaign.id,title:'NPC test scene'})
                }).then(r => r.json());
                return {character:c,campaign,chat};
            }""")
            mocked = {
                "schema_version": 1, "ruleset_version": "2024", "ruleset": "D&D 5e (2024)",
                "challenge_rating": "2", "xp": 450, "proficiency_bonus": 2,
                "creature_type": "Humanoid", "size": "Medium", "alignment": "Neutral",
                "armor_class": 15, "armor_class_note": "scale mail", "hit_points": 38,
                "hit_dice": "7d8 + 7", "initiative": 2,
                "speed": {"walk": 30, "climb": 0, "fly": 0, "swim": 0, "burrow": 0},
                "abilities": {"str": 12, "dex": 14, "con": 12, "int": 10, "wis": 11, "cha": 10},
                "ability_modifiers": {"str": 1, "dex": 2, "con": 1, "int": 0, "wis": 0, "cha": 0},
                "saving_throws": {}, "skills": {},
                "damage_vulnerabilities": [], "damage_resistances": [], "damage_immunities": [],
                "condition_immunities": [], "senses": [], "languages": ["Common"],
                "traits": [], "actions": [{"name": "Spear", "description": "Melee Attack Roll: +3, reach 5 ft. Hit: 5 (1d6 + 2) piercing damage."}],
                "bonus_actions": [], "reactions": [], "legendary_actions": [],
                "spellcasting": "", "tactics": "Holds the line.",
                "model": "browser-test-model", "generated_at": "2026-12-31T12:00:00Z",
                "balance_note": "CR is an estimate.",
            }
            page.route(
                "**/api/advanced/npcs/generate-statblock",
                lambda route: route.fulfill(status=200, content_type="application/json",
                    body=json.dumps({"statblock": mocked, "usage": {}}, ensure_ascii=False)),
            )
            page.goto(f"{self.base_url}/advanced", wait_until="domcontentloaded")
            page.locator('.side-item[data-view="npcs"]').click()
            form = page.locator("#npc-form")
            form.locator('input[name="name"]').fill("Городской страж")
            form.locator('input[name="role"]').fill("Караульный")
            form.locator('textarea[name="description"]').fill("Стоит на воротах.")
            form.locator('select[name="challenge_rating"]').select_option("2")
            form.locator('[data-action="generate-npc-statblock"]').click()
            page.locator("#npc-statblock-preview").get_by_text("450 XP").wait_for()
            page.locator("#npc-statblock-preview").get_by_text("Spear").wait_for()
            self.assertTrue(form.locator('input[name="statblock"]').input_value())

            with page.expect_response(
                lambda response: response.url.endswith("/api/advanced/npcs")
                and response.request.method == "POST"
            ) as save_response:
                form.locator('[data-action="save-npc"]').click()
            save_result = save_response.value
            self.assertEqual(save_result.status, 200, save_result.text())
            saved = page.evaluate("""async (chatId) =>
                fetch('/api/advanced/scenes/' + chatId + '/npcs').then(r => r.json())""", created["chat"]["id"])
            npc = next(item for item in saved if item["name"] == "Городской страж")
            self.assertEqual(npc["statblock"]["hit_points"], 38)
            self.assertEqual(npc["statblock"]["armor_class"], 15)

            page.evaluate("""async (chatId) => fetch('/api/advanced/scenes/' + chatId + '/encounters', {
                method:'POST', headers:{'Content-Type':'application/json'},
                body:JSON.stringify({title:'Autofill encounter'})
            }).then(r => r.json())""", created["chat"]["id"])
            page.locator('.side-item[data-view="encounter"]').click()
            encounter_form = page.locator("#encounter-member-form")
            encounter_form.locator('select[name="kind"]').select_option("npc")
            encounter_form.locator('select[name="entity"]').select_option(npc["id"])
            self.assertEqual(encounter_form.locator('input[name="name"]').input_value(), "Городской страж")
            self.assertEqual(encounter_form.locator('input[name="hp_current"]').input_value(), "38")
            self.assertEqual(encounter_form.locator('input[name="hp_max"]').input_value(), "38")
            self.assertEqual(encounter_form.locator('input[name="armor_class"]').input_value(), "15")
            self.assertEqual(encounter_form.locator('input[name="initiative"]').input_value(), "2")
            self.assertEqual(errors, [])
        finally:
            page.close()

if __name__ == "__main__":
    unittest.main()
