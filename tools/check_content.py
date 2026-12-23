"""Проверка уроков и тестов: python3 tools/check_content.py [каталог content]."""
from __future__ import annotations

import ast
import json
import operator
import re
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

LESSONS = ("0.1", "0.2", "0.3", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6")
MODULE_QUIZZES: dict[int, int | None] = {0: None, 2: 4}
OPEN_LESSON = "0.1"
MIN_WORDS, MAX_WORDS = 600, 900
TEXT_FIELDS = ("id", "title", "goal", "image_brief", "task")
LIST_FIELDS = ("sources", "unverified", "checks", "scam_examples")
SECTIONS = ("Простыми словами", "Пример", "Типичная ошибка", "Задание", "Вывод")
QUESTION_TEXTS = ("question", "explain_correct", "explain_wrong")
FORBIDDEN = tuple(
    re.compile(pattern, re.IGNORECASE)
    for pattern in (
        r"гарант\w*",
        r"без(?:\s+\w+)?\s+риск\w*",
        r"безрисков\w*",
        r"пополн(?:и|ите|яй|яйте)\b",
        r"(?:внеси|внесите)\s+(?:депозит|деньги)",
        r"(?:удво|утро)(?:им|ите|ишь|ить)\w*",
        r"точно\s+заработа\w*",
        r"пассивн\w+\s+доход\w*",
    )
)
OPERATORS: dict[type[ast.operator], Callable[[float, float], float]] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Pow: operator.pow,
}


def parse_lesson(text: str) -> tuple[dict[str, Any], str]:
    match = re.match(r"---\n(.*?)\n---\n(.*)", text, re.DOTALL)
    if not match:
        raise ValueError("нет YAML-шапки между строками ---")
    header: dict[str, Any] = {}
    key = ""
    for line in match[1].splitlines():
        if line.startswith("  - ") and isinstance(header.get(key), list):
            header[key].append(json.loads(line[4:]))
            continue
        field = re.fullmatch(r"([a-z_]+):(?: (.+))?", line)
        if not field or field[1] in header:
            raise ValueError(f"непонятная или повторная строка шапки: {line}")
        key = field[1]
        header[key] = json.loads(field[2]) if field[2] else []
    return header, match[2]


def calculate(expr: str) -> float:
    def visit(node: ast.AST) -> float:
        if isinstance(node, ast.Constant) and type(node.value) in (int, float):
            return node.value
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub):
            return -visit(node.operand)
        if isinstance(node, ast.BinOp) and type(node.op) in OPERATORS:
            left, right = visit(node.left), visit(node.right)
            if isinstance(node.op, ast.Pow) and (abs(left) > 1000 or abs(right) > 100):
                raise ValueError("слишком большая степень")
            return OPERATORS[type(node.op)](left, right)
        raise ValueError(f"недопустимый элемент выражения: {type(node).__name__}")

    if len(expr) > 200:
        raise ValueError("слишком длинное выражение")
    return visit(ast.parse(expr, mode="eval").body)


def join_digits(text: str) -> str:
    return re.sub(r"(?<=\d)[ \u00a0\u202f](?=\d{3}(?!\d))", "", text)


def check_numbers(checks: list[Any], body: str) -> list[str]:
    errors: list[str] = []
    found = re.findall(r"(?<!\w)[-−]?\d+(?:[.,]\d+)?", join_digits(body))
    shown = {number.replace(",", ".").replace("−", "-") for number in found}
    for item in checks:
        try:
            expected = item["equals"]
            actual = calculate(item["expr"])
            tolerance = item.get("tolerance", 1e-9)
            if abs(actual - expected) > tolerance:
                errors.append(f"{item['expr']} = {actual}, а указано {expected}")
        except (ArithmeticError, AttributeError, KeyError, SyntaxError, TypeError, ValueError) as error:
            errors.append(f"проверка {item}: {error!r}")
            continue
        if str(expected) not in shown:
            errors.append(f"результат {expected} не встречается в тексте")
    return errors


def check_wording(text: str, allowed: list[str]) -> list[str]:
    errors: list[str] = []
    for phrase in allowed:
        if phrase not in text:
            errors.append(f"разрешённой цитаты обмана нет в тексте: {phrase}")
        text = text.replace(phrase, " ")
    errors += [f"запрещённая формулировка: {m[0]}" for p in FORBIDDEN for m in p.finditer(text)]
    if re.search(r"(?<!ии-)\bнаставни", text, re.IGNORECASE):
        errors.append("наставник назван без пометки «ИИ-»")
    return errors


