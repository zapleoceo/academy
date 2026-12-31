from __future__ import annotations

import json

import httpx
import pytest
from conftest import course, me

from academy import progress
from academy.courses import load_courses
from academy.main import create_app

MATERIALS = "/api/courses/finance/materials"
RIGHT, WRONG = [1, 1, 1], [0, 0, 1]


def answer(browser, item, answers=RIGHT):
    return browser.post(f"{MATERIALS}/{item}/answers", json={"answers": answers})


def bring(browser, results, demo=None, **extra):
    response = browser.post("/api/courses/finance/import", json={"results": results, "demo": demo, **extra})
    assert response.status_code == 200, response.text
    return response.json()


def qualify(academy, browser, start_lesson, version="v1"):
    with academy.database.transaction() as db:
        progress.record_qualification(
            db, me(browser)["user"]["id"], load_courses(academy.settings.lessons)["finance"],
            version=version, start_lesson=start_lesson, levels={"бюджет": "уверенно"},
        )


@pytest.mark.parametrize("item", ["0.2", "module-0"])
def test_guest_gets_nothing(academy, item):
    guest = academy.browser()
    assert guest.get(f"{MATERIALS}/{item}").status_code == 401
    assert guest.post(f"{MATERIALS}/{item}/check", json={"question": 0, "option": 1}).status_code == 401
    assert answer(guest, item).status_code == 401


def test_closed_lesson_by_direct_request(academy):
    browser = academy.member()
    for item in ("0.2", "0.3", "module-0"):
        for response in (
            browser.get(f"{MATERIALS}/{item}"),
            browser.post(f"{MATERIALS}/{item}/check", json={"question": 0, "option": 1}),
            answer(browser, item),
        ):
            assert response.status_code == 403
            assert "Текст" not in response.text and "СЕКРЕТ" not in response.text
    assert course(browser)["open"] == ["0.1"]
    assert course(browser)["results"] == {}


def test_lessons_open_one_by_one(academy):
    browser = academy.member()
    assert answer(browser, "0.1").json()["course"]["open"] == ["0.1", "0.2"]
    assert browser.get(f"{MATERIALS}/0.2").json()["body"] == "Текст 0.2"
    # Прыжок через урок.
    assert browser.get(f"{MATERIALS}/0.3").status_code == 403
    answer(browser, "0.2")
    assert answer(browser, "0.3").json()["course"]["open"] == ["0.1", "0.2", "0.3", "1.1", "module-0"]


def test_failed_quiz_does_not_open_next_and_passed_stays_passed(academy):
    browser = academy.member()
    failed = answer(browser, "0.1", WRONG).json()
    assert (failed["correct"], failed["total"], failed["passScore"]) == (1, 3, 2)
    assert failed["course"]["open"] == ["0.1"]
    answer(browser, "0.1")
    again = answer(browser, "0.1", WRONG).json()["course"]
    assert again["results"]["0.1"] == {"correct": 3, "total": 3, "passed": True}
    assert "0.2" in again["open"]


def test_two_of_three_is_enough(academy):
    browser = academy.member()
    state = answer(browser, "0.1", [1, 1, 0]).json()["course"]
    assert state["results"]["0.1"] == {"correct": 2, "total": 3, "passed": True}
    assert state["open"] == ["0.1", "0.2"]


def test_answers_are_not_sent_with_lesson(academy):
    browser = academy.member()
    response = browser.get(f"{MATERIALS}/0.1")
    assert response.json()["quiz"][0] == {"question": "В?", "options": ["а", "б"]}
    assert "СЕКРЕТ" not in response.text
    check = browser.post(f"{MATERIALS}/0.1/check", json={"question": 0, "option": 0})
    assert check.json() == {"correct": 1, "explanation": "СЕКРЕТ нет"}
    # Проверка отдельного ответа ничего не засчитывает.
    assert course(browser)["results"] == {}


def test_strange_answers(academy):
    browser = academy.member()
    assert answer(browser, "0.1", [1]).status_code == 409
    assert answer(browser, "0.1", [-1, 1, 1]).status_code == 422
    assert answer(browser, "0.1", ["1", 1, 1]).status_code == 422
    assert browser.post(f"{MATERIALS}/0.1/check", json={"question": 9, "option": 0}).status_code == 404
    assert browser.get(f"{MATERIALS}/9.9").status_code == 404
    assert browser.get("/api/courses/other/materials/0.1").status_code == 404


