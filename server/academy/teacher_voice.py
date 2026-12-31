"""Durable time accounting for the authenticated teacher transport."""
from __future__ import annotations

import secrets
import sqlite3
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import TYPE_CHECKING

from . import progress
from .courses import Course
from .database import Database

if TYPE_CHECKING:
    from .accounts import Session

OUTSIDE_SECONDS = 300
CONNECT_SECONDS = 15


class VoiceUnavailable(Exception):
    """Reason for refusing a reservation or phase change."""


@dataclass(frozen=True)
class VoiceLease:
    call_id: str
    transport_id: str
    course: str | None
    lesson: str | None
    remaining: int
    deadline: int
    started: bool


def _lease(row: sqlite3.Row, now: int) -> VoiceLease:
    started = row["started_at"] is not None
    deadline = min(row["deadline"], row["login_deadline"])
    remaining = deadline - now if started else min(row["limit_seconds"], row["login_deadline"] - now)
    return VoiceLease(row["call_id"], row["transport_id"], row["course"], row["lesson"],
                      max(0, remaining), deadline, bool(row["transport_ready"]))


def _call(db: sqlite3.Connection, user_id: str) -> sqlite3.Row | None:
    row: sqlite3.Row | None = db.execute("SELECT * FROM teacher_calls WHERE user_id = ?", (user_id,)).fetchone()
    return row


def _end(db: sqlite3.Connection, row: sqlite3.Row, now: int) -> None:
    if row["lesson"] is not None and row["started_at"] is not None:
        elapsed = min(now, row["deadline"], row["login_deadline"]) - row["started_at"]
        if elapsed > 0:
            db.execute(
                """INSERT INTO teacher_usage VALUES (?, ?, ?, ?)
                   ON CONFLICT DO UPDATE SET seconds = seconds + excluded.seconds""",
                (row["user_id"], row["course"], row["lesson"], elapsed),
            )
    db.execute("DELETE FROM teacher_calls WHERE user_id = ?", (row["user_id"],))


def close_for_login(db: sqlite3.Connection, session_hash: str, now: int) -> None:
    row = db.execute("SELECT * FROM teacher_calls WHERE session_hash = ?", (session_hash,)).fetchone()
    if row is not None:
        _end(db, row, now)


def close_for_user(db: sqlite3.Connection, user_id: str, now: int) -> None:
    row = _call(db, user_id)
    if row is not None:
        _end(db, row, now)


def merge_usage(db: sqlite3.Connection, source: str, target: str, now: int) -> None:
    close_for_user(db, source, now)
    close_for_user(db, target, now)
    db.execute(
        """INSERT INTO teacher_usage SELECT ?, course, lesson, seconds FROM teacher_usage WHERE user_id = ?
           ON CONFLICT DO UPDATE SET seconds = seconds + excluded.seconds""",
        (target, source),
    )


def _session(db: sqlite3.Connection, cookie: str, now: int) -> Session | None:
    from .accounts import find_session

    return find_session(db, cookie, now=now)


