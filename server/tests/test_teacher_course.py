"""The voice teacher on every real lesson. CI exports the course the same way the image does."""
import json
import os
import time
from pathlib import Path

import httpx
import pytest
from conftest import ORIGIN
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect
from test_teacher_transport import PATH, Broker, listen, start

from academy import accounts, main
from academy.config import Settings
from academy.courses import load_courses
from academy.database import Database
from academy.main import SESSION_COOKIE, create_app
from academy.teacher_transport import BROKER_MAX_SECONDS
from academy.teacher_voice import VoiceTime

EXPORT = os.environ.get("ACADEMY_COURSE_EXPORT", "")
pytestmark = pytest.mark.skipif(not EXPORT, reason="ACADEMY_COURSE_EXPORT is not set")


@pytest.mark.parametrize("leaving", [False, True], ids=["deadline", "leave"])
def test_every_lesson_has_its_own_context_limit_and_goodbye(tmp_path, monkeypatch, leaving):
    course = load_courses(Path(EXPORT))["finance"]
    assert len(course.lessons) == 26
    settings = Settings(ORIGIN, tmp_path / "academy.db", Path(EXPORT), {}, teacher_voice_key="live-fixture",
                        teacher_voice_users=frozenset({"1001"}))
    database = Database(settings.database)
    with database.transaction() as db:
        db.execute("INSERT INTO users VALUES ('student', 'Student', 1)")
        db.execute("INSERT INTO identities VALUES ('telegram', '1001', 'student', 'Student')")
        db.execute("INSERT INTO qualifications VALUES ('student', 'finance', 'test', ?, '{}', 1)",
                   (course.lessons[-1],))
        cookie = accounts.open_session(db, "student")
    clock = [int(time.time())]
    monkeypatch.setattr(main, "VoiceTime", lambda db, courses: VoiceTime(db, courses, clock=lambda: clock[0]))
    # One sample of sound: twenty-six goodbyes should not take half a minute of real time.
    monkeypatch.setattr("academy.teacher_transport.Talk.still_sounds", lambda _self: 0)
    dialed = []

    async def dial(_key):
        dialed.append(Broker())
        return dialed[-1]

    with (
        httpx.Client(transport=httpx.MockTransport(lambda request: pytest.fail(str(request.url)))) as http,
        TestClient(create_app(settings, http, teacher_connect=dial), base_url=ORIGIN) as client,
    ):
        client.cookies.set(SESSION_COOKIE, cookie)
        for lesson in course.lessons:
            material = course.materials[lesson]
            assert material.minutes and material.title and material.goal and material.mentor_steps, lesson
            limit = material.minutes * 60
            for step in sorted({0, len(material.mentor_steps) - 1}):
                with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
                    start(socket, course="finance", lesson=lesson, step=step)
                    assert socket.receive_json()["remaining_seconds"] == min(limit, BROKER_MAX_SECONDS), lesson
                    socket.send_json({"type": "end"})
                    assert listen(socket)[1] == 1000  # The lease is released before the next call.
                context = json.loads(dialed[-1].sent[0]["system"].rsplit("\n", 1)[1])
                assert context["title"] == material.title and context["goal"] == material.goal, lesson
                assert context["step_material"] == material.mentor_steps[step], lesson
            with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
                start(socket, course="finance", lesson=lesson)
                remaining = socket.receive_json()["remaining_seconds"]
                assert remaining == min(limit, BROKER_MAX_SECONDS), lesson
                spent = 12 if leaving else remaining - 29
                clock[0] += spent
                if leaving:
                    socket.send_json({"type": "leave_lesson"})
                heard, code = listen(socket)
            assert code == 1000 and heard[0] == {"type": "farewell"}, lesson
            assert b"\x01\x00" in heard and dialed[-1].closed, lesson
            assert dialed[-1].sent[-1] == {"type": "end"}, lesson
            assert material.title in dialed[-1].sent[1]["text"], lesson
            assert "Оцени" in dialed[-1].sent[1]["text"] and "Попрощайся" in dialed[-1].sent[1]["text"], lesson
            assert ("Ученик выходит" in dialed[-1].sent[1]["text"]) is leaving, lesson
            with database.transaction() as db:
                used = db.execute("SELECT seconds FROM teacher_usage WHERE lesson = ?", (lesson,)).fetchone()[0]
                assert used == spent, lesson
                db.execute("UPDATE teacher_usage SET seconds = ? WHERE lesson = ?", (limit, lesson))
            calls = len(dialed)
            with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
                start(socket, course="finance", lesson=lesson)
                with pytest.raises(WebSocketDisconnect) as end:
                    socket.receive_json()
            assert end.value.code == 1008 and len(dialed) == calls, lesson
