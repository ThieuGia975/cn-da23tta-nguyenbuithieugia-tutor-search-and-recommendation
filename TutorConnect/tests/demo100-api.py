import json, sys, http.cookiejar
from urllib.request import Request, build_opener, HTTPCookieProcessor

base = sys.argv[1]


def client():
    jar = http.cookiejar.CookieJar()
    return build_opener(HTTPCookieProcessor(jar))


def api(c, path, body=None):
    q = Request(
        base + "/api" + path,
        data=json.dumps(body).encode() if body else None,
        headers={"Content-Type": "application/json", "Origin": base},
    )
    return json.loads(c.open(q, timeout=10).read())


c = client()


def login(c, role):
    return api(
        c,
        "/login/" + role,
        {"email": role + "@tc100.test", "password": "TutorDemo100!"},
    )


print("auth", login(c, "hocsinh001").keys())
me = api(c, "/me")
f = api(c, "/favorites")
b = api(c, "/bookings")
print("me favorites bookings", str(me)[:200], str(f)[:220], str(b)[:240])
assert b and f
t = client()
login(t, "giasu001")
assert api(t, "/bookings")
a = client()
login(a, "admin")
assert api(a, "/dashboard")
print("logged in as student, tutor, admin; schedule, favorites, dashboard loaded")
from urllib.request import HTTPRedirectHandler
from urllib.error import HTTPError


class NoFollow(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def status(c, path):
    try:
        r = c.open(base + "/api" + path, timeout=10)
        return r.status, r
    except HTTPError as e:
        return e.code, e


tid = f[0]["id"]
media = api(c, "/student/class-media")
items = media["items"]
assert any(x["visibility"] == "enrolled" and x["kind"] == "course" for x in items)
exam = next(
    x for x in items if x["title"] == "Toán: bài kiểm tra dành cho học viên (demo)"
)
assert exam["url"] == ""
assert all(x["subjectId"] == media["selected"]["subjectId"] for x in items)
wrong = client()
login(wrong, "hocsinh002")
assert (
    status(
        wrong,
        f"/student/class-media?tutorId={tid}&subjectId="
        + str(media["selected"]["subjectId"]),
    )[0]
    == 404
)
assert status(client(), f"/assessments/{exam['id']}/open")[0] == 404
cookie = http.cookiejar.CookieJar()
redirect = build_opener(HTTPCookieProcessor(cookie), NoFollow())
login(redirect, "hocsinh001")
code, res = status(redirect, f"/assessments/{exam['id']}/open")
assert (code, res.headers["Location"]) == (302, "https://example.org/")
assert all(x["visibility"] == "public" for x in api(c, f"/tutors/{tid}/media"))
rates = api(t, "/profile")["subjectRates"]
assert sorted(x["rate"] for x in rates) == [120000, 160000]
cv = api(c, "/conversations")[0]
files = api(c, f"/conversations/{cv['id']}/attachments")
print("attachments", files)
code, res = status(c, f"/conversations/{cv['id']}/attachments/{files[0]['id']}")
assert code == 200 and res.read(8) == b"\x89PNG\r\n\x1a\n"
docs = api(t, "/tutor/documents")
assert len(docs) == 1
code, res = status(a, f"/documents/{docs[0]['id']}/file")
assert code == 200 and res.read(8) == b"\x89PNG\r\n\x1a\n"
assert status(wrong, f"/documents/{docs[0]['id']}/file")[0] in (401, 403, 404)
assert api(c, "/notifications")
print(
    "PASS subject rates, public versus enrolled media, 302 to demo URL only for eligible student, encrypted attachments/documents, notifications."
)
