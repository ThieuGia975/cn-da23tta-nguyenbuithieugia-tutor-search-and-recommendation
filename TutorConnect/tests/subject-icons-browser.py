"""Visual-semantic regression. Use a local, seeded TutorConnect demo; writes no data."""

import json, os, sys
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

base = sys.argv[1].rstrip("/")
with urlopen(base + "/api/meta") as raw:
    catalog = json.load(raw)
wanted = {
    "Toán": "calculator",
    "Vật lý": "atom",
    "Hóa học": "flask",
    "Sinh học": "dna",
    "Ngữ văn": "feather",
    "Tiếng Anh": "speech",
    "Lịch sử": "landmark",
    "Địa lý": "compass",
    "Tin học": "code",
    "IELTS / TOEIC": "headphones",
}
subjects = {s["name"]: s["id"] for s in catalog["subjects"]}
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"]
    )
    page = browser.new_page(viewport={"width": 1440, "height": 980})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base + "/#subjects")
    grid = page.locator("#subjects .tc32-subjects")
    expect(grid.locator("[data-subject-glyph]")).to_have_count(len(subjects))
    for name, glyph in wanted.items():
        icon = grid.get_by_role("link", name=name, exact=False).locator(
            "[data-subject-glyph]"
        )
        expect(icon).to_have_attribute("data-subject-glyph", glyph)
        expect(icon).to_have_attribute("aria-hidden", "true")
    shot = os.environ.get("TC391_SCREENSHOT")
    if shot:
        grid.screenshot(path=shot, animations="disabled")
    page.get_by_role("button", name="Môn học", exact=True).click()
    menu = page.locator(".tc39-feature-list")
    expect(menu.locator("[data-subject-glyph]")).to_have_count(len(subjects))
    for name, glyph in wanted.items():
        expect(
            menu.get_by_role("link", name=name, exact=True).locator(
                "[data-subject-glyph]"
            )
        ).to_have_attribute("data-subject-glyph", glyph)
    menu.get_by_role("link", name="Vật lý", exact=True).click()
    assert "subjectId=" + str(subjects["Vật lý"]) in page.url
    expect(
        page.get_by_role("button", name="Xóa bộ lọc Môn: Vật lý").locator(
            "[data-subject-glyph]"
        )
    ).to_have_attribute("data-subject-glyph", "atom")
    mobile = browser.new_page(
        viewport={"width": 390, "height": 844},
        is_mobile=True,
        has_touch=True,
        service_workers="block",
    )
    mobile.on("pageerror", lambda e: errors.append(str(e)))
    extra = [
        {"id": 701, "name": "Âm nhạc"},
        {"id": 702, "name": "An ninh"},
        {"id": 703, "name": "Âm ngữ"},
        {"id": 704, "name": "Toán nâng cao"},
    ]
    mobile.route(
        "**/api/meta",
        lambda r: r.fulfill(json={**catalog, "subjects": catalog["subjects"] + extra}),
    )
    mobile.goto(base + "/#subjects")
    expect(mobile.locator("#subjects [data-subject-glyph]")).to_have_count(
        len(subjects) + len(extra)
    )
    symbols = mobile.locator("#subjects [data-subject-glyph]").evaluate_all(
        "nodes=>nodes.map(n=>n.dataset.subjectGlyph)"
    )
    assert len(symbols) == len(set(symbols)), symbols
    assert mobile.evaluate("document.documentElement.scrollWidth<=innerWidth")
    admin = browser.new_page()
    admin.on("pageerror", lambda e: errors.append(str(e)))
    admin.goto(base + "/login/admin")
    admin.locator("input[type=email]").fill("admin@tc100.test")
    admin.locator("input[type=password]").fill("TutorDemo100!")
    admin.locator("form button[type=submit]").click()
    admin.wait_for_url("**/admin", timeout=10000)
    admin.goto(base + "/admin/subjects")
    expect(admin.locator('[data-subject-glyph="atom"]')).to_have_count(1)
    admin.get_by_label("Tìm trong danh mục").fill("Hóa học")
    expect(admin.locator("[data-subject-glyph]")).to_have_count(1)
    expect(admin.locator('[data-subject-glyph="flask"]')).to_be_visible()
    assert not errors, errors
    browser.close()
print(
    "PASS: 10 unique built-in icons; same icons in catalog, menu, search chip and admin; mobile additions and colliding initials remain distinct"
)
