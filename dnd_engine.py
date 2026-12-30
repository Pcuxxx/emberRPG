from __future__ import annotations

import json
import re
import secrets
from typing import Any

CHECK_START = "[[EMBER_DND_CHECK]]"
CHECK_END = "[[/EMBER_DND_CHECK]]"
_CHECK_BLOCK = re.compile(
    re.escape(CHECK_START) + r"\s*(\{[\s\S]*?\})\s*" + re.escape(CHECK_END)
)

ABILITY_NAMES = {
    "strength": "Сила",
    "dexterity": "Ловкость",
    "constitution": "Телосложение",
    "intelligence": "Интеллект",
    "wisdom": "Мудрость",
    "charisma": "Харизма",
}
_ABILITY_ALIASES = {
    **{key: key for key in ABILITY_NAMES},
    "str": "strength", "сил": "strength", "сила": "strength",
    "dex": "dexterity", "лов": "dexterity", "ловкость": "dexterity",
    "con": "constitution", "тел": "constitution", "телосложение": "constitution",
    "выносливость": "constitution",
    "int": "intelligence", "инт": "intelligence", "интеллект": "intelligence", "ум": "intelligence",
    "wis": "wisdom", "мдр": "wisdom", "мудрость": "wisdom",
    "cha": "charisma", "хар": "charisma", "харизма": "charisma",
}
_SKILL_ABILITIES = {
    "acrobatics": "dexterity", "акробатика": "dexterity",
    "animal handling": "wisdom", "обращение с животными": "wisdom", "уход за животными": "wisdom",
    "arcana": "intelligence", "магия": "intelligence", "аркана": "intelligence",
    "athletics": "strength", "атлетика": "strength",
    "deception": "charisma", "обман": "charisma",
    "history": "intelligence", "история": "intelligence",
    "insight": "wisdom", "проницательность": "wisdom",
    "intimidation": "charisma", "запугивание": "charisma",
    "investigation": "intelligence", "расследование": "intelligence",
    "medicine": "wisdom", "медицина": "wisdom",
    "nature": "intelligence", "природа": "intelligence",
    "perception": "wisdom", "восприятие": "wisdom",
    "performance": "charisma", "выступление": "charisma",
    "persuasion": "charisma", "убеждение": "charisma",
    "religion": "intelligence", "религия": "intelligence",
    "sleight of hand": "dexterity", "ловкость рук": "dexterity",
    "stealth": "dexterity", "скрытность": "dexterity",
    "survival": "wisdom", "выживание": "wisdom",
}


def _normalise_label(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "").strip().casefold())


def contains_dnd_check_marker(text: str) -> bool:
    return CHECK_START in str(text or "")


