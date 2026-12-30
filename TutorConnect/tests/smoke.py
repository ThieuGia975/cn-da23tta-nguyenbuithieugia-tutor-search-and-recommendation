from fixture_login import fixture_api_path

"""Smoke test for a clean demo DB; creates and cancels one request."""
import datetime as d
import http.cookiejar
import json
import os
import secrets
import urllib.error
import urllib.request

BASE = os.environ.get("TC_URL", "http://localhost:8080").rstrip("/")


def client():
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({}),
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
    )


def api(c, path, data=None, method="GET", expect=200):
    url = BASE + fixture_api_path(path, c)
    req = urllib.request.Request(
        url,
        None if data is None else json.dumps(data).encode(),
        method=method,
        headers={"Content-Type": "application/json"},
    )
    try:
        res = c.open(req, timeout=15)
    except urllib.error.HTTPError as ex:
        res = ex
    with res:
        body = json.loads(res.read())
        assert res.status == expect, (method, path, res.status, body)
        return body


g = client()
assert api(g, "/health")["ok"]
with g.open(BASE + "/", timeout=15) as res:
    assert res.status == 200 and "LearnBridge" in res.read().decode()
meta = api(g, "/meta")
math = next(s for s in meta["subjects"] if "Toán" in s["name"])
assert api(g, "/tutors?subjectId=" + str(math["id"]))["total"] > 0
public = api(g, "/tutors/1")
assert public["availability"] and math["id"] in public["subjectIds"]
rank = api(g, "/recommend", {"subjectIds": [math["id"]], "budget": 200000}, "POST")
assert rank["items"] and rank["items"][0]["reasons"]
if os.environ.get("TC_WITH_PYTHON") == "1":
    assert rank["strategy"] == "python-content", rank["strategy"]
helper = api(
    g, "/assistant", {"message": "Tìm gia sư Toán lớp 12 online dưới 200k"}, "POST"
)
assert (
    helper["criteria"]["subjectIds"] == [math["id"]]
    and helper["criteria"]["budget"] == 200000
    and helper["items"]
)

s, t, a, o = (client() for _ in range(4))
for c, name, role in [
    (s, "lananh", "student"),
    (t, "triet", "tutor"),
    (a, "admin", "admin"),
]:
    assert (
        api(
            c,
            "/login/" + role,
            {"email": f"{name}@giasu.local", "password": "password"},
            "POST",
        )["role"]
        == role
    )
    assert api(c, "/me")["role"] == role
email = "kiemthu-" + secrets.token_hex(4) + "@example.test"
assert (
    api(
        o,
        "/register",
        {
            "email": email,
            "name": "Học viên kiểm thử",
            "password": "tc-demo-tests-1020",
            "role": "student",
        },
        "POST",
        201,
    )["role"]
    == "student"
)
photo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+dYioAAAAASUVORK5CYII="
assert api(o, "/profile/avatar", {"dataUrl": photo}, "POST")["avatar"]
assert api(o, "/profile")["avatar"]
with o.open(BASE + "/api/profile/avatar", timeout=10) as r:
    assert r.headers.get_content_type() == "image/png"
api(g, "/profile/avatar", expect=401)
assert api(o, "/profile/avatar", None, "DELETE")["avatar"] is None
assert (
    api(
        o,
        "/profile",
        {"gradeId": None, "subjectIds": [math["id"]], "goal": "Củng cố Toán"},
        "PATCH",
    )["goal"]
    == "Củng cố Toán"
)
assert api(s, "/admin/users", expect=403)["error"]
assert api(s, "/favorites/1", None, "PUT")["favorite"]
today = d.datetime.now(d.timezone(d.timedelta(hours=7))).date()
for i in range(1, 20):
    day = (today + d.timedelta(days=i)).isoformat()
    active = api(s, "/bookings/slots?tutorId=1&date=" + day)["slots"]
    if active:
        break
else:
    raise AssertionError("Không có khung giờ trong dữ liệu demo")
req = {
    "tutorId": 1,
    "subjectId": math["id"],
    "mode": "online",
    "date": day,
    "time": active[0],
    "message": "Smoke test",
}
record = api(s, "/bookings", req, "POST", 201)
book = record["id"]
path = f"/bookings/{book}"
try:
    api(o, "/bookings", req, "POST", 409)
    api(o, path + "/messages", expect=404)
    api(s, path, {"action": "accept"}, "PATCH", 409)
    assert api(t, path, {"action": "accept"}, "PATCH")["status"] == "accepted"
    api(t, path, {"action": "complete"}, "PATCH", 409)
    api(s, path + "/review", {"rating": 5}, "POST", 409)
    assert api(s, path + "/messages", {"text": "Mình xác nhận giờ học."}, "POST", 201)[
        "text"
    ]
    assert len(api(t, path + "/messages")) == 1
    notices = api(t, "/notifications")
    assert any(n["bookingId"] == book and not n["read"] for n in notices)
    api(t, "/notifications/read-all", {}, "PATCH")
    assert all(n["read"] for n in api(t, "/notifications"))
    assert any(b["id"] == book for b in api(a, "/admin/bookings"))
    assert len(api(a, "/dashboard")["monthStats"]) == 6
    test_name = "Môn kiểm thử " + secrets.token_hex(3)
    api(a, "/admin/subjects", {"name": test_name}, "POST")
    sid = next(x["id"] for x in api(a, "/admin/subjects") if x["name"] == test_name)
    api(a, f"/admin/subjects/{sid}", {}, "DELETE")
    # Existing completed demo request without review validates the allowed review path.
    completed = next(
        (
            b
            for b in api(s, "/bookings")
            if b["status"] == "completed" and not b["hasReview"]
        ),
        None,
    )
    if completed:
        rp = f"/bookings/{completed['id']}/review"
        api(s, rp, {"rating": 4, "comment": "Kiểm thử đánh giá"}, "POST")
        api(s, rp, {"rating": 4}, "POST", 409)
        review = next(
            x for x in api(a, "/admin/reviews") if x["comment"] == "Kiểm thử đánh giá"
        )
        api(
            a,
            f"/admin/reviews/{review['id']}",
            {"visible": False, "reason": "Ẩn đánh giá trong ca kiểm thử."},
            "PATCH",
        )
        assert not any(
            x["comment"] == "Kiểm thử đánh giá"
            for x in api(g, f"/tutors/{completed['tutorId']}")["reviewItems"]
        )
finally:
    api(s, path, {"action": "cancel"}, "PATCH")
assert active[0] in api(s, "/bookings/slots?tutorId=1&date=" + day)["slots"]
api(s, "/logout", {}, "POST")
assert api(s, "/me") is None
print(
    "PASS: catalog, recommendations, assistant, login, profile, roles, booking collision/state, messages, notifications, admin, cancellation."
)
