from __future__ import annotations

import sqlite3
import time
from urllib.parse import parse_qsl, urlsplit

import pytest
from conftest import ORIGIN, me
from cryptography.hazmat.primitives.asymmetric import rsa

from academy.config import Settings
from academy.main import ATTEMPT_COOKIE, SESSION_COOKIE

PERSON = {"sub": "1", "name": "Аня", "email": "a@example.org"}


@pytest.mark.parametrize("service", ["google", "telegram"])
def test_first_login_creates_account_and_second_reuses_it(academy, service):
    first, second = academy.member("7", service), academy.member("7", service)
    user = me(first)["user"]
    assert user["name"] == "Аня"
    assert user["identities"] == [{"provider": service, "label": "7@example.org" if service == "google" else "tg7"}]
    assert me(second)["user"]["id"] == user["id"]


def test_authorization_url_asks_only_for_what_is_needed(academy):
    google = dict(parse_qsl(urlsplit(academy.start(academy.browser())).query))
    assert google["scope"] == "openid email profile"
    assert google["code_challenge_method"] == "S256"
    assert google["redirect_uri"] == f"{ORIGIN}/api/auth/google/callback"
    assert len({google["state"], google["nonce"], google["code_challenge"]}) == 3
    telegram = dict(parse_qsl(urlsplit(academy.start(academy.browser(), "telegram")).query))
    assert telegram["scope"] == "openid profile"


def test_cookies_are_protected_and_database_keeps_only_hashes(academy):
    browser = academy.browser()
    params = academy.provider.approve(academy.start(browser), PERSON)
    response = browser.get("/api/auth/google/callback", params=params)
    cookie = next(value for value in response.headers.get_list("set-cookie") if value.startswith(SESSION_COOKIE))
    for flag in ("HttpOnly", "Secure", "SameSite=lax", "Path=/"):
        assert flag in cookie
    assert "Domain" not in cookie
    with academy.database.reading() as db:
        dump = "\n".join(db.iterdump())
    assert browser.cookies[SESSION_COOKIE] not in dump
    assert params["state"] not in dump


def test_forged_state_is_rejected(academy):
    browser = academy.browser()
    params = academy.provider.approve(academy.start(browser), PERSON)
    assert academy.finish(browser, {**params, "state": "forged"}) == "#/login/expired"
    assert me(browser)["user"] is None
    assert not academy.provider.requests


def test_callback_works_only_in_browser_that_started_login(academy):
    """Чужая ссылка возврата не может войти в чужую учётную запись в твоём браузере."""
    params = academy.provider.approve(academy.start(academy.browser()), PERSON)
    victim = academy.browser()
    academy.start(victim)
    assert academy.finish(victim, params) == "#/login/expired"
    assert me(victim)["user"] is None


def test_state_of_one_provider_does_not_fit_another(academy):
    browser = academy.browser()
    params = academy.provider.approve(academy.start(browser, "google"), PERSON)
    assert academy.finish(browser, params, "telegram") == "#/login/expired"


def test_callback_cannot_be_repeated(academy):
    browser = academy.browser()
    params = academy.provider.approve(academy.start(browser), PERSON)
    key = browser.cookies[ATTEMPT_COOKIE]
    assert academy.finish(browser, params) == "#/"
    browser.cookies.clear()
    browser.cookies.set(ATTEMPT_COOKIE, key, domain="academy.test")
    assert academy.finish(browser, params) == "#/login/expired"
    assert me(browser)["user"] is None


def test_attempt_expires(academy, later):
    browser = academy.browser()
    params = academy.provider.approve(academy.start(browser), PERSON)
    later(601)
    browser.cookies.set(ATTEMPT_COOKIE, browser.cookies.get(ATTEMPT_COOKIE) or "", domain="academy.test")
    assert academy.finish(browser, params) == "#/login/expired"


@pytest.mark.parametrize("service", ["google", "telegram"])
@pytest.mark.parametrize(
    ("claims", "reason"),
    [
        ({"nonce": "forged"}, "nonce не совпал"),
        ({"aud": "another-site"}, "InvalidAudienceError"),
        ({"aud": ["google-client", "telegram-client"]}, "InvalidAudienceError"),
        ({"iss": "https://evil.example"}, "InvalidIssuerError"),
        ({"sub": None}, "MissingRequiredClaimError"),
        ({"exp": int(time.time()) - 3600}, "ExpiredSignatureError"),
        # Замена auth_date из старого виджета: токен подписан верно, но выдан давно.
        ({"iat": int(time.time()) - 3600}, "слишком давно"),
        ({"iat": int(time.time()) + 3600}, "ImmatureSignatureError"),
    ],
)
def test_wrong_token_is_rejected(academy, caplog, service, claims, reason):
    academy.provider.overrides = claims
    browser = academy.browser()
    assert academy.login(browser, provider=service) == "#/login/failed"
    assert me(browser)["user"] is None
    assert reason in caplog.text


