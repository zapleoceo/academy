import asyncio
import json
import secrets
import time
from copy import deepcopy

import httpx
import pytest
from conftest import COURSES, ORIGIN
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from academy import accounts, main, teacher_transport
from academy.config import Settings
from academy.database import Database
from academy.main import SESSION_COOKIE, create_app
from academy.teacher_transport import voice_url_allowed
from academy.teacher_voice import VoiceTime, voice_open

PATH = "/api/teacher/live"


class Broker:
    # The tail of the interrupted answer must not pass for the farewell.
    goodbye = (b"\x07\x00", '{"type":"interrupted"}', '{"type":"turn_complete"}', b"\x01\x00",
               '{"type":"transcript","role":"assistant","text":"Goodbye"}', '{"type":"turn_complete"}')

    def __init__(self, *, ready=True):
        self.ready = ready
        self.frames = asyncio.Queue()
        self.sent = []
        self.closed = False

    async def send(self, frame):
        data = json.loads(frame) if isinstance(frame, str) else frame
        self.sent.append(data)
        if isinstance(data, bytes):
            self.frames.put_nowait(data)
        elif data["type"] == "start":
            self.frames.put_nowait(json.dumps({
                "type": "ready", "max_seconds": data["max_seconds"], "input_rate_hz": 16000, "output_rate_hz": 24000,
            } if self.ready else {"type": "error", "detail": "not for the browser"}))
        elif data["type"] == "text" and "Служебное сообщение Академии" in data["text"]:
            for frame in self.goodbye:
                self.frames.put_nowait(frame)
        elif data["type"] == "text":
            self.frames.put_nowait('{"type":"transcript","role":"user","text":"private fixture"}')
            self.frames.put_nowait('{"type":"transcript","role":"assistant","text":"Answer"}')
            self.frames.put_nowait('{"type":"turn_complete"}')

    async def recv(self):
        return await self.frames.get()

    async def close(self):
        self.closed = True


@pytest.fixture
def teacher(tmp_path, monkeypatch):
    material = tmp_path / "lessons.json"
    courses = deepcopy(COURSES)
    for item in courses["finance"]["lessons"]:
        item.update(
            body="unrelated-fixture@example.test",
            meta={"title": f"Title {item['id']}", "goal": "Learn an educational goal", "minutes": 5},
            mentorSteps=[
                {"title": "First", "say": "First teaching theme"},
                {"title": "Second", "say": "Second teaching theme"},
            ],
        )
    material.write_text(json.dumps(courses), encoding="utf-8")
    settings = Settings(ORIGIN, tmp_path / "academy.db", material, {}, mentor_key="live-fixture",
                        teacher_voice_key="live-fixture",
                        teacher_voice_users=frozenset({"1001"}))
    database = Database(settings.database)
    with database.transaction() as db:
        db.execute("INSERT INTO users VALUES ('student', 'Student', 1)")
        db.execute("INSERT INTO identities VALUES ('telegram', '1001', 'student', 'Student')")
        cookie = accounts.open_session(db, "student")
    dialed = []
    readiness = []
    clock = [time.time()]
    monkeypatch.setattr(main, "VoiceTime", lambda db, courses: VoiceTime(db, courses, clock=lambda: clock[0]))

    async def dial(key):
        assert key == "live-fixture"
        assert all(previous.closed for previous in dialed)
        broker = Broker(ready=readiness.pop(0) if readiness else True)
        dialed.append(broker)
        return broker

    with (
        httpx.Client(transport=httpx.MockTransport(lambda request: pytest.fail(str(request.url)))) as http,
        TestClient(create_app(settings, http, teacher_connect=dial), base_url=ORIGIN) as client,
    ):
        client.cookies.set(SESSION_COOKIE, cookie)
        yield client, database, dialed, readiness, clock


def start(socket, **context):
    socket.send_json({"type": "start", "request_id": secrets.token_urlsafe(24), **context})


@pytest.mark.parametrize("valid_origin", [False, True])
def test_teacher_requires_login_and_exact_origin_before_broker(teacher, valid_origin):
    client, _, dialed, _, _ = teacher
    if valid_origin:
        client.cookies.clear()
        assert "teacherVoice" not in client.get("/api/me").json()
    else:
        assert client.get("/api/me").json()["teacherVoice"] is True
    with pytest.raises(WebSocketDisconnect), client.websocket_connect(
        PATH, headers={"Origin": ORIGIN if valid_origin else "https://other.test"},
    ):
        pytest.fail("The handshake should be refused")
    assert not dialed


