"""SQLite: одна база на один процесс. Структура меняется только добавлением шагов в MIGRATIONS."""
from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

MIGRATIONS = (
    """
    CREATE TABLE users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE identities (
        provider TEXT NOT NULL,
        subject TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        PRIMARY KEY (provider, subject)
    ) STRICT;
    CREATE INDEX identities_user ON identities(user_id);

    CREATE TABLE sessions (
        key_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX sessions_user ON sessions(user_id);

    CREATE TABLE login_attempts (
        state_hash TEXT PRIMARY KEY,
        browser_hash TEXT NOT NULL,
        provider TEXT NOT NULL,
        nonce TEXT NOT NULL,
        verifier TEXT NOT NULL,
        return_to TEXT NOT NULL,
        link_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE merge_offers (
        session_hash TEXT PRIMARY KEY REFERENCES sessions(key_hash) ON DELETE CASCADE,
        provider TEXT NOT NULL,
        subject TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        FOREIGN KEY (provider, subject) REFERENCES identities(provider, subject) ON DELETE CASCADE
    ) STRICT;

    CREATE TABLE results (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        course TEXT NOT NULL,
        item TEXT NOT NULL,
        correct INTEGER NOT NULL,
        total INTEGER NOT NULL,
        passed INTEGER NOT NULL,
        PRIMARY KEY (user_id, course, item)
    ) STRICT;

    CREATE TABLE qualifications (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        course TEXT NOT NULL,
        version TEXT NOT NULL,
        start_lesson TEXT NOT NULL,
        levels TEXT NOT NULL,
        taken_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, course)
    ) STRICT;

    CREATE TABLE demo_accounts (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        version INTEGER NOT NULL,
        deals INTEGER NOT NULL,
        account TEXT NOT NULL
    ) STRICT;
    """,
)


class Database:
    def __init__(self, path: Path) -> None:
        self._path = path
        connection = self._open()
        try:
            connection.execute("PRAGMA journal_mode = WAL")
            version: int = connection.execute("PRAGMA user_version").fetchone()[0]
            for number, script in enumerate(MIGRATIONS[version:], start=version + 1):
                connection.executescript(f"BEGIN IMMEDIATE; {script}; PRAGMA user_version = {number}; COMMIT;")
        finally:
            connection.close()

    def _open(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self._path, timeout=5, isolation_level=None, check_same_thread=False)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        # Удалённая учётная запись затирается в файле, а не только помечается свободным местом.
        connection.execute("PRAGMA secure_delete = ON")
        return connection

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        """Всё внутри блока записывается целиком или не записывается совсем."""
        connection = self._open()
        try:
            connection.execute("BEGIN IMMEDIATE")
            try:
                yield connection
            except BaseException:
                connection.execute("ROLLBACK")
                raise
            connection.execute("COMMIT")
        finally:
            connection.close()

    @contextmanager
    def reading(self) -> Iterator[sqlite3.Connection]:
        connection = self._open()
        try:
            connection.execute("BEGIN")
            yield connection
        finally:
            connection.close()
