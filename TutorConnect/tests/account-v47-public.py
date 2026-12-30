import os, json, re, subprocess, time, urllib.request, urllib.error, http.cookiejar
from pathlib import Path

assert os.environ.get("TC_RUN_ISOLATED") == "1" and re.fullmatch(
    r"tc23_\d+_\d+", os.environ["DB_NAME"]
)
state = json.loads(Path(os.environ["TC47_PRIVATE_STATE"]).read_text())
env = {
    **os.environ,
    "AUTH_MODE": "public",
    "COOKIE_SECURE": "true",
    "APP_BASE_URL": "https://tutorconnect.example.test",
    "PORT": "33922",
}
base = "http://127.0.0.1:33922"
cookie = {}


def call(path, data=None, method="GET", status=200, send=True):
    headers = {"Content-Type": "application/json"}
    if send:
        headers["Cookie"] = "; ".join(f"{k}={v}" for k, v in cookie.items())
    request = urllib.request.Request(
        base + path,
        None if data is None else json.dumps(data).encode(),
        headers,
        method=method,
    )
    try:
        response = urllib.request.urlopen(request, timeout=10)
    except urllib.error.HTTPError as e:
        response = e
    with response:
        assert response.status == status, (path, response.status, status)
        for line in response.headers.get_all("Set-Cookie", []):
            k, v = line.split(";", 1)[0].split("=", 1)
            cookie[k] = v
            if v and k.startswith("tc_admin"):
                assert "Secure" in line and "HttpOnly" in line
        return json.loads(response.read().decode())


p = subprocess.Popen(
    ["node", "dist/server.js"],
    cwd="backend",
    env=env,
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
)
try:
    for _ in range(80):
        try:
            if call("/api/health", send=False)["ok"]:
                break
        except (OSError, AssertionError):
            pass
        assert p.poll() is None, "Public mode did not start"
        time.sleep(0.25)
    assert call("/api/health", send=False)["ok"]
    call(
        "/admin-api/login/admin",
        {"email": "security47-staff@example.test", "password": "StaffOnly-Isolated47"},
        "POST",
        403,
    )
    print("PASS Public mode rejects unprepared admin")
    assert call(
        "/admin-api/login/admin",
        {"email": "admin@giasu.local", "password": "Change-Only-Isolated-47"},
        "POST",
    )["mfaRequired"]
    assert call("/admin-api/me") is None
    call("/admin-api/admin/users", status=401)
    assert (
        call("/admin-api/auth/mfa/verify", {"code": state["recovery"]}, "POST")["role"]
        == "admin"
    )
    assert call("/admin-api/me")["role"] == "admin"
    print("PASS Public admin requires second factor and uses Secure HttpOnly cookie")
    call(
        "/admin-api/account/mfa/disable",
        {"password": "Change-Only-Isolated-47", "code": state["recovery"]},
        "POST",
        403,
    )
    print("PASS Public mode disallows disabling admin 2FA")
    assert (
        call(
            "/api/login/student",
            {"email": "lananh@giasu.local", "password": "password"},
            "POST",
        )["role"]
        == "student"
    )
    assert (
        call("/api/me")["role"] == "student"
        and call("/admin-api/me")["role"] == "admin"
    )
    print("PASS User and admin sessions remain separate in public mode")
finally:
    p.terminate()
    try:
        p.wait(timeout=8)
    except subprocess.TimeoutExpired:
        p.kill()
        p.wait()
