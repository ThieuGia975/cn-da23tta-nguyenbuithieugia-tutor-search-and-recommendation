from fixture_login import fixture_login

"""Browser test with an isolated, seeded app. No external assessment provider is contacted."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.environ["TC_URL"]
os.environ.setdefault("NO_PROXY", "127.0.0.1,localhost")
title = "Kiểm tra Toán 9: Luyện tập cuối chương"
external = "https://docs.google.com/forms/d/e/tutorconnect-browser-fixture/viewform"
preview = os.environ.get("TC_PREVIEWS")


def login(page, user):
    r = page.request.post(
        base + ("/admin-api" if user == "admin" else "/api") + fixture_login(user),
        data={"email": user + "@giasu.local", "password": "password"},
    )
    assert r.ok, r.text()


def go(page, path):
    page.goto(base + path)
    expect(page.get_by_role("heading", level=1)).to_be_visible()


def snap(page, name):
    if preview:
        Path(preview).mkdir(parents=True, exist_ok=True)
        page.screenshot(
            path=str(Path(preview) / name), animations="disabled", full_page=True
        )


def readable(page):
    assert page.evaluate(
        "document.documentElement.scrollWidth <= innerWidth+1"
    ), page.url


with sync_playwright() as p:
    opts = {"args": ["--no-sandbox"]}
    if os.environ.get("TC_CHROMIUM"):
        opts["executable_path"] = os.environ["TC_CHROMIUM"]
    b = p.chromium.launch(**opts)
    errors = []

    def new(width=1440):
        c = b.new_context(
            viewport={"width": width, "height": 900}, service_workers="block"
        )
        c.route(
            "**/*",
            lambda route: (
                route.continue_()
                if route.request.url.startswith(base + "/")
                else route.fulfill(
                    status=200, body="Mock assessment: no external request"
                )
            ),
        )
        x = c.new_page()
        x.set_default_timeout(7000)
        x.on("pageerror", lambda e: errors.append(str(e)))
        return x

    t = new()
    login(t, "triet")
    go(t, "/tutor/learning")
    t.get_by_label("Loại", exact=True).select_option("assessment")
    t.get_by_label("Tiêu đề", exact=True).fill(title)
    t.get_by_label("Môn học", exact=True).select_option("1")
    t.get_by_label("Ai được xem?", exact=True).select_option("enrolled")
    t.get_by_label("Liên kết bài kiểm tra").fill(external)
    t.get_by_role("button", name="Gửi duyệt", exact=True).click()
    expect(t.get_by_text(title, exact=True)).to_be_visible()
    expect(t.get_by_text("Chờ duyệt", exact=True)).to_be_visible()
    snap(t, "01-gia-su-dang-bai.png")
    a = new()
    login(a, "admin")
    go(a, "/admin/media")
    card = a.get_by_test_id("assessment").filter(has_text=title)
    expect(card).to_be_visible()
    expect(card.get_by_role("link", name="Xem liên kết: " + title)).to_have_attribute(
        "href", external
    )
    snap(a, "02-quan-tri-duyet.png")
    card.locator("xpath=../..").get_by_role("button", name="✓ Duyệt").click()
    expect(card).to_have_count(0)
    t.close()
    a.close()
    for w in [1440, 390]:
        s = new(w)
        login(s, "lananh")
        go(s, "/student/bookings?booking=1")
        s.get_by_role("link", name="Học liệu của lớp ↗").first.click()
        expect(
            s.get_by_role("heading", name="Học liệu & bài kiểm tra", exact=True)
        ).to_be_visible()
        expect(s.get_by_label("Gia sư và môn học")).to_have_value("1:1")
        s.get_by_role("button", name="Bài kiểm tra (1)").click()
        expect(s.get_by_role("heading", name=title)).to_be_visible()
        readable(s)
        snap(s, f"03-hoc-sinh-{w}.png")
        link = s.get_by_role("link", name="Làm bài: " + title)
        href = link.get_attribute("href")
        reply = s.request.get(base + href, max_redirects=0)
        assert reply.status == 302 and reply.headers["location"] == external
        s.context.route(
            base + href,
            lambda route: route.fulfill(
                status=200, body="Mock assessment: no external request"
            ),
        )
        with s.expect_popup(timeout=7000) as pop:
            link.click()
        expect(pop.value.locator("body")).to_have_text(
            "Mock assessment: no external request"
        )
        s.get_by_role("button", name="Cập nhật").click()
        expect(
            s.get_by_text(f"{1 if w==1440 else 2} lượt mở", exact=True)
        ).to_be_visible()
        s.close()
    guest = new(390)
    go(guest, "/library?kind=assessment")
    expect(guest.get_by_text(title, exact=True)).to_have_count(0)
    assert not errors, errors
    b.close()
    print(
        "PASS Chromium 1440/390: tutor form, admin review, exact class from booking, external CTA, public isolation."
    )
