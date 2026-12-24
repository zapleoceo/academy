from __future__ import annotations

import sqlite3
import threading
from concurrent.futures import ThreadPoolExecutor

import pytest

from academy import database
from academy.database import Database


def add(db, name):
    with db.transaction() as connection:
        connection.execute("INSERT INTO users VALUES (?, 'Аня', 1)", (name,))


def names(db):
    with db.reading() as connection:
        return {row["id"] for row in connection.execute("SELECT id FROM users")}


@pytest.fixture
def path(tmp_path):
    return tmp_path / "academy.db"


def test_writers_wait_for_each_other_longer_than_sqlite_would(path, monkeypatch):
    """Очередь держит сервер, поэтому короткое ожидание SQLite никого не выгоняет."""
    monkeypatch.setattr(database, "BUSY_TIMEOUT", 0.0)
    db = Database(path)
    with ThreadPoolExecutor(20) as pool:
        list(pool.map(lambda number: add(db, str(number)), range(200)))
    assert len(names(db)) == 200


def test_write_is_repeated_once_when_another_process_holds_database(path, monkeypatch):
    db = Database(path)
    monkeypatch.setattr(database, "BUSY_TIMEOUT", 0.5)
    other = sqlite3.connect(path, isolation_level=None, check_same_thread=False)
    other.execute("BEGIN IMMEDIATE")
    # Первая попытка сдаётся через 0,5 с, вторая ждёт ещё столько же.
    release = threading.Timer(0.75, other.execute, ["COMMIT"])
    release.start()
    add(db, "после ожидания")
    release.join()
    assert names(db) == {"после ожидания"}

    other.execute("BEGIN IMMEDIATE")
    with pytest.raises(sqlite3.OperationalError, match="locked"):
        add(db, "не дождался")
    other.close()
    add(db, "снова работает")
    assert names(db) == {"после ожидания", "снова работает"}
