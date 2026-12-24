"""Целостная копия работающей базы: python -m academy.backup /data/backup.db"""
from __future__ import annotations

import os
import sqlite3
import sys
from pathlib import Path


def backup(source: Path, target: Path) -> None:
    target.unlink(missing_ok=True)
    origin = sqlite3.connect(f"{source.resolve().as_uri()}?mode=rw", uri=True)
    copy = sqlite3.connect(target)
    try:
        origin.backup(copy)
        # Копия должна быть одним файлом, без соседних -wal и -shm.
        copy.execute("PRAGMA journal_mode = DELETE")
        verdict = copy.execute("PRAGMA integrity_check").fetchone()[0]
    finally:
        copy.close()
        origin.close()
    if verdict != "ok":
        raise SystemExit(f"Копия базы повреждена: {verdict}")


if __name__ == "__main__":
    backup(Path(os.environ["ACADEMY_DATABASE"]), Path(sys.argv[1]))
