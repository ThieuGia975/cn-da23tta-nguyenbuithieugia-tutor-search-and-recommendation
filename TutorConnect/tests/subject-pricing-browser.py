from fixture_login import fixture_login

"""Opt-in browser flow on a disposable, seeded demo server."""
import datetime as dt
import os
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect

base = os.environ["TC_URL"]


def login(page, who):
    r = page.request.post(
        base + ("/admin-api" if "admin" in who else "/api") + fixture_login(who),
        data={"email": who + "@giasu.local", "password": "password"},
    )
    assert r.ok, r.text()


with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if os.environ.get("TC_CHROMIUM"):
        launch["executable_path"] = os.environ["TC_CHROMIUM"]
    b = p.chromium.launch(**launch)
    errs = []

    def setup(width):
        page = b.new_page(
            viewport={"width": width, "height": 980}, service_workers="block"
        )
        page.set_default_timeout(8000)
        page.on("pageerror", lambda e: errs.append(str(e)))
        return page

    t = setup(1440)
    login(t, "triet")
    t.goto(base + "/tutor/profile")
    math, physics = t.get_by_label("Học phí môn Toán", exact=True), t.get_by_label(
        "Học phí môn Vật lý", exact=True
    )
    math.fill("120000")
    physics.fill("180000")
    t.get_by_role("button", name="Lưu hồ sơ", exact=True).click()
    expect(t.get_by_text("Đã lưu hồ sơ và lịch rảnh.", exact=True)).to_be_visible()
    t.reload()
    expect(math).to_have_value("120000")
    expect(physics).to_have_value("180000")
    for width in (1440, 390):
        s = setup(width)
        login(s, "lananh")
        s.goto(base + "/tutors/1")
        expect(
            s.get_by_role("heading", name="Học phí theo từng môn / 60 phút")
        ).to_be_visible()
        form = s.locator("#dat-lich")
        assert s.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        selector = form.get_by_label("Môn học đặt một buổi")
        selector.select_option("1")
        expect(form.locator(".bk-book-header strong")).to_contain_text("120")
        selector.select_option("2")
        expect(form.locator(".bk-book-header strong")).to_contain_text("180")
        s.get_by_role("button", name="Chọn gói học hoặc học thử").click()
        series = s.locator("#goi-hoc")
        series.get_by_label("Môn học cho gói hoặc học thử").select_option("2")
        expect(series.locator(".bk-estimate")).to_contain_text("1.440")
        if width == 1440:
            today = dt.datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date()
            for n in range(3, 21):
                y = (today + dt.timedelta(days=n)).isoformat()
                slots = s.request.get(
                    base + "/api/bookings/slots?tutorId=1&date=" + y
                ).json()["slots"]
                if slots:
                    break
            else:
                raise AssertionError("No available fixtures")
            form.locator("input[type=date]").fill(y)
            form.locator("label[data-slot=free]").first.click()
            with s.expect_response(
                lambda r: r.url == base + "/api/bookings" and r.request.method == "POST"
            ) as resp:
                form.get_by_role("button", name="Gửi yêu cầu đặt lịch").click()
            r = resp.value
            assert r.status == 201, r.text()
            assert r.json()["lessonPrice"] == 180000
            expect(form.get_by_text("Đã gửi yêu cầu", exact=False)).to_be_visible()
        s.close()
    assert not errs, errs
    print(
        "PASS Chromium: tutor profile persists separate rates; public table and single/series previews reflect chosen subject; real one-session booking captures exact rate; 390px/1440px."
    )