def test_plain_socket_is_only_for_the_private_broker():
    assert voice_url_allowed("ws://aibroker-api:8000/v1/live")
    assert voice_url_allowed("wss://broker.test/v1/live")
    for url in ("ws://aib.zapleo.com/v1/live", "ws://aibroker-api@evil.test/", "ws://aibroker-api.evil.test/",
                "http://aibroker-api:8000/v1/live", "wss://", "ws://[", ""):
        assert not voice_url_allowed(url)


def test_voice_is_closed_to_logins_outside_the_list(teacher):
    client, database, dialed, _, _ = teacher
    with database.transaction() as db:
        db.execute("INSERT INTO users VALUES ('other', 'Other', 1)")
        # The same number from another provider must not pass for the listed Telegram login.
        db.execute("INSERT INTO identities VALUES ('google', '1001', 'other', 'Other')")
        cookie = accounts.open_session(db, "other")
        assert not voice_open(db, "student", frozenset())
        assert voice_open(db, "other", frozenset({"all"}))
    client.cookies.set(SESSION_COOKIE, cookie)
    assert "teacherVoice" not in client.get("/api/me").json()
    with pytest.raises(WebSocketDisconnect), client.websocket_connect(PATH, headers={"Origin": ORIGIN}):
        pytest.fail("The handshake should be refused")
    assert not dialed


def test_ready_relays_consent_gated_pcm_and_text_then_closes(teacher):
    client, database, dialed, _, _ = teacher
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket)
        assert socket.receive_json()["type"] == "ready"
        socket.send_json({"type": "text", "text": " Fixture "})
        assert socket.receive_json() == {"type": "transcript", "role": "assistant", "text": "Answer"}
        assert socket.receive_json() == {"type": "turn_complete"}
        socket.send_json({"type": "microphone", "enabled": True})
        socket.send_bytes(b"\x00\x00")
        assert socket.receive_bytes() == b"\x00\x00"
        socket.send_json({"type": "microphone", "enabled": False})
        socket.send_bytes(b"\x01\x00")
        with pytest.raises(WebSocketDisconnect) as end:
            socket.receive_json()
        assert end.value.code == 1003
    broker, = dialed
    assert broker.sent[0]["max_seconds"] == 300
    assert "Учебный контекст" not in broker.sent[0]["system"]
    assert broker.sent[1:] == [{"type": "text", "text": "Fixture"}, b"\x00\x00", {"type": "end"}]
    assert broker.closed
    with database.reading() as db:
        assert db.execute("SELECT count(*) FROM teacher_calls").fetchone()[0] == 0


def test_teacher_sends_only_the_current_authorized_catalog_step(teacher):
    client, _, dialed, _, _ = teacher
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket, course="finance", lesson="0.1", step=1)
        assert socket.receive_json()["type"] == "ready"
        socket.send_json({"type": "end"})
    broker, = dialed
    start_frame = broker.sent[0]
    prompt, context = start_frame["system"].rsplit("\n", 1)
    assert json.loads(context) == {
        "course": "finance", "lesson": "0.1", "title": "Title 0.1",
        "goal": "Learn an educational goal", "step": 2, "step_material": "Second Second teaching theme",
    }
    assert "student" not in prompt and "example.test" not in start_frame["system"]
    assert "СЕКРЕТ" not in start_frame["system"] and "First teaching theme" not in start_frame["system"]
    assert set(start_frame) == {"type", "language", "workflow", "max_seconds", "system"}


@pytest.mark.parametrize(("context", "code"), [
    ({"course": "finance", "lesson": "0.2", "step": 0}, 1008),
    ({"course": "other", "lesson": "0.1", "step": 0}, 1008),
    ({"course": "finance", "lesson": "0.1", "step": True}, 1003),
    ({"course": "finance", "lesson": "0.1", "step": 2}, 1003),
    ({"step": 0}, 1003),
    ({"course": "finance", "lesson": "0.1", "step": 0, "goal": "Client override"}, 1003),
])
def test_teacher_refuses_invalid_catalog_context_before_dial(teacher, context, code):
    client, database, dialed, _, _ = teacher
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket, **context)
        with pytest.raises(WebSocketDisconnect) as end:
            socket.receive_json()
        assert end.value.code == code
    assert not dialed
    with database.reading() as db:
        assert db.execute("SELECT count(*) FROM teacher_calls").fetchone()[0] == 0