@pytest.mark.parametrize("service", ["google", "telegram"])
def test_forged_signature_is_rejected(academy, caplog, service):
    academy.provider.signing_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    assert academy.login(academy.browser(), provider=service) == "#/login/failed"
    assert "InvalidSignatureError" in caplog.text


def test_missing_nonce_is_allowed_only_for_telegram(academy):
    academy.provider.overrides = {"nonce": None}
    assert academy.login(academy.browser(), provider="google") == "#/login/failed"
    assert academy.login(academy.browser(), provider="telegram") == "#/"


def test_code_of_another_login_does_not_pass_pkce(academy):
    browser = academy.browser()
    foreign = academy.provider.approve(academy.start(academy.browser()), PERSON)
    own = academy.provider.approve(academy.start(browser), PERSON)
    with pytest.raises(AssertionError):
        academy.finish(browser, {"code": foreign["code"], "state": own["state"]})


def test_refusal_and_provider_error(academy):
    browser = academy.browser()
    params = academy.provider.approve(academy.start(browser), PERSON)
    assert academy.finish(browser, {"error": "access_denied", "state": params["state"]}) == "#/login/cancelled"
    params = academy.provider.approve(academy.start(browser), PERSON)
    assert academy.finish(browser, {**params, "code": "unknown"}) == "#/login/failed"


@pytest.mark.parametrize(
    ("return_to", "expected"),
    [
        ("#/lessons/0.2", "#/lessons/0.2"),
        ("https://evil.example/", "#/"),
        ("//evil.example", "#/"),
        ("#/\r\nSet-Cookie: a=b", "#/"),
        ("#/lessons\n", "#/"),
        ("javascript:alert(1)", "#/"),
    ],
)
def test_return_address_stays_on_site(academy, return_to, expected):
    assert academy.login(academy.browser(), returnTo=return_to) == expected


@pytest.mark.parametrize("origin", [None, "https://evil.example", "https://my.academy.test", "null"])
@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("POST", "/api/auth/google/start"),
        ("POST", "/api/logout"),
        ("POST", "/api/logout-everywhere"),
        ("DELETE", "/api/account"),
        ("PUT", "/api/demo"),
        ("POST", "/api/courses/finance/materials/0.1/answers"),
    ],
)
def test_changes_from_another_site_are_rejected(academy, origin, method, path):
    browser = academy.member()
    del browser.headers["Origin"]
    response = browser.request(method, path, json={}, headers={"Origin": origin} if origin else {})
    assert response.status_code == 403
    assert me(browser)["user"] is not None


def test_logout_and_foreign_session(academy):
    browser, other = academy.member("1"), academy.member("2")
    key = browser.cookies[SESSION_COOKIE]
    assert me(browser)["user"]["id"] != me(other)["user"]["id"]
    assert browser.post("/api/logout").status_code == 204
    # Украденный ключ после выхода бесполезен, чужой сеанс при этом жив.
    browser.cookies.set(SESSION_COOKIE, key, domain="academy.test")
    assert me(browser)["user"] is None
    assert me(other)["user"] is not None
    other.cookies.clear()
    other.cookies.set(SESSION_COOKIE, "guess", domain="academy.test")
    assert me(other)["user"] is None


def test_logout_everywhere_touches_only_own_sessions(academy):
    phone, laptop, stranger = academy.member("1"), academy.member("1"), academy.member("2")
    assert phone.post("/api/logout-everywhere").status_code == 204
    assert me(laptop)["user"] is None
    assert me(stranger)["user"] is not None


def test_session_expires(academy, later):
    browser = academy.member()
    later(31 * 24 * 3600)
    assert me(browser)["user"] is None


def test_same_email_does_not_join_accounts(academy):
    academy.provider.overrides = {"email": "same@example.org", "preferred_username": "same@example.org"}
    google, telegram = academy.member("1", "google"), academy.member("1", "telegram")
    assert me(google)["user"]["id"] != me(telegram)["user"]["id"]


def test_link_free_identity(academy):
    browser = academy.member("1", "google")
    assert academy.login(browser, "9", "telegram", link=True) == "#/account/linked"
    assert [item["provider"] for item in me(browser)["user"]["identities"]] == ["google", "telegram"]
    assert me(academy.member("9", "telegram"))["user"]["id"] == me(browser)["user"]["id"]


