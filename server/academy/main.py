"""Адреса /api. Здесь нет `from __future__ import annotations`: FastAPI читает типы, заданные внутри функции."""

import logging
import os
import re
import sqlite3
from collections.abc import Awaitable, Callable, Iterator
from contextlib import contextmanager
from functools import partial
from typing import Annotated, Any, Literal

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, Response, WebSocket
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from pydantic import Field

from . import accounts, progress
from .accounts import Session
from .config import Settings
from .courses import Course, Material, load_courses
from .database import Database
from .mentor import Intent, Mentor
from .oidc import GOOGLE, LoginError, OidcClient, Secrets
from .progress import Payload
from .teacher_passport import PassportBridge
from .teacher_transport import Connect, TeacherRelay, connect_broker, voice_url_allowed
from .teacher_voice import VoiceTime, voice_open
from .telegram import WIDGET_HEADERS, WidgetClient

log = logging.getLogger("uvicorn.error")

# Префикс __Host- запрещает соседним поддоменам подложить свою cookie.
SESSION_COOKIE = "__Host-academy_session"
ATTEMPT_COOKIE = "__Host-academy_login"
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
# Вернуть после входа можно только на страницу этого же сайта.
RETURN_PATTERN = re.compile(r"#/[A-Za-z0-9/._-]{0,100}")
STATE_PATTERN = re.compile(r"[A-Za-z0-9_-]{1,128}")

ProviderId = Literal["google", "telegram"]


class LoginStart(Payload):
    returnTo: str = "#/"
    link: bool = False


class Answer(Payload):
    question: Annotated[int, Field(ge=0)]
    option: Annotated[int, Field(ge=0)]


class MentorRequest(Payload):
    step: Annotated[int, Field(ge=0)]
    intent: Intent


class Answers(Payload):
    answers: progress.AnswerList


def set_cookie(response: Response, name: str, value: str, max_age: int) -> None:
    response.set_cookie(name, value, max_age=max_age, path="/", secure=True, httponly=True, samesite="lax")


def drop_cookie(response: Response, name: str) -> None:
    response.delete_cookie(name, path="/", secure=True, httponly=True, samesite="lax")