def test_broker_refusal_never_activates_the_lease(teacher):
    client, database, dialed, readiness, _ = teacher
    readiness.append(False)
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket)
        with pytest.raises(WebSocketDisconnect) as end:
            socket.receive_json()
        assert end.value.code == 1011
    assert dialed[0].closed
    with database.reading() as db:
        assert db.execute("SELECT count(*) FROM teacher_calls").fetchone()[0] == 0
        assert db.execute("SELECT count(*) FROM teacher_usage").fetchone()[0] == 0


@pytest.mark.parametrize("audio", [b"", b"\x00", b"\x00" * 256_002])
def test_invalid_broker_pcm_closes_and_settles_the_lesson(teacher, monkeypatch, audio):
    client, database, dialed, _, clock = teacher
    original_recv = Broker.recv

    async def recv(broker):
        frame = await original_recv(broker)
        return audio if isinstance(frame, bytes) else frame

    monkeypatch.setattr(Broker, "recv", recv)
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket, course="finance", lesson="0.1")
        assert socket.receive_json()["type"] == "ready"
        clock[0] += 12
        socket.send_json({"type": "microphone", "enabled": True})
        socket.send_bytes(b"\x00\x00")
        with pytest.raises(WebSocketDisconnect) as end:
            socket.receive_bytes()
        assert end.value.code == 1011
    assert dialed[0].closed
    assert dialed[0].sent[-1] == {"type": "end"}
    with database.reading() as db:
        assert db.execute("SELECT count(*) FROM teacher_calls").fetchone()[0] == 0
        assert db.execute("SELECT seconds FROM teacher_usage").fetchone()[0] == 12
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket, course="finance", lesson="0.1")
        assert socket.receive_json()["type"] == "ready"
        socket.send_json({"type": "end"})
    assert dialed[1].sent[0]["max_seconds"] == 288


def test_logout_revokes_a_silent_transport(teacher):
    client, _, dialed, _, _ = teacher
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket)
        assert socket.receive_json()["type"] == "ready"
        assert client.post("/api/logout", headers={"Origin": ORIGIN}).is_success
        with pytest.raises(WebSocketDisconnect) as end:
            socket.receive_json()
        assert end.value.code == 1008
    assert dialed[0].sent[-1] == {"type": "end"}
    assert dialed[0].closed


def test_deadline_stops_a_silent_transport(teacher):
    client, database, dialed, _, clock = teacher
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket)
        clock[0] = socket.receive_json()["deadline"]
        with pytest.raises(WebSocketDisconnect) as end:
            socket.receive_json()
        assert end.value.code == 1000
    assert dialed[0].closed
    with database.reading() as db:
        assert db.execute("SELECT count(*) FROM teacher_calls").fetchone()[0] == 0


def test_enter_lesson_preserves_call_and_replaces_provider_before_dial(teacher):
    client, database, dialed, _, clock = teacher
    with database.transaction() as db:
        db.execute("INSERT INTO teacher_usage VALUES ('student', 'finance', '0.1', 50)")
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket)
        assert socket.receive_json()["remaining_seconds"] == 300
        with database.reading() as db:
            original = db.execute("SELECT call_id, transport_id FROM teacher_calls").fetchone()
        clock[0] += 100
        socket.send_json({"type": "enter_lesson", "course": "finance", "lesson": "0.1", "step": 1})
        assert socket.receive_json()["remaining_seconds"] == 250
        assert len(dialed) == 2 and dialed[0].closed
        assert dialed[0].sent[-1] == {"type": "end"}
        assert dialed[1].sent[0]["max_seconds"] == 250
        assert "Second teaching theme" in dialed[1].sent[0]["system"]
        with database.reading() as db:
            current = db.execute("SELECT call_id, transport_id FROM teacher_calls").fetchone()
        assert current["call_id"] == original["call_id"]
        assert current["transport_id"] != original["transport_id"]
        clock[0] += 12
        # A repeated enter, even to the same lesson, is not a time reset.
        socket.send_json({"type": "enter_lesson", "course": "finance", "lesson": "0.1"})
        with pytest.raises(WebSocketDisconnect) as end:
            socket.receive_json()
        assert end.value.code == 1003
    with database.reading() as db:
        assert db.execute("SELECT seconds FROM teacher_usage").fetchone()[0] == 62
        assert db.execute("SELECT count(*) FROM teacher_calls").fetchone()[0] == 0
    assert len(dialed) == 2
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket, course="finance", lesson="0.1")
        assert socket.receive_json()["remaining_seconds"] == 238
        socket.send_json({"type": "end"})


