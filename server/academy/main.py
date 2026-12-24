"""Адреса /api. Здесь нет `from __future__ import annotations`: FastAPI читает типы, заданные внутри функции."""

import logging
import os
import re
import sqlite3
from collections.abc import Awaitable, Callable, Iterator
from typing import Annotated, Any, Literal

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import Field

from . import accounts, progress
from .accounts import Session
from .config import Settings
from .courses import Course, Material, load_courses
from .database import Database
from .oidc import PROVIDERS, LoginError, OidcClient, Secrets
from .progress import Payload

log = logging.getLogger("uvicorn.error")

# Префикс __Host- запрещает соседним поддоменам подложить свою cookie.
SESSION_COOKIE = "__Host-academy_session"
ATTEMPT_COOKIE = "__Host-academy_login"
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
# Вернуть после входа можно только на страницу этого же сайта.
RETURN_PATTERN = re.compile(r"#/[A-Za-z0-9/._-]{0,100}")

ProviderId = Literal["google", "telegram"]


class LoginStart(Payload):
    returnTo: str = "#/"
    link: bool = False


class Answer(Payload):
    question: Annotated[int, Field(ge=0)]
    option: Annotated[int, Field(ge=0)]


class Answers(Payload):
    answers: progress.AnswerList


def set_cookie(response: Response, name: str, value: str, max_age: int) -> None:
    response.set_cookie(name, value, max_age=max_age, path="/", secure=True, httponly=True, samesite="lax")


def drop_cookie(response: Response, name: str) -> None:
    response.delete_cookie(name, path="/", secure=True, httponly=True, samesite="lax")


