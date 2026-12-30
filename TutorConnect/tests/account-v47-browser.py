import os, re, base64, hashlib, hmac, struct, time, json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

assert os.environ.get("TC_RUN_ISOLATED") == "1"
assert re.fullmatch(r"tc23_\d+_\d+", os.environ["DB_NAME"])
base = os.environ["TC_URL"].rstrip("/")
assert urlsplit(base).hostname in ("127.0.0.1", "localhost")
screens = Path(os.environ.get("TC47_SCREENSHOTS", "/tmp/tc47-screens"))
screens.mkdir(parents=True, exist_ok=True)
checks = []


def check(title, condition=True):
    assert condition, title
    checks.append(title)
    print("PASS", title, flush=True)


def otp(seed, step=None):
    if step is None:
        step = int(time.time()) // 30
    h = hmac.new(base64.b32decode(seed), struct.pack(">Q", step), hashlib.sha1).digest()
    i = h[-1] & 15
    return f"{(int.from_bytes(h[i:i+4],'big')&0x7fffffff)%1000000:06d}"


def api(c, path, data=None, method="GET", admin=False, status=200):
    r = c.request.fetch(
        base + ("/admin-api" if admin else "/api") + path, data=data, method=method
    )
    assert r.status == status, (path, r.status, status, r.text()[:180])
    return r.json()


def login(c, role, email, password):
    return api(
        c,
        "/login/" + role,
        {"email": email, "password": password},
        "POST",
        role == "admin",
    )


