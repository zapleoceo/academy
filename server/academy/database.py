"""SQLite: одна база на один процесс. Структура меняется только добавлением шагов в MIGRATIONS."""
from __future__ import annotations

import sqlite3
import threading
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
    """
    CREATE TABLE used_signatures (
        signature_hash TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL
    ) STRICT;
    """,
    """
    CREATE TABLE teacher_usage (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        course TEXT NOT NULL,
        lesson TEXT NOT NULL,
        seconds INTEGER NOT NULL CHECK (seconds > 0),
        PRIMARY KEY (user_id, course, lesson)
    ) STRICT;
    CREATE TABLE teacher_calls (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        session_hash TEXT NOT NULL UNIQUE,
        login_deadline INTEGER NOT NULL,
        call_id TEXT NOT NULL,
        transport_id TEXT NOT NULL,
        course TEXT,
        lesson TEXT,
        started_at INTEGER,
        transport_ready INTEGER NOT NULL DEFAULT 0 CHECK (transport_ready IN (0, 1)),
        deadline INTEGER NOT NULL,
        limit_seconds INTEGER NOT NULL CHECK (limit_seconds > 0),
        CHECK ((course IS NULL) = (lesson IS NULL))
    ) STRICT;
    """,
    """
    CREATE TABLE teacher_start_requests (
        session_hash TEXT NOT NULL REFERENCES sessions(key_hash) ON DELETE CASCADE,
        request_id TEXT NOT NULL,
        call_id TEXT NOT NULL,
        transport_id TEXT NOT NULL,
        course TEXT,
        lesson TEXT,
        PRIMARY KEY (session_hash, request_id)
    ) STRICT;
    """,
)


BUSY_TIMEOUT = 5.0


class Database:
    def __init__(self, path: Path) -> None:
        self._path = path
        # SQLite не держит очередь: ждущие просыпаются по таймеру, и самый невезучий не успевал за BUSY_TIMEOUT.
        self._writer = threading.Lock()
        with self._connection() as connection:
            connection.execute("PRAGMA journal_mode = WAL")
            version: int = connection.execute("PRAGMA user_version").fetchone()[0]
            for number, script in enumerate(MIGRATIONS[version:], start=version + 1):
                connection.executescript(f"BEGIN IMMEDIATE; {script}; PRAGMA user_version = {number}; COMMIT;")
        # Пока открыто хоть одно соединение, SQLite не убирает и не создаёт заново журнал WAL на каждый запрос.
        self._keeper = self._open()
        self._keeper.execute("SELECT count(*) FROM users").fetchone()

    def _open(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self._path, timeout=BUSY_TIMEOUT, isolation_level=None, check_same_thread=False)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        # Удалённая учётная запись затирается в файле, а не только помечается свободным местом.
        connection.execute("PRAGMA secure_delete = ON")
        return connection

    @contextmanager
    def _connection(self) -> Iterator[sqlite3.Connection]:
        connection = self._open()
        try:
            yield connection
        finally:
            connection.close()

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        """Всё внутри блока записывается целиком или не записывается совсем.

        Блок должен начаться и закончиться в одном потоке: пока он открыт, остальные записи ждут.
        """
        with self._writer, self._connection() as connection:
            self._begin_write(connection)
            try:
                yield connection
            except BaseException:
                connection.execute("ROLLBACK")
                raise
            connection.execute("COMMIT")

    @staticmethod
    def _begin_write(connection: sqlite3.Connection) -> None:
        try:
            connection.execute("BEGIN IMMEDIATE")
        except sqlite3.OperationalError as error:
            if error.sqlite_errorcode != sqlite3.SQLITE_BUSY:
                raise
            # Базу держит другой процесс. Ещё ничего не записано, поэтому повтор безопасен; он один.
            connection.execute("BEGIN IMMEDIATE")

    @contextmanager
    def reading(self) -> Iterator[sqlite3.Connection]:
        with self._connection() as connection:
            connection.execute("BEGIN")
            yield connection
