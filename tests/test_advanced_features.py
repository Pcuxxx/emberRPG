from __future__ import annotations

import json
import io
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import AsyncMock, patch

import database
import advanced_features
from fastapi import HTTPException
from fastapi.testclient import TestClient
from app import app


class AdvancedFeatureTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "ember-test.sqlite3"
        self.db_patch = patch.object(database, "DB_PATH", self.db_path)
        self.advanced_db_patch = patch.object(advanced_features, "DB_PATH", self.db_path)
        self.db_patch.start()
        self.advanced_db_patch.start()
        self.client = TestClient(app, base_url="http://127.0.0.1")
        self.client.__enter__()
        self.character = self.client.post("/api/characters", json={"name": "Тестовый герой"}).json()
        self.campaign = self.client.post("/api/campaigns", json={"name": "Тестовый мир"}).json()
        self.chat = self.client.post("/api/chats", json={
            "mode": "roleplay", "character_id": self.character["id"], "campaign_id": self.campaign["id"]
        }).json()

    def tearDown(self):
        self.client.__exit__(None, None, None)
        self.advanced_db_patch.stop()
        self.db_patch.stop()
        self.temp_dir.cleanup()

    def test_docx_expansion_limit_preserves_payload_too_large_status(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w"):
            pass

        oversized = zipfile.ZipInfo("word/document.xml")
        oversized.file_size = 40 * 1024 * 1024 + 1
        with patch("advanced_features.zipfile.ZipFile.getinfo", return_value=oversized):
            with self.assertRaises(HTTPException) as raised:
                advanced_features._extract_document(
                    "oversized.docx",
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    buffer.getvalue(),
                )
        self.assertEqual(raised.exception.status_code, 413)

    def test_scoped_state_isolated_and_injected_as_context(self):
        chat_id = self.chat["id"]
        campaign_id = self.campaign["id"]
        character_id = self.character["id"]
        self.assertEqual(self.client.put(f"/api/advanced/campaigns/{campaign_id}/state", json={"values": {"city": "Ashford"}}).status_code, 200)
        self.assertEqual(self.client.put(f"/api/advanced/characters/{character_id}/state", json={"values": {"wound": "left arm"}}).status_code, 200)
        self.assertEqual(self.client.put(f"/api/advanced/scenes/{chat_id}/state", json={"values": {"door": "open"}}).status_code, 200)
        context = advanced_features.build_advanced_context(chat_id, "door")
        self.assertIn("Ashford", context)
        self.assertIn("left arm", context)
        self.assertIn("open", context)
        self.assertEqual(self.client.get(f"/api/advanced/scenes/{chat_id}/state").json()[0]["value"], "open")

    def test_character_sheet_bounds_and_derived_modifiers(self):
        character_id = self.character["id"]
        payload = {"sheet": {"level": 4, "abilities": {"str": 16, "dex": 12, "con": 14, "int": 8, "wis": 10, "cha": 10}, "hp": {"current": 18, "maximum": 22}}}
        response = self.client.put(f"/api/advanced/characters/{character_id}/sheet", json=payload)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["sheet"]["derived"]["ability_modifiers"]["str"], 3)
        self.assertEqual(response.json()["sheet"]["hp"]["maximum"], 22)
        invalid = self.client.put(f"/api/advanced/characters/{character_id}/sheet", json={"sheet": {"level": 0}})
        self.assertEqual(invalid.status_code, 400)

    def test_dnd_ability_point_buy_requires_exact_budget_and_six_scores(self):
        scores = {"str": 8, "dex": 13, "con": 14, "int": 15, "wis": 12, "cha": 10}
        validated, costs = advanced_features._validate_dnd5e_point_buy(scores)
        self.assertEqual(validated, scores)
        self.assertEqual(sum(costs.values()), 27)
        with self.assertRaises(ValueError):
            advanced_features._validate_dnd5e_point_buy({**scores, "cha": 11})
        with self.assertRaises(ValueError):
            advanced_features._validate_dnd5e_point_buy({**scores, "cha": True})
        with self.assertRaises(ValueError):
            advanced_features._validate_dnd5e_point_buy({key: 10 for key in scores})

    def test_ai_ability_generation_validates_point_buy_and_persists_explanation(self):
        character_id = self.character["id"]
        self.client.put(
            f"/api/advanced/characters/{character_id}/sheet",
            json={"sheet": {"system": "D&D 5e", "class": "Wizard", "race": "Человек"}},
        )
        scores = {"str": 8, "dex": 13, "con": 14, "int": 15, "wis": 12, "cha": 10}
        generated = {
            "scores": scores,
            "rationale": {
                "str": "Персонаж не тренирован в силовой борьбе.",
                "dex": "Привычка работать с фокусом требует координации.",
                "con": "Длительная учёба и путешествия требуют выносливости.",
                "int": "Многолетнее изучение магии делает интеллект главным талантом.",
                "wis": "Он внимателен, но склонен доверять расчётам.",
                "cha": "Он сдержан и редко убеждает людей речью.",
            },
            "summary": "Интеллект выделен как основа волшебника; Телосложение и Ловкость поддерживают выживание. Сила и Харизма слабее, общий бюджет не превышен.",
        }
        provider = {"id": "test-provider", "model": "test-dnd-model", "enabled": 1}
        with patch("advanced_features.get_provider", return_value=provider), patch(
            "advanced_features.complete_text", new_callable=AsyncMock
        ) as complete:
            complete.return_value = {"text": json.dumps(generated, ensure_ascii=False), "model": "test-dnd-model", "usage": {"total_tokens": 40}}
            response = self.client.post(
                f"/api/advanced/characters/{character_id}/generate-abilities",
                json={"provider_id": "test-provider", "chat_id": self.chat["id"]},
            )
        self.assertEqual(response.status_code, 200, response.text)
        generation = response.json()["generation"]
        self.assertEqual(generation["scores"], scores)
        self.assertEqual(generation["points_spent"], 27)
        self.assertEqual(sum(generation["point_costs"].values()), 27)
        self.assertEqual(generation["model"], "test-dnd-model")
        self.assertIn("главным талантом", generation["rationale"]["int"])
        messages = complete.await_args.args[1]
        self.assertIn("ровно 27", messages[0]["content"])
        self.assertIn("Интеллект", messages[0]["content"])
        saved = self.client.put(
            f"/api/advanced/characters/{character_id}/sheet",
            json={"sheet": {"system": "D&D 5e", "class": "Wizard", "abilities": scores, "ability_generation": generation}},
        )
        self.assertEqual(saved.status_code, 200, saved.text)
        self.assertEqual(saved.json()["sheet"]["ability_generation"]["points_spent"], 27)
        loaded = self.client.get(f"/api/advanced/characters/{character_id}/sheet").json()
        self.assertEqual(loaded["sheet"]["ability_generation"]["scores"], scores)

    def test_ai_ability_generation_rejects_unfair_model_output_and_custom_systems(self):
        character_id = self.character["id"]
        self.client.put(
            f"/api/advanced/characters/{character_id}/sheet",
            json={"sheet": {"system": "D&D 5e", "class": "Wizard"}},
        )
        invalid = {
            "scores": {"str": 10, "dex": 10, "con": 10, "int": 10, "wis": 10, "cha": 10},
            "rationale": {key: "Причина" for key in advanced_features.DND5E_ABILITY_KEYS},
            "summary": "Сбалансированный персонаж с равными характеристиками.",
        }
        with patch("advanced_features.get_provider", return_value={"model": "test", "enabled": 1}), patch(
            "advanced_features.complete_text", new_callable=AsyncMock
        ) as complete:
            complete.return_value = {"text": json.dumps(invalid, ensure_ascii=False), "model": "test"}
            rejected = self.client.post(
                f"/api/advanced/characters/{character_id}/generate-abilities",
                json={"provider_id": "test"},
            )
        self.assertEqual(rejected.status_code, 502)
        self.assertIn("27", rejected.json()["detail"])

        self.client.put(
            f"/api/advanced/characters/{character_id}/sheet",
            json={"sheet": {"system": "Своя система"}},
        )
        with patch("advanced_features.get_provider", return_value={"model": "test", "enabled": 1}), patch(
            "advanced_features.complete_text", new_callable=AsyncMock
        ) as complete:
            unsupported = self.client.post(
                f"/api/advanced/characters/{character_id}/generate-abilities",
                json={"provider_id": "test"},
            )
        self.assertEqual(unsupported.status_code, 400)
        complete.assert_not_awaited()

    def test_proposal_acceptance_is_manual_and_stale_change_is_committed(self):
        chat_id = self.chat["id"]
        payload = {"scope_type": "scene", "scope_id": chat_id, "state_key": "hp", "operation": "set", "value": 8, "rationale": "Пример"}
        proposal = self.client.post(f"/api/advanced/scenes/{chat_id}/proposals", json=payload)
        self.assertEqual(proposal.status_code, 200, proposal.text)
        self.client.put(f"/api/advanced/scenes/{chat_id}/state", json={"values": {"hp": 6}})
        accepted = self.client.post(f"/api/advanced/proposals/{proposal.json()['id']}/accept")
        self.assertEqual(accepted.status_code, 409)
        listed = self.client.get(f"/api/advanced/scenes/{chat_id}/proposals").json()
        self.assertEqual(listed[0]["status"], "stale")
        self.assertEqual(self.client.get(f"/api/advanced/scenes/{chat_id}/state").json()[0]["value"], 6)

    def test_branch_regeneration_does_not_duplicate_player_message(self):
        chat_id = self.chat["id"]
        with database.db() as conn:
            now = database.utc_now()
            conn.execute("INSERT INTO messages(id,chat_id,role,content,status,created_at) VALUES(?,?,?,?,?,?)", ("user-1", chat_id, "user", "Go to the tavern", "complete", now))
            conn.execute("INSERT INTO messages(id,chat_id,role,content,status,created_at) VALUES(?,?,?,?,?,?)", ("assistant-1", chat_id, "assistant", "The tavern is busy.", "complete", now))
        prepared = self.client.post(f"/api/advanced/scenes/{chat_id}/messages/assistant-1/prepare-regenerate")
        self.assertEqual(prepared.status_code, 200, prepared.text)
        transcript = self.client.get(f"/api/chats/{chat_id}").json()["messages"]
        self.assertFalse(any(message["role"] == "user" and message["content"] == "Go to the tavern" for message in transcript))
        self.assertEqual(prepared.json()["resend_text"], "Go to the tavern")

    def test_document_search_is_scoped_to_campaign(self):
        chat_id = self.chat["id"]
        campaign_id = self.campaign["id"]
        uploaded = self.client.post(
            f"/api/advanced/knowledge/upload?campaign_id={campaign_id}&title=World%20notes",
            files={"file": ("world.txt", "The silver lighthouse stands above the northern harbour.", "text/plain")},
        )
        self.assertEqual(uploaded.status_code, 200, uploaded.text)
        results = self.client.get(f"/api/advanced/scenes/{chat_id}/knowledge-search", params={"q": "silver lighthouse"})
        self.assertEqual(results.status_code, 200, results.text)
        self.assertTrue(results.json())
        self.assertIn("silver lighthouse", results.json()[0]["text_content"].lower())

    def test_backup_is_valid_sqlite_and_restore_rejects_non_db(self):
        backup = self.client.get("/api/advanced/backup")
        self.assertEqual(backup.status_code, 200)
        self.assertTrue(backup.content.startswith(b"SQLite format 3\x00"))
        invalid = self.client.post("/api/advanced/restore", files={"file": ("bad.sqlite3", b"not sqlite", "application/octet-stream")})
        self.assertEqual(invalid.status_code, 415)


if __name__ == "__main__":
    unittest.main()
