import json
import time
from uuid import uuid4

import httpx
import pytest

from academy import accounts
from academy.config import Settings
from academy.database import Database
from academy.teacher_passport import PassportBridge

KEY = "x" * 40


def test_default_off_and_no_public_flexible_ingress(tmp_path):
    with httpx.Client(transport=httpx.MockTransport(lambda request: pytest.fail(str(request.url)))) as http:
        for origin in ("", "http://sim.internal", "https://sim.zapleo.com", "https://sim.zapleo.com."):
            assert PassportBridge.from_settings(
                Settings("https://academy.test", tmp_path/"db", tmp_path, {},
                         teacher_passport_key=KEY, teacher_passport_origin=origin), http) is None


def test_verified_telegram_and_narrow_projection(tmp_path):
    db = Database(tmp_path/"academy.db")
    with db.transaction() as conn:
        conn.execute("INSERT INTO users VALUES ('student', 'Student', 1)")
        cookie = accounts.open_session(conn, "student")
    response = {"customer_id": str(uuid4()), "known_to_sim": True, "profile": {"name": "Student", "timezone": "UTC"}}
    requests = []

    def handle(request):
        requests.append(request)
        assert request.url == "https://sim.internal/api/integrations/academy/passport"
        assert request.headers["X-Academy-Passport-Key"] == KEY
        assert json.loads(request.content) == {"provider": "telegram", "subject": "765123"}
        return httpx.Response(200, json=response)

    with httpx.Client(transport=httpx.MockTransport(handle)) as http:
        bridge = PassportBridge.from_settings(Settings(
            "https://academy.test", tmp_path/"db", tmp_path, {},
            teacher_passport_key=KEY, teacher_passport_origin="https://sim.internal"), http)
        assert bridge is not None
        assert bridge.for_session(db, cookie, int(time.time())) == {}
        assert requests == []
        with db.transaction() as conn:
            conn.execute("INSERT INTO identities VALUES ('telegram', '765123', 'student', 'Student')")
        assert bridge.for_session(db, "invalid", int(time.time())) == {}
        assert requests == []
        assert bridge.for_session(db, cookie, int(time.time())) == response["profile"]
        response["profile"]["notes"] = "private"
        assert bridge.for_session(db, cookie, int(time.time())) == {}