def parse_dnd_check(text: str) -> dict[str, Any] | None:
    """Parse one private check proposal; surrounding model chatter is never displayed."""
    source = str(text or "").strip()
    if not contains_dnd_check_marker(source):
        return None
    matches = list(_CHECK_BLOCK.finditer(source))
    if len(matches) != 1:
        raise ValueError("Модель должна вернуть ровно один корректный блок проверки.")
    try:
        payload = json.loads(matches[0].group(1))
    except json.JSONDecodeError as exc:
        raise ValueError("Модель вернула некорректные данные проверки.") from exc
    if not isinstance(payload, dict):
        raise ValueError("Данные проверки должны быть JSON-объектом.")

    ability_raw = _normalise_label(payload.get("ability"))
    ability = _ABILITY_ALIASES.get(ability_raw)
    if ability is None:
        raise ValueError("Неизвестная характеристика для проверки.")

    skill = str(payload.get("skill") or "").strip()[:80]
    kind_raw = _normalise_label(payload.get("kind"))
    kind_aliases = {
        "ability": "ability", "ability_check": "ability", "проверка характеристики": "ability",
        "skill": "skill", "skill_check": "skill", "проверка навыка": "skill",
        "saving_throw": "saving_throw", "save": "saving_throw", "спасбросок": "saving_throw",
    }
    if kind_raw and kind_raw not in kind_aliases:
        raise ValueError("Неизвестный тип проверки.")
    kind = kind_aliases.get(kind_raw, "skill" if skill else "ability")
    if kind == "skill" and not skill:
        raise ValueError("Для проверки навыка нужно указать навык.")
    if kind == "skill":
        # D&D skills have fixed governing abilities. Do not let a bad model pairing
        # (for example, Wisdom + Stealth) silently corrupt the character sheet bonus.
        ability = _SKILL_ABILITIES.get(_normalise_label(skill), ability)
    if kind == "saving_throw":
        skill = ""

    try:
        dc = int(payload.get("dc"))
    except (TypeError, ValueError) as exc:
        raise ValueError("Сложность должна быть целым числом.") from exc
    if isinstance(payload.get("dc"), bool) or not 2 <= dc <= 40:
        raise ValueError("Сложность проверки должна быть от 2 до 40.")

    advantage = _normalise_label(payload.get("advantage") or "normal")
    aliases = {"обычное": "normal", "преимущество": "advantage", "помеха": "disadvantage"}
    advantage = aliases.get(advantage, advantage)
    if advantage not in {"normal", "advantage", "disadvantage"}:
        raise ValueError("Тип броска должен быть normal, advantage или disadvantage.")

    return {
        "kind": kind,
        "ability": ability,
        "skill": skill,
        "actor": str(payload.get("actor") or "").strip()[:100],
        "dc": dc,
        # The model's modifier is deliberately ignored. The local resolver derives it
        # from the selected character sheet and overwrites this zero before rolling.
        "modifier": 0,
        "advantage": advantage,
        "reason": str(payload.get("reason") or "").strip()[:300],
        "stakes": str(payload.get("stakes") or "").strip()[:400],
    }


def _proficiency_rank(value: Any) -> int:
    if isinstance(value, bool):
        return 1 if value else 0
    if isinstance(value, (int, float)):
        return max(0, min(2, int(value)))
    if isinstance(value, dict):
        if value.get("expertise") is True or value.get("expert") is True:
            return 2
        return 1 if value.get("proficient") is True or value.get("proficiency") is True else 0
    label = _normalise_label(value)
    if label in {"expertise", "expert", "экспертность", "удвоенное владение"}:
        return 2
    if label in {"proficient", "proficiency", "trained", "владение", "владеет", "да", "true"}:
        return 1
    return 0


def _actor_for_check(check: dict[str, Any], actors: list[dict[str, Any]]) -> dict[str, Any] | None:
    requested = _normalise_label(check.get("actor"))
    if requested:
        return next(
            (
                actor for actor in actors
                if requested in {
                    _normalise_label(actor.get("name")),
                    _normalise_label(actor.get("id")),
                }
            ),
            None,
        )
    primary = next((actor for actor in actors if actor.get("is_primary") is True), None)
    if primary:
        return primary
    return actors[0] if len(actors) == 1 else None


