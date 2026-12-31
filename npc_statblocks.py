from __future__ import annotations

import re
from typing import Any


ABILITY_KEYS = ("str", "dex", "con", "int", "wis", "cha")
MONSTER_XP = {
    "0": 10, "1/8": 25, "1/4": 50, "1/2": 100,
    "1": 200, "2": 450, "3": 700, "4": 1100, "5": 1800,
    "6": 2300, "7": 2900, "8": 3900, "9": 5000, "10": 5900,
    "11": 7200, "12": 8400, "13": 10000, "14": 11500,
    "15": 13000, "16": 15000, "17": 18000, "18": 20000,
    "19": 22000, "20": 25000, "21": 33000, "22": 41000,
    "23": 50000, "24": 62000, "25": 75000, "26": 90000,
    "27": 105000, "28": 120000, "29": 135000, "30": 155000,
}
MONSTER_SIZES = {"Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"}
MONSTER_RULESETS = {"2014": "D&D 5e (2014)", "2024": "D&D 5e (2024)"}


def challenge_rating_number(value: str) -> float:
    return float(value.split("/", 1)[0]) / float(value.split("/", 1)[1]) if "/" in value else float(value)


def monster_proficiency_bonus(challenge_rating: str) -> int:
    cr = challenge_rating_number(challenge_rating)
    if cr <= 4:
        return 2
    if cr <= 8:
        return 3
    if cr <= 12:
        return 4
    if cr <= 16:
        return 5
    if cr <= 20:
        return 6
    if cr <= 24:
        return 7
    if cr <= 28:
        return 8
    return 9