def create_app(settings: Settings, http: httpx.Client, *, teacher_connect: Connect | None = None) -> FastAPI:
    database = Database(settings.database)
    courses = load_courses(settings.lessons)
    mentor = Mentor(http, settings.mentor_key) if settings.mentor_key else None
    clients: dict[str, OidcClient | WidgetClient] = {}
    for provider, credentials in settings.credentials.items():
        clients[provider] = (
            WidgetClient(credentials, settings.public_origin) if provider == "telegram"
            else OidcClient(GOOGLE, credentials, f"{settings.public_origin}/api/auth/google/callback", http)
        )
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    teacher = (
        TeacherRelay(VoiceTime(database, courses), settings.teacher_voice_key,
                     teacher_connect or partial(connect_broker, settings.teacher_voice_url),
                     settings.teacher_voice_users, PassportBridge.from_settings(settings, http))
        if settings.teacher_voice_key and voice_url_allowed(settings.teacher_voice_url)
        else None
    )

    @app.websocket("/api/teacher/live")
    async def teacher_live(socket: WebSocket) -> None:
        if teacher is None or socket.headers.get("origin") != settings.public_origin:
            await socket.close(code=1008)
            return
        await teacher.serve(socket, socket.cookies.get(SESSION_COOKIE, ""))

    @app.middleware("http")
    async def guard(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        # Браузер сам ставит Origin на такие запросы, и чужой сайт его подделать не может.
        if request.method not in SAFE_METHODS and request.headers.get("origin") != settings.public_origin:
            return JSONResponse({"detail": "Запрос пришёл не с сайта академии"}, 403)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    def reading() -> Iterator[sqlite3.Connection]:
        with database.reading() as db:
            yield db

    Reading = Annotated[sqlite3.Connection, Depends(reading, scope="function")]

    def session_from(db: sqlite3.Connection, request: Request) -> Session | None:
        key = request.cookies.get(SESSION_COOKIE)
        return accounts.find_session(db, key) if key else None

    def required_session(db: sqlite3.Connection, request: Request) -> Session:
        session = session_from(db, request)
        if session is None:
            raise HTTPException(401, "Нужен вход")
        return session

    def reader(db: Reading, request: Request) -> Session:
        return required_session(db, request)

    Reader = Annotated[Session, Depends(reader, scope="function")]

    @contextmanager
    def changes(request: Request) -> Iterator[tuple[sqlite3.Connection, Session]]:
        """Запись от имени ученика.

        Это блок в теле адреса, а не Depends: части Depends идут в разных потоках, и запись, ждущая
        свободного потока, остановила бы все остальные.
        """
        with database.transaction() as db:
            yield db, required_session(db, request)

    def client_for(provider: str) -> OidcClient | WidgetClient:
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
            **({"mentor": True} if session and mentor else {}),
            **({"teacherVoice": True}
               if session and teacher and voice_open(db, session.user_id, settings.teacher_voice_users) else {}),
            "user": accounts.describe(db, session) if session else None,
            "courses": progress.load_courses(db, session.user_id, courses) if session else None,
            "demo": progress.load_demo(db, session.user_id) if session else None,
        }

    @app.post("/api/auth/{provider}/start")
    def start_login(provider: ProviderId, body: LoginStart, request: Request) -> Response:
        client = client_for(provider)
        return_to = body.returnTo if RETURN_PATTERN.fullmatch(body.returnTo) else "#/"
        attempt = Secrets.new()
        with database.transaction() as db:
            link_user_id = required_session(db, request).user_id if body.link else None
            browser_key = accounts.start_attempt(db, provider, attempt, return_to, link_user_id)
        if isinstance(client, WidgetClient):
            url = client.authorization_url(attempt.state)
        else:
            url = client.authorization_url(attempt)
        response = JSONResponse({"url": url})
        set_cookie(response, ATTEMPT_COOKIE, browser_key, accounts.ATTEMPT_LIFETIME)
        return response

    @app.get("/api/auth/telegram/widget")
    def telegram_widget(state: str = "") -> Response:
        client = client_for("telegram")
        if not isinstance(client, WidgetClient) or not STATE_PATTERN.fullmatch(state):
            return RedirectResponse(f"{settings.public_origin}/#/login/expired", 303)
        return HTMLResponse(client.page(state), headers=WIDGET_HEADERS)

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
        confirmed = None
        try:
            if isinstance(client, WidgetClient):
                # Всё, кроме state, прислал виджет, и всё это подписано.
                confirmed = client.confirm({name: value for name, value in request.query_params.items()
                                            if name != "state"})
                person = confirmed.person
            elif error or not code:
                return back(f"{failure_page}/cancelled")
            else:
                person = client.fetch_person(code, nonce=attempt.nonce, verifier=attempt.verifier)
        except LoginError as reason:
            log.warning("Вход через %s не удался: %s", provider, reason)
            return back(f"{failure_page}/failed")

        with database.transaction() as db:
            if confirmed and not accounts.use_signature(db, confirmed.signature, confirmed.expires_at):
                log.warning("Вход через telegram не удался: подпись уже использована")
                return back(f"{failure_page}/failed")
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
    def logout(request: Request) -> Response:
        with database.transaction() as db:
            accounts.close_session(db, request.cookies.get(SESSION_COOKIE, ""))
        return signed_out()

    @app.post("/api/logout-everywhere")
    def logout_everywhere(request: Request) -> Response:
        with changes(request) as (db, session):
            accounts.close_all_sessions(db, session.user_id)
        return signed_out()

    @app.delete("/api/account")
    def delete_account(request: Request) -> Response:
        with changes(request) as (db, session):
            accounts.delete_user(db, session.user_id)
        return signed_out()

    def signed_out() -> Response:
        response = Response(status_code=204)
        drop_cookie(response, SESSION_COOKIE)
        return response

    @app.post("/api/account/merge", status_code=204)
    def merge_accounts(request: Request) -> None:
        with changes(request) as (db, session):
            is_merged = accounts.merge(db, session, courses)
        if not is_merged:
            raise HTTPException(409, "Предложение объединить устарело")

    @app.delete("/api/account/merge", status_code=204)
    def cancel_merge(request: Request) -> None:
        with changes(request) as (db, session):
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

    def readable_material(db: sqlite3.Connection, request: Request, course: Course, item: str) -> Material:
        session = session_from(db, request)
        if session is None and item == "0.1" and item in course.lessons:
            return course.materials[item]
        return open_material(db, required_session(db, request), course, item)

    @app.get("/api/courses/{course}/materials/{item}")
    def read_material(course: KnownCourse, item: str, db: Reading, request: Request) -> Response:
        return Response(readable_material(db, request, course, item).public, media_type="application/json")

    @app.get("/api/courses/{course}/materials/{item}/scene")
    def read_scene(course: KnownCourse, item: str, db: Reading, request: Request) -> Response:
        material = readable_material(db, request, course, item)
        if material.scene is None:
            raise HTTPException(404)
        return Response(material.scene, media_type="application/json")

    @app.post("/api/courses/{course}/materials/{item}/mentor")
    def ask_mentor(course: KnownCourse, item: str, body: MentorRequest, request: Request) -> dict[str, str | None]:
        # До запроса в брокер отпускаем соединение. Доступ проверяем и при попадании в кэш.
        with database.reading() as db:
            material = open_material(db, required_session(db, request), course, item)
        if item not in course.lessons or body.step >= len(material.mentor_steps):
            raise HTTPException(404)
        answer = mentor.suggest(course.id, material, body.step, body.intent) if mentor else None
        return {"passage": answer}

    @app.post("/api/courses/{course}/materials/{item}/check")
    def check_answer(course: KnownCourse, item: str, body: Answer, db: Reading, session: Reader) -> dict[str, Any]:
        questions = open_material(db, session, course, item).questions
        if body.question >= len(questions):
            raise HTTPException(404)
        return questions[body.question].verdict(body.option)

    @app.post("/api/courses/{course}/materials/{item}/answers")
    def submit_answers(course: KnownCourse, item: str, body: Answers, request: Request) -> dict[str, Any]:
        with changes(request) as (db, session):
            material = open_material(db, session, course, item)
            if len(body.answers) != len(material.questions):
                raise HTTPException(409, "Вопросы изменились, обнови страницу")
            correct = progress.submit(db, session.user_id, course, material, body.answers)
            state = progress.load_course(db, session.user_id, course)
        return {"correct": correct, "total": len(material.questions), "passScore": material.pass_score, "course": state}

    @app.post("/api/courses/{course}/import")
    def import_data(course: KnownCourse, body: progress.BrowserData, request: Request) -> dict[str, bool]:
        with changes(request) as (db, session):
            is_demo_taken = progress.import_browser_data(db, session.user_id, course, body)
        return {"demoTaken": is_demo_taken}

    @app.put("/api/demo")
    def save_demo(body: progress.DemoUpdate, request: Request) -> Response:
        with changes(request) as (db, session):
            is_saved = progress.save_demo(db, session.user_id, body)
            demo = progress.load_demo(db, session.user_id)
        return JSONResponse(demo, 200 if is_saved else 409)

    return app


def create_app_from_env() -> FastAPI:
    return create_app(Settings.from_env(os.environ), httpx.Client(timeout=10, follow_redirects=False))