class VoiceTime:
    """Internal Academy boundary; a lease never represents a connected provider on its own.

    Reserve before connecting, activate after provider readiness, and fence media and stop
    callbacks by transport_id. The adapter must stop the old stream on a fence or phase change
    and enforce the deadline even during silence. Database work never spans a provider call.
    """

    def __init__(
        self, database: Database, courses: Mapping[str, Course], *, clock: Callable[[], float] = time.time,
    ) -> None:
        self.database = database
        self.courses = courses
        self.clock = clock

    def _lesson_limit(self, db: sqlite3.Connection, user: str, course_id: str, lesson: str) -> int:
        course = self.courses.get(course_id)
        if course is None or lesson not in course.lessons or lesson not in progress.open_items(db, user, course):
            raise VoiceUnavailable("lesson-unavailable")
        minutes = course.materials[lesson].minutes
        if minutes is None:
            raise VoiceUnavailable("lesson-duration-unavailable")
        return minutes * 60

    def _available(self, db: sqlite3.Connection, user: str, course_id: str, lesson: str) -> int:
        limit = self._lesson_limit(db, user, course_id, lesson)
        used = db.execute(
            "SELECT seconds FROM teacher_usage WHERE user_id = ? AND course = ? AND lesson = ?",
            (user, course_id, lesson),
        ).fetchone()
        remaining = limit - (used["seconds"] if used is not None else 0)
        if remaining <= 0:
            raise VoiceUnavailable("lesson-time-exhausted")
        return remaining

    def _current(self, db: sqlite3.Connection, user: str, now: int) -> sqlite3.Row | None:
        row = _call(db, user)
        if row is None:
            return None
        if now >= min(row["deadline"], row["login_deadline"]):
            _end(db, row, now)
            return None
        if row["lesson"] is not None:
            try:
                self._lesson_limit(db, user, row["course"], row["lesson"])
            except VoiceUnavailable:
                _end(db, row, now)
                return None
        return row

    def _reserve(
        self, db: sqlite3.Connection, session: Session, now: int, call_id: str,
        course: str | None, lesson: str | None,
    ) -> VoiceLease:
        seconds = (self._available(db, session.user_id, course, lesson)
                   if course is not None and lesson is not None else OUTSIDE_SECONDS)
        login_deadline = db.execute(
            "SELECT expires_at FROM sessions WHERE key_hash = ?", (session.key_hash,),
        ).fetchone()["expires_at"]
        transport_id = secrets.token_urlsafe(24)
        deadline = min(now + CONNECT_SECONDS, login_deadline)
        db.execute(
            """INSERT INTO teacher_calls
               (user_id, session_hash, login_deadline, call_id, transport_id, course, lesson, deadline, limit_seconds)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (session.user_id, session.key_hash, login_deadline, call_id, transport_id,
             course, lesson, deadline, seconds),
        )
        return VoiceLease(call_id, transport_id, course, lesson, min(seconds, login_deadline - now), deadline, False)

    def reserve(self, cookie: str, *, lesson: tuple[str, str] | None = None) -> VoiceLease:
        with self.database.transaction() as db:
            now = int(self.clock())
            session = _session(db, cookie, now)
            if session is None:
                raise VoiceUnavailable("sign-in-required")
            if self._current(db, session.user_id, now) is not None:
                raise VoiceUnavailable("already-active")
            course, item = lesson if lesson is not None else (None, None)
            try:
                return self._reserve(db, session, now, secrets.token_urlsafe(24), course, item)
            except VoiceUnavailable as error:
                # Expiry settlement must commit even when the next reservation is denied.
                refusal = error
        raise refusal

    def _owned(
        self, db: sqlite3.Connection, cookie: str, lease: VoiceLease, now: int,
    ) -> tuple[Session, sqlite3.Row] | None:
        session = _session(db, cookie, now)
        if session is None:
            return None
        row = self._current(db, session.user_id, now)
        if (row is None or row["session_hash"] != session.key_hash
                or row["call_id"] != lease.call_id or row["transport_id"] != lease.transport_id):
            return None
        return session, row

    def activate(self, cookie: str, lease: VoiceLease) -> VoiceLease | None:
        with self.database.transaction() as db:
            now = int(self.clock())
            owned = self._owned(db, cookie, lease, now)
            if owned is None:
                return None
            session, row = owned
            if not row["transport_ready"]:
                row = db.execute(
                    """UPDATE teacher_calls SET transport_ready = 1, started_at = coalesce(started_at, ?),
                       deadline = min(coalesce(started_at, ?) + limit_seconds, login_deadline)
                       WHERE user_id = ? RETURNING *""",
                    (now, now, session.user_id),
                ).fetchone()
            return _lease(row, now)

    def check(self, cookie: str, lease: VoiceLease) -> VoiceLease | None:
        with self.database.transaction() as db:
            now = int(self.clock())
            owned = self._owned(db, cookie, lease, now)
            return _lease(owned[1], now) if owned is not None and owned[1]["transport_ready"] else None

    def reconnect(self, cookie: str, lease: VoiceLease) -> VoiceLease | None:
        with self.database.transaction() as db:
            now = int(self.clock())
            owned = self._owned(db, cookie, lease, now)
            if owned is None:
                return None
            session, _ = owned
            row = db.execute(
                "UPDATE teacher_calls SET transport_id = ?, transport_ready = 0 WHERE user_id = ? RETURNING *",
                (secrets.token_urlsafe(24), session.user_id),
            ).fetchone()
            return _lease(row, now)

    def enter_lesson(self, cookie: str, lease: VoiceLease, course: str, lesson: str) -> VoiceLease | None:
        with self.database.transaction() as db:
            now = int(self.clock())
            owned = self._owned(db, cookie, lease, now)
            if owned is None:
                return None
            session, row = owned
            if row["course"] == course and row["lesson"] == lesson:
                return _lease(row, now)
            if row["lesson"] is not None:
                raise VoiceUnavailable("leave-current-lesson-first")
            if not row["transport_ready"]:
                raise VoiceUnavailable("transport-not-ready")
            _end(db, row, now)
            return self._reserve(db, session, now, lease.call_id, course, lesson)

    def finish(self, cookie: str, lease: VoiceLease) -> bool:
        with self.database.transaction() as db:
            now = int(self.clock())
            owned = self._owned(db, cookie, lease, now)
            if owned is None:
                return False
            _end(db, owned[1], now)
            return True