def test_enter_locked_lesson_refuses_before_second_provider(teacher):
    client, _, dialed, _, _ = teacher
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket)
        assert socket.receive_json()["type"] == "ready"
        socket.send_json({"type": "enter_lesson", "course": "finance", "lesson": "0.2"})
        with pytest.raises(WebSocketDisconnect) as end:
            socket.receive_json()
        assert end.value.code == 1008
    assert len(dialed) == 1 and dialed[0].closed


def test_enter_lesson_requires_new_microphone_consent(teacher):
    client, _, dialed, _, _ = teacher
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket)
        assert socket.receive_json()["type"] == "ready"
        socket.send_json({"type": "microphone", "enabled": True})
        socket.send_json({"type": "enter_lesson", "course": "finance", "lesson": "0.1"})
        assert socket.receive_json()["type"] == "ready"
        socket.send_bytes(b"\x00\x00")
        with pytest.raises(WebSocketDisconnect) as end:
            socket.receive_bytes()
        assert end.value.code == 1003
    assert len(dialed) == 2
    assert dialed[1].sent[1:] == [{"type": "end"}]


def test_enter_lesson_does_not_dial_if_previous_provider_cannot_close(teacher, monkeypatch):
    client, database, dialed, _, _ = teacher
    async def broken_close(_broker):
        raise OSError("fixture")

    monkeypatch.setattr(Broker, "close", broken_close)
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket)
        assert socket.receive_json()["type"] == "ready"
        socket.send_json({"type": "enter_lesson", "course": "finance", "lesson": "0.1"})
        with pytest.raises(WebSocketDisconnect) as end:
            socket.receive_json()
        assert end.value.code == 1011
    assert len(dialed) == 1
    with database.reading() as db:
        assert db.execute("SELECT count(*) FROM teacher_calls").fetchone()[0] == 0
        assert db.execute("SELECT count(*) FROM teacher_usage").fetchone()[0] == 0


def listen(socket):
    heard = []
    with pytest.raises(WebSocketDisconnect) as end:
        while True:
            frame = socket.receive()
            socket._raise_on_close(frame)
            heard.append(json.loads(frame["text"]) if frame.get("text") else frame["bytes"])
    return heard, end.value.code


@pytest.mark.parametrize("leaving", [False, True])
def test_lesson_ends_with_assessment_goodbye_and_hang_up(teacher, leaving):
    client, database, dialed, _, clock = teacher
    with database.transaction() as db:
        db.execute("INSERT INTO results VALUES ('student', 'finance', '0.1', 2, 3, 1)")
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket, course="finance", lesson="0.1")
        assert socket.receive_json()["remaining_seconds"] == 300
        socket.send_json({"type": "microphone", "enabled": True})
        socket.send_bytes(b"\x05\x00")
        assert socket.receive_bytes() == b"\x05\x00"  # The teacher is speaking when the lesson ends.
        if leaving:
            clock[0] += 100
            socket.send_json({"type": "leave_lesson"})
        else:
            clock[0] += 271
        assert socket.receive_json() == {"type": "farewell"}
        socket.send_bytes(b"\x09\x00")
        socket.send_json({"type": "text", "text": "One more question"})
        heard, code = listen(socket)
    assert code == 1000
    assert [frame for frame in heard if isinstance(frame, bytes)] == [b"\x01\x00"]
    assert {"type": "transcript", "role": "assistant", "text": "Goodbye"} in heard
    broker, = dialed
    prompt, last = broker.sent[2:]
    assert last == {"type": "end"} and broker.closed
    assert ("Ученик выходит" in prompt["text"]) is leaving
    assert '"quiz": {"correct": 2, "total": 3, "passed": true}, "lessons_passed": 1' in prompt["text"]
    assert "Student" not in prompt["text"] and "1001" not in prompt["text"]
    with database.reading() as db:
        assert db.execute("SELECT count(*) FROM teacher_calls").fetchone()[0] == 0
        assert db.execute("SELECT seconds FROM teacher_usage").fetchone()[0] == (100 if leaving else 271)