def check_lesson(path: Path, lesson_id: str) -> list[str]:
    header, body = parse_lesson(path.read_text(encoding="utf-8"))
    errors = [f"пустое поле {f}" for f in TEXT_FIELDS if not isinstance(header.get(f), str) or not header[f].strip()]
    errors += [f"поле {f} должно быть списком" for f in LIST_FIELDS if not isinstance(header.get(f), list)]
    if errors:
        return errors
    if header["id"] != lesson_id or header.get("module") != int(lesson_id.split(".")[0]):
        errors.append("id или module не совпадает с именем файла")
    if type(header.get("minutes")) is not int or not 5 <= header["minutes"] <= 12:
        errors.append("minutes должно быть целым от 5 до 12")
    if header.get("open") is not (True if lesson_id == OPEN_LESSON else None):
        errors.append(f"open: true допустимо и обязательно только у {OPEN_LESSON}")
    for source in header["sources"]:
        if not isinstance(source, dict) or not str(source.get("url", "")).startswith("https://"):
            errors.append(f"источник без https-адреса: {source}")
        elif not re.fullmatch(r"\d{4}-\d\d-\d\d", str(source.get("checked", ""))):
            errors.append(f"источник без даты проверки: {source['url']}")
    words = len(re.findall(r"\w+(?:[-.,]\w+)*", join_digits(body)))
    if not MIN_WORDS <= words <= MAX_WORDS:
        errors.append(f"слов {words}, нужно {MIN_WORDS}–{MAX_WORDS}")
    headings = re.findall(r"^## (.+)$", body, re.MULTILINE)
    errors += [f"нет раздела «{s}»" for s in SECTIONS if not any(h.startswith(s) for h in headings)]
    texts = [body, *(header[field] for field in TEXT_FIELDS)]
    errors += check_wording("\n".join(texts), header["scam_examples"])
    return errors + check_numbers(header["checks"], body)


def check_quiz(path: Path, quiz_id: str, count: int, pass_score: int | None) -> list[str]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("questions"), list):
        return ["нужен объект со списком questions"]
    errors: list[str] = []
    if data.get("id") != quiz_id:
        errors.append("id не совпадает с именем файла")
    if data.get("pass_score") != pass_score:
        errors.append(f"pass_score должен быть {pass_score}")
    if len(data["questions"]) != count:
        errors.append(f"вопросов {len(data['questions'])}, нужно {count}")
    texts: list[str] = []
    for number, item in enumerate(data["questions"], 1):
        if not isinstance(item, dict):
            errors.append(f"вопрос {number}: не объект")
            continue
        options, correct = item.get("options"), item.get("correct")
        fields = [item.get(field) for field in QUESTION_TEXTS]
        if not isinstance(options, list) or len(options) < 2:
            errors.append(f"вопрос {number}: нужно не меньше двух вариантов")
            continue
        if not all(isinstance(value, str) and value.strip() for value in fields + options):
            errors.append(f"вопрос {number}: пустой или нетекстовый элемент")
            continue
        if len(set(options)) != len(options):
            errors.append(f"вопрос {number}: варианты повторяются")
        if type(correct) is not int or not 0 <= correct < len(options):
            errors.append(f"вопрос {number}: неверный индекс correct")
        texts += fields + options
    return errors + check_wording("\n".join(texts), data.get("scam_examples", []))


def run(path: Path, check: Callable[..., list[str]], *args: Any) -> bool:
    try:
        errors = check(path, *args)
    except (OSError, ValueError) as error:
        errors = [str(error)]
    print(f"{'FAIL' if errors else 'OK  '} {path.name}", *(f"     - {e}" for e in errors), sep="\n")
    return not errors


def main() -> int:
    default = Path(__file__).resolve().parent.parent / "content"
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else default
    results = [run(root / "lessons" / f"{i}.md", check_lesson, i) for i in LESSONS]
    results += [run(root / "quiz" / f"{i}.json", check_quiz, i, 3, None) for i in LESSONS]
    for module, score in MODULE_QUIZZES.items():
        name = f"module-{module}"
        results.append(run(root / "quiz" / f"{name}.json", check_quiz, name, 5, score))
    print(f"Итог: {sum(results)} из {len(results)} файлов без ошибок")
    return 0 if all(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
