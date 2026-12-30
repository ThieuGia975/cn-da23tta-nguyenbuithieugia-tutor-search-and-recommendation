from playwright.sync_api import sync_playwright, expect
import os

base = os.environ["TC_URL"]
with sync_playwright() as p:
    opts = (
        {"executable_path": os.environ["TC_CHROMIUM"]}
        if os.environ.get("TC_CHROMIUM")
        else {}
    )
    b = p.chromium.launch(**opts, args=["--no-sandbox"])
    e = []
    t = b.new_page(viewport={"width": 1440, "height": 1000}, service_workers="block")
    t.on("pageerror", lambda x: e.append(str(x)))
    assert t.request.post(
        base + "/api/login/tutor",
        data={"email": "triet@giasu.local", "password": "password"},
    ).ok
    t.goto(base + "/tutor/profile")
    t.get_by_label("Học phí môn Toán", exact=True).fill("143000")
    t.get_by_label("Học phí môn Vật lý", exact=True).fill("215000")
    t.get_by_role("button", name="Lưu hồ sơ", exact=True).click()
    expect(t.get_by_text("Đã lưu hồ sơ và lịch rảnh.", exact=True)).to_be_visible()
    t.reload()
    expect(t.get_by_label("Học phí môn Toán", exact=True)).to_have_value("143000")
    expect(t.get_by_label("Học phí môn Vật lý", exact=True)).to_have_value("215000")
    for w in [1440, 390]:
        s = b.new_page(viewport={"width": w, "height": 900}, service_workers="block")
        s.on("pageerror", lambda x: e.append(str(x)))
        assert s.request.post(
            base + "/api/login/student",
            data={"email": "lananh@giasu.local", "password": "password"},
        ).ok
        s.goto(base + "/tutors/1")
        rates = s.locator('[aria-label="Học phí theo từng môn"]')
        expect(rates.get_by_text("143.000", exact=False)).to_be_visible()
        expect(rates.get_by_text("215.000", exact=False)).to_be_visible()
        slot = s.get_by_label("Môn học đặt một buổi", exact=True)
        slot.select_option("1")
        expect(s.locator("#dat-lich header")).to_contain_text("143.000")
        slot.select_option("2")
        expect(s.locator("#dat-lich header")).to_contain_text("215.000")
        assert s.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        s.close()
    assert not e, e
    print(
        "PASS browser: save and reload tuition from tutor form; both prices visible; single lesson preview reacts to subject at 1440 and 390."
    )