def test_outside_call_says_goodbye_without_an_assessment(teacher):
    client, _, dialed, _, clock = teacher
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket)
        assert socket.receive_json()["type"] == "ready"
        clock[0] += 271
        assert socket.receive_json() == {"type": "farewell"}
        assert listen(socket)[1] == 1000
    assert "Оцени" not in dialed[0].sent[1]["text"] and "Попрощайся" in dialed[0].sent[1]["text"]


def test_silent_provider_cannot_hold_the_call_after_the_farewell_window(teacher, monkeypatch):
    client, _, dialed, _, _ = teacher
    monkeypatch.setattr(Broker, "goodbye", ())
    monkeypatch.setattr(teacher_transport, "FAREWELL_SECONDS", 0.2)
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket, course="finance", lesson="0.1")
        assert socket.receive_json()["type"] == "ready"
        socket.send_json({"type": "leave_lesson"})
        assert listen(socket) == ([{"type": "farewell"}], 1000)
    assert dialed[0].closed


def test_leaving_a_lesson_outside_a_lesson_is_refused(teacher):
    client, _, _, _, _ = teacher
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket)
        assert socket.receive_json()["type"] == "ready"
        socket.send_json({"type": "leave_lesson"})
        assert listen(socket) == ([], 1003)


def test_a_reading_student_keeps_the_provider_with_short_silence(teacher, monkeypatch):
    client, _, dialed, _, _ = teacher
    monkeypatch.setattr(teacher_transport, "KEEP_ALIVE_SECONDS", 0.05)
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket)
        assert socket.receive_json()["type"] == "ready"
        # The microphone is off: the silence comes from the server. The fixture echoes it back.
        assert socket.receive_bytes() == socket.receive_bytes() == bytes(3200)
        socket.send_json({"type": "end"})
        assert listen(socket)[1] == 1000
    assert dialed[0].sent[1:3] == [bytes(3200)] * 2


def test_the_reason_of_a_provider_hang_up_reaches_the_journal(teacher, monkeypatch, caplog):
    client, _, _, _, _ = teacher
    monkeypatch.setattr(Broker, "goodbye", ('{"type":"done","end_reason":"upstream_closed"}',))
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket, course="finance", lesson="0.1")
        assert socket.receive_json()["type"] == "ready"
        socket.send_json({"type": "leave_lesson"})
        assert listen(socket)[1] == 1000
    # Uvicorn leaves other loggers at the default level: only warnings are printed.
    assert ("WARNING", "Broker ended the call: upstream_closed") in [(r.levelname, r.message) for r in caplog.records]


def test_interrupted_farewell_waits_for_a_completed_replacement(teacher, monkeypatch):
    client, _, dialed, _, _ = teacher
    monkeypatch.setattr(Broker, "goodbye", (b"\x01\x00", '{"type":"interrupted"}'))
    monkeypatch.setattr(teacher_transport.Talk, "still_sounds", lambda _self: 0)
    with client.websocket_connect(PATH, headers={"Origin": ORIGIN}) as socket:
        start(socket, course="finance", lesson="0.1")
        assert socket.receive_json()["type"] == "ready"
        socket.send_json({"type": "leave_lesson"})
        assert socket.receive_json() == {"type": "farewell"}
        assert socket.receive_bytes() == b"\x01\x00"
        assert socket.receive_json() == {"type": "interrupted"}
        # A boundary after an interrupted fragment is not a completed goodbye.
        async def replacement():
            await asyncio.sleep(0.05)
            assert not dialed[0].closed
            for frame in ('{"type":"turn_complete"}', b"\x02\x00", '{"type":"turn_complete"}'):
                dialed[0].frames.put_nowait(frame)

        client.portal.call(replacement)
        heard, code = listen(socket)
    assert code == 1000 and b"\x02\x00" in heard
    assert dialed[0].closed
