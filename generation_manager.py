from __future__ import annotations

import logging
import sqlite3
from datetime import datetime, timedelta, timezone

from database import db, utc_now


logger = logging.getLogger("ember.generation")

HEARTBEAT_INTERVAL_SECONDS = 15.0
LEASE_STALE_AFTER_SECONDS = 90.0


def _stale_cutoff(stale_after_seconds: float) -> str:
    age = max(1.0, float(stale_after_seconds))
    return (datetime.now(timezone.utc) - timedelta(seconds=age)).isoformat(timespec="seconds")


def claim_generation(
    conn: sqlite3.Connection,
    *,
    chat_id: str,
    generation_id: str,
    message_id: str,
) -> bool:
    """Atomically claim a scene and initialize its renewable lease."""
    now = utc_now()
    cutoff = _stale_cutoff(LEASE_STALE_AFTER_SECONDS)

    # Reclaim an expired lease for this scene before attempting the insert.
    # This avoids a stale lock blocking the next send until the background
    # reaper's next scheduled pass.
    conn.execute(
        """
        UPDATE messages
        SET status='interrupted',
            content=CASE WHEN trim(content)='' THEN
                'Генерация прервана: срок блокировки истёк.'
            ELSE content END
        WHERE chat_id=?
          AND id <> ?
          AND status='streaming'
          AND NOT EXISTS (
              SELECT 1 FROM generation_locks AS lease
              WHERE lease.message_id=messages.id
                AND lease.heartbeat_at IS NOT NULL
                AND lease.heartbeat_at >= ?
          )
        """,
        (chat_id, message_id, cutoff),
    )
    conn.execute(
        "DELETE FROM generation_locks WHERE chat_id=? AND (heartbeat_at IS NULL OR heartbeat_at < ?)",
        (chat_id, cutoff),
    )

    cursor = conn.execute(
        """
        INSERT OR IGNORE INTO generation_locks(
            chat_id,generation_id,message_id,started_at,heartbeat_at
        ) VALUES(?,?,?,?,?)
        """,
        (chat_id, generation_id, message_id, now, now),
    )
    return cursor.rowcount == 1


def touch_generation(chat_id: str, generation_id: str) -> bool:
    """Renew a lease while its provider stream is still active."""
    with db() as conn:
        cursor = conn.execute(
            "UPDATE generation_locks SET heartbeat_at=? WHERE chat_id=? AND generation_id=?",
            (utc_now(), chat_id, generation_id),
        )
    return cursor.rowcount == 1


def release_generation(chat_id: str, generation_id: str) -> None:
    with db() as conn:
        conn.execute(
            "DELETE FROM generation_locks WHERE chat_id=? AND generation_id=?",
            (chat_id, generation_id),
        )


def recover_stale_generations(stale_after_seconds: float = LEASE_STALE_AFTER_SECONDS) -> int:
    """Interrupt only orphaned or expired streams, preserving live leases.

    This is safe when multiple local Ember processes share the same SQLite
    database: a new process must not cancel another process's fresh stream.
    """
    cutoff = _stale_cutoff(stale_after_seconds)
    stale_predicate = """
        m.status='streaming' AND NOT EXISTS (
            SELECT 1
            FROM generation_locks AS lease
            WHERE lease.message_id=m.id
              AND lease.heartbeat_at IS NOT NULL
              AND lease.heartbeat_at >= ?
        )
    """
    with db() as conn:
        updated = conn.execute(
            f"""
            UPDATE messages AS m
            SET status='interrupted',
                content=CASE WHEN trim(m.content)='' THEN
                    'Генерация прервана из-за остановки Ember RPG.'
                ELSE m.content END
            WHERE {stale_predicate}
            """,
            (cutoff,),
        )
        conn.execute(
            """
            DELETE FROM generation_locks
            WHERE heartbeat_at IS NULL OR heartbeat_at < ?
               OR NOT EXISTS (
                    SELECT 1 FROM messages
                    WHERE messages.id=generation_locks.message_id
                      AND messages.status='streaming'
               )
            """,
            (cutoff,),
        )
    return max(0, updated.rowcount)
