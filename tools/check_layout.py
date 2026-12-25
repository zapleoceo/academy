"""Проверка раскладки интерактивных уроков в Chromium: каждый шаг до и после ответа, во всех окнах.

    pip install playwright && playwright install chromium
    cd web && npm run build && python ../tools/check_layout.py [--lessons 1.2,1.3] [--sizes 1024x768] [--shots ПАПКА]

Ищет элементы, которые вылезли за окно, за сцену или за свою коробку, закрытую главную кнопку, срезанную реплику
и кнопки, которые при переходе по Tab прячутся под нижнюю панель.
"""
from __future__ import annotations

import argparse
import json
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import TextIOWrapper
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
STEPS = ROOT / "content" / "steps"
SIZES = (
    "390x664,390x844,1024x768,1100x800,1180x820,1200x800,1280x720,1280x1024,1366x650,1366x768,1440x900,1920x1080"
)
STORE = "shag-k-rynku:v1:course"
HUGE = "99999999"

FIND = """() => {
  const found = new Set(), width = document.documentElement.clientWidth, box = (e) => e.getBoundingClientRect();
  const name = (e) => `${e.tagName.toLowerCase()}.${e.className.baseVal ?? e.className} «${(e.textContent || '').trim().slice(0, 30)}»`;
  if (document.documentElement.scrollWidth > width + 1) found.add(`страница шире окна на ${document.documentElement.scrollWidth - width}`);
  const scene = document.querySelector('.scene');
  // На телефоне у сцены нет своей коробки: display: contents.
  const limit = box(scene).width ? box(scene).right : width;
  for (const e of document.querySelectorAll('.play *')) {
    const r = box(e);
    // Части рисунка обрезает его рамка, если рисунку не разрешено выходить наружу.
    const drawing = e.ownerSVGElement;
    if (drawing && getComputedStyle(drawing).overflow !== 'visible') continue;
    if (!r.width || !r.height || e.closest('.shower, .visually-hidden, .shop-window, .jar, .play-top svg')) continue;
    if (r.right > width + 1 || r.left < -1) found.add(`за окном на ${Math.round(Math.max(r.right - width, -r.left))}: ${name(e)}`);
    else if (scene.contains(e) && r.right > limit + 1) found.add(`за сценой на ${Math.round(r.right - limit)}: ${name(e)}`);
  }
  const texts = document.createTreeWalker(document.querySelector('.play'), NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const parent = texts.currentNode.parentElement;
    if (!texts.currentNode.data.trim() || parent.closest('.shower, .visually-hidden, svg, option')) continue;
    const range = document.createRange();
    range.selectNodeContents(texts.currentNode);
    const r = box(range);
    if (!r.width) continue;
    for (let e = parent; e && !e.matches('.play'); e = e.parentElement) {
      if (/inline|contents/.test(getComputedStyle(e).display) && !/inline-/.test(getComputedStyle(e).display)) continue;
      const b = box(e), extra = Math.max(r.right - b.right, b.left - r.left);
      if (extra > 1.5) { found.add(`текст шире коробки на ${Math.round(extra)}: ${name(parent)} в ${e.className || e.tagName}`); break; }
    }
  }
  const till = box(document.querySelector('.till')), next = document.querySelector('.till-next');
  if (next) {
    const r = box(next), x = r.left + r.width / 2;
    if (![r.top + 4, r.bottom - 4].every((y) => next.contains(document.elementFromPoint(x, y)))) found.add('главная кнопка закрыта или вне экрана');
  }
  const tape = box(document.querySelector('.host-tape')), said = box(document.querySelector('.host-tape p'));
  if (said.bottom > tape.bottom + 1) found.add(`реплика срезана на ${Math.round(said.bottom - tape.bottom)}`);
  if (width >= 1024 && tape.bottom > till.top + 1 && scrollY === 0) found.add('реплика под нижней панелью');
  return [...found];
}"""

FOCUS = """() => {
  const e = document.activeElement;
  if (!e || !e.closest('.scene') || e.tagName === 'H1') return null;
  const r = e.getBoundingClientRect(), till = document.querySelector('.till').getBoundingClientRect().top;
  if (r.height > till || (r.bottom <= till + 1 && r.top >= -1)) return null;
  return `Tab: «${(e.textContent || e.id || e.className).slice(0, 30)}» ${Math.round(r.top)}..${Math.round(r.bottom)}, панель с ${Math.round(till)}`;
}"""


class Files(SimpleHTTPRequestHandler):
    def log_message(self, *args: object) -> None:
        pass


class Server(ThreadingHTTPServer):
    # Обычной очереди из пяти соединений странице с картинками мало.
    request_queue_size = 256
    daemon_threads = True

    def handle_error(self, *args: object) -> None:
        """Браузер обрывает лишние загрузки при смене страницы: это не ошибка."""