def test_qualification_opens_everything_up_to_its_lesson(academy):
    browser = academy.member()
    qualify(academy, browser, "1.1")
    state = course(browser)
    assert state["open"] == ["0.1", "0.2", "0.3", "1.1", "module-0"]
    assert state["qualification"]["startLesson"] == "1.1"
    assert state["qualification"]["version"] == "v1"
    assert state["qualification"]["levels"] == {"бюджет": "уверенно"}
    assert state["qualification"]["takenAt"] > 0
    assert browser.get(f"{MATERIALS}/1.2").status_code == 403
    assert "1.2" in answer(browser, "1.1").json()["course"]["open"]


def test_lower_qualification_keeps_passed_lessons(academy):
    browser = academy.member()
    qualify(academy, browser, "1.1")
    answer(browser, "1.1")
    qualify(academy, browser, "0.1", "v2")
    assert course(browser)["open"] == ["0.1", "1.1", "1.2"]


def test_qualification_must_name_existing_lesson(academy):
    with pytest.raises(ValueError, match="9.9"):
        qualify(academy, academy.member(), "9.9")


def test_student_cannot_set_own_level(academy):
    """Ни один адрес, меняющий данные, не принимает уровень или зачёт."""
    browser = academy.member()
    for path in ("qualification", "placement", "results/0.1"):
        for method in ("POST", "PUT", "PATCH"):
            response = browser.request(method, f"/api/courses/finance/{path}", json={"startLesson": "1.2"})
            assert response.status_code == 404
    forged = {"results": {"0.1": {"correct": 3, "total": 3, "passed": True}}, "demo": None}
    assert browser.post("/api/courses/finance/import", json=forged).status_code == 422
    assert course(browser)["open"] == ["0.1"]


def test_browser_score_is_kept_but_opens_nothing(academy):
    browser = academy.member()
    score = {"correct": 3, "total": 3}
    bring(browser, {"0.1": score, "0.2": score, "1.1": score, "module-0": {"correct": 5, "total": 5}})
    state = course(browser)
    assert state["open"] == ["0.1"]
    assert state["results"]["1.1"] == {**score, "passed": False}
    assert len(state["results"]) == 4


def test_browser_answers_are_checked_by_server(academy):
    honest, forger, jumper = academy.member("1"), academy.member("2"), academy.member("3")
    bring(honest, {"0.1": {"correct": 3, "total": 3, "answers": RIGHT}})
    assert course(honest)["open"] == ["0.1", "0.2"]
    bring(forger, {"0.1": {"correct": 3, "total": 3, "answers": WRONG}})
    assert course(forger)["open"] == ["0.1"]
    bring(jumper, {"0.3": {"correct": 3, "total": 3, "answers": RIGHT}})
    assert course(jumper)["open"] == ["0.1"]


KNOWS_TWO = {"0.2": {"text": "60 000 ₸"}, "0.3": {"text": "Нет"}, "1.3": {"text": "Не знаю"}}
PASSED = {"correct": 3, "total": 3, "answers": RIGHT}


def test_guest_keeps_level_and_lessons_after_login(academy):
    """Гость подобрал уровень, прошёл 1.1, вошёл: открыто то же, что было без входа."""
    browser = academy.member()
    bring(browser, {"1.1": PASSED}, placement=KNOWS_TWO)
    state = course(browser)
    assert state["open"] == ["0.1", "0.2", "0.3", "1.1", "1.2", "module-0"]
    assert state["results"]["1.1"]["passed"] is True
    assert state["qualification"]["startLesson"] == "1.1"
    assert state["qualification"]["levels"] == {"0.2": "yes", "0.3": "yes", "1.3": "no"}