def create_app(settings: Settings, http: httpx.Client) -> FastAPI:
    database = Database(settings.database)
    courses = load_courses(settings.lessons)
    clients = {
        provider: OidcClient(
            PROVIDERS[provider], credentials, f"{settings.public_origin}/api/auth/{provider}/callback", http
        )
        for provider, credentials in settings.credentials.items()
    }
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def guard(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        # Браузер сам ставит Origin на такие запросы, и чужой сайт его подделать не может.
        if request.method not in SAFE_METHODS and request.headers.get("origin") != settings.public_origin:
            return JSONResponse({"detail": "Запрос пришёл не с сайта академии"}, 403)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    def transaction() -> Iterator[sqlite3.Connection]:
        with database.transaction() as db:
            yield db

    def reading() -> Iterator[sqlite3.Connection]:
        with database.reading() as db:
            yield db

    # scope="function": запись завершается до ответа, поэтому ответ «сохранено» всегда правда.
    Writing = Annotated[sqlite3.Connection, Depends(transaction, scope="function")]
    Reading = Annotated[sqlite3.Connection, Depends(reading, scope="function")]

    def session_from(db: sqlite3.Connection, request: Request) -> Session | None:
        key = request.cookies.get(SESSION_COOKIE)
        return accounts.find_session(db, key) if key else None

    def required_session(db: sqlite3.Connection, request: Request) -> Session:
        session = session_from(db, request)
        if session is None:
            raise HTTPException(401, "Нужен вход")
        return session

    def writer(db: Writing, request: Request) -> Session:
        return required_session(db, request)

    def reader(db: Reading, request: Request) -> Session:
        return required_session(db, request)

    Writer = Annotated[Session, Depends(writer, scope="function")]
    Reader = Annotated[Session, Depends(reader, scope="function")]

    def client_for(provider: str) -> OidcClient:
        if provider not in clients:
            raise HTTPException(404, "Этот вход не настроен")
        return clients[provider]

    @app.get("/api/health")
    def health(db: Reading) -> dict[str, str]:
        db.execute("SELECT count(*) FROM users").fetchone()
        return {"status": "ok"}

    @app.get("/api/me")
    def me(db: Reading, request: Request) -> dict[str, Any]:
        session = session_from(db, request)
        return {
            "providers": list(clients),
            "user": accounts.describe(db, session) if session else None,
            "courses": progress.load_courses(db, session.user_id, courses) if session else None,
            "demo": progress.load_demo(db, session.user_id) if session else None,
        }

    @app.post("/api/auth/{provider}/start")
    def start_login(provider: ProviderId, body: LoginStart, db: Writing, request: Request) -> Response:
        client = client_for(provider)
        link_user_id = required_session(db, request).user_id if body.link else None
        return_to = body.returnTo if RETURN_PATTERN.fullmatch(body.returnTo) else "#/"
        attempt = Secrets.new()
        browser_key = accounts.start_attempt(db, provider, attempt, return_to, link_user_id)
        response = JSONResponse({"url": client.authorization_url(attempt)})
        set_cookie(response, ATTEMPT_COOKIE, browser_key, accounts.ATTEMPT_LIFETIME)
        return response

    @app.get("/api/auth/{provider}/callback")
    def finish_login(
        provider: ProviderId, request: Request, state: str = "", code: str = "", error: str = ""
    ) -> Response:
        client = client_for(provider)

        def back(page: str) -> Response:
            response = RedirectResponse(f"{settings.public_origin}/{page}", 303)
            drop_cookie(response, ATTEMPT_COOKIE)
            return response

        with database.transaction() as db:
            attempt = accounts.take_attempt(db, provider, state, request.cookies.get(ATTEMPT_COOKIE, ""))
        if attempt is None:
            return back("#/login/expired")
        failure_page = "#/account" if attempt.link_user_id else "#/login"
        if error or not code:
            return back(f"{failure_page}/cancelled")
        try:
            person = client.fetch_person(code, nonce=attempt.nonce, verifier=attempt.verifier)
        except LoginError as reason:
            log.warning("Вход через %s не удался: %s", provider, reason)
            return back(f"{failure_page}/failed")

        with database.transaction() as db:
            session = session_from(db, request)
            if attempt.link_user_id:
                # За время привязки ученик мог выйти или войти в другую учётную запись.
                if session is None or session.user_id != attempt.link_user_id:
                    return back("#/login/expired")
                is_linked = accounts.link(db, session, provider, person)
                return back("#/account/linked" if is_linked else "#/account")
            user_id = accounts.sign_in(db, provider, person)
            if session:
                accounts.close_session(db, request.cookies[SESSION_COOKIE])
            key = accounts.open_session(db, user_id)
        response = back(attempt.return_to)
        set_cookie(response, SESSION_COOKIE, key, accounts.SESSION_LIFETIME)
        return response

    @app.post("/api/logout")
    def logout(db: Writing, request: Request) -> Response:
        accounts.close_session(db, request.cookies.get(SESSION_COOKIE, ""))
        return signed_out()

    @app.post("/api/logout-everywhere")
    def logout_everywhere(db: Writing, session: Writer) -> Response:
        accounts.close_all_sessions(db, session.user_id)
        return signed_out()

    @app.delete("/api/account")
    def delete_account(db: Writing, session: Writer) -> Response:
        accounts.delete_user(db, session.user_id)
        return signed_out()

    def signed_out() -> Response:
        response = Response(status_code=204)
        drop_cookie(response, SESSION_COOKIE)
        return response

    @app.post("/api/account/merge", status_code=204)
    def merge_accounts(db: Writing, session: Writer) -> None:
        if not accounts.merge(db, session):
            raise HTTPException(409, "Предложение объединить устарело")

    @app.delete("/api/account/merge", status_code=204)
    def cancel_merge(db: Writing, session: Writer) -> None:
        accounts.cancel_merge(db, session)

    def known_course(course: str) -> Course:
        if course not in courses:
            raise HTTPException(404)
        return courses[course]

    KnownCourse = Annotated[Course, Depends(known_course)]

    def open_material(db: sqlite3.Connection, session: Session, course: Course, item: str) -> Material:
        """Единственная дверь к урокам, вопросам и проверке ответов."""
        if item not in course.materials:
            raise HTTPException(404)
        if item not in progress.open_items(db, session.user_id, course):
            raise HTTPException(403, "Сначала пройди предыдущий урок")
        return course.materials[item]

    @app.get("/api/courses/{course}/materials/{item}")
    def read_material(course: KnownCourse, item: str, db: Reading, session: Reader) -> Response:
        return Response(open_material(db, session, course, item).public, media_type="application/json")

    @app.post("/api/courses/{course}/materials/{item}/check")
    def check_answer(course: KnownCourse, item: str, body: Answer, db: Reading, session: Reader) -> dict[str, Any]:
        questions = open_material(db, session, course, item).questions
        if body.question >= len(questions):
            raise HTTPException(404)
        return questions[body.question].verdict(body.option)

    @app.post("/api/courses/{course}/materials/{item}/answers")
    def submit_answers(course: KnownCourse, item: str, body: Answers, db: Writing, session: Writer) -> dict[str, Any]:
        material = open_material(db, session, course, item)
        if len(body.answers) != len(material.questions):
            raise HTTPException(409, "Вопросы изменились, обнови страницу")
        correct = progress.submit(db, session.user_id, course, material, body.answers)
        return {
            "correct": correct,
            "total": len(material.questions),
            "passScore": material.pass_score,
            "course": progress.load_course(db, session.user_id, course),
        }

    @app.post("/api/courses/{course}/import")
    def import_data(
        course: KnownCourse, body: progress.BrowserData, db: Writing, session: Writer
    ) -> dict[str, bool]:
        return {"demoTaken": progress.import_browser_data(db, session.user_id, course, body)}

    @app.put("/api/demo")
    def save_demo(body: progress.DemoUpdate, db: Writing, session: Writer) -> Response:
        is_saved = progress.save_demo(db, session.user_id, body)
        return JSONResponse(progress.load_demo(db, session.user_id), 200 if is_saved else 409)

    return app


def create_app_from_env() -> FastAPI:
    return create_app(Settings.from_env(os.environ), httpx.Client(timeout=10, follow_redirects=False))
