from __future__ import annotations

import base64
import hashlib
import hmac
import itertools
import json
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, parse_qsl, urlsplit

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

from academy.config import Credentials, Settings
from academy.database import Database
from academy.main import create_app
from academy.oidc import GOOGLE

ORIGIN = "https://academy.test"


def lesson(lesson_id: str) -> dict[str, Any]:
    question = {
        "question": "В?", "options": ["а", "б"], "correct": 1,
        "explainCorrect": "СЕКРЕТ да", "explainWrong": "СЕКРЕТ нет",
    }
    return {"id": lesson_id, "body": f"Текст {lesson_id}", "quiz": [question] * 3, "passScore": 2}


COURSES = {
    "finance": {
        "lessons": [lesson(item) for item in ("0.1", "0.2", "0.3", "1.1", "1.2")],
        "tests": [{**lesson("module-0"), "lastLesson": "0.3"}, {**lesson("module-1"), "lastLesson": "1.2"}],
        "placement": {
            "version": 1, "allKnownOpens": "1.2", "maxControls": 2,
            "topics": [
                {"id": "0.2", "opens": "0.2", "answer": "60\u00a0000 ₸", "control": "24 000 ₸"},
                {"id": "0.3", "opens": "0.3", "answer": "Нет", "control": "Нет: к сроку"},
                {"id": "1.3", "opens": "1.1", "answer": "450 000 ₸", "control": "720 000 ₸"},
            ],
        },
    }
}


class FakeProvider:
    """Отвечает за Google: выдаёт коды, проверяет PKCE и подписывает токены."""

    def __init__(self) -> None:
        self.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        self.signing_key = self.key
        self.codes: dict[str, dict[str, Any]] = {}
        self.overrides: dict[str, Any] = {}
        self.requests: list[httpx.Request] = []

    def approve(self, url: str, person: dict[str, Any]) -> dict[str, str]:
        """Ученик нажал «Разрешить»: возвращает параметры callback."""
        query = dict(parse_qsl(urlsplit(url).query))
        code = f"code-{len(self.codes)}"
        self.codes[code] = {"query": query, "person": person}
        return {"code": code, "state": query["state"]}

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        assert str(request.url) in (GOOGLE.token_url, GOOGLE.keys_url)
        if str(request.url) == GOOGLE.keys_url:
            key = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(self.key.public_key()))
            return httpx.Response(200, json={"keys": [{**key, "kid": "k1", "alg": "RS256"}]})
        form = {name: values[0] for name, values in parse_qs(request.content.decode()).items()}
        grant = self.codes.pop(form["code"], None)
        if grant is None:
            return httpx.Response(400, json={"error": "invalid_grant"})
        query = grant["query"]
        challenge = base64.urlsafe_b64encode(hashlib.sha256(form["code_verifier"].encode()).digest()).rstrip(b"=")
        assert query["code_challenge"] == challenge.decode()
        assert query["redirect_uri"] == form["redirect_uri"]
        now = int(time.time())
        claims = {
            "iss": GOOGLE.issuers[0], "aud": query["client_id"], "iat": now, "exp": now + 3600,
            "nonce": query["nonce"], **grant["person"], **self.overrides,
        }
        claims = {name: value for name, value in claims.items() if value is not None}
        token = jwt.encode(claims, self.signing_key, algorithm="RS256", headers={"kid": "k1"})
        return httpx.Response(200, json={"id_token": token})


BOT_TOKEN = "123456:test-token-of-a-bot-that-does-not-exist"


# Настоящие входы разнесены по времени, а в тесте идут в одну секунду: без этого подписи совпали бы.
# Шаг больше, чем длится тест: иначе сдвиг часов на секунду вернул бы прежний auth_date.
_AGES = itertools.cycle(range(10, 500, 10))


def widget_data(url: str, person: dict[str, Any], token: str = BOT_TOKEN) -> dict[str, str]:
    """Ученик нажал кнопку виджета: что Telegram добавит к data-auth-url страницы."""
    fields = {name: str(value) for name, value in person.items()}
    fields.setdefault("auth_date", str(int(time.time()) - next(_AGES)))
    signed = "\n".join(f"{name}={fields[name]}" for name in sorted(fields))
    secret = hashlib.sha256(token.encode()).digest()
    fields["hash"] = hmac.new(secret, signed.encode(), hashlib.sha256).hexdigest()
    return {"state": dict(parse_qsl(urlsplit(url).query))["state"], **fields}


class Academy:
    def __init__(self, settings: Settings, provider: FakeProvider) -> None:
        self.settings = settings
        self.provider = provider
        self.app = create_app(settings, httpx.Client(transport=httpx.MockTransport(provider)))
        self.database = Database(settings.database)

    def browser(self) -> TestClient:
        return TestClient(self.app, base_url=ORIGIN, headers={"Origin": ORIGIN}, follow_redirects=False)

    def start(self, browser: TestClient, provider: str = "google", **body: Any) -> str:
        response = browser.post(f"/api/auth/{provider}/start", json=body)
        assert response.status_code == 200, response.text
        return response.json()["url"]

    def finish(self, browser: TestClient, params: dict[str, str], provider: str = "google") -> str:
        response = browser.get(f"/api/auth/{provider}/callback", params=params)
        assert response.status_code == 303
        location = response.headers["location"]
        assert location.startswith(f"{ORIGIN}/#/"), location
        return location.removeprefix(f"{ORIGIN}/")

    def login(self, browser: TestClient, subject: str = "1", provider: str = "google", **body: Any) -> str:
        url = self.start(browser, provider, **body)
        if provider == "telegram":
            person = {"id": subject, "first_name": "Аня", "username": f"tg{subject}"}
            return self.finish(browser, widget_data(url, person), provider)
        claims = {"sub": subject, "name": "Аня", "email": f"{subject}@example.org"}
        return self.finish(browser, self.provider.approve(url, claims), provider)

    def member(self, subject: str = "1", provider: str = "google") -> TestClient:
        browser = self.browser()
        self.login(browser, subject, provider)
        assert me(browser)["user"] is not None
        return browser


def me(browser: TestClient) -> dict[str, Any]:
    return browser.get("/api/me").json()


def course(browser: TestClient) -> dict[str, Any]:
    return me(browser)["courses"]["finance"]


@pytest.fixture
def provider() -> FakeProvider:
    return FakeProvider()


@pytest.fixture
def make(tmp_path: Path, provider: FakeProvider) -> Callable[..., Academy]:
    lessons = tmp_path / "lessons.json"
    lessons.write_text(json.dumps(COURSES), "utf-8")

    def build(*providers: str) -> Academy:
        known = {"google": Credentials("google-client", "secret"), "telegram": Credentials("test_login_bot", BOT_TOKEN)}
        credentials = {name: known[name] for name in providers}
        return Academy(Settings(ORIGIN, tmp_path / "academy.db", lessons, credentials), provider)

    return build


@pytest.fixture
def academy(make: Callable[..., Academy]) -> Academy:
    return make("google", "telegram")


@pytest.fixture
def later(monkeypatch: pytest.MonkeyPatch) -> Iterator[Callable[[int], None]]:
    """Переводит часы сервера вперёд."""
    real = time.time

    def shift(seconds: int) -> None:
        monkeypatch.setattr(time, "time", lambda: real() + seconds)

    yield shift
