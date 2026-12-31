import json
import secrets
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

import pytest
from conftest import COURSES, lesson

from academy import accounts
from academy.courses import load_courses
from academy.database import Database
from academy.teacher_voice import BROKER_READY_SECONDS, VoiceTime, VoiceUnavailable


class Clock:
    now = 10_000

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


@pytest.fixture
def voice(tmp_path, monkeypatch):
    clock = Clock()
    monkeypatch.setattr(accounts, "time", SimpleNamespace(time=clock))
    source = dict(COURSES["finance"], lessons=[
        {**lesson(item), "meta": {"minutes": minutes}}
        for item, minutes in (("0.1", 6), ("0.2", 7), ("0.3", 10), ("1.1", True), ("1.2", None))
    ])
    course_path = tmp_path / "course.json"
    course_path.write_text(json.dumps({"finance": source}))
    database = Database(tmp_path / "teacher.sqlite3")
    with database.transaction() as db:
        db.executemany("INSERT INTO users VALUES (?, ?, ?)", [(user, user, clock()) for user in ("a", "b")])
        cookie = accounts.open_session(db, "a")
    return clock, VoiceTime(database, load_courses(course_path), clock=clock), cookie


def start(service, cookie, lesson_id=None):
    target = ("finance", lesson_id) if lesson_id is not None else None
    reservation = service.reserve(cookie, secrets.token_urlsafe(24), lesson=target)
    assert reservation.created
    pending = reservation.lease
    assert not pending.started
    active = service.activate(cookie, pending)
    assert active is not None and active.started
    return active


def pass_lesson(service, item):
    with service.database.transaction() as db:
        db.execute("INSERT INTO results VALUES ('a', 'finance', ?, 3, 3, 1)", (item,))


def test_outside_starts_on_transport_readiness_and_reconnect_keeps_deadline(voice):
    clock, service, cookie = voice
    pending = service.reserve(cookie, secrets.token_urlsafe(24)).lease
    clock.advance(44)
    active = service.activate(cookie, pending)
    assert active is not None and active.remaining == 300
    clock.advance(299)
    reconnected = service.reconnect(cookie, active)
    assert reconnected is not None and reconnected.call_id == active.call_id
    assert reconnected.transport_id != active.transport_id
    assert reconnected.deadline == active.deadline and reconnected.remaining == 1
    assert not reconnected.started and service.check(cookie, reconnected) is None
    assert service.check(cookie, active) is None
    assert not service.finish(cookie, active)
    assert service.activate(cookie, reconnected).deadline == active.deadline
    clock.advance(1)
    assert service.check(cookie, reconnected) is None
    assert start(service, cookie).remaining == 300


@pytest.mark.parametrize(("lesson_id", "seconds"), [("0.1", 360), ("0.2", 420), ("0.3", 600)])
def test_server_lesson_duration_and_durable_spending(voice, tmp_path, lesson_id, seconds):
    clock, service, cookie = voice
    pass_lesson(service, "0.1")
    pass_lesson(service, "0.2")
    outer = start(service, cookie)
    clock.advance(101)
    pending = service.enter_lesson(cookie, outer, "finance", lesson_id)
    assert pending is not None and pending.call_id == outer.call_id and pending.remaining == seconds
    assert service.check(cookie, outer) is None
    clock.advance(6)
    inner = service.activate(cookie, pending)
    assert inner is not None and inner.remaining == seconds
    clock.advance(15)
    again = service.enter_lesson(cookie, inner, "finance", lesson_id)
    assert again is not None and again.remaining == seconds - 15 and again.deadline == inner.deadline
    assert service.finish(cookie, inner)

    restarted = VoiceTime(Database(tmp_path / "teacher.sqlite3"), service.courses, clock=clock)
    inner = start(restarted, cookie, lesson_id)
    assert inner.remaining == seconds - 15
    clock.advance(seconds - 15)
    with pytest.raises(VoiceUnavailable, match="lesson-time-exhausted"):
        restarted.reserve(cookie, secrets.token_urlsafe(24), lesson=("finance", lesson_id))
    assert restarted.check(cookie, inner) is None


def test_uses_current_account_access_each_time(voice):
    clock, service, cookie = voice
    with pytest.raises(VoiceUnavailable, match="sign-in-required"):
        service.reserve("", secrets.token_urlsafe(24), lesson=("finance", "0.1"))
    with pytest.raises(VoiceUnavailable, match="lesson-unavailable"):
        service.reserve(cookie, secrets.token_urlsafe(24), lesson=("finance", "0.2"))
    for item in ("0.1", "0.2", "0.3", "1.1"):
        pass_lesson(service, item)
    for item in ("1.1", "1.2"):
        with pytest.raises(VoiceUnavailable, match="lesson-duration-unavailable"):
            service.reserve(cookie, secrets.token_urlsafe(24), lesson=("finance", item))
    with pytest.raises(VoiceUnavailable, match="lesson-unavailable"):
        service.reserve(cookie, secrets.token_urlsafe(24), lesson=("finance", "module-0"))
    active = start(service, cookie, "0.2")
    clock.advance(12)
    with service.database.transaction() as db:
        db.execute("DELETE FROM results WHERE user_id = 'a' AND item IN ('0.1', '0.2')")
    assert service.check(cookie, active) is None
    pass_lesson(service, "0.1")
    assert start(service, cookie, "0.2").remaining == 408


