from __future__ import annotations

import sqlite3

from database import utc_now


Migration = tuple[int, str, callable]


def _create_generation_leases(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS generation_locks (
            chat_id TEXT PRIMARY KEY,
            generation_id TEXT NOT NULL UNIQUE,
            message_id TEXT NOT NULL,
            started_at TEXT NOT NULL,
            FOREIGN KEY(chat_id) REFERENCES chats(id) ON DELETE CASCADE
        )
        """
    )


def _create_message_lookup_indexes(conn: sqlite3.Connection) -> None:
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_messages_chat_created_desc "
        "ON messages(chat_id, created_at DESC)"
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_messages_chat_status_created "
        "ON messages(chat_id, status, created_at DESC)"
    )


MIGRATIONS = (
    (1, "generation_leases", _create_generation_leases),
    (2, "message_lookup_indexes", _create_message_lookup_indexes),
)


def run_migrations(conn: sqlite3.Connection) -> int:
    """Apply additive, ordered migrations once per database.

    The legacy schema bootstrap remains responsible for creating tables and
    adding historical columns. New schema changes belong in this migration
    ledger so they are auditable and never silently re-run on every launch.
    """
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        )
        """
    )
    applied = {
        int(row["version"])
        for row in conn.execute("SELECT version FROM schema_migrations").fetchall()
    }
    current = max(applied, default=0)

    for version, name, apply in MIGRATIONS:
        if version in applied:
            continue
        savepoint = f"schema_migration_{version}"
        conn.execute(f"SAVEPOINT {savepoint}")
        try:
            apply(conn)
            conn.execute(
                "INSERT INTO schema_migrations(version,name,applied_at) VALUES(?,?,?)",
                (version, name, utc_now()),
            )
            conn.execute(f"RELEASE SAVEPOINT {savepoint}")
            current = version
        except Exception:
            conn.execute(f"ROLLBACK TO SAVEPOINT {savepoint}")
            conn.execute(f"RELEASE SAVEPOINT {savepoint}")
            raise

    conn.execute(f"PRAGMA user_version = {current}")
    return current