with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.environ.get("TC_CHROMIUM") or None,
        args=["--no-sandbox", "--disable-dev-shm-usage"],
    )
    c = browser.new_context(
        viewport={"width": 1440, "height": 900}, service_workers="block"
    )
    old = browser.new_context(service_workers="block")
    anon = browser.new_context(service_workers="block")
    page = c.new_page()
    page.goto(base + "/admin/login")
    page.get_by_label("Email", exact=True).fill("admin@giasu.local")
    page.locator("input[name=password]").fill("password")
    page.get_by_role("button", name="Đăng nhập", exact=True).click()
    expect(page).to_have_url(re.compile("/admin$"))
    check(
        "Local admin demo works without MFA or password change",
        api(c, "/me", admin=True)["role"] == "admin",
    )
    login(old, "admin", "admin@giasu.local", "password")
    login(c, "student", "lananh@giasu.local", "password")
    check(
        "Student and admin sessions coexist",
        api(c, "/me")["role"] == "student"
        and api(c, "/me", admin=True)["role"] == "admin",
    )
    page.goto(base + "/admin/settings")
    expect(
        page.get_by_role("heading", name="Cài đặt tài khoản và bảo mật")
    ).to_be_visible()
    page.screenshot(path=str(screens / "01-account-settings.png"))
    profile = page.locator("#account-info")
    profile.get_by_label("Họ và tên").fill("Admin kiểm thử")
    profile.get_by_label("Số điện thoại").fill("0900001234")
    profile.get_by_role("button", name="Lưu thông tin").click()
    expect(profile.get_by_text("Đã lưu thông tin cá nhân.")).to_be_visible()
    check(
        "Admin profile update persisted",
        api(c, "/account/security", admin=True)["name"] == "Admin kiểm thử",
    )
    check(
        "Unauthenticated settings denied",
        api(anon, "/account/security", admin=True, status=401)["error"],
    )
    api(
        c,
        "/account/password",
        {"password": "incorrect", "newPassword": "Change-Only-Isolated-47"},
        "POST",
        True,
        400,
    )
    pwform = page.locator("#account-password")
    pwform.get_by_label("Mật khẩu hiện tại").fill("password")
    pwform.get_by_label("Mật khẩu mới", exact=True).fill("Change-Only-Isolated-47")
    pwform.get_by_label("Xác nhận mật khẩu mới").fill("Change-Only-Isolated-47")
    pwform.get_by_role("button", name="Đổi mật khẩu").click()
    expect(
        pwform.get_by_text("Đã đổi mật khẩu. Các phiên cũ đã hết hiệu lực.")
    ).to_be_visible()
    check(
        "Password change invalidates other admin sessions but preserves current and student",
        api(old, "/me", admin=True) is None
        and api(c, "/me", admin=True)["role"] == "admin"
        and api(c, "/me")["role"] == "student",
    )
    api(
        old,
        "/login/admin",
        {"email": "admin@giasu.local", "password": "password"},
        "POST",
        True,
        401,
    )
    login(old, "admin", "admin@giasu.local", "Change-Only-Isolated-47")
    mf = page.locator("#account-mfa")
    mf.get_by_label("Mật khẩu hiện tại").fill("Change-Only-Isolated-47")
    mf.get_by_role("button", name="Thiết lập xác thực hai bước").click()
    expect(mf.get_by_alt_text("QR thiết lập Authenticator")).to_be_visible()
    seed = (
        mf.get_by_text("Khóa nhập thủ công:", exact=False)
        .locator("strong")
        .inner_text()
    )
    check(
        "QR generated locally and base32 seed is valid",
        len(base64.b32decode(seed)) == 20
        and mf.get_by_alt_text("QR thiết lập Authenticator")
        .get_attribute("src")
        .startswith("data:image/png;base64,"),
    )
    mf.get_by_label("Mật khẩu hiện tại").fill("Change-Only-Isolated-47")
    mf.get_by_label("Mã OTP 6 số").fill(otp(seed))
    mf.get_by_role("button", name="Kích hoạt").click()
    expect(mf.get_by_text("Mã khôi phục chỉ hiển thị một lần")).to_be_visible()
    recovery = mf.locator("li").all_inner_texts()
    assert len(recovery) == 8 and all(re.fullmatch("[A-F0-9]{24}", x) for x in recovery)
    check(
        "MFA enabled and recovery codes issued",
        api(c, "/account/security", admin=True)["mfaEnabled"]
        and api(old, "/me", admin=True) is None,
    )
    mf.get_by_role("button", name="Tôi đã lưu mã").click()
    page.screenshot(path=str(screens / "02-mfa-enabled.png"))
    api(c, "/logout", {}, "POST", True)
    page.goto(base + "/admin/login")
    page.get_by_label("Email", exact=True).fill("admin@giasu.local")
    page.locator("input[name=password]").fill("Change-Only-Isolated-47")
    page.get_by_role("button", name="Đăng nhập", exact=True).click()
    expect(page.get_by_role("heading", name="Xác thực hai bước")).to_be_visible()
    check(
        "Password-only login does not issue admin session",
        api(c, "/me", admin=True) is None,
    )
    api(c, "/admin/users", admin=True, status=401)
    page.get_by_label("Mã xác thực", exact=True).fill("000000")
    page.get_by_role("button", name="Xác minh và đăng nhập").click()
    expect(page.get_by_role("alert")).to_contain_text("Mã không hợp lệ")
    page.screenshot(path=str(screens / "03-mfa-verify.png"))
    page.get_by_label("Mã xác thực", exact=True).fill(recovery[0])
    page.get_by_role("button", name="Xác minh và đăng nhập").click()
    expect(page).to_have_url(re.compile("/admin$"))
    check(
        "Recovery code authenticates once",
        api(c, "/account/security", admin=True)["recoveryLeft"] == 7,
    )
    other = browser.new_context(service_workers="block")
    check(
        "MFA challenge response not a user session",
        login(other, "admin", "admin@giasu.local", "Change-Only-Isolated-47")[
            "mfaRequired"
        ],
    )
    api(other, "/auth/mfa/verify", {"code": recovery[0]}, "POST", True, 400)
    check("Consumed recovery code rejected")
    # Authentic OTP after activation step; tolerate clock roll-over without reusing it.
    step = int(time.time()) // 30 + 1
    api(other, "/auth/mfa/verify", {"code": otp(seed, step)}, "POST", True)
    check("TOTP login succeeds", api(other, "/me", admin=True)["role"] == "admin")
    api(
        c,
        "/account/sessions/revoke",
        {"password": "Change-Only-Isolated-47", "code": recovery[1]},
        "POST",
        True,
    )
    check(
        "Revoke other sessions without affecting learner",
        api(other, "/me", admin=True) is None
        and api(c, "/me", admin=True)["role"] == "admin"
        and api(c, "/me")["role"] == "student",
    )
    rotated = api(
        c,
        "/account/mfa/recovery",
        {"password": "Change-Only-Isolated-47", "code": recovery[2]},
        "POST",
        True,
    )
    check(
        "Recovery rotation restores eight unused codes",
        api(c, "/account/security", admin=True)["recoveryLeft"] == 8,
    )
    staff = api(
        c,
        "/privacy/admin/roles",
        {
            "name": "Test staff",
            "email": "security47-staff@example.test",
            "password": "StaffOnly-Isolated47",
            "scope": "vetting",
        },
        "POST",
        True,
        201,
    )
    staffctx = browser.new_context(service_workers="block")
    check(
        "Secondary admin can use localhost before enrollment",
        login(
            staffctx, "admin", "security47-staff@example.test", "StaffOnly-Isolated47"
        )["role"]
        == "admin",
    )
    # Preserve primary admin for public-mode verification in companion test.
    learner = browser.new_context(service_workers="block")
    student_email = "security47@example.test"
    p = "LearnerOnly-Isolated47"
    api(
        learner,
        "/register",
        {
            "name": "Học viên kiểm thử",
            "email": student_email,
            "password": p,
            "role": "student",
        },
        "POST",
        False,
        201,
    )
    ls = api(learner, "/account/security")
    check("New learner 2FA optional", not ls["mfaEnabled"])
    if ls["mailEnabled"]:
        # Mail fixture intercepts exactly the delivery API. No external recipient receives mail.
        api(
            learner,
            "/account/email/request",
            {"email": "security47-new@example.test", "password": p},
            "POST",
        )
        messages = Path(os.environ["TC47_MAILBOX"]).read_text().splitlines()
        token = json.loads(messages[-1])["text"].splitlines()[1]
        api(learner, "/account/email/confirm", {"token": token}, "POST")
        check(
            "Mail verification and email change persisted",
            api(learner, "/account/security")["email"] == "security47-new@example.test",
        )
        api(learner, "/account/email/confirm", {"token": token}, "POST", False, 400)
        api(
            anon,
            "/auth/password/request",
            {"email": "security47-new@example.test", "role": "student"},
            "POST",
        )
        token = json.loads(
            Path(os.environ["TC47_MAILBOX"]).read_text().splitlines()[-1]
        )["text"].splitlines()[1]
        api(
            anon,
            "/auth/password/reset",
            {"token": token, "newPassword": "LearnerNew-Isolated47", "role": "student"},
            "POST",
        )
        check("Password reset invalidates sessions", api(learner, "/me") is None)
        api(
            anon,
            "/auth/password/reset",
            {"token": token, "newPassword": "Another-Isolated47", "role": "student"},
            "POST",
            False,
            400,
        )
        login(
            learner, "student", "security47-new@example.test", "LearnerNew-Isolated47"
        )
        check("Reset token single-use; new password works")
    else:
        api(
            learner,
            "/account/email/request",
            {"email": "security47-new@example.test", "password": p},
            "POST",
            False,
            503,
        )
        check("No configured email means no fake verification")
    learner_pwd = "LearnerNew-Isolated47" if ls["mailEnabled"] else p
    learner_address = (
        "security47-new@example.test" if ls["mailEnabled"] else student_email
    )
    config = api(learner, "/account/mfa/setup", {"password": learner_pwd}, "POST")
    codes = api(
        learner,
        "/account/mfa/enable",
        {"password": learner_pwd, "activationCode": otp(config["secret"])},
        "POST",
    )["recoveryCodes"]
    api(learner, "/logout", {}, "POST")
    assert login(learner, "student", learner_address, learner_pwd)["mfaRequired"]
    assert api(learner, "/me") is None
    api(learner, "/auth/mfa/verify", {"code": codes[0]}, "POST")
    check(
        "Learner optional MFA cannot be bypassed at password step",
        api(learner, "/me")["role"] == "student",
    )
    api(
        learner,
        "/account/mfa/disable",
        {"password": learner_pwd, "code": codes[1]},
        "POST",
    )
    api(learner, "/logout", {}, "POST")
    check(
        "Learner can disable optional MFA",
        login(learner, "student", learner_address, learner_pwd)["role"] == "student",
    )
    locked = browser.new_context(service_workers="block")
    lock_email = "security47-lock@example.test"
    lock_password = "LockOnly-Isolated47"
    api(
        locked,
        "/register",
        {
            "name": "Kiểm thử giới hạn",
            "email": lock_email,
            "password": lock_password,
            "role": "student",
        },
        "POST",
        False,
        201,
    )
    setup_lock = api(locked, "/account/mfa/setup", {"password": lock_password}, "POST")
    lock_codes = api(
        locked,
        "/account/mfa/enable",
        {"password": lock_password, "activationCode": otp(setup_lock["secret"])},
        "POST",
    )["recoveryCodes"]
    api(locked, "/logout", {}, "POST")
    login(locked, "student", lock_email, lock_password)
    for _ in range(5):
        api(locked, "/auth/mfa/verify", {"code": "invalid-code"}, "POST", False, 400)
    api(locked, "/auth/mfa/verify", {"code": lock_codes[0]}, "POST", False, 400)
    check("Five failed OTP attempts invalidate the challenge")
    login(locked, "student", lock_email, lock_password)
    for _ in range(5):
        api(locked, "/auth/mfa/verify", {"code": "invalid-code"}, "POST", False, 400)
    api(
        locked,
        "/login/student",
        {"email": lock_email, "password": lock_password},
        "POST",
        False,
        429,
    )
    check("Account-level MFA throttle persists across new challenges")
    home = anon.new_page()
    home.goto(base)
    expect(
        home.get_by_role("heading", name="Tìm gia sư phù hợp", exact=True)
    ).to_be_visible()
    expect(home.locator('img[src="/photos/learning.jpg"]')).to_be_visible()
    assert home.locator('img[src="/photos/learning.jpg"]').evaluate(
        "(im)=>im.complete && im.naturalWidth>0"
    )
    home.screenshot(path=str(screens / "04-home-stock.png"), full_page=False)
    check("Stock images decode and load from same origin")
    mobile = browser.new_context(
        viewport={"width": 390, "height": 844}, service_workers="block"
    )
    login(mobile, "student", "lananh@giasu.local", "password")
    mp = mobile.new_page()
    mp.goto(base + "/student/settings")
    expect(
        mp.get_by_role("heading", name="Cài đặt tài khoản và bảo mật")
    ).to_be_visible()
    check(
        "Mobile account settings fit viewport",
        mp.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),
    )
    mp.screenshot(path=str(screens / "05-mobile-settings.png"))
    # Persist no secrets in logs. Only test fixture process may use this file for follow-up isolated public test.
    if os.environ.get("TC47_PRIVATE_STATE"):
        Path(os.environ["TC47_PRIVATE_STATE"]).write_text(
            json.dumps(
                {
                    "adminSeed": seed,
                    "step": step,
                    "recovery": rotated["recoveryCodes"][0],
                }
            )
        )
    browser.close()
print(f"Total: {len(checks)} groups")
