"""Вход через Telegram классическим виджетом: https://core.telegram.org/widgets/login-legacy

Виджет живёт на странице сервера и возвращает ученика на callback с данными, подписанными токеном бота.
Домен сайта привязывается к боту командой /setdomain в BotFather. Бот нужен отдельный: домен у бота один,
а переключение бота на OpenID Connect отключает виджет.
"""
from __future__ import annotations

import hashlib
import hmac
import time
from collections.abc import Mapping
from dataclasses import dataclass
from html import escape
from urllib.parse import urlencode

from .config import Credentials
from .oidc import CLOCK_SKEW, LoginError, Person

# Столько же живёт попытка входа: подписи старше взяться неоткуда.
MAX_AGE = 600

WIDGET_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'none'; script-src https://telegram.org; frame-src https://oauth.telegram.org; "
        "img-src 'self' data: https://telegram.org; style-src 'unsafe-inline'; "
        "frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    ),
    # Telegram сверяет домен страницы с привязанным к боту, поэтому источник не прячем; state дальше не уходит.
    "Referrer-Policy": "strict-origin-when-cross-origin",
}


@dataclass(frozen=True)
class Confirmed:
    person: Person
    signature: str
    # До этого времени подпись ещё принимается, значит и помнить о ней нужно до него.
    expires_at: int


class WidgetClient:
    def __init__(self, credentials: Credentials, origin: str) -> None:
        self._bot_name = credentials.client_id
        self._secret = hashlib.sha256(credentials.client_secret.encode()).digest()
        self._origin = origin

    def authorization_url(self, state: str) -> str:
        return f"{self._origin}/api/auth/telegram/widget?{urlencode({'state': state})}"

    def page(self, state: str) -> str:
        auth_url = f"{self._origin}/api/auth/telegram/callback?{urlencode({'state': state})}"
        return (
            '<!doctype html><html lang="ru"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1">'
            "<title>Вход через Telegram</title>"
            "<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;"
            "justify-content:center;gap:1rem;font:16px/1.5 system-ui,sans-serif;text-align:center;padding:1rem;"
            "color-scheme:light dark}</style></head>"
            "<body><h1>Вход через Telegram</h1><p>Нажми кнопку и подтверди вход в Telegram.</p>"
            '<script async src="https://telegram.org/js/telegram-widget.js?22" '
            f'data-telegram-login="{escape(self._bot_name)}" data-size="large" '
            f'data-auth-url="{escape(auth_url)}"></script>'
            f'<a href="{escape(self._origin)}/#/">Вернуться на сайт</a></body></html>'
        )

    def confirm(self, fields: Mapping[str, str]) -> Confirmed:
        """Проверяет подпись и свежесть. Одноразовость проверяет вызывающий: ей нужна база."""
        signed = "\n".join(f"{name}={value}" for name, value in sorted(fields.items()) if name != "hash")
        signature = hmac.new(self._secret, signed.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature.encode(), fields.get("hash", "").encode()):
            raise LoginError("подпись не совпала")
        subject, auth_date = fields.get("id", ""), fields.get("auth_date", "")
        if not (_is_number(subject) and _is_number(auth_date)):
            raise LoginError("нет id или auth_date")
        age = time.time() - int(auth_date)
        if age > MAX_AGE:
            raise LoginError("подпись выдана слишком давно")
        if age < -CLOCK_SKEW:
            raise LoginError("подпись из будущего")
        name = _clean(f"{fields.get('first_name', '')} {fields.get('last_name', '')}", 80)
        person = Person(subject=subject, name=name or "Ученик", label=_clean(fields.get("username", ""), 254))
        return Confirmed(person, signature, int(auth_date) + MAX_AGE + 1)


def _is_number(value: str) -> bool:
    return value.isascii() and value.isdigit() and len(value) <= 20


def _clean(value: str, limit: int) -> str:
    return " ".join(value.split())[:limit]
