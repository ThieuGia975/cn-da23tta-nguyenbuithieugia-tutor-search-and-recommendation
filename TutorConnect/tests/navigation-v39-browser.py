"""Browser regression on an isolated, seeded TutorConnect. Requires Playwright/Chromium."""

import os, sys, json
from pathlib import Path
from urllib.parse import urlencode, urlparse, parse_qs
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

url = sys.argv[1].rstrip("/")
snap = os.environ.get("TC39_PREVIEWS")


def capture(page, name):
    if snap:
        page.wait_for_timeout(300)
        Path(snap).mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(Path(snap) / f"{name}.png"), animations="disabled")


with urlopen(url + "/api/meta") as r:
    catalog = json.load(r)
math = next(x["id"] for x in catalog["subjects"] if x["name"] == "Toán")
grade = next(x["id"] for x in catalog["grades"] if x["name"] == "Lớp 9")
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get("CHROME") or None,
        headless=True,
        args=["--no-sandbox"],
    )
    ctx = browser.new_context(viewport={"width": 1440, "height": 980})
    ctx.grant_permissions(["clipboard-read", "clipboard-write"])
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    menu = page.locator(".tc39-nav-pop")
    trigger = page.get_by_role("button", name="Môn học", exact=True).first
    trigger.hover()
    expect(menu.get_by_role("heading", name="Khám phá theo môn")).to_be_visible()
    capture(page, "01-mega-menu")
    page.mouse.move(1300, 880)
    expect(menu).to_be_hidden()
    trigger.focus()
    page.keyboard.press("ArrowDown")
    expect(menu).to_be_focused()
    page.keyboard.press("Escape")
    expect(trigger).to_be_focused()
    expect(menu).to_be_hidden()
    page.get_by_role("button", name="Tìm gia sư nhanh").click()
    form = menu.get_by_role("form", name="Bộ lọc nhanh gia sư")
    form.get_by_label("Môn học").select_option(label="Toán")
    form.get_by_label("Cấp lớp").select_option(label="Lớp 9")
    form.get_by_label("Địa điểm").select_option(label="Trà Vinh")
    form.get_by_role("button", name="Tìm gia sư", exact=True).click()
    expect(menu).to_be_hidden()
    expect(page.get_by_role("heading", name="Kết quả tìm kiếm")).to_be_visible()
    q = parse_qs(urlparse(page.url).query)
    assert q == {
        "subjectId": [str(math)],
        "gradeId": [str(grade)],
        "city": ["Trà Vinh"],
    }, q
    expect(page.get_by_role("button", name="Xóa bộ lọc Môn: Toán")).to_be_visible()
    expect(page.get_by_role("button", name="Xóa bộ lọc Cấp lớp: Lớp 9")).to_be_visible()
    expect(
        page.get_by_role("button", name="Xóa bộ lọc Khu vực: Trà Vinh")
    ).to_be_visible()
    expect(page.locator(".rd-search-card").first).to_be_visible()
    page.get_by_role("button", name="Sao chép liên kết").click()
    expect(
        page.get_by_text("Đã sao chép liên kết cùng bộ lọc đang áp dụng.")
    ).to_be_visible()
    assert (
        parse_qs(urlparse(page.evaluate("navigator.clipboard.readText()")).query) == q
    )
    capture(page, "02-ket-qua")
    page.locator(".rd-search-card").first.get_by_role(
        "link", name="Mở hồ sơ", exact=False
    ).click()
    expect(page.get_by_role("navigation", name="Điều hướng chính")).to_be_visible()
    page.goto(
        url + "/tutors?" + urlencode({"gradeId": grade, "maxPrice": 150000, "page": 3})
    )
    page.get_by_role("button", name="Địa điểm", exact=True).first.click()
    menu.get_by_label("Lọc danh sách địa điểm").fill("tra vinh")
    menu.get_by_role("link", name="Trà Vinh", exact=True).click()
    assert parse_qs(urlparse(page.url).query) == {
        "gradeId": [str(grade)],
        "maxPrice": ["150000"],
        "city": ["Trà Vinh"],
    }
    assert not errors, errors
    mobile = browser.new_page(
        viewport={"width": 390, "height": 844},
        is_mobile=True,
        has_touch=True,
        device_scale_factor=1,
        reduced_motion="reduce",
    )
    mobile.goto(url)
    capture(mobile, "03-trang-chu-mobile")
    mobile.get_by_role("button", name="Menu chính").tap()
    mobile.locator(".tc39-nav-pop").get_by_role(
        "button", name="Cấp lớp", exact=True
    ).tap()
    expect(mobile.get_by_role("heading", name="Chọn cấp lớp")).to_be_visible()
    assert (
        mobile.locator(".tc39-nav-pop").evaluate(
            "(el)=>getComputedStyle(el).animationName"
        )
        == "none"
    )
    capture(mobile, "04-loc-mobile")
    mobile.locator(".tc39-nav-pop").get_by_role("link", name="Lớp 9", exact=True).tap()
    expect(
        mobile.get_by_role("button", name="Xóa bộ lọc Cấp lớp: Lớp 9")
    ).to_be_visible()
    assert mobile.evaluate("document.documentElement.scrollWidth") <= 390
    browser.close()
print(
    "PASS: hover, blur, keyboard open/Escape, combined filters, quick links, retained budget, copy URL, responsive navigation and reduced motion"
)
