from __future__ import annotations

import json
import re
import secrets
from typing import Any

CHECK_START = "[[EMBER_DND_CHECK]]"
CHECK_END = "[[/EMBER_DND_CHECK]]"
_CHECK_PATTERN = re.compile(
    r"^\s*\[\[EMBER_DND_CHECK\]\]\s*(\{[\s\S]*?\})\s*\[\[/EMBER_DND_CHECK\]\]\s*$"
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
    "сила": "strength",
    "ловкость": "dexterity",
    "телосложение": "constitution",
    "выносливость": "constitution",
    "интеллект": "intelligence",
    "ум": "intelligence",
    "мудрость": "wisdom",
    "харизма": "charisma",
}


def contains_dnd_check_marker(text: str) -> bool:
    return CHECK_START in str(text or "")


def parse_dnd_check(text: str) -> dict[str, Any] | None:
    """Parse the model's private check proposal. No marker means normal narration."""
    source = str(text or "").strip()
    if not contains_dnd_check_marker(source):
        return None
    match = _CHECK_PATTERN.fullmatch(source)
    if not match:
        raise ValueError("Модель вернула проверку в неверном формате.")
    try:
        payload = json.loads(match.group(1))
    except json.JSONDecodeError as exc:
        raise ValueError("Модель вернула некорректные данные проверки.") from exc
    if not isinstance(payload, dict):
        raise ValueError("Данные проверки должны быть JSON-объектом.")

    ability_raw = str(payload.get("ability") or "").strip().casefold()
    ability = _ABILITY_ALIASES.get(ability_raw)
    if ability is None:
        raise ValueError("Неизвестная характеристика для проверки.")
    try:
        dc = int(payload.get("dc"))
        modifier = int(payload.get("modifier", 0))
    except (TypeError, ValueError) as exc:
        raise ValueError("Сложность и модификатор должны быть целыми числами.") from exc
    if isinstance(payload.get("dc"), bool) or not 2 <= dc <= 40:
        raise ValueError("Сложность проверки должна быть от 2 до 40.")
    if isinstance(payload.get("modifier"), bool) or not -20 <= modifier <= 20:
        raise ValueError("Модификатор проверки должен быть от −20 до +20.")

    advantage = str(payload.get("advantage") or "normal").strip().casefold()
    aliases = {"обычное": "normal", "преимущество": "advantage", "помеха": "disadvantage"}
    advantage = aliases.get(advantage, advantage)
    if advantage not in {"normal", "advantage", "disadvantage"}:
        raise ValueError("Тип броска должен быть normal, advantage или disadvantage.")

    skill = str(payload.get("skill") or "").strip()[:80]
    reason = str(payload.get("reason") or "").strip()[:300]
    stakes = str(payload.get("stakes") or "").strip()[:400]
    return {
        "ability": ability,
        "skill": skill,
        "dc": dc,
        "modifier": modifier,
        "advantage": advantage,
        "reason": reason,
        "stakes": stakes,
    }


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
    label = f"{ability} ({skill})" if skill else ability
    dice = ", ".join(str(value) for value in result["dice"])
    roll_label = "d20" if len(result["dice"]) == 1 else (
        "2d20 с преимуществом" if result["advantage"] == "advantage" else "2d20 с помехой"
    )
    modifier = int(result["modifier"])
    modifier_text = f"{modifier:+d}"
    status = "УСПЕХ" if result["success"] else "ПРОВАЛ"
    lines = [
        f"🎲 **Проверка: {label}**",
        f"{roll_label}: [{dice}], выбрано {result['chosen']} · {result['chosen']} {modifier_text} = **{result['total']}** против СЛ {result['dc']} · **{status}**",
    ]
    if result.get("reason"):
        lines.append(f"Причина: {result['reason']}")
    if result.get("stakes"):
        lines.append(f"Ставка: {result['stakes']}")
    return "\n".join(lines)
