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

    def count_correct(self, answers: Sequence[int]) -> int:
        return sum(question.correct == answer for question, answer in zip(self.questions, answers, strict=True))


@dataclass(frozen=True)
class Course:
    id: str
    materials: Mapping[str, Material]
    # Порядок прохождения.
    lessons: Sequence[str]
    # Итоговый тест -> последний урок его модуля.
    tests: Mapping[str, str]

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
    hidden = {"correct", "explainCorrect", "explainWrong"}
    public = {
        **{key: value for key, value in source.items() if key != "lastLesson"},
        "quiz": [{key: value for key, value in question.items() if key not in hidden} for question in questions],
    }
    return Material(
        id=source["id"],
        questions=[Question(item["correct"], item["explainCorrect"], item["explainWrong"]) for item in questions],
        pass_score=source["passScore"],
        public=json.dumps(public, ensure_ascii=False).encode(),
    )


def load_courses(path: Path) -> dict[str, Course]:
    content = json.loads(path.read_text("utf-8"))
    return {
        course: Course(
            id=course,
            materials={item["id"]: _material(item) for item in (*data["lessons"], *data["tests"])},
            lessons=[lesson["id"] for lesson in data["lessons"]],
            tests={test["id"]: test["lastLesson"] for test in data["tests"]},
        )
        for course, data in content.items()
    }
