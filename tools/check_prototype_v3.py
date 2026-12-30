"""Local browser acceptance for the three prototype branches. Requires Playwright and Edge."""
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


def check(path: Path) -> None:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge")
        page = browser.new_page()
        external = []
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("request", lambda req: external.append(req.url) if req.url.startswith("http") else None)
        page.goto(path.resolve().as_uri())
        page.wait_for_selector("button[data-action=budget]", timeout=5000)
        page.evaluate("() => document.fonts.ready")
        count = 0
        screens = 0
        def click(action: str) -> None:
            nonlocal screens
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert page.evaluate("[...document.querySelectorAll('button')].every(b=>b.offsetHeight>=48)")
            assert page.evaluate("document.activeElement.id==='title'")
            page.locator(f'button[data-action="{action}"]').click(timeout=2000)
            screens += 1
        for width in (320, 360, 390, 412, 1280):
            page.set_viewport_size({"width": width, "height": 844})
            for goal, word in [("budget", "Артём"), ("safety", "Брокер"), ("market", "баланс")]:
                click(goal)
                assert word in page.locator("h1").inner_text()
                for wrong in ["signals", "charts"]:
                    click(wrong)
                    click("retry")
                for action in ["study", "spare", "retry", "needed"]:
                    click(action)
                assert "После разбора" in page.locator("aside").inner_text()
                page.locator("summary").click()
                assert page.locator("details p").is_visible()
                page.locator("h1").focus()
                for action in ["demo", "explain", "next", "restart", goal, "study", "needed"]:
                    click(action)
                assert "С первой попытки" in page.locator("aside").inner_text()
                click("skip")
                click("restart")
                count += 2
        assert not external and not errors, (external, errors)
        print(f"{count} paths, {screens} transitions, no external requests, no page errors")
        browser.close()


if __name__ == "__main__":
    check(Path(sys.argv[1]))
