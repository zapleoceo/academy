"""Прогресс, квалификация и демосчёт ученика. Все функции работают внутри чужой транзакции."""
from __future__ import annotations

import json
import sqlite3
import time
from collections.abc import Mapping, Sequence
from typing import Annotated, Any, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .courses import Course, Material

Count = Annotated[int, Field(ge=0, le=1000)]
Item = Annotated[str, Field(pattern=r"^(\d{1,2}\.\d{1,2}|module-\d{1,2})$")]
Topic = Annotated[str, Field(pattern=r"^\d{1,2}\.\d{1,2}$")]
Seed = Annotated[int, Field(ge=-(2**53), le=2**53)]
AnswerList = Annotated[list[Annotated[int, Field(ge=0, le=100)]], Field(max_length=100)]


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class BrowserResult(Payload):
    correct: Count
    total: Count
    # Ответов нет у прогресса, накопленного до появления входа.
    answers: AnswerList | None = None

    @model_validator(mode="after")
    def check_total(self) -> Self:
        if self.correct > self.total:
            raise ValueError("верных ответов больше, чем вопросов")
        return self


class TopicAnswer(Payload):
    """Выбранный вариант в подборе урока. Верен ли он, решает сервер."""

    text: Annotated[str, Field(max_length=200)]
    isControl: bool = False


class DemoAccount(Payload):
    balance: Annotated[float, Field(ge=0, le=1e15, allow_inf_nan=False)]
    deals: Annotated[int, Field(ge=0, le=2**53)]
    profitable: Annotated[int, Field(ge=0, le=2**53)]
    playedSeeds: Annotated[list[Seed], Field(max_length=1000)]

    @model_validator(mode="after")
    def check_deals(self) -> Self:
        if self.profitable > self.deals:
            raise ValueError("прибыльных сделок больше, чем всех")
        return self


class DemoUpdate(Payload):
    """version: какую версию счёта ученик видел, когда менял его. 0: счёта на сервере ещё нет."""

    version: Annotated[int, Field(ge=0)]
    account: DemoAccount


class BrowserData(Payload):
    results: Annotated[dict[Item, BrowserResult], Field(max_length=500)]
    demo: DemoAccount | None
    # Ответы на вопросы подбора урока. None: ученик его не проходил.
    placement: Annotated[dict[Topic, TopicAnswer], Field(max_length=100)] | None = None


def open_items(db: sqlite3.Connection, user_id: str, course: Course) -> frozenset[str]:
    passed = db.execute(
        "SELECT item FROM results WHERE user_id = ? AND course = ? AND passed = 1", (user_id, course.id)
    ).fetchall()
    return course.open_items(frozenset(row["item"] for row in passed), _start_lesson(db, user_id, course))


def lesson_summary(db: sqlite3.Connection, user_id: str, course: Course, lesson: str) -> dict[str, Any]:
    """Что сервер знает об успехах ученика в уроке. Ответов и личных данных здесь нет."""
    rows = {row["item"]: row for row in db.execute(
        "SELECT item, correct, total, passed FROM results WHERE user_id = ? AND course = ?", (user_id, course.id))}
    result = rows.get(lesson)
    return {
        "quiz": {"correct": result["correct"], "total": result["total"], "passed": bool(result["passed"])}
        if result else "ученик ещё не отвечал на вопросы урока",
        "lessons_passed": sum(1 for item in course.lessons if item in rows and rows[item]["passed"]),
        "lessons_total": len(course.lessons),
    }


def _start_lesson(db: sqlite3.Connection, user_id: str, course: Course) -> str | None:
    row = db.execute(
        "SELECT start_lesson FROM qualifications WHERE user_id = ? AND course = ?", (user_id, course.id)
    ).fetchone()
    return row["start_lesson"] if row else None


def submit(db: sqlite3.Connection, user_id: str, course: Course, material: Material, answers: Sequence[int]) -> int:
    """Единственное место, где урок становится пройденным: по ответам, которые проверил сервер.

    Повтор не ухудшает результат и не отбирает зачёт; тест с другим числом вопросов заменяет старый счёт.
    """
    correct = material.count_correct(answers)
    db.execute(
        """INSERT INTO results VALUES (:user, :course, :item, :correct, :total, :passed)
           ON CONFLICT DO UPDATE SET
             correct = CASE WHEN excluded.total = total THEN max(excluded.correct, correct) ELSE excluded.correct END,
             total = excluded.total,
             passed = max(excluded.passed, passed)""",
        {"user": user_id, "course": course.id, "item": material.id, "correct": correct,
         "total": len(material.questions), "passed": int(correct >= material.pass_score)},
    )
    return correct


def _combine(
    db: sqlite3.Connection, user_id: str, course: str, item: str, correct: int, total: int, passed: int
) -> None:
    """При слиянии неизвестно, что новее, поэтому остаётся большая доля верных ответов."""
    db.execute(
        """INSERT INTO results VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT DO UPDATE SET
             correct = iif(excluded.correct * total > correct * excluded.total, excluded.correct, correct),
             total = iif(excluded.correct * total > correct * excluded.total, excluded.total, total),
             passed = max(excluded.passed, passed)""",
        (user_id, course, item, correct, total, passed),
    )


def record_qualification(
    db: sqlite3.Connection, user_id: str, course: Course, *, version: str, start_lesson: str, levels: Mapping[str, str]
) -> None:
    """Итог квалификации: уровень по темам и урок, до которого всё открыто. Новая заменяет прежнюю.

    Урок всегда выбирает сервер по проверенным ответам. Адреса, по которому ученик сам ставит себе уровень, нет.
    """
    if start_lesson not in course.lessons:
        raise ValueError(f"В курсе {course.id} нет урока {start_lesson}")
    db.execute(
        "INSERT OR REPLACE INTO qualifications VALUES (?, ?, ?, ?, ?, ?)",
        (user_id, course.id, version, start_lesson, json.dumps(dict(levels), ensure_ascii=False), int(time.time())),
    )


