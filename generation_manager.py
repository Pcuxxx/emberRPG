from __future__ import annotations

import sqlite3

from database import db, utc_now


def claim_generation(
    conn: sqlite3.Connection,
    *,
    chat_id: str,
    generation_id: str,
    message_id: str,
) -> bool:
    """Atomically claim a scene so two model generations cannot overlap."""
    cursor = conn.execute(
        """
        INSERT OR IGNORE INTO generation_locks(chat_id,generation_id,message_id,started_at)
        VALUES(?,?,?,?)
        """,
        (chat_id, generation_id, message_id, utc_now()),
    )
    return cursor.rowcount == 1


def release_generation(chat_id: str, generation_id: str) -> None:
    with db() as conn:
        conn.execute(
            "DELETE FROM generation_locks WHERE chat_id=? AND generation_id=?",
            (chat_id, generation_id),
        )


def recover_stale_generations() -> int:
    """Mark streams left by an unclean shutdown as interrupted and clear leases."""
    with db() as conn:
        rows = conn.execute(
            "SELECT id,content FROM messages WHERE status='streaming'"
        ).fetchall()
        conn.execute(
            """
            UPDATE messages
            SET status='interrupted',
                content=CASE WHEN trim(content)='' THEN 'Генерация прервана из-за остановки Ember RPG.' ELSE content END
            WHERE status='streaming'
            """
        )
        conn.execute("DELETE FROM generation_locks")
    return len(rows)