def test_link_requires_session_of_the_same_user(academy):
    guest = academy.browser()
    assert guest.post("/api/auth/google/start", json={"link": True}).status_code == 401
    browser = academy.member("1")
    params = academy.provider.approve(academy.start(browser, "telegram", link=True), {"sub": "9"})
    browser.post("/api/logout")
    assert academy.finish(browser, params, "telegram") == "#/login/expired"


def test_merge_needs_confirmation(academy):
    browser, other = academy.member("1", "google"), academy.member("9", "telegram")
    assert browser.post("/api/account/merge").status_code == 409
    assert academy.login(browser, "9", "telegram", link=True) == "#/account"
    assert me(browser)["user"]["mergeOffer"] == {"provider": "telegram", "label": "tg9"}
    assert me(other)["user"] is not None

    assert browser.delete("/api/account/merge").status_code == 204
    assert browser.post("/api/account/merge").status_code == 409

    academy.login(browser, "9", "telegram", link=True)
    assert browser.post("/api/account/merge").status_code == 204
    user = me(browser)["user"]
    assert len(user["identities"]) == 2
    assert user["mergeOffer"] is None
    assert me(other)["user"] is None
    assert me(academy.member("9", "telegram"))["user"]["id"] == user["id"]


def test_merge_offer_expires(academy, later):
    browser, other = academy.member("1", "google"), academy.member("9", "telegram")
    academy.login(browser, "9", "telegram", link=True)
    later(599)
    assert me(browser)["user"]["mergeOffer"] is not None
    later(601)
    assert me(browser)["user"]["mergeOffer"] is None
    assert browser.post("/api/account/merge").status_code == 409
    assert me(other)["user"] is not None


def test_link_is_dropped_after_switching_account(academy):
    browser = academy.member("1")
    params = academy.provider.approve(academy.start(browser, "telegram", link=True), {"sub": "9"})
    attempt = browser.cookies[ATTEMPT_COOKIE]
    academy.login(browser, "2")
    browser.cookies.set(ATTEMPT_COOKIE, attempt, domain="academy.test", path="/")
    assert academy.finish(browser, params, "telegram") == "#/login/expired"
    for member in (browser, academy.member("1")):
        assert [item["provider"] for item in me(member)["user"]["identities"]] == ["google"]


def test_delete_account_leaves_nothing(academy):
    browser, stranger = academy.member("1"), academy.member("2")
    answers = {"answers": [1, 1, 1]}
    assert browser.post("/api/courses/finance/materials/0.1/answers", json=answers).status_code == 200
    account = {"balance": 1, "deals": 1, "profitable": 0, "playedSeeds": [1]}
    assert browser.put("/api/demo", json={"version": 0, "account": account}).status_code == 200
    user_id = me(browser)["user"]["id"]
    academy.start(browser, "telegram", link=True)

    assert browser.delete("/api/account").status_code == 204
    assert me(browser)["user"] is None
    assert me(stranger)["user"] is not None
    with academy.database.reading() as db:
        dump = "\n".join(db.iterdump())
    assert user_id not in dump
    assert "1@example.org" not in dump
    # Следующий вход начинает с чистого листа.
    assert me(academy.member("1"))["user"]["id"] != user_id


def test_provider_without_keys_is_hidden(make):
    academy = make("telegram")
    assert me(academy.browser())["providers"] == ["telegram"]
    assert academy.browser().post("/api/auth/google/start", json={}).status_code == 404
    assert me(make().browser()) == {"providers": [], "user": None, "courses": None, "demo": None}


def test_settings_need_both_keys(tmp_path):
    env = {"ACADEMY_PUBLIC_ORIGIN": ORIGIN + "/", "ACADEMY_DATABASE": "a", "ACADEMY_LESSONS": "b"}
    keys = {"GOOGLE_CLIENT_ID": "id", "TELEGRAM_CLIENT_ID": "1", "TELEGRAM_CLIENT_SECRET": "s"}
    settings = Settings.from_env({**env, **keys})
    assert list(settings.credentials) == ["telegram"]
    assert settings.public_origin == ORIGIN


def test_backup_is_complete(academy, tmp_path):
    from academy.backup import backup

    academy.member("42")
    target = tmp_path / "copy.db"
    backup(academy.settings.database, target)
    copy = sqlite3.connect(target)
    assert copy.execute("SELECT subject FROM identities").fetchall() == [("42",)]
    copy.close()
