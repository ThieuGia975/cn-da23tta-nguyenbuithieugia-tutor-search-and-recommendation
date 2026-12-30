from fixture_login import fixture_login, fixture_api_path

"""Exercise v2.2 against a disposable demo DB. No real payment gateway calls."""
import datetime as d
import http.cookiejar
import json
import os
import secrets
import urllib.error
import urllib.request

BASE = os.getenv("TC_URL", "http://127.0.0.1:8080").rstrip("/")


def client():
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({}),
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
    )


def call(c, path, data=None, method="GET", code=200):
    req = urllib.request.Request(
        BASE + fixture_api_path(path, c),
        None if data is None else json.dumps(data).encode(),
        method=method,
        headers={"Content-Type": "application/json"},
    )
    try:
        response = c.open(req, timeout=12)
    except urllib.error.HTTPError as e:
        response = e
    with response:
        got = json.loads(response.read())
        assert response.status == code, (path, method, response.status, got)
        return got


def login(name):
    c = client()
    call(
        c,
        fixture_login(name),
        {"email": name + "@giasu.local", "password": "password"},
        "POST",
    )
    return c


student, tutor, admin = login("lananh"), login("triet"), login("admin")
other = client()
call(
    other,
    "/register",
    {
        "email": "ws-" + secrets.token_hex(4) + "@example.test",
        "password": "test-only-2026",
        "role": "student",
        "name": "Kiểm thử lịch riêng",
    },
    "POST",
    201,
)
now = d.datetime.now(d.timezone(d.timedelta(hours=7))).date()
date = str(now + d.timedelta(days=1))
notes = "/calendar/notes"
sample = {
    "title": "Chuẩn bị tài liệu",
    "date": date,
    "startTime": "14:00",
    "endTime": "15:00",
    "description": "Ghi chú riêng của học sinh",
    "color": "purple",
}
item = call(student, notes, sample, "POST", 201)
assert (
    item["title"] == sample["title"]
    and item["startTime"] == "14:00"
    and item["endTime"] == "15:00"
)
assert any(n["id"] == item["id"] for n in call(student, notes + "?month=" + date[:7]))
assert not call(tutor, notes + "?month=" + date[:7])
assert not call(other, notes + "?month=" + date[:7])
call(admin, notes + "?month=" + date[:7], code=403)
call(other, notes + "/" + str(item["id"]), sample, "PATCH", 404)
call(tutor, notes + "/" + str(item["id"]), None, "DELETE", 404)
assert (
    call(
        student,
        notes + "/" + str(item["id"]),
        dict(sample, title="Chuẩn bị bài tập"),
        "PATCH",
    )["title"]
    == "Chuẩn bị bài tập"
)
call(student, notes, dict(sample, endTime="13:00"), "POST", 400)
call(student, notes, dict(sample, date="2099-02-30"), "POST", 400)
assert call(student, notes + "/" + str(item["id"]), None, "DELETE")["ok"]
assert not call(student, notes + "?month=" + date[:7])
t = call(
    tutor, notes, dict(sample, startTime=None, endTime=None, color="green"), "POST", 201
)
assert t["startTime"] is None and t["color"] == "green"

for attempt in range(1, 20):
    day = str(now + d.timedelta(days=attempt))
    free = call(student, "/bookings/slots?tutorId=1&date=" + day)["slots"]
    if free:
        break
else:
    raise AssertionError("No demo availability.")
payload = {"tutorId": 1, "subjectId": 1, "mode": "online", "date": day, "time": free[0]}
booking = call(student, "/bookings", payload, "POST", 201)
path = f"/bookings/{booking['id']}"
assert any(
    n["bookingId"] == booking["id"] and not n["read"]
    for n in call(tutor, "/notifications")
)
call(tutor, path, {"action": "accept"}, "PATCH")
assert any(
    n["bookingId"] == booking["id"] and not n["read"]
    for n in call(student, "/notifications")
)
assert call(student, "/notifications/read-all", {}, "PATCH")["ok"]
assert all(n["read"] for n in call(student, "/notifications"))
if os.environ.get("TC_SKIP_PAYMENT") != "1":
    path += "/payment"
    info = call(student, path)
    assert info["mode"] == "demo" and info["amount"] > 0 and info["canPay"]
    call(other, path, code=404)
    intent = call(student, path, {}, "POST")
    assert intent["status"] == "pending" and intent["amount"] == info["amount"]
    assert call(student, path, {}, "POST")["reference"] == intent["reference"]
    failed = call(
        student,
        path + "/demo",
        {"result": "failed", "reference": intent["reference"]},
        "POST",
    )
    assert failed["status"] == "failed"
    retry = call(student, path, {}, "POST")
    assert retry["status"] == "pending" and retry["reference"] != intent["reference"]
    assert (
        call(
            student,
            path + "/demo",
            {"result": "paid", "reference": retry["reference"]},
            "POST",
        )["status"]
        == "paid"
    )
    assert call(tutor, path)["status"] == "paid"
    assert call(student, path)["canPay"] is False
    assert any(
        p["bookingId"] == booking["id"] and p["status"] == "paid"
        for p in call(student, "/payments")
    )
    assert not call(other, "/payments")
print(
    "PASS: personal calendar CRUD/private ownership; booking notice; demo quote, failure, retry, paid state and transaction history."
)
