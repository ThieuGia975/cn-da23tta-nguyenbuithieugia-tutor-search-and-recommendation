"""Kiểm thử tích hợp Google với máy chủ Google GIẢ (không gọi Google thật).
Chạy backend với GOOGLE_CLIENT_ID=x GOOGLE_CLIENT_SECRET=y GOOGLE_REDIRECT_URI=http://127.0.0.1:8080/api/google/callback GOOGLE_API_OVERRIDE=http://127.0.0.1:9099
"""

import base64, datetime as d, json, re, threading, urllib.parse, urllib.request, http.server
from v3lib import *

LOG = []
N = {"n": 0}
SC = " ".join(
    [
        "openid",
        "email",
        "https://www.googleapis.com/auth/calendar.events",
        "https://www.googleapis.com/auth/tasks",
        "https://www.googleapis.com/auth/classroom.courses",
        "https://www.googleapis.com/auth/classroom.coursework.students",
        "https://www.googleapis.com/auth/classroom.rosters",
        "https://www.googleapis.com/auth/meetings.space.created",
        "https://www.googleapis.com/auth/drive.file",
        "https://www.googleapis.com/auth/gmail.send",
    ]
)


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def go(self):
        n = int(self.headers.get("content-length") or 0)
        raw = self.rfile.read(n) if n else b""
        LOG.append((self.command, self.path, dict(self.headers), raw))
        p = self.path.split("?")[0]
        N["n"] += 1
        i = "id%d" % N["n"]
        out = {}
        code = 200
        if p == "/token":
            f = urllib.parse.parse_qs(raw.decode())
            if f.get("refresh_token") == ["bad"]:
                code, out = 400, {"error": "invalid_grant"}
            else:
                idt = (
                    "x."
                    + base64.urlsafe_b64encode(
                        json.dumps({"email": "gs@gmail.test"}).encode()
                    )
                    .decode()
                    .rstrip("=")
                    + ".y"
                )
                out = {
                    "access_token": "AT",
                    "expires_in": 3600,
                    "scope": SC,
                    "refresh_token": "RT-secret",
                    "id_token": idt,
                }
        elif p.endswith("/events") and self.command == "POST":
            out = {"id": i, "htmlLink": "https://calendar.google.com/e/" + i}
        elif "/events/" in p and self.command == "PATCH":
            out = {"id": p.rsplit("/", 1)[1]}
        elif "/events/" in p and self.command == "DELETE":
            code = 204
        elif p.endswith("/users/@me/lists") and self.command == "GET":
            out = {"items": []}
        elif p.endswith("/users/@me/lists"):
            out = {"id": "LIST1"}
        elif p.endswith("/tasks") and self.command == "POST":
            out = {"id": i}
        elif "/tasks/" in p and self.command == "PATCH":
            out = {"id": "x"}
        elif p == "/classroom/courses" and self.command == "POST":
            out = {
                "id": "123456",
                "name": "Toán 9",
                "alternateLink": "https://classroom.google.com/c/123456",
            }
        elif p == "/classroom/courses":
            out = {
                "courses": [{"id": "123456", "name": "Toán 9", "alternateLink": "u"}]
            }
        elif p == "/classroom/invitations":
            out = {"id": "inv"}
        elif p.endswith("/courseWork"):
            out = {"id": "cw1", "alternateLink": "https://classroom.google.com/cw"}
        elif p == "/meet/spaces":
            out = {
                "name": "spaces/abc",
                "meetingUri": "https://meet.google.com/abc-defg-hij",
            }
        elif p == "/drive/files" and self.command == "GET":
            out = {"files": []}
        elif p == "/drive/files":
            out = {"id": "FOLDER"}
        elif p == "/upload/files":
            out = {
                "id": "FILE1",
                "name": "tailieu.pdf",
                "webViewLink": "https://drive.google.com/file/d/FILE1/view",
            }
        elif p.endswith("/permissions"):
            out = {"id": "perm"}
        elif p.endswith("/messages/send"):
            out = {"id": "m1"}
        else:
            code, out = 404, {"error": {"message": "not found " + p}}
        b = json.dumps(out).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b) if code != 204 else 0))
        self.end_headers()
        if code != 204:
            self.wfile.write(b)

    do_GET = do_POST = do_PATCH = do_DELETE = go


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 9099), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def raw_get(c, path):
    for h in list(c.handlers):
        pass
    op = urllib.request.build_opener(
        urllib.request.ProxyHandler({}),
        NoRedirect,
        *[h for h in c.handlers if isinstance(h, urllib.request.HTTPCookieProcessor)]
    )
    try:
        op.open(BASE + "/api" + path, timeout=10)
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("Location")


s = login("lananh")
tu = login("triet")
assert (
    call(s, "/google/status")["configured"] is True
    and not call(s, "/google/status")["connected"]
)
call(s, "/google/calendar/sync", {}, code=409)


# kết nối bằng OAuth (đổi code lấy token qua máy chủ giả)
def connect(c):
    url = call(
        c,
        "/google/connect",
        {"features": ["calendar", "tasks", "classroom", "meet", "drive", "gmail"]},
    )["url"]
    q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
    assert (
        q["access_type"] == ["offline"]
        and "calendar.events" in q["scope"][0]
        and q["redirect_uri"][0].endswith("/api/google/callback")
    )
    code, loc = raw_get(
        c, "/google/callback?code=fake&state=" + urllib.parse.quote(q["state"][0])
    )
    assert code == 302 and "google=ok" in loc, (code, loc)


