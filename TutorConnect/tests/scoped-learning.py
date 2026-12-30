from fixture_login import fixture_login, fixture_api_path

"""Real API regression on a disposable seeded database. Does not visit external URLs."""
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


g, t, z, a, s, o = (client() for _ in range(6))
for c, who in [(t, "triet"), (z, "phuc"), (a, "admin")]:
    api(
        c,
        fixture_login(who),
        {"email": who + "@giasu.local", "password": "password"},
        "POST",
    )
marker = secrets.token_hex(3)
for c, k in [(s, "student"), (o, "other")]:
    api(
        c,
        "/register",
        {
            "name": "Kiểm thử " + k,
            "email": k + marker + "@example.test",
            "password": "Scoped-demo-2026",
            "role": "student",
        },
        "POST",
        201,
    )
assert {x["id"] for x in api(t, "/tutor/media/subjects")} == {1, 2}

external = "https://docs.google.com/forms/d/e/fixture-" + marker + "/viewform"


def create(
    c, subject, name, visibility="enrolled", kind="assessment", url=external, status=201
):
    return api(
        c,
        "/tutor/media",
        {
            "subjectId": subject,
            "kind": kind,
            "visibility": visibility,
            "title": name + " " + marker,
            "url": url,
        },
        "POST",
        status,
    )


def approve(item):
    api(a, f"/admin/media/{item['id']}", {"status": "approved"}, "PATCH")


def op(item, c, expected, child=None):
    p = f"/assessments/{item['id']}/open" + (f"?childId={child}" if child else "")
    return api(c, p, expected=expected)


def listed(c, t=1, subject=1, expected=200, child=None):
    return api(
        c,
        f"/student/class-media?tutorId={t}&subjectId={subject}"
        + (f"&childId={child}" if child else ""),
        expected=expected,
    )


def ids(obj):
    return {x["id"] for x in obj}


for bad in (
    "javascript:alert(1)",
    "http://docs.google.com/forms/Foo",
    "https://127.0.0.1/a",
    "https://docs.google.com@evil.com/f",
):
    create(t, 1, "Liên kết sai", url=bad, status=400)
create(t, None, "Thiếu môn", status=400)
create(t, 9999, "Sai môn", status=400)

math = create(t, 1, "Kiểm tra Toán trong lớp")
physics = create(t, 2, "Kiểm tra Vật lý trong lớp")
other = create(z, 1, "Đề Toán gia sư khác")
free = create(t, 1, "Đề Toán miễn phí", "public")
video = create(
    t,
    1,
    "Video Toán trong lớp",
    kind="video",
    url="https://www.youtube.com/watch?v=aqz-KE-bpKQ",
)
assert not ids(api(g, "/library?kind=assessment")["items"]) & {math["id"], free["id"]}
assert op(free, g, 404)
for m in [math, physics, other, free, video]:
    approve(m)
pub = api(g, "/library?kind=assessment")["items"]
assert free["id"] in ids(pub) and not ids(pub) & {
    math["id"],
    physics["id"],
    other["id"],
    video["id"],
}
assert external not in json.dumps(pub)
assert api(g, "/tutors/1/media") and math["id"] not in ids(api(g, "/tutors/1/media"))
assert op(free, g, 302) == external
assert (
    next(
        i for i in api(g, "/library?kind=assessment")["items"] if i["id"] == free["id"]
    )["openCount"]
    == 1
)
assert not api(s, "/student/class-media")["classes"]
op(math, g, 404)
op(math, o, 404)
api(t, "/student/class-media", expected=403)


def booking(c, child=None):
    for delta in range(3, 25):
        date = (
            dt.datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date()
            + dt.timedelta(days=delta)
        ).isoformat()
        slots = api(c, "/bookings/slots?tutorId=1&date=" + date)["slots"]
        if slots:
            break
    else:
        raise AssertionError("No demo slots")
    payload = {
        "tutorId": 1,
        "subjectId": 1,
        "mode": "online",
        "date": date,
        "time": slots[0],
        "message": "Kiểm thử quyền nội dung",
    }
    if child:
        payload["childId"] = child
    return api(c, "/bookings", payload, "POST", 201)["id"]


def change(id, action, actor=t):
    return api(actor, f"/bookings/{id}", {"action": action}, "PATCH")


bid = booking(s)
listed(s, expected=404)
op(math, s, 404)
change(bid, "accept")
res = listed(s)
assert api(s, f"/student/class-media?bookingId={bid}")["selected"]["tutorId"] == 1
api(o, f"/student/class-media?bookingId={bid}", expected=404)
assert {(c["tutorId"], c["subjectId"]) for c in res["classes"]} == {(1, 1)}
assert {math["id"], free["id"], video["id"]} <= ids(res["items"]) and not ids(
    res["items"]
) & {physics["id"], other["id"]}
assert next(m for m in res["items"] if m["id"] == math["id"])["url"] == ""
assert op(math, s, 302) == external
op(physics, s, 404)
op(other, s, 404)
op(math, o, 404)
listed(s, subject=2, expected=404)
listed(s, t=3, expected=404)
# Editing private/public content invalidates approval, even for an enrolled account.
api(
    t,
    f"/tutor/media/{math['id']}",
    {
        "subjectId": 1,
        "kind": "assessment",
        "visibility": "enrolled",
        "title": "Bài kiểm tra Toán cập nhật " + marker,
        "url": external,
    },
    "PUT",
)
assert math["id"] not in ids(listed(s)["items"])
op(math, s, 404)
approve(math)
change(bid, "cancel", s)
listed(s, expected=404)
op(math, s, 404)
# Access is isolated per child, even on the same parent account.
policy = api(o, "/privacy/policy")["version"]


def child(name):
    return api(
        o,
        "/family/children",
        {"nickname": name, "grade": "THCS", "agree": True, "version": policy},
        "POST",
        201,
    )["id"]


child_a, child_b = child("Học sinh A"), child("Học sinh B")
bid = booking(o, child_a)
change(bid, "accept")
assert math["id"] in ids(listed(o, child=child_a)["items"])
assert api(o, f"/student/class-media?bookingId={bid}")["profileChildId"] == child_a
op(math, o, 302, child_a)
op(math, o, 404, child_b)
op(math, o, 404)
op(math, s, 404, child_a)
api(o, f"/family/children/{child_a}/withdraw", {}, "POST")
op(math, o, 404, child_a)
listed(o, expected=404, child=child_a)
print(
    "PASS: moderation; license by exact tutor and subject, eligible booking status and child; URL privacy; counts; cancellation and consent withdrawal; no external request."
)