def answers(page: Page, step: dict, quiz: list[dict]):
    """Проводит шаг по всем заметным состояниям и называет каждое."""
    kind, main = step["kind"], page.locator(".till-next")
    if kind == "guess":
        for key in ("Home", "End"):
            page.locator(".coin-slider").press(key)
            yield key
        main.click()
    elif kind == "mark":
        page.locator(".paper-row").first.click()
        page.locator(".paper-row").last.click()
        main.click()
    elif kind == "sort":
        for number, item in enumerate(step["items"]):
            page.locator(".bin").nth(item["bin"]).click()
            # Следующий предмет выезжает, когда прежний долетел.
            page.wait_for_function(
                "([n, all]) => document.querySelector('.sort .scale-note').textContent.startsWith(`${Math.min(n, all)} `)",
                arg=[number + 2, len(step["items"])],
            )
            page.wait_for_timeout(60)
    elif kind == "simulate":
        page.locator(".coin-slider").press("End")
        yield "предел"
        page.locator(".controls .button").first.click()
    elif kind == "pie":
        for number in range(len(step["variants"])):
            page.locator(".presets .button").nth(number).click()
            yield f"вариант {number + 1}"
    elif kind == "choice":
        for number, option in enumerate(step["options"]):
            if not option["isRight"]:
                page.locator(".scene .sign").nth(number).click()
                yield f"ошибка {number + 1}"
        page.locator(".scene .sign").nth(next(n for n, option in enumerate(step["options"]) if option["isRight"])).click()
    elif kind == "order":
        for item in step["items"]:
            page.locator(".chips .sign", has=page.get_by_text(item["text"], exact=True)).click()
    elif kind == "formula":
        for number in range(len(step["presets"])):
            page.locator(".presets .button").nth(number).click()
            yield f"пример {number + 1}"
        for field in page.locator(".formula-field input").all():
            field.fill("0")
        page.locator(".formula-field input").first.fill(HUGE)
        yield "много"
        if step.get("factor"):
            page.locator(".factor .button").last.click()
            yield "много, наибольший множитель"
        elif step.get("divisor"):
            page.locator(".factor .button").first.click()
            yield "много, меньший срок"
        page.locator(".formula-field input").first.fill("0")
        page.locator(".formula-field input").nth(1).fill(HUGE)
        yield "минус"
        page.locator(".presets .button").first.click()
    elif kind == "share":
        for field in page.locator(".formula-field input").all():
            field.fill(HUGE)
        yield "много"
        page.locator(".formula-field input").first.fill("0")
        yield "один доход"
        page.locator(".presets .button").first.click()
    elif kind == "journal":
        page.locator(".object").first.click()
        page.locator("#journal-text").fill("обед с коллегами в столовой")
        page.locator("#journal-sum").fill(HUGE)
        page.locator(".notebook-fields .button").click()
    elif kind == "goal":
        page.locator(".object").first.click()
    elif kind == "check":
        for number, question in enumerate(quiz):
            page.locator(".check .sign").nth(question["correct"]).click()
            yield f"вопрос {number + 1}"
            if number < len(quiz) - 1:
                main.click()
    yield "ответ"


def check_lesson(page: Page, url: str, lesson: str, shots: Path | None, size: str) -> list[str]:
    steps = json.loads((STEPS / f"{lesson}.json").read_text(encoding="utf-8"))["steps"]
    quiz = json.loads((ROOT / "content" / "quiz" / f"{lesson}.json").read_text(encoding="utf-8"))["questions"]
    problems: list[str] = []
    page.goto(url)
    page.evaluate(
        "([key, value]) => { localStorage.clear(); localStorage.setItem(key, value) }",
        [STORE, json.dumps({"start": "7.5", "topics": {}, "steps": {}, "notes": {}})],
    )
    page.goto(f"{url}#/lessons/{lesson}")
    page.reload()

    def look(number: int, state: str) -> None:
        # Числа досчитывают до итога, картинки встают на место.
        page.wait_for_timeout(700 if state != "начало" else 250)
        where = f"{size} {lesson} шаг {number} ({state})"
        problems.extend(f"{where}: {found}" for found in page.evaluate(FIND))
        if shots:
            page.screenshot(path=shots / f"{size}-{lesson}-{number}-{state.replace(' ', '-').replace(',', '')}.png")

    def tab(number: int, state: str) -> None:
        for _ in range(16):
            page.keyboard.press("Tab")
            if hidden := page.evaluate(FOCUS):
                problems.append(f"{size} {lesson} шаг {number} ({state}): {hidden}")

    for number, step in enumerate(steps, 1):
        page.wait_for_selector(".till-next")
        look(number, "начало")
        if step["kind"] == "finish":
            page.wait_for_selector("text=Урок засчитан")
            look(number, "засчитан")
            tab(number, "засчитан")
            break
        tab(number, "начало")
        for state in answers(page, step, quiz):
            look(number, state)
        tab(number, "ответ")
        page.locator(".till-next").click()
    return problems


def main() -> int:
    if isinstance(sys.stdout, TextIOWrapper):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sizes", default=SIZES)
    parser.add_argument("--lessons", default=",".join(sorted(path.stem for path in STEPS.glob("*.json"))))
    parser.add_argument("--shots", type=Path)
    options = parser.parse_args()
    if options.shots:
        options.shots.mkdir(parents=True, exist_ok=True)

    server = Server(("127.0.0.1", 0), partial(Files, directory=str(ROOT / "web" / "dist")))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    problems: list[str] = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        for size in options.sizes.split(","):
            width, height = map(int, size.split("x"))
            page = browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce").new_page()
            page.on("pageerror", lambda error, size=size: problems.append(f"{size}: ошибка на странице: {error}"))
            for lesson in options.lessons.split(","):
                problems += check_lesson(page, f"http://127.0.0.1:{server.server_port}/", lesson, options.shots, size)
            page.context.close()
        browser.close()
    print("\n".join(problems))
    print(f"Итог: {len(problems)} замечаний, окна {options.sizes}, уроки {options.lessons}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
