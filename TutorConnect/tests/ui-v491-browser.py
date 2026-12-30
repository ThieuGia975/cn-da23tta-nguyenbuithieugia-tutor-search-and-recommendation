"""Layout regression checks on a disposable local seed installation."""
import os
import re
from datetime import date, timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = os.environ["TC_URL"].rstrip("/")
assert os.environ.get("TC_RUN_ISOLATED") == "1"
assert re.fullmatch(r"tc23_\d+_\d+", os.environ["DB_NAME"])
assert re.fullmatch(r"http://(?:localhost|127\.0\.0\.1):\d+", BASE)
OUT = Path(os.environ.get("TC_SCREEN_DIR", "/tmp/lb491-ui"))
OUT.mkdir(parents=True, exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=True, executable_path=os.environ.get("TC_CHROMIUM", "/tmp/chromium"),
        args=["--no-sandbox"],
    )
    def context(width, dark):
        ctx = browser.new_context(
            viewport={"width": width, "height": 900},
            color_scheme="dark" if dark else "light",
            reduced_motion="reduce", service_workers="block",
        )
        ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE + "/") else route.abort())
        return ctx

    def overflow(page, width):
        assert page.evaluate("document.documentElement.scrollWidth") <= width + 1, (width, page.url)

    def visible_border(cards):
        expect(cards.first).to_be_visible(timeout=15000)
        assert cards.evaluate_all("""els => els.every(el => {
          const s = getComputedStyle(el);
          return parseFloat(s.borderTopWidth) >= 1 && s.borderTopStyle === 'solid' &&
            s.borderTopColor !== 'rgba(0, 0, 0, 0)' && parseFloat(s.borderBottomWidth) >= 1;
        })""")

    for width, dark in [(1440, False), (1280, True), (390, False), (320, True)]:
        ctx = context(width, dark)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        for path in ["/login", "/login/student", "/login/tutor", "/register", "/admin/login"]:
            page.goto(BASE + path, wait_until="domcontentloaded")
            expect(page.locator("main h1").first).to_be_visible()
            art = page.locator(".tc-auth-art")
            pic = art.locator(".tc38-auth-picture img")
            copy = art.locator(".tc-auth-art-copy")
            expect(pic).to_be_visible()
            expect(pic).to_have_js_property("complete", True)
            assert pic.evaluate("img => img.naturalWidth > 0")
            a, c, i = art.bounding_box(), copy.bounding_box(), pic.bounding_box()
            assert 0 <= i["y"] - c["y"] - c["height"] <= 35, (path, width, a, c, i)
            assert i["x"] >= a["x"] - 1 and i["x"] + i["width"] <= a["x"] + a["width"] + 1
            assert a["y"] + a["height"] - i["y"] - i["height"] >= 15
            if width <= 720:
                assert page.locator(".tc-auth-surface").bounding_box()["y"] < a["y"]
            overflow(page, width)
            if path == "/login/tutor":
                page.screenshot(path=str(OUT / f"login-{width}.png"))
        page.goto(BASE + "/", wait_until="domcontentloaded")
        cards = page.locator(".tc-design-people .tc-design-portrait")
        visible_border(cards)
        assert cards.count() >= 2
        cards.first.scroll_into_view_if_needed()
        page.locator(".tc-design-people").screenshot(path=str(OUT / f"home-tutors-{width}.png"))
        overflow(page, width)
        page.goto(BASE + "/tutors", wait_until="domcontentloaded")
        visible_border(page.locator(".rd-search-card"))
        overflow(page, width)
        page.goto(BASE + "/recommend", wait_until="domcontentloaded")
        page.get_by_role("button", name="Gợi ý gia sư cho tôi").click()
        visible_border(page.locator(".tc-rec-card"))
        overflow(page, width)
        assert not errors, errors
        ctx.close()
        print(f"PASS all auth portals and tutor cards at {width}px {'dark' if dark else 'light'}")

    def chart_no_overlap(chart):
        assert chart.locator(".lp-period").count() > 0
        result = chart.evaluate("""el => {
          const columns = [...el.querySelectorAll('.lp-column')];
          const eps = 1;
          const issues = [];
          columns.forEach((col,i) => {
            const r = col.getBoundingClientRect();
            const label = col.querySelector('.lp-period');
            for(const s of label.querySelectorAll('span')){
              const b=s.getBoundingClientRect();
              if (b.left < r.left-eps || b.right > r.right+eps) issues.push([i,s.textContent,'label']);
            }
            if (i>0 && columns[i-1].getBoundingClientRect().right > r.left+eps) issues.push([i,'overlap']);
          });
          return {issues, count:columns.length, total:el.scrollWidth};
        }""")
        assert not result["issues"], result
        return result["count"]

    for role, email, width, dark in [
        ("student", "lananh", 1440, False), ("student", "lananh", 390, True),
        ("tutor", "triet", 1280, True), ("tutor", "triet", 320, False),
    ]:
        ctx = context(width, dark)
        page = ctx.new_page()
        page.goto(BASE + "/login/" + role, wait_until="domcontentloaded")
        page.locator("input[name=email]").fill(email + "@giasu.local")
        page.locator("input[name=password]").fill("password")
        page.locator("form button[type=submit]").first.click()
        page.wait_for_url("**/" + role)
        expect(page.locator(".ws-modern")).to_be_visible(timeout=15000)
        expect(page.locator("main h1").first).to_be_visible()
        assert page.evaluate("fetch('/api/me').then(r=>r.json()).then(u=>u?.role)") == role
        page.goto(BASE + "/" + role + "/progress", wait_until="domcontentloaded")
        chart = page.locator(".lp-chart").first
        expect(chart).to_be_visible(timeout=15000)
        assert chart_no_overlap(chart) >= 12
        overflow(page, width)
        chart.locator(".lp-period").first.scroll_into_view_if_needed()
        page.locator(".lp-chart-scroll").first.screenshot(path=str(OUT / f"week-{role}-{width}.png"))
        page.get_by_role("button", name="Tháng", exact=True).click()
        assert 3 <= chart_no_overlap(chart) <= 5
        overflow(page, width)
        # Maximum supported span; verify every weekly label, even those in scroll area.
        end = date.today()
        start = end - timedelta(days=365)
        page.locator(".lp-date-form input[type=date]").nth(0).fill(start.isoformat())
        page.locator(".lp-date-form input[type=date]").nth(1).fill(end.isoformat())
        page.get_by_role("button", name="Áp dụng", exact=True).click()
        expect(page.locator(".lp-report-scope")).to_contain_text(start.strftime("%d/%m/%Y"))
        page.get_by_role("button", name="Tuần", exact=True).click()
        assert chart_no_overlap(chart) >= 52
        overflow(page, width)
        scroll = page.locator(".lp-chart-scroll").first
        assert scroll.evaluate("el => el.scrollWidth > el.clientWidth")
        scroll.evaluate("el => el.scrollLeft=el.scrollWidth")
        assert scroll.evaluate("el => el.scrollLeft > 0")
        page.get_by_role("button", name="Tháng", exact=True).click()
        assert chart_no_overlap(chart) >= 12
        overflow(page, width)
        for extra in page.locator(".lp-chart").all()[1:]:
            chart_no_overlap(extra)
        ctx.close()
        print(f"PASS {role} {width}px: 90/366-day week/month labels and contained scrolling")
    browser.close()