connect(s)
connect(tu)
st = call(s, "/google/status")
assert (
    st["connected"]
    and st["email"] == "gs@gmail.test"
    and all(f["granted"] for f in st["features"])
)
# state của người khác bị từ chối
u2 = call(tu, "/google/connect", {"features": ["gmail"]})["url"]
bad = urllib.parse.parse_qs(urllib.parse.urlparse(u2).query)["state"][0]
code, loc = raw_get(s, "/google/callback?code=fake&state=" + urllib.parse.quote(bad))
assert "google=error" in loc
# refresh token được mã hóa trong DB
import subprocess

rt = subprocess.run(
    [
        "mariadb",
        "-uroot",
        "tutorconnect",
        "-N",
        "-e",
        "SELECT RefreshToken FROM google_accounts LIMIT 1",
    ],
    capture_output=True,
    text=True,
).stdout.strip()
assert rt and "RT-secret" not in rt and rt.count(".") == 2
# tạo buổi học đã xác nhận để đồng bộ
meta = call(client(), "/meta")
toan = [x["id"] for x in meta["subjects"] if x["name"] == "Toán"][0]
for i in range(1, 20):
    dt = (d.date.today() + d.timedelta(days=i)).isoformat()
    sl = call(client(), "/bookings/slots?tutorId=1&date=" + dt)["slots"]
    if sl:
        break
b = call(
    s,
    "/bookings",
    {"tutorId": 1, "subjectId": toan, "date": dt, "time": sl[0], "mode": "online"},
    code=201,
)
call(s, "/google/calendar/sync", {}, code=200)  # chưa xác nhận -> bỏ qua
assert not [l for l in LOG if l[0] == "POST" and l[1].endswith("/events")]
call(tu, "/bookings/%d" % b["id"], {"action": "accept"}, "PATCH")
import time

time.sleep(1.5)  # afterAccepted chạy nền
posts = [l for l in LOG if l[0] == "POST" and l[1].endswith("/events")]
assert len(posts) == 2, len(posts)  # học sinh + gia sư
ev = json.loads(posts[0][3])
assert (
    ev["start"]["dateTime"] == dt + "T" + sl[0] + ":00+07:00"
    and ev["extendedProperties"]["private"]["tcBooking"] == str(b["id"])
    and posts[0][2]["Authorization"] == "Bearer AT"
)
r = call(s, "/google/calendar/sync", {})
assert r["updated"] == 1 and r["created"] == 0  # idempotent: PATCH thay vì tạo trùng
# Tasks
call(
    s,
    "/calendar/notes",
    {
        "title": "Ôn thi",
        "date": dt,
        "startTime": None,
        "endTime": None,
        "description": "",
        "color": "blue",
        "busy": False,
    },
    code=201,
)
t = call(s, "/google/tasks/sync", {})
assert t["created"] >= 1
assert call(s, "/google/tasks/sync", {})["created"] == 0
# Meet: chỉ gia sư; idempotent
call(s, "/bookings/%d/meet" % b["id"], {}, code=403)
m = call(tu, "/bookings/%d/meet" % b["id"], {})
assert m["url"].startswith("https://meet.google.com/") and m["created"]
assert call(tu, "/bookings/%d/meet" % b["id"], {})["created"] is False
assert [x for x in call(s, "/bookings") if x["id"] == b["id"]][0]["meetUrl"] == m["url"]
# Gmail: base64url RFC822, tiêu đề mã hóa UTF-8, giới hạn 6 giờ
call(s, "/google/gmail/remind", {"requestId": b["id"], "note": "Em nhớ mang vở"})
g = [l for l in LOG if l[1].endswith("/messages/send")][-1]
raw = base64.urlsafe_b64decode(json.loads(g[3])["raw"] + "==").decode()
assert (
    raw.startswith("To: triet@giasu.local")
    and "Subject: =?UTF-8?B?" in raw
    and 'charset="UTF-8"' in raw
)
call(s, "/google/gmail/remind", {"requestId": b["id"]}, code=429)
# Drive: tải lên + chia sẻ quyền xem cho bên còn lại
pdf = base64.b64encode(b"%PDF-1.4 demo").decode()
up = call(
    s,
    "/google/drive/upload",
    {
        "requestId": b["id"],
        "name": "tailieu",
        "mime": "application/pdf",
        "dataBase64": pdf,
    },
)
assert up["shared"] and up["link"].startswith("https://drive.google.com/")
perm = [l for l in LOG if l[1].startswith("/drive/files/FILE1/permissions")][-1]
assert json.loads(perm[3])["emailAddress"] == "triet@giasu.local"
assert any(
    x["name"] == "tailieu.pdf"
    for x in call(tu, "/bookings/%d/documents" % b["id"])["items"]
)
call(
    s,
    "/google/drive/upload",
    {"requestId": b["id"], "name": "x", "mime": "application/zip", "dataBase64": pdf},
    code=400,
)
# Classroom (gia sư): tạo lớp, mời học sinh, giao bài từ nhật ký
cr = call(tu, "/google/classroom/courses", {"name": "Toán 9 - Lan Anh"}, code=200)
assert cr["id"] == "123456"
call(s, "/google/classroom/courses", {"name": "x"}, code=403)
call(tu, "/google/classroom/invite", {"courseId": "123456", "requestId": b["id"]})
inv = [l for l in LOG if l[1] == "/classroom/invitations"][-1]
assert json.loads(inv[3]) == {
    "courseId": "123456",
    "userId": "lananh@giasu.local",
    "role": "STUDENT",
}
call(
    tu,
    "/google/classroom/assign",
    {"courseId": "123456", "requestId": b["id"]},
    code=409,
)
assert call(s, "/google/classroom/courses")["items"][0]["name"] == "Toán 9"
# Ngắt kết nối xóa token
call(s, "/google/connection", method="DELETE")
assert not call(s, "/google/status")["connected"]
print("GOOGLE (fake server) CHECKS PASSED")
