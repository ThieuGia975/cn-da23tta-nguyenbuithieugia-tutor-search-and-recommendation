from fixture_login import fixture_login, fixture_api_path

"""Integration checks for a disposable TutorConnect demo DB."""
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


g = client()
pair = call(g, "/compare?ids=2,1,999999")
assert [t["id"] for t in pair["items"]] == [2, 1] and pair["missingIds"] == [999999]
assert call(g, "/compare?ids=1,1")["items"][0]["id"] == 1
call(g, "/compare?ids=1,2,3,4", code=400)
assert call(g, "/compare?ids=12")["missingIds"] == [
    12
], "Pending demo tutor must be private."
s, t, o = login("lananh"), login("triet"), client()
call(
    o,
    "/register",
    {
        "email": "test-" + secrets.token_hex(4) + "@example.test",
        "password": "testing-only-2026",
        "role": "student",
        "name": "Học sinh kiểm thử",
    },
    "POST",
    201,
)
today = d.datetime.now(d.timezone(d.timedelta(hours=7))).date()
for i in range(2, 20):
    day = str(today + d.timedelta(days=i))
    slots = call(g, "/bookings/slots?tutorId=1&date=" + day)["slots"]
    if len(slots) >= 4:
        break
else:
    raise AssertionError("Not enough seeded slots.")
payload = {"tutorId": 1, "subjectId": 1, "mode": "online", "date": day}
b = call(s, "/bookings", dict(payload, time=slots[0]), "POST", 201)
path = f"/bookings/{b['id']}"
prop = path + "/reschedules"
call(t, path, {"action": "accept"}, "PATCH")
first = call(
    s, prop, {"date": day, "time": slots[1], "note": "Em có lịch thi."}, "POST", 201
)["id"]
assert call(t, prop)["items"][0]["proposedBy"] == b["studentId"]
assert slots[0] not in call(g, "/bookings/slots?tutorId=1&date=" + day)["slots"]
assert slots[1] in call(g, "/bookings/slots?tutorId=1&date=" + day)["slots"]
call(o, prop, code=404)
call(s, prop, {"proposalId": first, "action": "accept"}, "PATCH", 403)
call(t, prop, {"date": day, "time": slots[2]}, "POST", 409)
assert (
    call(t, prop, {"proposalId": first, "action": "decline"}, "PATCH")["status"]
    == "declined"
)

second = call(t, prop, {"date": day, "time": slots[2]}, "POST", 201)["id"]
assert (
    call(t, prop, {"proposalId": second, "action": "withdraw"}, "PATCH")["status"]
    == "withdrawn"
)

third = call(s, prop, {"date": day, "time": slots[1]}, "POST", 201)["id"]
collision = call(o, "/bookings", dict(payload, time=slots[1]), "POST", 201)
call(t, prop, {"proposalId": third, "action": "accept"}, "PATCH", 409)
assert (
    next(b1 for b1 in call(s, "/bookings") if b1["id"] == b["id"])["time"] == slots[0]
)
call(o, f"/bookings/{collision['id']}", {"action": "cancel"}, "PATCH")

assert (
    call(t, prop, {"proposalId": third, "action": "accept"}, "PATCH")["status"]
    == "accepted"
)
updated = next(b1 for b1 in call(s, "/bookings") if b1["id"] == b["id"])
free = call(s, "/bookings/slots?tutorId=1&date=" + day)["slots"]
assert updated["time"] == slots[1] and slots[1] not in free and slots[0] in free
assert any(
    n["bookingId"] == b["id"] and "lịch" in n["text"] for n in call(s, "/notifications")
)

fourth = call(s, prop, {"date": day, "time": slots[3]}, "POST", 201)["id"]
call(s, path, {"action": "cancel"}, "PATCH")
assert call(s, prop)["items"][0]["status"] == "expired"
call(t, prop, {"proposalId": fourth, "action": "accept"}, "PATCH", 409)
print(
    "PASS: comparison, proposal permissions, duplicate proposal, refusal, withdrawal, collision, atomic shift, history, notification and expiry."
)