@pytest.mark.parametrize(
    ("placement", "start"),
    [
        ({}, "0.2"),
        ({"0.2": {"text": "6 000 ₸"}, "0.3": {"text": "Нет"}, "1.3": {"text": "450 000 ₸"}}, "0.2"),
        # Тема пропущена: незнакома, даже если дальше всё верно.
        ({"0.2": {"text": "60 000 ₸"}, "1.3": {"text": "450 000 ₸"}}, "0.3"),
        # Верный ответ не на тот вопрос.
        ({"0.2": {"text": "24 000 ₸"}}, "0.2"),
        ({"0.2": {"text": "60 000 ₸", "isControl": True}}, "0.2"),
        ({"0.2": {"text": "24 000 ₸", "isControl": True}, "0.3": {"text": "Нет"}}, "1.1"),
        # Контрольных вопросов бывает только два.
        ({"0.2": {"text": "24 000 ₸", "isControl": True}, "0.3": {"text": "Нет: к сроку", "isControl": True},
          "1.3": {"text": "720 000 ₸", "isControl": True}}, "1.1"),
        ({"0.2": {"text": "60\u00a0000 ₸"}, "0.3": {"text": "Нет"}, "1.3": {"text": "450 000 ₸"}}, "1.2"),
    ],
)
def test_server_checks_placement_itself(academy, placement, start):
    browser = academy.member()
    bring(browser, {}, placement=placement)
    assert course(browser)["qualification"]["startLesson"] == start


@pytest.mark.parametrize(
    "forged",
    [
        {"placement": {"0.2": {"text": "Не знаю", "verdict": "yes"}}},
        {"placement": {"0.2": "yes"}},
        {"placement": {"startLesson": {"text": "1.2"}}},
        {"start": "1.2"},
        {"placement": {"0.2": {"text": "я" * 201}}},
    ],
)
def test_forged_placement_is_rejected_whole(academy, forged):
    browser = academy.member()
    body = {"results": {"0.1": PASSED}, "demo": None, **forged}
    assert browser.post("/api/courses/finance/import", json=body).status_code == 422
    assert course(browser)["open"] == ["0.1"]
    assert course(browser)["results"] == {}


def test_placement_does_not_open_lessons_by_wrong_answers(academy):
    browser = academy.member()
    bring(browser, {"1.1": {"correct": 3, "total": 3, "answers": WRONG}}, placement=KNOWS_TWO)
    assert "1.2" not in course(browser)["open"]


def test_import_never_lowers_level(academy):
    browser = academy.member()
    qualify(academy, browser, "1.1")
    bring(browser, {}, placement={})
    assert course(browser)["qualification"]["startLesson"] == "1.1"
    assert course(browser)["qualification"]["version"] == "v1"


def test_import_is_safe_to_repeat_and_never_worsens(academy):
    browser = academy.member()
    answer(browser, "0.1")
    account = {"balance": 9000.5, "deals": 2, "profitable": 1, "playedSeeds": [1, 2]}
    data = {"0.1": {"correct": 0, "total": 3}, "7.5": {"correct": 2, "total": 3}}
    assert bring(browser, data, account) == {"demoTaken": True}
    before = me(browser)
    assert before["demo"] == {"version": 1, "account": account}
    assert before["courses"]["finance"]["results"]["0.1"] == {"correct": 3, "total": 3, "passed": True}
    assert bring(browser, data, {**account, "balance": 1}) == {"demoTaken": False}
    assert me(browser) == before


def test_progress_is_private(academy):
    first, second = academy.member("1"), academy.member("2")
    answer(first, "0.1")
    assert course(second)["results"] == {}


def test_demo_conflict_returns_fresh_account(academy):
    phone, laptop = academy.member("1"), academy.member("1")
    account = {"balance": 100, "deals": 0, "profitable": 0, "playedSeeds": []}
    assert phone.put("/api/demo", json={"version": 0, "account": account}).json()["version"] == 1
    assert phone.put("/api/demo", json={"version": 1, "account": {**account, "balance": 50}}).json()["version"] == 2
    stale = laptop.put("/api/demo", json={"version": 1, "account": account})
    assert stale.status_code == 409
    assert stale.json() == {"version": 2, "account": {**account, "balance": 50}}


@pytest.mark.parametrize(
    "change", [{"balance": -1}, {"balance": "много"}, {"profitable": 5}, {"playedSeeds": [0.5]}, {"extra": 1}]
)
def test_broken_demo_is_rejected(academy, change):
    account = {"balance": 100, "deals": 1, "profitable": 0, "playedSeeds": [], **change}
    assert academy.member().put("/api/demo", json={"version": 0, "account": account}).status_code == 422