def import_placement(
    db: sqlite3.Connection, user_id: str, course: Course, answers: Mapping[str, TopicAnswer]
) -> None:
    """Проверяет ответы гостя заново. Открытое раньше не закрывается: остаётся более поздний урок."""
    levels = course.placement.levels({topic: (answer.text, answer.isControl) for topic, answer in answers.items()})
    start_lesson = course.placement.start_lesson(levels)
    current = _start_lesson(db, user_id, course)
    if current in course.lessons and course.lessons.index(current) >= course.lessons.index(start_lesson):
        return
    record_qualification(
        db, user_id, course, version=course.placement.version, start_lesson=start_lesson, levels=levels
    )


def save_demo(db: sqlite3.Connection, user_id: str, update: DemoUpdate) -> bool:
    """False: счёт успели изменить на другом устройстве."""
    account = update.account
    values = {"user": user_id, "seen": update.version, "deals": account.deals, "account": account.model_dump_json()}
    if update.version == 0:
        query = "INSERT INTO demo_accounts VALUES (:user, 1, :deals, :account) ON CONFLICT DO NOTHING"
    else:
        query = """UPDATE demo_accounts SET version = version + 1, deals = :deals, account = :account
                   WHERE user_id = :user AND version = :seen"""
    return db.execute(query, values).rowcount == 1


def import_browser_data(db: sqlite3.Connection, user_id: str, course: Course, data: BrowserData) -> bool:
    """Повторный вызов безопасен. False: на сервере уже есть свой демосчёт, счёт из браузера не взят.

    Готовому счёту из браузера сервер не верит: он виден ученику, но уроков не открывает.
    Засчитываются только ответы, и только в открытых уроках, поэтому сначала подбор урока, потом порядок курса.
    """
    if data.placement is not None:
        import_placement(db, user_id, course, data.placement)
    for item, result in data.results.items():
        _combine(db, user_id, course.id, item, result.correct, result.total, 0)
    for item in (*course.lessons, *course.tests):
        answers = data.results[item].answers if item in data.results else None
        material = course.materials[item]
        if answers and len(answers) == len(material.questions) and item in open_items(db, user_id, course):
            submit(db, user_id, course, material, answers)
    return data.demo is None or save_demo(db, user_id, DemoUpdate(version=0, account=data.demo))


def _lesson_place(course: Course | None, qualification: sqlite3.Row) -> tuple[int, int]:
    lesson = qualification["start_lesson"]
    place = course.lessons.index(lesson) if course and lesson in course.lessons else -1
    return place, qualification["taken_at"]


def merge(db: sqlite3.Connection, courses: Mapping[str, Course], *, source: str, target: str) -> None:
    for row in db.execute("SELECT * FROM results WHERE user_id = ?", (source,)).fetchall():
        _combine(db, target, row["course"], row["item"], row["correct"], row["total"], row["passed"])
    # Из двух квалификаций остаётся та, что открыла больше уроков, даже если она старше.
    qualifications = {
        (row["user_id"], row["course"]): row
        for row in db.execute("SELECT * FROM qualifications WHERE user_id IN (?, ?)", (source, target)).fetchall()
    }
    for (user_id, course_id), row in qualifications.items():
        own = qualifications.get((target, course_id))
        course = courses.get(course_id)
        if user_id == source and (own is None or _lesson_place(course, row) > _lesson_place(course, own)):
            db.execute(
                "INSERT OR REPLACE INTO qualifications VALUES (?, ?, ?, ?, ?, ?)",
                (target, course_id, row["version"], row["start_lesson"], row["levels"], row["taken_at"]),
            )
    # Из двух демосчетов остаётся тот, где больше сделок.
    db.execute(
        """INSERT INTO demo_accounts SELECT ?, version, deals, account FROM demo_accounts WHERE user_id = ?
           ON CONFLICT DO UPDATE SET version = max(version, excluded.version) + 1, deals = excluded.deals,
             account = excluded.account
           WHERE excluded.deals > deals""",
        (target, source),
    )


def load_demo(db: sqlite3.Connection, user_id: str) -> dict[str, Any]:
    row = db.execute("SELECT version, account FROM demo_accounts WHERE user_id = ?", (user_id,)).fetchone()
    if row is None:
        return {"version": 0, "account": None}
    return {"version": row["version"], "account": json.loads(row["account"])}


def load_course(db: sqlite3.Connection, user_id: str, course: Course) -> dict[str, Any]:
    results = db.execute(
        "SELECT item, correct, total, passed FROM results WHERE user_id = ? AND course = ?", (user_id, course.id)
    ).fetchall()
    qualification = db.execute(
        "SELECT * FROM qualifications WHERE user_id = ? AND course = ?", (user_id, course.id)
    ).fetchone()
    return {
        "results": {
            row["item"]: {"correct": row["correct"], "total": row["total"], "passed": bool(row["passed"])}
            for row in results
        },
        "open": sorted(open_items(db, user_id, course)),
        "qualification": {
            "version": qualification["version"],
            "startLesson": qualification["start_lesson"],
            "levels": json.loads(qualification["levels"]),
            "takenAt": qualification["taken_at"],
        } if qualification else None,
    }


def load_courses(db: sqlite3.Connection, user_id: str, courses: Mapping[str, Course]) -> dict[str, Any]:
    return {course.id: load_course(db, user_id, course) for course in courses.values()}
