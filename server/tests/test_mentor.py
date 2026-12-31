import json
from dataclasses import replace

import httpx
import pytest
from conftest import Academy, me

from academy.courses import load_courses
from academy.mentor import Mentor, passages

TEXT = "Если платёж повторяется каждый месяц, сложи все платежи за выбранный период."
PATH = "/api/courses/finance/materials/0.1"
BODY = {"step": 0, "intent": "idea"}


def configured(academy, with_key=True):
    path = academy.settings.lessons
    courses = json.loads(path.read_text("utf-8"))
    lesson = courses["finance"]["lessons"][0]
    lesson["body"] = f"# Заголовок\n{TEXT}\n[Ссылка](https://example.org/)"
    lesson["mentorSteps"] = [{"title": "Оплата", "say": "Проверь срок действия подписки."}]
    path.write_text(json.dumps(courses), "utf-8")
    return Academy(replace(academy.settings, mentor_key="test-only" if with_key else ""), academy.provider)


def test_without_configuration_there_are_no_calls(academy):
    app = configured(academy, False)
    browser = app.member()
    assert "mentor" not in me(browser)
    assert browser.post(f"{PATH}/mentor", json=BODY).json() == {"passage": None}


def test_only_member_with_access_can_ask(academy):
    app = configured(academy)
    url = f"{PATH}/mentor"
    assert app.browser().post(url, json=BODY).status_code == 401
    browser = app.member()
    assert me(browser)["mentor"] is True
    assert browser.post(url.replace("0.1", "0.2"), json=BODY).status_code == 403
    assert browser.post(url, json=BODY, headers={"origin": "https://other.test"}).status_code == 403
    assert browser.post(url, json={**BODY, "step": 9}).status_code == 404
    for invalid in ({"step": -1}, {"step": True}, {"intent": "другое"}, {"notes": "личная запись"}):
        assert browser.post(url, json={**BODY, **invalid}).status_code == 422
    assert "mentorSteps" not in browser.get(PATH).json()


@pytest.mark.parametrize("intent", ["idea", "example"])
def test_model_can_only_select_a_passage(academy, intent):
    app = configured(academy)
    material = load_courses(app.settings.lessons)["finance"].materials["0.1"]
    assert passages(material) == [TEXT]
    calls = []

    def fake(request):
        calls.append(request.method)
        assert request.url.host == "aib.zapleo.com"
        assert request.headers["X-Project-Key"] == "test-only"
        if request.method == "POST":
            assert request.url.params["capability"] == "chat:fast"
            body = json.loads(request.content)
            assert body["no_paid"] is True
            assert body["max_tokens"] == 512
            context = json.loads(body["messages"][1]["content"])
            assert context == {"step": "Оплата Проверь срок действия подписки.", "paragraphs": {"1": TEXT}}
            return httpx.Response(202, json={"job_id": 42})
        assert request.url.path == "/v1/jobs/42"
        return httpx.Response(200, json={"job_id": 42, "status": "done", "text": "1"})

    mentor = Mentor(httpx.Client(transport=httpx.MockTransport(fake)), app.settings.mentor_key)
    for _ in range(2):
        assert mentor.suggest("finance", material, 0, intent) == TEXT
    assert calls == ["POST", "GET"]


@pytest.mark.parametrize("answer", [
    {"status": "pending"}, {"status": "error"}, {"status": "done", "text": "0"},
    {"status": "done", "text": "9"}, {"status": "done", "text": "Сторонний совет"},
    {"status": "done", "text": "1", "job_id": 43}, {"status": "done", "text": None},
    {"status": "done", "text": "1\nhttps://example.org/"}, None,
    {"status": "done", "text": "1", "finish_reason": "length"},
])
def test_untrusted_or_unavailable_response_is_not_shown(academy, answer):
    app = configured(academy)
    material = load_courses(app.settings.lessons)["finance"].materials["0.1"]

    def fake(request):
        if answer is None:
            raise httpx.ReadTimeout("offline")
        if request.method == "POST":
            return httpx.Response(202, json={"job_id": 42})
        return httpx.Response(200, json={"job_id": 42, **answer})

    mentor = Mentor(httpx.Client(transport=httpx.MockTransport(fake)), app.settings.mentor_key)
    assert mentor.suggest("finance", material, 0, "idea") is None
    assert mentor.suggest("finance", material, 0, "idea") is None