def test_two_tabs_and_two_logins_never_get_two_leases(voice):
    clock, service, cookie = voice
    with service.database.transaction() as db:
        second_cookie = accounts.open_session(db, "a")
        other_user = accounts.open_session(db, "b")

    def compete(key):
        try:
            return service.reserve(key, secrets.token_urlsafe(24)).lease
        except VoiceUnavailable as error:
            assert str(error) == "already-active"
            return None

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(compete, [cookie, second_cookie]))
    assert sum(result is not None for result in results) == 1
    owned_key, other_key = (cookie, second_cookie) if results[0] is not None else (second_cookie, cookie)
    lease = next(result for result in results if result is not None)
    assert service.reconnect(other_key, lease) is None
    assert service.activate(owned_key, lease) is not None
    assert start(service, other_user).remaining == 300
    clock.advance(1)
    assert compete(owned_key) is None


@pytest.mark.parametrize("everywhere", [False, True])
def test_logout_revokes_transport_and_signing_in_keeps_lesson_usage(voice, everywhere):
    clock, service, cookie = voice
    active = start(service, cookie, "0.1")
    clock.advance(31)
    with service.database.transaction() as db:
        if everywhere:
            accounts.close_all_sessions(db, "a")
        else:
            accounts.close_session(db, cookie)
        logged_in_again = accounts.open_session(db, "a")
    assert service.check(cookie, active) is None
    assert service.reconnect(logged_in_again, active) is None
    assert start(service, logged_in_again, "0.1").remaining == 329


def test_failed_connection_releases_reservation_without_spending(voice):
    clock, service, cookie = voice
    service = VoiceTime(service.database, service.courses, clock=clock, ready_timeout_seconds=30)
    pending = service.reserve(cookie, secrets.token_urlsafe(24), lesson=("finance", "0.1")).lease
    assert pending.deadline == clock() + 30
    clock.advance(30)
    assert service.activate(cookie, pending) is None
    assert start(service, cookie, "0.1").remaining == 360
    with pytest.raises(ValueError, match="Broker READY timeout"):
        VoiceTime(service.database, service.courses, clock=clock, ready_timeout_seconds=BROKER_READY_SECONDS + 1)


def test_account_session_expiry_caps_lesson_time_and_new_login_preserves_it(voice):
    clock, service, cookie = voice
    with service.database.transaction() as db:
        db.execute("UPDATE sessions SET expires_at = ? WHERE key_hash = ?", (clock() + 45, accounts.digest(cookie)))
    active = start(service, cookie, "0.1")
    assert active.remaining == 45
    clock.advance(78)
    assert service.check(cookie, active) is None
    with service.database.transaction() as db:
        new_cookie = accounts.open_session(db, "a")
    assert start(service, new_cookie, "0.1").remaining == 315


def test_lost_start_response_reuses_durable_reservation_and_dials_once(voice, tmp_path):
    clock, service, cookie = voice
    request_id = secrets.token_urlsafe(24)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: service.reserve(cookie, request_id), range(2)))
    assert sum(reservation.created for reservation in results) == 1
    assert results[0].lease == results[1].lease
    original = results[0].lease

    with service.database.transaction() as db:
        different_login = accounts.open_session(db, "a")
    with pytest.raises(VoiceUnavailable, match="already-active"):
        service.reserve(different_login, request_id)
    with pytest.raises(VoiceUnavailable, match="start-request-scope-changed"):
        service.reserve(cookie, request_id, lesson=("finance", "0.1"))

    restarted = VoiceTime(Database(tmp_path / "teacher.sqlite3"), service.courses, clock=clock)
    clock.advance(42)
    replay = restarted.reserve(cookie, request_id)
    assert not replay.created and replay.lease == original
    ready = restarted.activate(cookie, replay.lease)
    assert ready is not None
    clock.advance(20)
    replay = restarted.reserve(cookie, request_id)
    assert not replay.created and replay.lease.deadline == ready.deadline
    assert replay.lease.started and replay.lease.remaining == 280
    replacement = restarted.reconnect(cookie, ready)
    assert replacement is not None and replacement.transport_id != ready.transport_id
    with pytest.raises(VoiceUnavailable, match="start-transport-replaced"):
        restarted.reserve(cookie, request_id)
    assert restarted.finish(cookie, replacement)
    with pytest.raises(VoiceUnavailable, match="call-ended"):
        restarted.reserve(cookie, request_id)
    assert start(restarted, cookie).remaining == 300