def _integer(value: Any, minimum: int, maximum: int, label: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < minimum or value > maximum:
        raise ValueError(f"{label}: ожидалось целое число от {minimum} до {maximum}.")
    return value


def _text(value: Any, label: str, maximum: int, required: bool = False) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{label}: ожидалась строка.")
    result = value.strip()[:maximum]
    if required and not result:
        raise ValueError(f"{label}: поле не может быть пустым.")
    return result


def _string_list(value: Any, label: str, limit: int = 20, item_length: int = 100) -> list[str]:
    if not isinstance(value, list) or len(value) > limit:
        raise ValueError(f"{label}: ожидался список не более чем из {limit} элементов.")
    result = []
    for item in value:
        if not isinstance(item, str) or not item.strip():
            raise ValueError(f"{label}: каждый элемент должен быть непустой строкой.")
        result.append(item.strip()[:item_length])
    return result


def _modifier_map(value: Any, label: str, allowed_keys: set[str] | None = None) -> dict[str, int]:
    if not isinstance(value, dict) or len(value) > 40:
        raise ValueError(f"{label}: ожидался объект с числовыми модификаторами.")
    result: dict[str, int] = {}
    for raw_key, raw_value in value.items():
        key = str(raw_key).strip()[:50]
        if not key or (allowed_keys is not None and key not in allowed_keys):
            raise ValueError(f"{label}: недопустимый ключ {key!r}.")
        if allowed_keys is None and not re.fullmatch(r"[\w][\w ./'’()-]{0,48}", key, flags=re.UNICODE):
            raise ValueError(f"{label}: недопустимое название навыка {key!r}.")
        result[key] = _integer(raw_value, -10, 30, f"{label} · {key}")
    return result


def _feature_list(value: Any, label: str, limit: int) -> list[dict[str, str]]:
    if not isinstance(value, list) or len(value) > limit:
        raise ValueError(f"{label}: ожидался список не более чем из {limit} элементов.")
    result = []
    for item in value:
        if not isinstance(item, dict):
            raise ValueError(f"{label}: каждый элемент должен быть объектом.")
        result.append({
            "name": _text(item.get("name"), f"{label} · имя", 100, True),
            "description": _text(item.get("description"), f"{label} · описание", 1200, True),
        })
    return result


def normalise_npc_statblock(
    value: Any,
    challenge_rating: str,
    ruleset_version: str,
    model: str = "",
    generated_at: str = "",
) -> dict[str, Any]:
    """Validate a monster-style D&D statblock; never treat it as a player character."""
    if not isinstance(value, dict):
        raise ValueError("Статблок должен быть JSON-объектом.")
    if challenge_rating not in MONSTER_XP:
        raise ValueError("Неизвестный целевой рейтинг опасности (CR).")
    if ruleset_version not in MONSTER_RULESETS:
        raise ValueError("Выбери редакцию D&D 5e: 2014 или 2024.")
    returned_cr = value.get("challenge_rating")
    if returned_cr is not None and str(returned_cr) != challenge_rating:
        raise ValueError("Модель изменила целевой CR. Распределение отклонено.")

    size = _text(value.get("size"), "Размер", 20, True).title()
    if size not in MONSTER_SIZES:
        raise ValueError("Размер должен быть Tiny, Small, Medium, Large, Huge или Gargantuan.")
    creature_type = _text(value.get("creature_type"), "Тип существа", 80, True)
    alignment = _text(value.get("alignment") or "Unaligned", "Мировоззрение", 80)
    armor_class = _integer(value.get("armor_class"), 5, 30, "Класс брони")
    hit_points = _integer(value.get("hit_points"), 1, 2000, "HP")
    hit_dice = _text(value.get("hit_dice") or "", "Кости здоровья", 60)
    if hit_dice and not re.fullmatch(r"\d+d\d+(?:\s*[+-]\s*\d+)?", hit_dice):
        raise ValueError("Формат костей здоровья должен выглядеть как 4d8 + 8.")

    raw_speed = value.get("speed")
    if not isinstance(raw_speed, dict):
        raise ValueError("Скорость должна быть объектом с видами перемещения.")
    speed = {
        key: _integer(raw_speed.get(key, 0), 0, 300, f"Скорость · {key}")
        for key in ("walk", "climb", "fly", "swim", "burrow")
    }
    if not any(speed.values()):
        raise ValueError("У существа должен быть хотя бы один способ перемещения.")

    abilities_value = value.get("abilities")
    if not isinstance(abilities_value, dict) or set(abilities_value) != set(ABILITY_KEYS):
        raise ValueError("Нужны ровно шесть характеристик существа.")
    abilities = {
        key: _integer(abilities_value[key], 1, 30, f"Характеристика {key.upper()}")
        for key in ABILITY_KEYS
    }
    ability_modifiers = {key: (score - 10) // 2 for key, score in abilities.items()}
    initiative = _integer(
        value.get("initiative_bonus", value.get("initiative", ability_modifiers["dex"])),
        -10,
        30,
        "Инициатива",
    )
    saves = _modifier_map(value.get("saving_throws", {}), "Спасброски", set(ABILITY_KEYS))
    skills = _modifier_map(value.get("skills", {}), "Навыки")
    traits = _feature_list(value.get("traits", []), "Особенности", 12)
    actions = _feature_list(value.get("actions", []), "Действия", 12)
    if challenge_rating != "0" and not actions:
        raise ValueError("Для существа с CR выше 0 нужно хотя бы одно боевое действие.")
    bonus_actions = _feature_list(value.get("bonus_actions", []), "Бонусные действия", 8)
    reactions = _feature_list(value.get("reactions", []), "Реакции", 8)
    legendary_actions = _feature_list(value.get("legendary_actions", []), "Легендарные действия", 8)

    return {
        "schema_version": 1,
        "ruleset_version": ruleset_version,
        "ruleset": MONSTER_RULESETS[ruleset_version],
        "challenge_rating": challenge_rating,
        "xp": MONSTER_XP[challenge_rating],
        "proficiency_bonus": monster_proficiency_bonus(challenge_rating),
        "creature_type": creature_type,
        "size": size,
        "alignment": alignment,
        "armor_class": armor_class,
        "armor_class_note": _text(value.get("armor_class_note") or "", "Источник КБ", 160),
        "hit_points": hit_points,
        "hit_dice": hit_dice,
        "speed": speed,
        "abilities": abilities,
        "ability_modifiers": ability_modifiers,
        "saving_throws": saves,
        "skills": skills,
        "initiative": initiative,
        "damage_vulnerabilities": _string_list(value.get("damage_vulnerabilities", []), "Уязвимости"),
        "damage_resistances": _string_list(value.get("damage_resistances", []), "Сопротивления"),
        "damage_immunities": _string_list(value.get("damage_immunities", []), "Иммунитеты к урону"),
        "condition_immunities": _string_list(value.get("condition_immunities", []), "Иммунитеты к состояниям"),
        "senses": _string_list(value.get("senses", []), "Чувства"),
        "languages": _string_list(value.get("languages", []), "Языки"),
        "traits": traits,
        "actions": actions,
        "bonus_actions": bonus_actions,
        "reactions": reactions,
        "legendary_actions": legendary_actions,
        "spellcasting": _text(value.get("spellcasting") or "", "Заклинания", 2400),
        "tactics": _text(value.get("tactics") or "", "Тактика", 1200),
        "model": model[:160],
        "generated_at": generated_at[:40],
        "balance_note": (
            "CR задан как целевой ориентир. Статблок проверен по структуре и диапазонам, "
            "но фактическую сложность боя нужно оценить с учётом состава и ресурсов группы."
        ),
    }
