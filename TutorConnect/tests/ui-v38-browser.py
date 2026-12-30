from fixture_login import fixture_login

"""UI smoke test on an isolated TutorConnect Demo100 instance.
Run only against a disposable, up-to-date Demo100 run:
CHROME=/path/to/chromium python tests/ui-v38-browser.py http://127.0.0.1:8187
Requires Playwright Python. External requests are blocked by default.
"""
import json, sys, re, os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from urllib.request import Request, build_opener, HTTPCookieProcessor
import http.cookiejar

url = sys.argv[1].rstrip("/")
from urllib.parse import urlsplit

assert urlsplit(url).hostname in {
    "127.0.0.1",
    "localhost",
}, "Only run against a local demo instance."
out = Path(os.environ.get("TC38_PREVIEWS", "/tmp/tc38-previews"))
out.mkdir(parents=True, exist_ok=True)
api = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))


def get(route):
    return json.loads(api.open(url + "/api" + route).read())


def api_login(who):
    req = Request(
        url + ("/admin-api" if "admin" in who else "/api") + fixture_login(who),
        data=json.dumps(
            {"email": who + "@tc100.test", "password": "TutorDemo100!"}
        ).encode(),
        headers={"Content-Type": "application/json", "Origin": url},
    )
    return json.loads(api.open(req).read())


