"""Вход через Google и Telegram: OpenID Connect, code flow с PKCE, state и nonce.

Адреса взяты из https://accounts.google.com/.well-known/openid-configuration
и https://oauth.telegram.org/.well-known/openid-configuration.
"""
from __future__ import annotations

import base64
import hashlib
import secrets
import threading
import time
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlencode

import httpx
import jwt

from .config import Credentials

CLOCK_SKEW = 60
MAX_TOKEN_AGE = 300
KEYS_LIFETIME = 3600
KEYS_MIN_REFRESH = 30


class LoginError(Exception):
    """Провайдер не подтвердил вход. Текст идёт в журнал, поэтому кодов и токенов в нём нет."""


@dataclass(frozen=True)
class Provider:
    id: str
    authorize_url: str
    token_url: str
    keys_url: str
    issuers: tuple[str, ...]
    scope: str
    algorithms: tuple[str, ...]
    label_claim: str
    requires_nonce: bool
    extra: Mapping[str, str]


GOOGLE = Provider(
    id="google",
    authorize_url="https://accounts.google.com/o/oauth2/v2/auth",
    token_url="https://oauth2.googleapis.com/token",  # noqa: S106 - это адрес
    keys_url="https://www.googleapis.com/oauth2/v3/certs",
    issuers=("https://accounts.google.com", "accounts.google.com"),
    scope="openid email profile",
    algorithms=("RS256",),
    label_claim="email",
    requires_nonce=True,
    extra={"prompt": "select_account"},
)
TELEGRAM = Provider(
    id="telegram",
    authorize_url="https://oauth.telegram.org/auth",
    token_url="https://oauth.telegram.org/token",  # noqa: S106 - это адрес
    keys_url="https://oauth.telegram.org/.well-known/jwks.json",
    issuers=("https://oauth.telegram.org",),
    scope="openid profile",
    algorithms=("RS256", "ES256"),
    label_claim="preferred_username",
    # Telegram описывает nonce только для своей JS-библиотеки. Если он вернулся, он обязан совпасть;
    # если нет, повтор и подмену кода останавливают одноразовый state и PKCE.
    requires_nonce=False,
    extra={},
)
PROVIDERS = {provider.id: provider for provider in (GOOGLE, TELEGRAM)}


@dataclass(frozen=True)
class Person:
    subject: str
    name: str
    label: str


@dataclass(frozen=True)
class Secrets:
    """Одноразовые значения одной попытки входа."""

    state: str
    nonce: str
    verifier: str

    @classmethod
    def new(cls) -> Secrets:
        return cls(*(secrets.token_urlsafe(48) for _ in range(3)))


class OidcClient:
    def __init__(self, provider: Provider, credentials: Credentials, redirect_uri: str, http: httpx.Client) -> None:
        self._provider = provider
        self._credentials = credentials
        self._redirect_uri = redirect_uri
        self._http = http
        self._keys: dict[str, jwt.PyJWK] = {}
        self._keys_loaded_at = float("-inf")
        self._keys_lock = threading.Lock()

    def authorization_url(self, attempt: Secrets) -> str:
        challenge = base64.urlsafe_b64encode(hashlib.sha256(attempt.verifier.encode()).digest()).rstrip(b"=")
        query = {
            "client_id": self._credentials.client_id,
            "redirect_uri": self._redirect_uri,
            "response_type": "code",
            "scope": self._provider.scope,
            "state": attempt.state,
            "nonce": attempt.nonce,
            "code_challenge": challenge.decode(),
            "code_challenge_method": "S256",
            **self._provider.extra,
        }
        return f"{self._provider.authorize_url}?{urlencode(query)}"

    def fetch_person(self, code: str, *, nonce: str, verifier: str) -> Person:
        claims = self._verify(self._exchange(code, verifier), nonce)
        subject = claims["sub"]
        if not isinstance(subject, str) or not subject:
            raise LoginError("в токене нет sub")
        return Person(
            subject=subject,
            name=_text(claims.get("name"), 80) or "Ученик",
            label=_text(claims.get(self._provider.label_claim), 254),
        )

    def _exchange(self, code: str, verifier: str) -> str:
        form = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": self._redirect_uri,
            "client_id": self._credentials.client_id,
            "code_verifier": verifier,
        }
        auth = (self._credentials.client_id, self._credentials.client_secret)
        answer = self._json(self._http.build_request("POST", self._provider.token_url, data=form), auth)
        token = answer.get("id_token")
        if not isinstance(token, str):
            raise LoginError("провайдер не прислал id_token")
        return token

    def _json(self, request: httpx.Request, auth: tuple[str, str] | None = None) -> dict[str, Any]:
        try:
            response = self._http.send(request, auth=auth)
            response.raise_for_status()
            answer = response.json()
        except httpx.HTTPStatusError as error:
            raise LoginError(f"{request.url.host} ответил {error.response.status_code}") from None
        except (httpx.HTTPError, ValueError) as error:
            raise LoginError(f"{request.url.host}: {type(error).__name__}") from None
        if not isinstance(answer, dict):
            raise LoginError(f"{request.url.host}: неожиданный ответ")
        return answer

    def _signing_key(self, key_id: str) -> jwt.PyJWK:
        with self._keys_lock:
            age = time.monotonic() - self._keys_loaded_at
            # Незнакомый номер ключа значит, что провайдер их сменил; чаще раза в 30 секунд не ходим.
            if age > KEYS_LIFETIME or (key_id not in self._keys and age > KEYS_MIN_REFRESH):
                answer = self._json(self._http.build_request("GET", self._provider.keys_url))
                self._keys = {key.key_id: key for key in jwt.PyJWKSet.from_dict(answer).keys if key.key_id}
                self._keys_loaded_at = time.monotonic()
            if key_id not in self._keys:
                raise LoginError("токен подписан неизвестным ключом")
            return self._keys[key_id]

    def _verify(self, token: str, nonce: str) -> dict[str, Any]:
        try:
            header = jwt.get_unverified_header(token)
            key = self._signing_key(str(header.get("kid")))
            claims: dict[str, Any] = jwt.decode(
                token,
                key,
                algorithms=list(self._provider.algorithms),
                audience=self._credentials.client_id,
                issuer=list(self._provider.issuers),
                leeway=CLOCK_SKEW,
                options={"require": ["exp", "iat", "iss", "aud", "sub"], "strict_aud": True},
            )
        except jwt.PyJWTError as error:
            raise LoginError(f"токен отклонён: {type(error).__name__}") from None
        if time.time() - claims["iat"] > MAX_TOKEN_AGE + CLOCK_SKEW:
            raise LoginError("токен выдан слишком давно")
        received = claims.get("nonce")
        if received is None and not self._provider.requires_nonce:
            return claims
        if not isinstance(received, str) or not secrets.compare_digest(received.encode(), nonce.encode()):
            raise LoginError("nonce не совпал")
        return claims


def _text(value: object, limit: int) -> str:
    return " ".join(value.split())[:limit] if isinstance(value, str) else ""
