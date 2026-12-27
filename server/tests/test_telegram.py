from __future__ import annotations

import time
from urllib.parse import parse_qsl, urlsplit

import pytest
from conftest import BOT_TOKEN, ORIGIN, me, widget_data

PERSON = {"id": "77", "first_name": "Аня", "last_name": "Ли", "username": "anya", "photo_url": "https://t.me/a.jpg"}


def begin(academy):
    browser = academy.browser()
    return browser, academy.start(browser, "telegram", returnTo="#/lessons/0.2")


def test_start_leads_to_widget_page_with_one_time_state(academy):
    browser, url = begin(academy)
    assert url.startswith(f"{ORIGIN}/api/auth/telegram/widget?state=")
    state = dict(parse_qsl(urlsplit(url).query))["state"]
    page = browser.get(url)
    assert page.status_code == 200
    assert 'data-telegram-login="test_login_bot"' in page.text
    assert f'data-auth-url="{ORIGIN}/api/auth/telegram/callback?state={state}"' in page.text
    assert BOT_TOKEN not in page.text
    assert "script-src https://telegram.org;" in page.headers["content-security-policy"]
    assert page.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("state", ["", '"><script>alert(1)</script>', "a" * 200])
def test_widget_page_does_not_reflect_foreign_text(academy, state):
    response = academy.browser().get("/api/auth/telegram/widget", params={"state": state})
    assert response.status_code == 303
    assert response.headers["location"] == f"{ORIGIN}/#/login/expired"


def test_widget_page_is_absent_without_bot(make):
    assert make("google").browser().get("/api/auth/telegram/widget?state=a").status_code == 404


def test_signed_data_opens_account_found_by_telegram_id(academy):
    browser, url = begin(academy)
    assert academy.finish(browser, widget_data(url, PERSON), "telegram") == "#/lessons/0.2"
    user = me(browser)["user"]
    assert user["name"] == "Аня Ли"
    assert user["identities"] == [{"provider": "telegram", "label": "anya"}]
    again, url = begin(academy)
    academy.finish(again, widget_data(url, {"id": "77", "first_name": "Другое имя"}), "telegram")
    assert me(again)["user"]["id"] == user["id"]


@pytest.mark.parametrize(
    ("change", "reason"),
    [
        ({"id": "78"}, "подпись не совпала"),
        ({"first_name": "Боря"}, "подпись не совпала"),
        ({"extra": "1"}, "подпись не совпала"),
        ({"hash": "0" * 64}, "подпись не совпала"),
        ({"hash": "ключ"}, "подпись не совпала"),
        ({"hash": ""}, "подпись не совпала"),
    ],
)
def test_changed_data_is_rejected(academy, caplog, change, reason):
    browser, url = begin(academy)
    assert academy.finish(browser, {**widget_data(url, PERSON), **change}, "telegram") == "#/login/failed"
    assert me(browser)["user"] is None
    assert reason in caplog.text


def test_signature_of_another_bot_is_rejected(academy):
    browser, url = begin(academy)
    params = widget_data(url, PERSON, token="999:token-of-some-other-bot")
    assert academy.finish(browser, params, "telegram") == "#/login/failed"


@pytest.mark.parametrize(
    ("fields", "reason"),
    [
        ({"auth_date": int(time.time()) - 3600}, "слишком давно"),
        ({"auth_date": int(time.time()) + 3600}, "из будущего"),
        ({"auth_date": "вчера"}, "нет id или auth_date"),
        ({"id": "admin"}, "нет id или auth_date"),
    ],
)
def test_stale_or_odd_data_is_rejected(academy, caplog, fields, reason):
    browser, url = begin(academy)
    assert academy.finish(browser, widget_data(url, {**PERSON, **fields}), "telegram") == "#/login/failed"
    assert me(browser)["user"] is None
    assert reason in caplog.text


def test_signature_works_once_even_with_a_new_attempt(academy, caplog):
    browser, url = begin(academy)
    params = widget_data(url, PERSON)
    assert academy.finish(browser, params, "telegram") == "#/lessons/0.2"
    thief, url = begin(academy)
    fresh_state = dict(parse_qsl(urlsplit(url).query))["state"]
    assert academy.finish(thief, {**params, "state": fresh_state}, "telegram") == "#/login/failed"
    assert me(thief)["user"] is None
    assert "уже использована" in caplog.text
    with academy.database.reading() as db:
        assert params["hash"] not in "\n".join(db.iterdump())


def test_return_link_works_only_in_the_browser_that_started(academy):
    _, url = begin(academy)
    victim = academy.browser()
    academy.start(victim, "telegram")
    assert academy.finish(victim, widget_data(url, PERSON), "telegram") == "#/login/expired"
    assert me(victim)["user"] is None