api_login("hocsinh001")
fav = get("/favorites")[0]
classes = get("/student/class-media")
conv = get("/conversations")[0]["id"]
tid = fav["id"]
another = get("/tutors")
candidates = another if isinstance(another, list) else another.get("items", [])
tid2 = next(i["id"] for i in candidates if i["id"] != tid)
with sync_playwright() as w:
    browser = w.chromium.launch(
        executable_path=os.environ.get("CHROME", "/tmp/chromium"),
        headless=True,
        args=["--no-sandbox", "--disable-dev-shm-usage"],
    )
    errors = []

    def ctx(width, height):
        c = browser.new_context(
            viewport={"width": width, "height": height},
            device_scale_factor=1,
            service_workers="block",
        )
        c.route(
            re.compile(r"https?://(?!" + re.escape(urlsplit(url).netloc) + r"(?:/|$))"),
            lambda r: r.abort(),
        )
        p = c.new_page()
        p.on("pageerror", lambda e: errors.append(str(e)))
        return c, p

    def step(p, route, selector="h1"):
        r = p.goto(url + route, wait_until="domcontentloaded")
        assert r is not None and r.ok, (route, r.status if r else None)
        try:
            p.locator(selector).first.wait_for(state="visible", timeout=10000)
        except Exception:
            print(
                "Navigation status:",
                route,
                p.url,
                p.locator("body").inner_text(timeout=3000)[:450],
                flush=True,
            )
            raise
        p.locator("body").get_by_text("Không thể mở trang", exact=True).wait_for(
            state="hidden"
        )
        p.wait_for_timeout(130)
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+2"), (
            route,
            p.evaluate("document.documentElement.scrollWidth"),
        )

    def shot(p, name):
        p.evaluate("document.fonts.ready")
        p.screenshot(
            path=str(out / (name + ".png")), animations="disabled", timeout=10000
        )

    def sign_in(c, p, who, role):
        step(p, "/login")
        p.locator("input[type=email]").fill(who + "@tc100.test")
        p.locator("input[type=password]").fill("TutorDemo100!")
        p.locator("form button[type=submit], form button:not([type])").last.click()
        p.wait_for_url("**/" + role, timeout=10000)
        p.locator("#workspace-main").wait_for()

    c, p = ctx(1440, 1000)
    step(p, "/")
    expect(p.locator('img[src$="tc38-study.webp"]').first).to_be_visible()
    assert p.locator('img[src$="tc38-study.webp"]').first.evaluate(
        "x=>x.complete&&x.naturalWidth>0"
    )
    shot(p, "01-trang-chu")
    for route, n in [
        ("/login", "02-dang-nhap"),
        ("/register?role=tutor", "03-dang-ky"),
        ("/tutors", "04-tim-gia-su"),
        ("/recommend", "05-goi-y"),
        (f"/compare?ids={tid},{tid2}", "06-so-sanh"),
        (f"/tutors/{tid}", "07-ho-so-gia-su"),
        ("/library", "08-thu-vien"),
        ("/assistant", "09-tro-ly"),
    ]:
        step(p, route)
        shot(p, n)
    c.close()
    s, p = ctx(1440, 1000)
    sign_in(s, p, "hocsinh001", "student")
    step(p, "/student")
    rail = p.locator("#workspace-navigation")
    before = rail.bounding_box()["width"]
    p.get_by_role("button", name="Mở rộng thanh điều hướng").click()
    expect(p.get_by_role("button", name="Thu gọn thanh điều hướng")).to_have_attribute(
        "aria-expanded", "true"
    )
    assert rail.bounding_box()["width"] > before + 80
    p.reload()
    expect(p.get_by_role("button", name="Thu gọn thanh điều hướng")).to_be_visible()
    p.get_by_role("button", name="Thu gọn thanh điều hướng").click()
    shot(p, "10-hoc-sinh")
    step(p, "/student/learning")
    shot(p, "11-hoc-lieu-lop")
    step(p, "/student/calendar")
    shot(p, "12-lich")
    step(p, f"/student/messages?tab=direct&chat={conv}")
    p.locator(".tc38-msg-thumb").wait_for()
    p.wait_for_function(
        "() => document.querySelector('.tc38-msg-thumb')?.naturalWidth > 0"
    )
    # Check local-only pending preview, then remove without sending it.
    fixture = out / "08-thu-vien.png"
    p.locator("input[type=file]").set_input_files(
        {
            "name": "anh-minh-hoa.png",
            "mimeType": "image/png",
            "buffer": fixture.read_bytes(),
        }
    )
    expect(p.get_by_alt_text("Xem trước ảnh đính kèm")).to_be_visible()
    p.wait_for_function(
        "() => document.querySelector('.tc38-msg-preview')?.naturalWidth > 0"
    )
    p.get_by_role("button", name="Bỏ ảnh", exact=True).click()
    expect(p.get_by_alt_text("Xem trước ảnh đính kèm")).to_have_count(0)
    shot(p, "13-tin-nhan")
    s.close()
    t, p = ctx(1440, 1000)
    sign_in(t, p, "giasu001", "tutor")
    step(p, "/tutor")
    shot(p, "14-gia-su")
    step(p, "/tutor/profile")
    shot(p, "15-anh-dai-dien")
    step(p, "/tutor/verification", "#evidence-title")
    p.locator(".tc38-evidence-item img").first.wait_for()
    p.locator(".tc38-file-picker").set_input_files(
        {
            "name": "anh-xem-truoc.png",
            "mimeType": "image/png",
            "buffer": fixture.read_bytes(),
        }
    )
    expect(p.get_by_alt_text("Ảnh minh chứng đang chọn")).to_be_visible()
    p.wait_for_function(
        "() => document.querySelector('.tc38-evidence-preview img')?.naturalWidth > 0"
    )
    p.locator("#evidence-title").evaluate(
        "el=>el.scrollIntoView({block:'start',behavior:'instant'})"
    )
    shot(p, "16-minh-chung")
    p.get_by_role("button", name="Bỏ ảnh đã chọn").click()
    expect(p.get_by_alt_text("Ảnh minh chứng đang chọn")).to_have_count(0)
    step(p, "/tutor/learning")
    expect(
        p.get_by_role("complementary", name="Xem trước thẻ học liệu")
    ).to_be_visible()
    shot(p, "17-bien-tap-hoc-lieu")
    step(p, "/tutor/earnings")
    shot(p, "18-doanh-thu")
    t.close()
    a, p = ctx(1440, 1000)
    sign_in(a, p, "admin", "admin")
    step(p, "/admin", ".tc38-overview h1")
    nav = p.locator("#tc-admin-nav")
    old = nav.bounding_box()["width"]
    p.get_by_role("button", name="Mở rộng thanh bên").click()
    expect(p.get_by_role("button", name="Thu gọn thanh bên")).to_have_attribute(
        "aria-expanded", "true"
    )
    assert nav.bounding_box()["width"] > old + 80
    p.reload()
    expect(p.get_by_role("button", name="Thu gọn thanh bên")).to_be_visible()
    p.get_by_role("button", name="Thu gọn thanh bên").click()
    shot(p, "19-quan-tri")
    step(p, "/admin/tutors")
    shot(p, "20-danh-sach-gia-su")
    a.close()
    m, p = ctx(390, 844)
    for route, n in [
        ("/", "21-mobile-trang-chu"),
        ("/tutors", "22-mobile-tim-kiem"),
        (f"/tutors/{tid}", "23-mobile-ho-so"),
    ]:
        step(p, route)
        shot(p, n)
    sign_in(m, p, "giasu001", "tutor")
    p.locator("#workspace-main h1").wait_for(state="visible")
    p.get_by_role("button", name="Mở menu tài khoản").click()
    expect(p.get_by_role("button", name="Đóng điều hướng tài khoản")).to_be_focused()
    expect(p.locator("#workspace-main")).to_have_attribute("inert", "")
    p.keyboard.press("Escape")
    expect(p.get_by_role("button", name="Mở menu tài khoản")).to_be_focused()
    shot(p, "24-mobile-gia-su")
    step(p, "/tutor/verification", "#evidence-title")
    p.locator("#evidence-title").evaluate(
        "el=>el.scrollIntoView({block:'start',behavior:'instant'})"
    )
    shot(p, "25-mobile-minh-chung")
    p.get_by_role("button", name="Đăng xuất", exact=True).click()
    p.wait_for_url("**/login")
    m.close()
    ma, p = ctx(390, 844)
    sign_in(ma, p, "admin", "admin")
    step(p, "/admin", ".tc38-overview h1")
    p.get_by_role("button", name="Mở menu quản trị").click()
    expect(p.get_by_role("button", name="Đóng menu quản trị")).to_have_attribute(
        "aria-expanded", "true"
    )
    shot(p, "26-mobile-menu-quan-tri")
    p.keyboard.press("Escape")
    expect(p.get_by_role("button", name="Mở menu quản trị")).to_be_focused()
    assert not errors, errors
    print(
        "Chromium: real seeded desktop/mobile flows, persistent rails, drawer/Escape, photo preview, media preview, attachment preview, finance, tutor logout. Screenshots:",
        len(list(out.glob("*.png"))),
    )
