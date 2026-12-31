"""Opt-in, minimal projection of an exact verified Telegram identity."""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from urllib.parse import urlsplit
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx

from . import accounts
from .config import Settings
from .database import Database

SUBJECT = re.compile(r"[1-9][0-9]{0,18}")


@dataclass(frozen=True)
class PassportBridge:
    http: httpx.Client
    key: str = field(repr=False)
    endpoint: str

    @classmethod
    def from_settings(cls, settings: Settings, http: httpx.Client) -> PassportBridge | None:
        key = settings.teacher_passport_key
        if len(key) < 32 or key in (settings.mentor_key, settings.teacher_voice_key):
            return None
        try:
            origin = urlsplit(settings.teacher_passport_origin)
            # Public SIM ingress uses Cloudflare Flexible TLS; never deliver the credential there.
            if (origin.scheme != "https" or not origin.hostname or origin.hostname.rstrip(".") == "sim.zapleo.com"
                    or origin.username or origin.password or origin.path not in ("", "/")
                    or origin.query or origin.fragment):
                return None
        except ValueError:
            return None
        return cls(http, key, settings.teacher_passport_origin.rstrip("/") + "/api/integrations/academy/passport")

    def for_session(self, database: Database, cookie: str, now: int) -> dict[str, str]:
        # Only server-verified login identities; never accept identity claims from browser messages.
        with database.reading() as db:
            session = accounts.find_session(db, cookie, now=now)
            if session is None:
                return {}
            rows = db.execute("SELECT subject FROM identities WHERE user_id = ? AND provider = 'telegram'",
                              (session.user_id,)).fetchall()
        if len(rows) != 1 or not SUBJECT.fullmatch(rows[0]["subject"]):
            return {}
        try:
            with self.http.stream("POST", self.endpoint, json={"provider": "telegram", "subject": rows[0]["subject"]},
                                  headers={"X-Academy-Passport-Key": self.key}, timeout=2,
                                  follow_redirects=False) as response:
                if response.status_code != 200:
                    return {}
                data = bytearray()
                for chunk in response.iter_bytes():
                    data.extend(chunk)
                    if len(data) > 4096:
                        return {}
            value = json.loads(data)
            if (not isinstance(value, dict) or value.keys() != {"customer_id", "known_to_sim", "profile"}
                    or type(value["known_to_sim"]) is not bool
                    or not isinstance(value["customer_id"], str) or UUID(value["customer_id"]).version != 4
                    or not isinstance(profile := value["profile"], dict)
                    or profile.keys() - {"name", "timezone"}):
                return {}
            if not value["known_to_sim"]:
                return {}
            if any(not isinstance(v, str) or not 0 < len(v) <= 128 or not v.isprintable() for v in profile.values()):
                return {}
            if "timezone" in profile:
                ZoneInfo(profile["timezone"])
            return profile
        except (httpx.HTTPError, ValueError, ZoneInfoNotFoundError):
            return {}