def test_merge_keeps_best_of_both(academy):
    google, telegram = academy.member("1", "google"), academy.member("9", "telegram")
    answer(google, "0.1", WRONG)
    answer(telegram, "0.1")
    qualify(academy, telegram, "0.3")
    few = {"balance": 1, "deals": 1, "profitable": 0, "playedSeeds": [1]}
    many = {"balance": 2, "deals": 5, "profitable": 0, "playedSeeds": [2]}
    google.put("/api/demo", json={"version": 0, "account": few})
    telegram.put("/api/demo", json={"version": 0, "account": many})
    academy.login(google, "9", "telegram", link=True)
    assert google.post("/api/account/merge").status_code == 204
    state = me(google)
    assert state["demo"]["account"] == many
    assert state["courses"]["finance"]["results"]["0.1"] == {"correct": 3, "total": 3, "passed": True}
    assert state["courses"]["finance"]["qualification"]["startLesson"] == "0.3"


@pytest.mark.parametrize("is_kept_level_newer", [True, False])
@pytest.mark.parametrize("is_kept_level_mine", [True, False])
def test_merge_keeps_later_start_lesson(academy, is_kept_level_mine, is_kept_level_newer):
    """Открытые уроки не закрываются, какая бы запись ни была новее и в какую бы ни объединяли."""
    google, telegram = academy.member("1", "google"), academy.member("9", "telegram")
    high, low = (google, telegram) if is_kept_level_mine else (telegram, google)
    qualify(academy, high, "0.3")
    qualify(academy, low, "0.1")
    was_open = me(high)["courses"]["finance"]["open"]
    with academy.database.transaction() as db:
        db.execute(
            "UPDATE qualifications SET taken_at = ? WHERE start_lesson = '0.3'", (2**40 if is_kept_level_newer else 1,)
        )
    academy.login(google, "9", "telegram", link=True)
    assert google.post("/api/account/merge").status_code == 204
    state = me(google)["courses"]["finance"]
    assert state["qualification"]["startLesson"] == "0.3"
    assert state["open"] == was_open


def test_personal_answers_are_not_cached(academy):
    assert academy.member().get("/api/me").headers["cache-control"] == "no-store"


def test_health(academy):
    assert academy.browser().get("/api/health").json() == {"status": "ok"}


def test_guest_reads_only_intro_without_creating_progress(academy):
    guest = academy.browser()
    intro = guest.get(f"{MATERIALS}/0.1")
    assert intro.status_code == 200
    assert intro.headers["cache-control"] == "no-store"
    assert intro.json()["body"] == "Текст 0.1"
    assert "СЕКРЕТ" not in intro.text
    assert guest.post(f"{MATERIALS}/0.1/check", json={"question": 0, "option": 1}).status_code == 401
    assert answer(guest, "0.1").status_code == 401
    assert me(guest)["user"] is None
    assert me(guest)["courses"] is None


def test_scene_uses_same_access_as_text_and_never_sends_quiz_answers(academy):
    # The export supplies full step content; quiz answers stay on the server.
    data = json.loads(academy.settings.lessons.read_text())
    for lesson in data["finance"]["lessons"]:
        lesson["steps"] = [{"kind": "guess", "title": "Анимация", "say": "Объяснение"}]
    academy.settings.lessons.write_text(json.dumps(data))
    academy.app = create_app(academy.settings, httpx.Client(transport=httpx.MockTransport(academy.provider)))
    guest = academy.browser()
    assert guest.get(f"{MATERIALS}/0.1/scene").status_code == 200
    for item in ("0.2", "1.1", "module-0"):
        assert guest.get(f"{MATERIALS}/{item}/scene").status_code == 401
    browser = academy.member()
    assert browser.get(f"{MATERIALS}/0.2/scene").status_code == 403
    answer(browser, "0.1")
    scene = browser.get(f"{MATERIALS}/0.2/scene")
    assert scene.status_code == 200
    assert scene.headers["cache-control"] == "no-store"
    assert scene.json()["steps"][0]["say"] == "Объяснение"
    assert scene.json()["quiz"][0] == {"question": "В?", "options": ["а", "б"]}
    assert "СЕКРЕТ" not in scene.text
    assert "steps" not in browser.get(f"{MATERIALS}/0.2").json()
    assert academy.member("other").get(f"{MATERIALS}/0.2/scene").status_code == 403
    assert browser.post("/api/logout").status_code == 204
    assert browser.get(f"{MATERIALS}/0.2/scene").status_code == 401


def test_missing_scene_is_404_for_authorized_reader(academy):
    assert academy.browser().get(f"{MATERIALS}/0.1/scene").status_code == 404
    assert academy.member().get(f"{MATERIALS}/0.1/scene").status_code == 404
