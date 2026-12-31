"""Уроки и тесты курсов. Файл готовит web/content-plugin/export.ts при сборке образа."""
from __future__ import annotations

import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class Question:
    correct: int
    explain_correct: str
    explain_wrong: str

    def verdict(self, option: int) -> dict[str, Any]:
        text = self.explain_correct if option == self.correct else self.explain_wrong
        return {"correct": self.correct, "explanation": text}


@dataclass(frozen=True)
class Material:
    """Урок «1.2» или итоговый тест «module-1»."""

    id: str
    questions: Sequence[Question]
    pass_score: int
    # Готовый ответ ученику. Верных вариантов и пояснений в нём нет.
    public: bytes
    mentor_steps: tuple[str, ...] = ()
    scene: bytes | None = None
    minutes: int | None = None
    title: str = ""
    goal: str = ""

    def count_correct(self, answers: Sequence[int]) -> int:
        return sum(question.correct == answer for question, answer in zip(self.questions, answers, strict=True))


def plain(text: str) -> str:
    """Неразрывные пробелы в суммах на сравнение ответов не влияют."""
    return " ".join(text.split())


@dataclass(frozen=True)
class Topic:
    id: str
    # Урок, с которого начать, если тема незнакома.
    opens: str
    answer: str
    control: str


@dataclass(frozen=True)
class Placement:
    """Подбор урока по вопросам с вариантами. Правило то же, что в web/src/course/qualification.ts."""

    version: str
    topics: Sequence[Topic]
    all_known_opens: str
    max_controls: int

    def levels(self, answers: Mapping[str, tuple[str, bool]]) -> dict[str, str]:
        """Ответы: тема -> текст варианта и был ли это контрольный вопрос. Лишние контрольные не считаются."""
        levels = {}
        controls = 0
        for topic in self.topics:
            if topic.id not in answers:
                continue
            text, is_control = answers[topic.id]
            controls += is_control
            is_right = plain(text) == (topic.control if is_control else topic.answer)
            levels[topic.id] = "yes" if is_right and not (is_control and controls > self.max_controls) else "no"
        return levels

    def start_lesson(self, levels: Mapping[str, str]) -> str:
        """Первая тема без «да» определяет урок."""
        return next((topic.opens for topic in self.topics if levels.get(topic.id) != "yes"), self.all_known_opens)


@dataclass(frozen=True)
class Course:
    id: str
    materials: Mapping[str, Material]
    # Порядок прохождения.
    lessons: Sequence[str]
    # Итоговый тест -> последний урок его модуля.
    tests: Mapping[str, str]
    placement: Placement

    def open_items(self, passed: frozenset[str], start_lesson: str | None) -> frozenset[str]:
        """Открыт первый урок, всё до урока из квалификации включительно и то, что идёт за пройденным.

        Итоговый тест открывается так же, как урок сразу после последнего урока модуля.
        """
        start = self.lessons.index(start_lesson) if start_lesson in self.lessons else 0
        position = {lesson: index for index, lesson in enumerate(self.lessons)}
        lessons = {
            lesson
            for lesson, index in position.items()
            if index <= start or lesson in passed or self.lessons[index - 1] in passed
        }
        tests = {test for test, last in self.tests.items() if position[last] < start or last in passed}
        return frozenset(lessons | tests)


def _material(source: dict[str, Any]) -> Material:
    questions = source["quiz"]
    meta = source.get("meta")
    minutes = meta.get("minutes") if isinstance(meta, dict) else None
    hidden = {"correct", "explainCorrect", "explainWrong"}
    public = {
        **{key: value for key, value in source.items() if key not in {"lastLesson", "mentorSteps", "steps"}},
        "quiz": [{key: value for key, value in question.items() if key not in hidden} for question in questions],
    }
    return Material(
        id=source["id"],
        scene=json.dumps({"steps": source["steps"], "quiz": public["quiz"]}, ensure_ascii=False).encode()
        if source.get("steps") else None,
        mentor_steps=tuple(f"{step['title']} {step['say']}" for step in source.get("mentorSteps", [])),
        questions=[Question(item["correct"], item["explainCorrect"], item["explainWrong"]) for item in questions],
        pass_score=source["passScore"],
        public=json.dumps(public, ensure_ascii=False).encode(),
        minutes=minutes if type(minutes) is int and minutes > 0 else None,
        title=meta["title"] if isinstance(meta, dict) and isinstance(meta.get("title"), str) else "",
        goal=meta["goal"] if isinstance(meta, dict) and isinstance(meta.get("goal"), str) else "",
    )


def _placement(source: dict[str, Any], lessons: Sequence[str]) -> Placement:
    topics = [
        Topic(item["id"], item["opens"], plain(item["answer"]), plain(item["control"])) for item in source["topics"]
    ]
    unknown = {source["allKnownOpens"], *(topic.opens for topic in topics)} - set(lessons)
    if unknown:
        raise ValueError(f"Подбор урока открывает уроки, которых нет: {sorted(unknown)}")
    return Placement(f"quick-{source['version']}", topics, source["allKnownOpens"], source["maxControls"])


def load_courses(path: Path) -> dict[str, Course]:
    content = json.loads(path.read_text("utf-8"))
    return {
        course: Course(
            id=course,
            materials={item["id"]: _material(item) for item in (*data["lessons"], *data["tests"])},
            lessons=[lesson["id"] for lesson in data["lessons"]],
            tests={test["id"]: test["lastLesson"] for test in data["tests"]},
            placement=_placement(data["placement"], [lesson["id"] for lesson in data["lessons"]]),
        )
        for course, data in content.items()
    }
