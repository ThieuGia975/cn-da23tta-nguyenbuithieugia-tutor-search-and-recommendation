from fixture_login import fixture_login, fixture_api_path

"""Regression on a disposable seeded TutorConnect v3.7 database."""
import datetime as dt
import http.cookiejar
import json
import os
import secrets
import urllib.error
import urllib.request
from zoneinfo import ZoneInfo

BASE = os.environ.get("TC_URL", "http://localhost:8086").rstrip("/")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kw):
        return None


def client():
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({}),
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
        NoRedirect(),
    )


def api(c, path, body=None, method="GET", expected=200):
    req = urllib.request.Request(
        BASE + fixture_api_path(path, c),
        None if body is None else json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
        method=method,
    )
    try:
        r = c.open(req, timeout=15)
    except urllib.error.HTTPError as exc:
        r = exc
    with r:
        if r.status == 302:
            data = r.headers["Location"]
        else:
            raw = r.read().decode()
            try:
                data = json.loads(raw)
            except ValueError:
                data = raw
        assert r.status == expected, (method, path, r.status, data)
        if path.startswith(("/student/class-media", "/assessments")):
            assert r.headers["Cache-Control"] == "no-store"
        return data


g, t, a, s, o = (client() for _ in range(5))
for c, who in [(t, "triet"), (a, "admin")]:
    api(
        c,
        fixture_login(who),
        {"email": who + "@giasu.local", "password": "password"},
        "POST",
    )
for c in (s, o):
    api(
        c,
        "/register",
        {
            "name": "Kiểm thử học phí",
            "email": secrets.token_hex(4) + "@example.test",
            "password": "PerSubject-2026",
            "role": "student",
        },
        "POST",
        201,
    )


def rates(x, y):
    return api(
        t,
        "/profile",
        {
            "price": 210000,
            "subjectIds": [1, 2],
            "subjectRates": [{"subjectId": 1, "rate": x}, {"subjectId": 2, "rate": y}],
        },
        "PATCH",
    )


def rmap(tutor):
    return {x["subjectId"]: x["rate"] for x in tutor["subjectRates"]}


def to_one(obj):
    return next(x for x in obj["items"] if x["id"] == 1)


def slots(date):
    return api(g, "/bookings/slots?tutorId=1&date=" + date)["slots"]


def params(subject, cost, start=3, need=1):
    today = dt.datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date()
    for delta in range(start, 50):
        date = (today + dt.timedelta(days=delta)).isoformat()
        rows = set(slots(date))
        for i in range(1, need):
            rows &= set(slots((today + dt.timedelta(days=delta + 7 * i)).isoformat()))
        if rows:
            return {
                "tutorId": 1,
                "subjectId": subject,
                "mode": "online",
                "date": date,
                "time": sorted(rows)[0],
                "expectedPrice": cost,
            }
    raise Exception("No slots")


assert rmap(rates(123000, 187000)) == {1: 123000, 2: 187000}
api(s, "/profile", {"subjectRates": [{"subjectId": 1, "rate": 1000}]}, "PATCH", 403)
api(t, "/profile", {"subjectRates": [{"subjectId": 3, "rate": 1000}]}, "PATCH", 400)
assert rmap(api(t, "/profile", {"subjectIds": [1, 2]}, "PATCH")) == {
    1: 123000,
    2: 187000,
}
public = api(g, "/tutors/1")
assert rmap(public) == {1: 123000, 2: 187000} and public["priceScope"] == "minimum"
assert (
    to_one(api(g, "/tutors?q=Tri%E1%BA%BFt&subjectId=1&maxPrice=130000"))["price"]
    == 123000
)
assert not api(g, "/tutors?q=Tri%E1%BA%BFt&subjectId=2&maxPrice=130000")["items"]
assert (
    to_one(api(g, "/tutors?q=Tri%E1%BA%BFt&subjectId=2&minPrice=180000"))["price"]
    == 187000
)
assert (
    to_one(
        api(
            g,
            "/recommend",
            {"subjectIds": [1], "budget": 130000, "must": ["subject", "budget"]},
            "POST",
        )
    )["price"]
    == 123000
)
assert not any(
    x["id"] == 1
    for x in api(
        g,
        "/recommend",
        {"subjectIds": [1, 2], "budget": 160000, "must": ["subject", "budget"]},
        "POST",
    )["items"]
)
pair = to_one(
    api(
        g,
        "/recommend",
        {"subjectIds": [1, 2], "budget": 190000, "must": ["subject", "budget"]},
        "POST",
    )
)
assert pair["price"] == 187000 and pair["priceScope"] == "matched-max"
math = api(g, "/chatbot", {"message": "Tìm gia sư dạy Toán dưới 130k"}, "POST")
assert to_one(math)["price"] == 123000
physics = api(g, "/chatbot", {"message": "Tìm gia sư dạy Vật lý dưới 130k"}, "POST")
assert not any(x["id"] == 1 for x in physics["items"])
ordinary = api(s, "/bookings", params(1, 123000), "POST", 201)
assert ordinary["lessonPrice"] == 123000
api(s, "/bookings", params(2, 123000, 5), "POST", 409)
group = api(o, "/lesson-series", {**params(2, 187000, 6, 2), "weeks": 2}, "POST", 201)
assert group["pricePerLesson"] == 187000 and group["totalPrice"] == 374000
api(t, "/profile/trial-settings", {"mode": "free", "price": 0}, "PUT")
trial = api(s, "/lesson-trials", params(2, 0, 10), "POST", 201)
assert trial["pricePerLesson"] == 0 and trial["kind"] == "trial-free"
assert rmap(rates(160000, 250000)) == {1: 160000, 2: 250000}
i = ordinary["id"]
j = group["bookingIds"][0]
k = trial["bookingIds"][0]
for v, cost, c in [(i, 123000, s), (j, 187000, o), (k, 0, s)]:
    assert (
        api(t, f"/bookings/{v}", {"action": "accept"}, "PATCH")["lessonPrice"] == cost
    )
    assert api(c, f"/bookings/{v}/payment")["amount"] == cost
new = params(1, 160000, 12)
prop = api(
    s,
    f"/bookings/{i}/reschedules",
    {"date": new["date"], "time": new["time"]},
    "POST",
    201,
)
assert (
    api(
        t,
        f"/bookings/{i}/reschedules",
        {"proposalId": prop["id"], "action": "accept"},
        "PATCH",
    )["status"]
    == "accepted"
)
pay = api(s, f"/bookings/{i}/payment", {}, "POST")
assert pay["amount"] == 123000
assert (
    api(
        s,
        f"/bookings/{i}/payment/demo",
        {"result": "paid", "reference": pay["reference"]},
        "POST",
    )["status"]
    == "paid"
)
assert (
    next(x for x in api(t, "/ledger")["items"] if x["bookingId"] == i)["initialAmount"]
    == 123000
)
assert api(o, f"/bookings/{j}/payment", {}, "POST")["amount"] == 187000
assert not api(s, f"/bookings/{k}/payment")["canPay"]
stale = params(1, 123000, 14)
api(s, "/bookings", stale, "POST", 409)
fresh = api(s, "/bookings", {**stale, "expectedPrice": 160000}, "POST", 201)
assert fresh["lessonPrice"] == 160000
assert rmap(rates(160000, None)) == {1: 160000, 2: 210000}
assert api(o, f"/bookings/{j}/payment")["amount"] == 187000
print(
    "PASS: profile defaults/authorization, exact and multi-subject prices, search and assistant budgets, stale quotes, immutable single/series/trial prices, sandbox payment amount."
)
