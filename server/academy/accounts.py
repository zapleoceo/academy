"""Учётные записи, сеансы и попытки входа. Все функции работают внутри чужой транзакции."""
from __future__ import annotations

import hashlib
import secrets
import sqlite3
import time
from collections.abc import Mapping
from dataclasses import dataclass

from . import progress, teacher_voice
from .courses import Course
from .oidc import Person, Secrets

SESSION_LIFETIME = 30 * 24 * 3600
ATTEMPT_LIFETIME = 600
MERGE_LIFETIME = 600


def digest(key: str) -> str:
    """В базе лежит только хеш: по украденной копии базы войти нельзя."""
    return hashlib.sha256(key.encode()).hexdigest()


@dataclass(frozen=True)
class Session:
    key_hash: str
    user_id: str


@dataclass(frozen=True)
class Attempt:
    nonce: str
    verifier: str
    return_to: str
    link_user_id: str | None


def start_attempt(
    db: sqlite3.Connection, provider: str, attempt: Secrets, return_to: str, link_user_id: str | None
) -> str:
    """Возвращает ключ браузера: завершить вход сможет только тот, кто его начал."""
    now = int(time.time())
    browser_key = secrets.token_urlsafe(32)
    db.execute("DELETE FROM login_attempts WHERE expires_at <= ?", (now,))
    db.execute(
        "INSERT INTO login_attempts VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (digest(attempt.state), digest(browser_key), provider, attempt.nonce, attempt.verifier, return_to,
         link_user_id, now + ATTEMPT_LIFETIME),
    )
    return browser_key


def take_attempt(db: sqlite3.Connection, provider: str, state: str, browser_key: str) -> Attempt | None:
    """Попытка одноразовая: повтор того же callback её уже не найдёт."""
    row = db.execute(
        """DELETE FROM login_attempts WHERE state_hash = ? AND browser_hash = ? AND provider = ?
           RETURNING nonce, verifier, return_to, link_user_id, expires_at""",
        (digest(state), digest(browser_key), provider),
    ).fetchone()
    if row is None or row["expires_at"] <= time.time():
        return None
    return Attempt(row["nonce"], row["verifier"], row["return_to"], row["link_user_id"])


def use_signature(db: sqlite3.Connection, signature: str, expires_at: int) -> bool:
    """False: по этой подписи Telegram уже входили. Ссылка возврата из истории браузера второй раз не работает."""
    db.execute("DELETE FROM used_signatures WHERE expires_at <= ?", (int(time.time()),))
    added = db.execute("INSERT OR IGNORE INTO used_signatures VALUES (?, ?)", (digest(signature), expires_at))
    return added.rowcount == 1


def owner_of(db: sqlite3.Connection, provider: str, subject: str) -> str | None:
    row = db.execute(
        "SELECT user_id FROM identities WHERE provider = ? AND subject = ?", (provider, subject)
    ).fetchone()
    return row["user_id"] if row else None


def attach(db: sqlite3.Connection, user_id: str, provider: str, person: Person) -> None:
    db.execute(
        """INSERT INTO identities VALUES (?, ?, ?, ?)
           ON CONFLICT (provider, subject) DO UPDATE SET label = excluded.label""",
        (provider, person.subject, user_id, person.label),
    )


def sign_in(db: sqlite3.Connection, provider: str, person: Person) -> str:
    """Первый вход создаёт учётную запись. Почту и имя с другими записями не сравниваем."""
    user_id = owner_of(db, provider, person.subject)
    if user_id is None:
        user_id = secrets.token_hex(16)
        db.execute("INSERT INTO users VALUES (?, ?, ?)", (user_id, person.name, int(time.time())))
    attach(db, user_id, provider, person)
    return user_id


def open_session(db: sqlite3.Connection, user_id: str) -> str:
    now = int(time.time())
    key = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
    db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (digest(key), user_id, now + SESSION_LIFETIME))
    return key


def find_session(db: sqlite3.Connection, key: str, *, now: int | None = None) -> Session | None:
    if now is None:
        now = int(time.time())
    row = db.execute(
        "SELECT key_hash, user_id FROM sessions WHERE key_hash = ? AND expires_at > ?", (digest(key), now)
    ).fetchone()
    return Session(row["key_hash"], row["user_id"]) if row else None


def close_session(db: sqlite3.Connection, key: str) -> None:
    key_hash = digest(key)
    teacher_voice.close_for_login(db, key_hash, int(time.time()))
    db.execute("DELETE FROM sessions WHERE key_hash = ?", (key_hash,))


def close_all_sessions(db: sqlite3.Connection, user_id: str) -> None:
    teacher_voice.close_for_user(db, user_id, int(time.time()))
    db.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))


def delete_user(db: sqlite3.Connection, user_id: str) -> None:
    db.execute("DELETE FROM users WHERE id = ?", (user_id,))


def link(db: sqlite3.Connection, session: Session, provider: str, person: Person) -> bool:
    """False: этот вход уже ведёт в другую учётную запись, и объединение должен подтвердить ученик."""
    owner = owner_of(db, provider, person.subject)
    if owner is None or owner == session.user_id:
        attach(db, session.user_id, provider, person)
        return True
    db.execute(
        "INSERT OR REPLACE INTO merge_offers VALUES (?, ?, ?, ?)",
        (session.key_hash, provider, person.subject, int(time.time()) + MERGE_LIFETIME),
    )
    return False


def _merge_offer(db: sqlite3.Connection, session: Session) -> sqlite3.Row | None:
    row: sqlite3.Row | None = db.execute(
        """SELECT provider, label, user_id FROM merge_offers JOIN identities USING (provider, subject)
           WHERE session_hash = ? AND expires_at > ? AND user_id <> ?""",
        (session.key_hash, int(time.time()), session.user_id),
    ).fetchone()
    return row


def cancel_merge(db: sqlite3.Connection, session: Session) -> None:
    db.execute("DELETE FROM merge_offers WHERE session_hash = ?", (session.key_hash,))


def merge(db: sqlite3.Connection, session: Session, courses: Mapping[str, Course]) -> bool:
    """Переносит всё из второй учётной записи в текущую. Вторая исчезает вместе со своими сеансами."""
    offer = _merge_offer(db, session)
    if offer is None:
        return False
    other = offer["user_id"]
    teacher_voice.merge_usage(db, other, session.user_id, int(time.time()))
    progress.merge(db, courses, source=other, target=session.user_id)
    db.execute("UPDATE identities SET user_id = ? WHERE user_id = ?", (session.user_id, other))
    delete_user(db, other)
    cancel_merge(db, session)
    return True


def describe(db: sqlite3.Connection, session: Session) -> dict[str, object]:
    user = db.execute("SELECT id, name FROM users WHERE id = ?", (session.user_id,)).fetchone()
    identities = db.execute(
        "SELECT provider, label FROM identities WHERE user_id = ? ORDER BY provider, label", (session.user_id,)
    ).fetchall()
    offer = _merge_offer(db, session)
    return {
        "id": user["id"],
        "name": user["name"],
        "identities": [dict(row) for row in identities],
        "mergeOffer": {"provider": offer["provider"], "label": offer["label"]} if offer else None,
    }
