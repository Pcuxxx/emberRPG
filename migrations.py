from __future__ import annotations

import logging
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

from database import utc_now

logger = logging.getLogger("ember.migrations")


Migration = tuple[int, str, Callable[[sqlite3.Connection], None]]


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


def _add_generation_lease_heartbeat(conn: sqlite3.Connection) -> None:
    columns = {row[1] for row in conn.execute("PRAGMA table_info(generation_locks)")}
    if "heartbeat_at" not in columns:
        conn.execute("ALTER TABLE generation_locks ADD COLUMN heartbeat_at TEXT")
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_generation_locks_heartbeat "
        "ON generation_locks(heartbeat_at)"
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_generation_locks_message "
        "ON generation_locks(message_id)"
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_messages_streaming_recovery "
        "ON messages(id) WHERE status='streaming'"
    )


MIGRATIONS = (
    (1, "generation_leases", _create_generation_leases),
    (2, "message_lookup_indexes", _create_message_lookup_indexes),
    (3, "generation_lease_heartbeat", _add_generation_lease_heartbeat),
)


def backup_before_migrations(db_path: Path) -> Path | None:
    """Create a durable snapshot before applying pending schema migrations."""
    if not db_path.is_file() or db_path.stat().st_size == 0:
        return None
    try:
        with closing(sqlite3.connect(str(db_path), timeout=20)) as source:
            tables = {
                row[0]
                for row in source.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                )
            }
            candidate_tables = ("chats", "providers", "characters", "campaigns", "prompt_blocks", "settings")
            has_user_data = any(
                table in tables and source.execute(f"SELECT 1 FROM {table} LIMIT 1").fetchone()
                for table in candidate_tables
            )
            if not has_user_data:
                return None
            if "schema_migrations" in tables:
                current = source.execute(
                    "SELECT COALESCE(MAX(version),0) FROM schema_migrations"
                ).fetchone()[0]
            else:
                current = 0
            latest = max((item[0] for item in MIGRATIONS), default=0)
            if int(current or 0) >= latest:
                return None

            stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f")
            backup_path = db_path.parent / f"EmberRPG-pre-migration-{stamp}.sqlite3"
            with closing(sqlite3.connect(str(backup_path), timeout=20)) as target:
                source.backup(target)
                result = target.execute("PRAGMA integrity_check").fetchone()[0]
                if result != "ok":
                    raise sqlite3.DatabaseError("pre-migration backup failed integrity_check")
        backups = sorted(db_path.parent.glob("EmberRPG-pre-migration-*.sqlite3"))
        for old_backup in backups[:-3]:
            old_backup.unlink(missing_ok=True)
        logger.info("MIGRATION BACKUP CREATED | file=%s | bytes=%d", backup_path.name, backup_path.stat().st_size)
        return backup_path
    except sqlite3.Error as exc:
        logger.error("MIGRATION BACKUP FAILED | error-type=%s", exc.__class__.__name__)
        raise RuntimeError("Не удалось создать резервную копию перед миграцией базы данных.") from exc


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