def resolve_dnd_check(check: dict[str, Any], actors: list[dict[str, Any]]) -> dict[str, Any]:
    """Replace untrusted model modifiers with bonuses calculated from a saved character sheet."""
    result = dict(check)
    actor = _actor_for_check(result, actors)
    if actor is None:
        result.update(
            modifier=0,
            actor_name="",
            modifier_source=(
                "Персонаж проверки не определён; использован бонус +0."
                if result.get("actor") else
                "В группе несколько персонажей; ведущий не указал участника. Использован бонус +0."
                if len(actors) > 1 else
                "Лист персонажа не подключён; использован бонус +0."
            ),
        )
        return result

    result["actor_name"] = str(actor.get("name") or "Персонаж")
    sheet = actor.get("sheet")
    if not isinstance(sheet, dict):
        result.update(modifier=0, modifier_source="Лист персонажа не найден; использован бонус +0.")
        return result

    ability = str(result.get("ability") or "")
    ability_key = {
        "strength": "str", "dexterity": "dex", "constitution": "con",
        "intelligence": "int", "wisdom": "wis", "charisma": "cha",
    }.get(ability)
    abilities = sheet.get("abilities") if isinstance(sheet.get("abilities"), dict) else {}
    raw_score = abilities.get(ability_key, 10) if ability_key else 10
    try:
        score = int(raw_score)
    except (TypeError, ValueError):
        score = 10
    score = max(1, min(30, score))
    ability_bonus = (score - 10) // 2
    modifier = ability_bonus
    parts = [f"{ABILITY_NAMES.get(ability, 'Характеристика')} {ability_bonus:+d}"]

    proficiency = sheet.get("proficiency_bonus", 0)
    try:
        proficiency_bonus = max(0, min(20, int(proficiency)))
    except (TypeError, ValueError):
        proficiency_bonus = 0

    if result.get("kind") == "skill":
        skills = sheet.get("skills") if isinstance(sheet.get("skills"), dict) else {}
        target_skill = _normalise_label(result.get("skill"))
        rank = 0
        for skill_name, skill_value in skills.items():
            if _normalise_label(skill_name) == target_skill:
                rank = _proficiency_rank(skill_value)
                break
        if rank:
            bonus = proficiency_bonus * rank
            modifier += bonus
            parts.append(f"{'экспертность' if rank == 2 else 'владение навыком'} +{bonus}")
    elif result.get("kind") == "saving_throw":
        saves = sheet.get("saving_throws") if isinstance(sheet.get("saving_throws"), list) else []
        proficient = any(_ABILITY_ALIASES.get(_normalise_label(value)) == ability for value in saves)
        if proficient:
            modifier += proficiency_bonus
            parts.append(f"владение спасброском +{proficiency_bonus}")

    result.update(
        ability=ability,
        modifier=modifier,
        modifier_source=", ".join(parts),
    )
    return result


def roll_dnd_check(check: dict[str, Any]) -> dict[str, Any]:
    """Roll a real server-side d20. The model never supplies the random result."""
    advantage = str(check.get("advantage") or "normal")
    count = 2 if advantage in {"advantage", "disadvantage"} else 1
    dice = [secrets.randbelow(20) + 1 for _ in range(count)]
    chosen = max(dice) if advantage == "advantage" else min(dice) if advantage == "disadvantage" else dice[0]
    modifier = int(check["modifier"])
    total = chosen + modifier
    dc = int(check["dc"])
    return {
        **check,
        "ability_name": ABILITY_NAMES[str(check["ability"])],
        "dice": dice,
        "chosen": chosen,
        "total": total,
        "success": total >= dc,
        "result": "успех" if total >= dc else "провал",
    }


def format_dnd_check_result(result: dict[str, Any]) -> str:
    ability = str(result.get("ability_name") or "Проверка")
    skill = str(result.get("skill") or "").strip()
    kind = str(result.get("kind") or "ability")
    prefix = "Спасбросок" if kind == "saving_throw" else "Проверка"
    label = f"{ability} ({skill})" if skill else ability
    dice = ", ".join(str(value) for value in result["dice"])
    roll_label = "d20" if len(result["dice"]) == 1 else (
        "2d20 с преимуществом" if result["advantage"] == "advantage" else "2d20 с помехой"
    )
    modifier = int(result["modifier"])
    modifier_text = f"{modifier:+d}"
    status = "УСПЕХ" if result["success"] else "ПРОВАЛ"
    lines = [
        f"🎲 **{prefix}: {label}**",
        f"{roll_label}: [{dice}], выбрано {result['chosen']} · {result['chosen']} {modifier_text} = **{result['total']}** против СЛ {result['dc']} · **{status}**",
    ]
    if result.get("actor_name"):
        lines.append(f"Персонаж: {result['actor_name']}")
    if result.get("modifier_source"):
        lines.append(f"Расчёт бонуса: {result['modifier_source']}")
    if result.get("reason"):
        lines.append(f"Причина: {result['reason']}")
    if result.get("stakes"):
        lines.append(f"Ставка: {result['stakes']}")
    return "\n".join(lines)
