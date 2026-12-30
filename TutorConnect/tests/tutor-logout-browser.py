"""Check visible tutor sign-out and actual session termination at desktop/mobile widths."""

import os
from playwright.sync_api import sync_playwright, expect

base = os.environ["TC_URL"].rstrip("/")
with sync_playwright() as p:
    opts = {"args": ["--no-sandbox"]}
    if os.environ.get("TC_CHROMIUM"):
        opts["executable_path"] = os.environ["TC_CHROMIUM"]
    browser = p.chromium.launch(**opts)
    errors = []
    for width in (1440, 390, 320):
        page = browser.new_page(
            viewport={"width": width, "height": 900}, service_workers="block"
        )
        page.on("pageerror", lambda e: errors.append(str(e)))
        r = page.request.post(
            base + "/api/login/tutor",
            data={"email": "triet@giasu.local", "password": "password"},
        )
        assert r.ok, r.text()
        page.goto(base + "/tutor")
        button = page.get_by_role("button", name="Đăng xuất", exact=True)
        expect(button).to_be_visible()
        assert button.bounding_box()["x"] + button.bounding_box()["width"] <= width
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        with page.expect_response(
            lambda r: r.url == base + "/api/logout" and r.request.method == "POST"
        ) as logged_out:
            button.click()
        assert logged_out.value.ok
        expect(page).to_have_url(base + "/login/tutor")
        assert page.request.get(base + "/api/me").json() is None
        page.goto(base + "/tutor/profile")
        expect(page).to_have_url(base + "/login/tutor")
        page.close()
    assert not errors, errors
    browser.close()
print(
    "PASS: tutor logout button visible with navigation closed at 1440, 390 and 320; session cleared and private pages redirect to login."
)
