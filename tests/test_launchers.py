from __future__ import annotations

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

    def test_launchers_skip_package_install_when_dependencies_import(self):
        windows = (ROOT / "start_windows.bat").read_text(encoding="utf-8")
        linux = (ROOT / "start_linux.sh").read_text(encoding="utf-8")
        imports = "import fastapi, uvicorn, httpx, cryptography, multipart"
        self.assertIn(imports, windows)
        self.assertIn(imports, linux)
        self.assertIn("pip install", windows)
        self.assertIn("pip install", linux)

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
        accidental_single_selectors = [
            "$('#active-mode-menu [data-mode-option]').forEach",
            "$('[data-original-toggle]').forEach",
            "$('#prompt-stack .prompt-card').forEach",
            "$('[data-range-input]').forEach",
            "$('.mode-settings-form').forEach",
        ]
        for expression in accidental_single_selectors:
            self.assertNotIn(
                expression,
                source,
                f"Collection selector must use $$() instead of $(): {expression}",
            )

    def test_mobile_and_reduced_motion_styles_exist(self):
        source = (ROOT / "static/theme-022.css").read_text(encoding="utf-8")
        self.assertIn("@media(max-width:760px)", source)
        self.assertIn("@media(prefers-reduced-motion:reduce)", source)


if __name__ == "__main__":
    unittest.main()
