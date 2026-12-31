"""Настройки берутся только из окружения. Имена перечислены в deploy/.env.example."""
from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path


@dataclass(frozen=True)
class Credentials:
    client_id: str
    client_secret: str = field(repr=False)


@dataclass(frozen=True)
class Settings:
    public_origin: str
    database: Path
    lessons: Path
    credentials: Mapping[str, Credentials]
    mentor_key: str = field(default="", repr=False)
    teacher_voice_key: str = field(default="", repr=False)
    teacher_voice_url: str = "ws://aibroker-api:8000/v1/live"
    # Telegram ID аккаунтов, которым открыт голос; "all" открывает всем вошедшим, пусто - никому.
    teacher_voice_users: frozenset[str] = frozenset()
    teacher_passport_key: str = field(default="", repr=False)
    teacher_passport_origin: str = ""

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> Settings:
        credentials = {}
        # У Telegram вместо пары OAuth имя бота и его токен: ими работает виджет входа.
        for provider, id_name, secret_name in (
            ("google", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"),
            ("telegram", "TELEGRAM_BOT_NAME", "TELEGRAM_BOT_TOKEN"),
        ):
            client_id = env.get(id_name, "").strip()
            client_secret = env.get(secret_name, "").strip()
            # Без полной пары ключей кнопка этого входа на сайте не появляется.
            if client_id and client_secret:
                credentials[provider] = Credentials(client_id, client_secret)
        return cls(
            public_origin=env["ACADEMY_PUBLIC_ORIGIN"].rstrip("/"),
            database=Path(env["ACADEMY_DATABASE"]),
            lessons=Path(env["ACADEMY_LESSONS"]),
            credentials=credentials,
            mentor_key=env.get("ACADEMY_MENTOR_PROJECT_KEY", "").strip(),
            teacher_voice_key=env.get("ACADEMY_TEACHER_LIVE_PROJECT_KEY", "").strip(),
            teacher_voice_url=env.get("ACADEMY_TEACHER_LIVE_URL", "").strip() or cls.teacher_voice_url,
            teacher_voice_users=frozenset(env.get("ACADEMY_TEACHER_VOICE_USERS", "").replace(",", " ").split()),
            teacher_passport_key=env.get("ACADEMY_TEACHER_PASSPORT_KEY", "").strip(),
            teacher_passport_origin=env.get("ACADEMY_TEACHER_PASSPORT_ORIGIN", "").strip(),
        )
