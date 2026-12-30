"""Security regressions on the app's disposable fixture server only.
No external targets, no network exfiltration, no real accounts/data.
"""

import os, json, re, time, urllib.parse
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

assert os.environ.get("TC_RUN_ISOLATED") == "1"
assert re.fullmatch(r"tc23_\d+_\d+", os.environ.get("DB_NAME", ""))
base = os.environ["TC_URL"].rstrip("/")
assert urllib.parse.urlsplit(base).hostname in ("127.0.0.1", "localhost")
output = os.environ.get("TC_SECURITY_SCREENSHOTS")
PASS = []


def check(name, cond=True):
    assert cond, name
    PASS.append(name)
    print("PASS", name, flush=True)


def screenshot(page, name):
    if output:
        Path(output).mkdir(parents=True, exist_ok=True)
        page.screenshot(
            path=str(Path(output) / name), animations="disabled", full_page=False
        )


# Benign execution canaries only: if accidentally interpreted as code, they merely set a local boolean.
mark = '<img data-tc-probe="review" src="/not-an-image" onerror="window.__tcProbe=1">'
script = '<script data-tc-probe="bio">window.__tcProbe=1</script>'
svg = '<svg data-tc-probe="chat" onload="window.__tcProbe=1"></svg>'
meta = '"><b data-tc-probe="meta">Text</b>'
reflect = '<b data-tc-probe="query">Test</b>'
with sync_playwright() as p:
    b = p.chromium.launch(
        executable_path=os.environ.get("TC_CHROMIUM") or None,
        args=["--no-sandbox", "--disable-dev-shm-usage"],
    )
    ctx = b.new_context(
        viewport={"width": 1440, "height": 900}, service_workers="block"
    )
    ctx.add_init_script("window.__tcProbe=0")

    def page(context=ctx):
        x = context.new_page()
        x.set_default_timeout(12000)
        return x

    def api(context, path, method="GET", data=None, admin=False, status=200):
        prefix = "/admin-api" if admin else "/api"
        r = context.request.fetch(base + prefix + path, method=method, data=data)
        assert r.status == status, (
            method,
            prefix + path,
            r.status,
            status,
            r.text()[:300],
        )
        return r.json()

    def login_api(context, who, role):
        return api(
            context,
            "/login/" + role,
            "POST",
            {"email": who + "@giasu.local", "password": "password"},
            admin=role == "admin",
        )

    def fill_login(page, email):
        page.get_by_label("Email", exact=True).fill(email)
        page.locator("input[name=password]").fill("password")
        page.get_by_role("button", name="Đăng nhập", exact=True).click()

    def literal(page, text, selector=None):
        if selector:
            expect(
                page.locator(selector).get_by_text(text, exact=True).first
            ).to_be_visible()
        else:
            expect(page.get_by_text(text, exact=True).first).to_be_visible()
        assert page.locator("[data-tc-probe]").count() == 0
        assert page.evaluate("window.__tcProbe===0")

    u = page()
    u.goto(base + "/login")
    expect(u.get_by_role("heading", name="Chọn cổng đăng nhập")).to_be_visible()
    choice = u.get_by_role("navigation", name="Cổng đăng nhập")
    expect(choice.get_by_role("link")).to_have_count(2)
    check("AUTH-01 user chooser contains only student/parent and tutor")
    screenshot(u, "01-role-picker.png")
    choice.get_by_role("link", name=re.compile("Học sinh")).click()
    expect(u).to_have_url(re.compile("/login/student$"))
    fill_login(u, "lananh@giasu.local")
    expect(u).to_have_url(re.compile("/student/?$"))
    check("AUTH-02 student form logs into student workspace")
    a = page()
    a.goto(base + "/admin/login")
    expect(a.get_by_role("heading", name="Quản trị viên")).to_be_visible()
    assert not a.get_by_role("navigation", name="Cổng đăng nhập").count()
    assert not a.get_by_role("button", name="Google").count()
    screenshot(a, "02-admin-login.png")
    fill_login(a, "admin@giasu.local")
    expect(a).to_have_url(re.compile("/admin/?$"))
    expect(a.get_by_role("button", name="Đăng xuất")).to_be_visible()
    check("AUTH-03 admin has separate URL and password-only form")
    check(
        "AUTH-04 same browser, two sessions survive simultaneously",
        api(ctx, "/me")["role"] == "student"
        and api(ctx, "/me", admin=True)["role"] == "admin",
    )
    cookies = {c["name"]: c for c in ctx.cookies()}
    check(
        "AUTH-05 cookies distinct, admin scoped and HttpOnly/SameSite Strict",
        cookies["tc_admin_session"]["path"] == "/admin-api"
        and cookies["tc_admin_session"]["httpOnly"]
        and cookies["tc_admin_session"]["sameSite"] == "Strict"
        and cookies["tc_session"]["httpOnly"],
    )
    swapped = b.new_context()
    swapped.add_cookies(
        [
            {
                "name": "tc_session",
                "value": cookies["tc_admin_session"]["value"],
                "url": base,
            },
            {
                "name": "tc_admin_session",
                "value": cookies["tc_session"]["value"],
                "url": base + "/admin-api/",
            },
        ]
    )
    assert api(swapped, "/me") is None and api(swapped, "/me", admin=True) is None
    swapped.close()
    check("AUTH-05b mismatched signed token audiences rejected")
    api(
        ctx,
        "/login/admin",
        "POST",
        {"email": "admin@giasu.local", "password": "password"},
        status=403,
    )
    api(
        ctx,
        "/login/admin",
        "POST",
        {"email": "lananh@giasu.local", "password": "password"},
        admin=True,
        status=403,
    )
    api(ctx, "/admin/users", status=403)
    api(ctx, "/register", "POST", {}, admin=True, status=404)
    check("AUTH-06 wrong portal and cross-namespace calls rejected")
    # Each logout must leave the other session untouched.
    a.get_by_role("button", name="Đăng xuất").click()
    expect(a).to_have_url(re.compile("/admin/login$"))
    check(
        "AUTH-07 admin logout preserves student",
        api(ctx, "/me")["role"] == "student" and api(ctx, "/me", admin=True) is None,
    )
    fill_login(a, "admin@giasu.local")
    expect(a).to_have_url(re.compile("/admin/?$"))
    u.get_by_role("button", name="Đăng xuất").click()
    expect(u).to_have_url(re.compile("/login$"))
    check(
        "AUTH-08 student logout preserves admin",
        api(ctx, "/me") is None and api(ctx, "/me", admin=True)["role"] == "admin",
    )
    login_api(ctx, "lananh", "student")
    # Cross-origin host is optional, but same host two-tab reliability has been verified.
    tutor_ctx = b.new_context(
        viewport={"width": 1440, "height": 900}, service_workers="block"
    )
    tutor_ctx.add_init_script("window.__tcProbe=0")
    t = page(tutor_ctx)
    t.goto(base + "/login")
    t.get_by_role("navigation", name="Cổng đăng nhập").get_by_role(
        "link", name=re.compile("Gia sư")
    ).click()
    expect(t).to_have_url(re.compile("/login/tutor$"))
    fill_login(t, "triet@giasu.local")
    expect(t).to_have_url(re.compile("/tutor/?$"))
    check("AUTH-09 tutor own role selection/login")
    # Stored XSS: real review form, a synthetic completed unrated booking.
    rows = api(ctx, "/bookings")
    booking = next(
        x
        for x in rows
        if x["tutorId"] == 1 and x["status"] == "completed" and not x["hasReview"]
    )
    u.goto(base + "/student/bookings?booking=" + str(booking["id"]))
    card = u.locator("#booking-" + str(booking["id"]))
    card.get_by_role("button", name="Gửi đánh giá").click()
    card.get_by_label("Nhận xét", exact=True).fill(mark)
    card.get_by_role("button", name="Gửi nhận xét").click()
    expect(card.get_by_text("Đã có đánh giá sau buổi học")).to_be_visible()
    u.goto(base + "/tutors/1#danh-gia")
    literal(u, mark, "#danh-gia")
    check("XSS-01 stored review appears as exact plain text, no DOM tag/code")
    screenshot(u, "03-review-literal.png")
    a.goto(base + "/admin/reviews")
    a.get_by_role("button", name="Tất cả đánh giá").click()
    literal(a, mark)
    check("XSS-02 same stored review in admin UI stays plain text")
    screenshot(a, "04-admin-review-literal.png")
    # Stored form text, including SEO HTML attribute context.
    api(tutor_ctx, "/profile", "PATCH", {"headline": meta, "bio": script})
    u.goto(base + "/tutors/1")
    literal(u, meta)
    literal(u, script)
    response = ctx.request.get(base + "/tutors/1")
    assert '<b data-tc-probe="meta">' not in response.text()
    assert "&lt;b data-tc-probe=&quot;meta&quot;&gt;" in response.text()
    check("XSS-03 profile fields and server-generated meta tags encode text")
    u.goto(base + "/tutors?q=" + urllib.parse.quote(reflect))
    u.wait_for_load_state("domcontentloaded")
    assert u.locator("[data-tc-probe]").count() == 0 and u.evaluate(
        "window.__tcProbe===0"
    )
    # Confirm actual input value or empty results context to show meaningful reflected test.
    assert u.evaluate(
        "(needle)=>Array.from(document.querySelectorAll('input')).some(e=>e.value===needle)||document.body.textContent.includes(needle)",
        reflect,
    )
    check("XSS-04 search query rendered as ordinary input/text")
    # Chat between actual student and tutor accounts.
    conv = api(ctx, "/conversations", "POST", {"tutorId": 1})["id"]
    u.goto(base + "/student/messages?tab=direct&chat=" + str(conv))
    u.get_by_role("textbox", name="Tin nhắn mới").fill(svg)
    u.get_by_role("button", name="Gửi tin nhắn", exact=True).click()
    literal(u, svg)
    t.goto(base + "/tutor/messages?tab=direct&chat=" + str(conv))
    literal(t, svg)
    check("XSS-05 chat markup preserved as plain text for sender/recipient")
    # Potential executable URLs are not accepted by learning-content endpoint.
    for raw in ["javascript:void(0)", "data:text/html,test"]:
        api(
            tutor_ctx,
            "/tutor/media",
            "POST",
            {
                "kind": "assessment",
                "visibility": "public",
                "subjectId": 1,
                "title": "Kiểm thử URL",
                "url": raw,
            },
            status=400,
        )
    check("XSS-06 executable URL schemes rejected by API")
    # Untrusted account name stored via the real registration form, displayed in admin.
    signup = b.new_context(
        viewport={"width": 1100, "height": 760}, service_workers="block"
    )
    signup.add_init_script("window.__tcProbe=0")
    reg = page(signup)
    reg.goto(base + "/register")
    name = '<b data-tc-probe="name">Học viên thử</b>'
    reg.get_by_label("Họ và tên").fill(name)
    reg.get_by_label("Email", exact=True).fill("security-fixture@example.test")
    reg.locator("input[name=password]").fill("Demo-Only-2026")
    reg.get_by_role("button", name="Tạo tài khoản", exact=True).click()
    expect(reg).to_have_url(re.compile("/student/?$"))
    a.goto(base + "/admin/users")
    literal(a, name)
    check("XSS-07 registration name rendered literally in admin user list")
    signup.close()
    # Two distinct local hosts, one server/port. This adds browser origin isolation.
    split = b.new_context(
        viewport={"width": 1100, "height": 760}, service_workers="block"
    )
    localhost = "http://localhost:" + str(urllib.parse.urlsplit(base).port)
    left = page(split)
    right = page(split)
    left.goto(localhost + "/login/student")
    fill_login(left, "lananh@giasu.local")
    expect(left).to_have_url(re.compile("/student/?$"))
    right.goto(base + "/admin/login")
    fill_login(right, "admin@giasu.local")
    expect(right).to_have_url(re.compile("/admin/?$"))
    assert split.request.get(localhost + "/api/me").json()["role"] == "student"
    assert split.request.get(base + "/admin-api/me").json()["role"] == "admin"
    assert split.request.get(base + "/api/me").json() is None
    check("AUTH-10 localhost user and 127.0.0.1 admin both work on one port")
    split.close()
    # No raw HTML sink in normal app content; CSP disallows inline script and framing.
    for path in [
        "/",
        "/login",
        "/admin/login",
        "/tutors/1",
        "/student",
        "/admin",
        "/offline.html",
        "/api/health",
        "/admin-api/me",
    ]:
        r = ctx.request.get(base + path)
        assert r.status == 200, (path, r.status)
        csp = r.headers.get("content-security-policy", "")
        assert (
            "frame-ancestors 'none'" in csp
            and "script-src 'self'" in csp
            and "script-src-attr 'none'" in csp
            and "'unsafe-eval'" not in csp
        )
        assert (
            r.headers.get("x-frame-options", "").upper() == "DENY"
            and r.headers.get("x-content-type-options") == "nosniff"
        )
    check("SEC-01 security headers on 9 HTML/API routes")
    # Actual browser framing from an unrelated loopback HTTP origin and same origin.
    # A second tiny fixture web server is NOT a second TutorConnect instance.
    from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
    from threading import Thread

    class FrameHandler(BaseHTTPRequestHandler):
        def do_GET(self):
            dest = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query).get(
                "dest", ["/"]
            )[0]
            assert dest in ["/", "/login/student", "/admin/login"]
            body = (
                '<html><body><h1>Isolated framing fixture</h1><iframe width="950" height="610" src="'
                + base
                + dest
                + '"></iframe></body></html>'
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    fixture = ThreadingHTTPServer(("127.0.0.1", 0), FrameHandler)
    Thread(target=fixture.serve_forever, daemon=True).start()
    frames = b.new_context(
        viewport={"width": 1100, "height": 750}, service_workers="block"
    )
    f = page(frames)
    flags = []
    failures = []
    responses = []
    f.on("console", lambda msg: flags.append(msg.text))
    f.on("requestfailed", lambda req: failures.append((req.url, req.failure)))
    f.on(
        "response",
        lambda r: responses.append(
            (r.url, r.status, r.headers.get("content-security-policy", ""))
        ),
    )
    try:
        for label, origin in [
            ("cross", "http://127.0.0.1:" + str(fixture.server_port)),
            ("same", base),
        ]:
            for dest in ["/", "/login/student", "/admin/login"]:
                url = origin + "/__tc_frame_fixture?dest=" + urllib.parse.quote(dest)
                target = base + dest
                if label == "same":
                    f.route(
                        url,
                        lambda route: route.fulfill(
                            status=200,
                            content_type="text/html",
                            body='<html><body><h1>Isolated framing fixture</h1><iframe width="950" height="610" src="'
                            + target
                            + '"></iframe></body></html>',
                        ),
                    )
                flags.clear()
                failures.clear()
                responses.clear()
                f.goto(url)
                f.wait_for_timeout(500)
                assert any(
                    x[0] == target and x[1] == 200 and "frame-ancestors 'none'" in x[2]
                    for x in responses
                ), (label, dest, responses)
                assert (target, "net::ERR_BLOCKED_BY_RESPONSE") in failures, (
                    label,
                    dest,
                    failures,
                    flags,
                )
                assert len(f.frames) == 2 and (
                    f.frames[1].url in ("", "about:blank")
                    or f.frames[1].url.startswith("chrome-error:")
                ), (label, dest, [x.url for x in f.frames])
                if label == "same":
                    f.unroute(url)
                check(
                    "CJ-"
                    + label
                    + " "
                    + dest
                    + " denied in Chromium (HTTP response with CSP, browser blocked)"
                )
        screenshot(f, "05-clickjacking-denied.png")
    finally:
        fixture.shutdown()
        fixture.server_close()
    b.close()
    print("SUMMARY", len(PASS), "checks passed")
