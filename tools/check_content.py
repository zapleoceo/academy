"""Проверка уроков и тестов: python3 tools/check_content.py [каталог content]."""
from __future__ import annotations

import ast
import json
import operator
import re
import sys
import xml.etree.ElementTree as ET
from collections.abc import Callable
from pathlib import Path
from typing import Any

LESSONS_IN_MODULE = {0: 3, 1: 6, 2: 6, 6: 6, 7: 5}
MODULE_PASS_SCORE = 4
MAX_SAY_WORDS = 45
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
        r"(?:спроси|покажи|попроси)\w*\s+ИИ-наставник\w*",
    )
)
EQUALITY = re.compile(r"([\d(−][\d .,₸%()×÷+−]*[×÷+−][\d .,₸%()×÷+−]*)= *(−?\d+(?:,\d+)?)( ?%)?")
SYMBOLS = str.maketrans({"×": "*", "÷": "/", "−": "-", ",": ".", " ": None, "₸": None})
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
    shown = {n.translate(SYMBOLS) for n in re.findall(r"(?<!\w)[-−]?\d+(?:[.,]\d+)?", join_digits(body))}
    for item in checks:
        try:
            expected = item["equals"]
            actual = calculate(item["expr"])
            if abs(actual - expected) > item.get("tolerance", 1e-9):
                errors.append(f"{item['expr']} = {actual}, а указано {expected}")
        except (ArithmeticError, AttributeError, KeyError, SyntaxError, TypeError, ValueError) as error:
            errors.append(f"проверка {item}: {error!r}")
        else:
            errors += [] if str(expected) in shown else [f"результат {expected} не встречается в тексте"]
    return errors


def check_equalities(text: str) -> list[str]:
    errors: list[str] = []
    for match in EQUALITY.finditer(join_digits(text)):
        expr = re.sub(r"(\d+(?:\.\d+)?)%", r"(\1/100)", match[1].translate(SYMBOLS))
        shown = match[2].translate(SYMBOLS)
        half_step = 0.5 * 10 ** -len(shown.partition(".")[2]) + 1e-9
        try:
            actual = calculate(expr)
        except (ArithmeticError, SyntaxError, ValueError) as error:
            errors.append(f"не разобрано равенство «{match[0]}»: {error}")
            continue
        if all(abs(value - float(shown)) > half_step for value in ([actual, actual * 100] if match[3] else [actual])):
            errors.append(f"неверное равенство «{match[0]}»: получается {actual:g}")
    return errors


def check_text(text: str, checks: list[Any], allowed: list[str]) -> list[str]:
    errors = check_equalities(text) + check_numbers(checks, text)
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
    if header["id"] != lesson_id or header.get("module") != int(lesson_id[0]):
        errors.append("id или module не совпадает с именем файла")
    if type(header.get("minutes")) is not int or not 5 <= header["minutes"] <= 12:
        errors.append("minutes должно быть целым от 5 до 12")
    if header.get("open") is not (True if lesson_id == OPEN_LESSON else None):
        errors.append(f"open: true допустимо и обязательно только у {OPEN_LESSON}")
    for source in header["sources"]:
        line = f"{source.get('url')} {source.get('checked')}" if isinstance(source, dict) else ""
        if not re.fullmatch(r"https://\S+ \d{4}-\d\d-\d\d", line):
            errors.append(f"источник без https-адреса или даты проверки: {source}")
    words = len(re.findall(r"\w+(?:[-.,]\w+)*", join_digits(body)))
    if not MIN_WORDS <= words <= MAX_WORDS:
        errors.append(f"слов {words}, нужно {MIN_WORDS}–{MAX_WORDS}")
    headings = re.findall(r"^## (.+)$", body, re.MULTILINE)
    errors += [f"нет раздела «{s}»" for s in SECTIONS if not any(h.startswith(s) for h in headings)]
    texts = [body, *(header[field] for field in TEXT_FIELDS)]
    return errors + check_text("\n".join(texts), header["checks"], header["scam_examples"])


def check_quiz(path: Path, quiz_id: str, count: int, pass_score: int | None) -> list[str]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not all(isinstance(data.get(f), list) for f in ("questions", "checks")):
        return ["нужен объект со списками questions и checks"]
    errors: list[str] = []
    if (data.get("id"), data.get("pass_score"), len(data["questions"])) != (quiz_id, pass_score, count):
        errors.append(f"нужны id {quiz_id}, pass_score {pass_score} и {count} вопросов")
    texts: list[str] = []
    for number, item in enumerate(data["questions"], 1):
        item = item if isinstance(item, dict) else {}
        options, correct = item.get("options"), item.get("correct")
        fields = [item.get(field) for field in QUESTION_TEXTS]
        fields += options if isinstance(options, list) and len(options) > 1 else [None]
        if not all(isinstance(value, str) and value.strip() for value in fields):
            errors.append(f"вопрос {number}: не хватает текста или вариантов")
            continue
        if len(set(options)) != len(options):
            errors.append(f"вопрос {number}: варианты повторяются")
        if type(correct) is not int or not 0 <= correct < len(options):
            errors.append(f"вопрос {number}: неверный индекс correct")
        texts += fields
    return errors + check_text("\n".join(texts), data["checks"], data.get("scam_examples", []))


def strings(value: Any) -> list[str]:
    if isinstance(value, dict):
        return [text for item in value.values() for text in strings(item)]
    if isinstance(value, list):
        return [text for item in value for text in strings(item)]
    return [value] if isinstance(value, str) else []


def check_steps(path: Path) -> list[str]:
    """Ведущий говорит коротко, а равенства и формулировки проверяются как в уроке."""
    data = json.loads(path.read_text(encoding="utf-8"))
    steps = data.get("steps")
    if not isinstance(steps, list) or not steps:
        return ["нужен непустой список steps"]
    errors = [
        f"шаг {number}: в реплике {words} слов, нужно не больше {MAX_SAY_WORDS}"
        for number, step in enumerate(steps, 1)
        if (words := len(re.findall(r"\w+(?:[-.,]\w+)*", join_digits(step.get("say", ""))))) > MAX_SAY_WORDS
    ]
    return errors + check_text("\n".join(strings(steps)), [], data.get("scam_examples", []))


def check_image(path: Path, lessons_dir: Path) -> list[str]:
    if path.suffix != ".svg" or not (lessons_dir / f"{path.stem}.md").is_file():
        return ["картинка без урока: имя должно быть <номер урока>.svg"]
    try:
        svg = ET.parse(path).getroot()
    except ET.ParseError as error:
        return [f"SVG не читается: {error}"]
    errors = [] if (svg.findtext("{*}title") or "").strip() else ["нет описания картинки в <title>"]
    if not re.fullmatch(r"0 0 \d+ \d+", svg.get("viewBox", "")):
        errors.append('нужен viewBox="0 0 ширина высота" в целых числах')
    return errors + check_text("\n".join(svg.itertext()), [], [])


def run(path: Path, check: Callable[..., list[str]], *args: Any) -> bool:
    try:
        errors = check(path, *args)
    except (OSError, ValueError) as error:
        errors = [str(error)]
    print(f"{'FAIL' if errors else 'OK  '} {path.name}", *(f"     - {e}" for e in errors), sep="\n")
    return not errors


def main() -> int:
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "content"
    lessons = [f"{module}.{n}" for module, count in LESSONS_IN_MODULE.items() for n in range(1, count + 1)]
    results = [run(root / "lessons" / f"{i}.md", check_lesson, i) for i in lessons]
    quizzes = [(i, 3, None) for i in lessons]
    quizzes += [(f"module-{module}", 5, MODULE_PASS_SCORE) for module in LESSONS_IN_MODULE]
    results += [run(root / "quiz" / f"{name}.json", check_quiz, name, *rest) for name, *rest in quizzes]
    steps = sorted((root / "steps").glob("*.json"))
    results += [run(path, check_steps) for path in steps]
    images = sorted((root / "images").iterdir()) if (root / "images").is_dir() else []
    results += [run(path, check_image, root / "lessons") for path in images]
    print(f"Итог: {sum(results)} из {len(results)} файлов без ошибок")
    return 0 if all(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
