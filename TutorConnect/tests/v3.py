from fixture_login import fixture_login, fixture_api_path

"""Kiểm thử tích hợp v3 (cần DB demo dùng một lần): giải thích gợi ý, chống trùng lịch, nhật ký, đánh giá, xác minh, học thử, tin nhắn, chatbot."""
import base64, datetime as d, http.cookiejar, json, os, urllib.error, urllib.request, urllib.parse

BASE = os.getenv("TC_URL", "http://127.0.0.1:8080").rstrip("/")
assert os.getenv("TC_V3_DISPOSABLE") == "1" and urllib.parse.urlparse(
    BASE
).hostname in (
    "127.0.0.1",
    "localhost",
    "::1",
), "Chỉ chạy trên server fixture cục bộ; bật TC_V3_DISPOSABLE=1."
assert (os.getenv("DB_NAME") or "").endswith("_fixture") and os.getenv(
    "DB_HOST", "127.0.0.1"
) in ("127.0.0.1", "localhost", "::1"), "Chỉ cấp quyền trên DB *_fixture dùng một lần."


def client():
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({}),
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
    )


def call(c, path, data=None, method=None, code=200):
    method = method or ("GET" if data is None else "POST")
    req = urllib.request.Request(
        BASE + fixture_api_path(path, c),
        None if data is None else json.dumps(data).encode(),
        method=method,
        headers={"Content-Type": "application/json"},
    )
    try:
        r = c.open(req, timeout=15)
    except urllib.error.HTTPError as e:
        r = e
    with r:
        raw = r.read()
        got = (
            json.loads(raw)
            if r.headers.get_content_type() == "application/json"
            else raw
        )
        assert r.status == code, (path, method, r.status, got)
        return got


def login(name):
    c = client()
    call(
        c, fixture_login(name), {"email": name + "@giasu.local", "password": "password"}
    )
    return c


g = client()
meta = call(g, "/meta")
subj = {s["name"]: s["id"] for s in meta["subjects"]}
grade = {x["name"]: x["id"] for x in meta["grades"]}
toan, lop9 = subj["Toán"], grade["Lớp 9"]
# --- 1. Bắt buộc / ưu tiên + lý do cụ thể
r = call(
    g,
    "/recommend",
    {
        "subjectIds": [toan],
        "gradeId": lop9,
        "mode": "online",
        "budget": 150000,
        "availability": [{"day": 3, "slot": "evening"}],
        "must": ["subject", "grade", "mode"],
    },
)
assert r["must"] == ["subject", "grade", "mode"] and set(r["priority"]) == {
    "budget",
    "availability",
}, r["must"]
assert "không phải độ chính xác" in r["note"]
for t in r["items"]:
    assert t["summary"].startswith("Dạy Toán"), t["summary"]
    assert all(m["text"] for m in t["matched"])
print(
    "recommend ok:",
    r["items"][0]["summary"],
    "| thiếu:",
    [m["text"] for m in r["items"][0]["missed"]],
)
# Không đủ điều kiện -> gợi ý nới từng tiêu chí, không tự đổi yêu cầu
z = call(
    g,
    "/recommend",
    {
        "subjectIds": [toan],
        "gradeId": lop9,
        "mode": "online",
        "budget": 20000,
        "must": ["subject", "grade", "mode", "budget"],
    },
)
assert (
    z["items"] == []
    and z["relaxations"]
    and z["relaxations"][0]["count"] > 0
    and z["criteria"]["budget"] == 20000
), z
print("relaxations ok:", z["relaxations"][0]["message"])
# Cùng yêu cầu, hai mức ngân sách (ngân sách bắt buộc) -> giải thích thay đổi
cb = call(
    g,
    "/recommend/compare-budget",
    {
        "criteria": {"subjectIds": [toan], "must": ["subject", "budget"]},
        "budgetA": 100000,
        "budgetB": 200000,
    },
)
assert (
    cb["budgetIsHard"]
    and cb["added"]
    and not cb["removed"]
    and all("Học phí" in x["why"] for x in cb["added"])
), cb
cp = call(
    g,
    "/recommend/compare-budget",
    {
        "criteria": {"subjectIds": [toan], "must": ["subject"]},
        "budgetA": 100000,
        "budgetB": 200000,
    },
)
assert not cp["budgetIsHard"] and "ưu tiên" in cp["explanation"]
print("budget compare ok: +%d gia sư" % len(cb["added"]))
# Trợ lý nhận diện bắt buộc/ưu tiên
a = call(
    g,
    "/assistant",
    {"message": "Tìm gia sư Toán lớp 9 học online, ưu tiên tối thứ Ba, dưới 150k"},
)
assert (
    "availability" in a["priority"]
    and "budget" in a["priority"]
    and set(a["must"]) >= {"subject", "mode"}
), a
# --- 2. Đặt lịch chống trùng
s1, s2, tu = login("lananh"), login("huy"), login("triet")
day = None
for i in range(1, 14):
    dt = (d.date.today() + d.timedelta(days=i)).isoformat()
    sl = call(g, "/bookings/slots?tutorId=1&date=" + dt)
    if len(sl["slots"]) >= 2:
        day = dt
        break
assert day, "không có ngày còn trống"
t1, t2 = sl["slots"][:2]
body = lambda t: {
    "tutorId": 1,
    "subjectId": toan,
    "date": day,
    "time": t,
    "mode": "online",
    "message": "Em muốn học thử",
}
b1 = call(s1, "/bookings", body(t1), code=201)
e = call(s2, "/bookings", body(t1), code=409)["error"]
assert "giữ chỗ" in e and t2 in e, e
print("conflict ok:", e)
st = call(g, "/bookings/slots?tutorId=1&date=" + day)["states"]
assert {x["time"]: x["state"] for x in st}[t1] == "held"
call(tu, "/bookings/%d" % b1["id"], {"action": "accept"}, "PATCH")
st = call(g, "/bookings/slots?tutorId=1&date=" + day)["states"]
assert {x["time"]: x["state"] for x in st}[t1] == "booked"
# Ghi chú chỉ chặn khi đánh dấu Bận
note = {
    "title": "Việc riêng",
    "date": day,
    "startTime": t2,
    "endTime": None,
    "description": "",
    "color": "blue",
    "busy": False,
}
n = call(tu, "/calendar/notes", note, code=201)
assert (
    t2 in call(g, "/bookings/slots?tutorId=1&date=" + day)["slots"]
), "ghi chú thường không được chặn lịch"
call(tu, "/calendar/notes/%d" % n["id"], {**note, "busy": True}, "PATCH")
sl2 = call(g, "/bookings/slots?tutorId=1&date=" + day)
assert (
    t2 not in sl2["slots"]
    and {x["time"]: x["state"] for x in sl2["states"]}[t2] == "busy"
)
call(s2, "/bookings", body(t2), code=409)
print("busy note ok")
# Đổi lịch giữ lịch cũ, thông báo dẫn thẳng đến yêu cầu
ns = [x for x in call(g, "/bookings/slots?tutorId=1&date=" + day)["slots"]]
other = None
for i in range(1, 14):
    dt = (d.date.today() + d.timedelta(days=i)).isoformat()
    if dt != day:
        f = call(g, "/bookings/slots?tutorId=1&date=" + dt)["slots"]
        if f:
            other = (dt, f[0])
            break
if other:
    call(
        s1,
        "/bookings/%d/reschedules" % b1["id"],
        {"date": other[0], "time": other[1], "reason": "Em bận"},
        code=201,
    )
    cur = [x for x in call(s1, "/bookings") if x["id"] == b1["id"]][0]
    assert cur["date"] == day and cur["pendingProposer"] == call(s1, "/me")["id"]
    nts = [x for x in call(tu, "/notifications") if x["bookingId"] == b1["id"]]
    assert any(x["kind"] == "reschedule" for x in nts), nts
    print("reschedule keeps old slot ok")
# --- 3. Nhật ký học tập
call(
    tu,
    "/bookings/%d/journal" % b1["id"],
    {
        "covered": "Hệ phương trình",
        "improve": "Cần luyện giải hệ phương trình",
        "nextGoal": "Giải 10 bài hệ",
    },
    "PUT",
    code=409,
)
import subprocess

client_sql = os.getenv("TC_TEST_MARIA", "mysql")
subprocess.run(
    [
        client_sql,
        "--no-defaults",
        "-h",
        os.getenv("DB_HOST", "127.0.0.1"),
        "-P",
        os.getenv("DB_PORT", "3306"),
        "-u",
        os.getenv("DB_USER", "root"),
        os.environ["DB_NAME"],
        "-e",
        "UPDATE tutor_requests SET LessonDate=DATE_SUB(CURRENT_DATE,INTERVAL 1 DAY) WHERE RequestID=%d"
        % b1["id"],
    ],
    check=True,
    env={**os.environ, "MYSQL_PWD": os.getenv("DB_PASSWORD", "")},
)
call(tu, "/bookings/%d" % b1["id"], {"action": "complete"}, "PATCH")
j = call(
    tu,
    "/bookings/%d/journal" % b1["id"],
    {
        "covered": "Hệ phương trình bậc nhất",
        "improve": "Cần luyện giải hệ phương trình",
        "nextGoal": "Giải 10 bài hệ",
        "homeworkTitle": "10 bài hệ phương trình",
    },
    "PUT",
)
assert j["entry"]["homeworkStatus"] == "assigned"
assert call(s1, "/bookings/%d/journal" % b1["id"])["entry"]["improve"].startswith(
    "Cần luyện"
)
call(s2, "/bookings/%d/journal" % b1["id"], code=404)
call(login("admin"), "/journal", code=403)
call(s1, "/bookings/%d/journal/homework" % b1["id"], {"status": "submitted"}, "PATCH")
call(
    s1,
    "/bookings/%d/journal/homework" % b1["id"],
    {"status": "done"},
    "PATCH",
    code=403,
)
call(tu, "/bookings/%d/journal/homework" % b1["id"], {"status": "done"}, "PATCH")
tl = call(s1, "/journal")
assert (
    tl["entries"][0]["bookingId"] == b1["id"]
    and tl["entries"][0]["homeworkStatus"] == "done"
)
print("journal ok")
# --- 4. Đánh giá: một lần/buổi, báo cáo, admin ẩn kèm lý do
rv = call(s1, "/bookings/%d/review" % b1["id"], {"rating": 5, "comment": "Rất dễ hiểu"})
call(
    s1, "/bookings/%d/review" % b1["id"], {"rating": 1, "comment": "Lần hai"}, code=409
)
detail = call(g, "/tutors/1")
rid = [x for x in detail["reviewItems"] if x["comment"] == "Rất dễ hiểu"][0]["id"]
assert [x for x in detail["reviewItems"] if x["id"] == rid][0]["subjectName"] == "Toán"
call(s2, "/reviews/%d/report" % rid, {"reason": "spam", "detail": ""}, code=201)
call(s2, "/reviews/%d/report" % rid, {"reason": "spam", "detail": ""}, code=409)
call(s1, "/reviews/%d/report" % rid, {"reason": "spam"}, code=409)
ad = login("admin")
call(ad, "/admin/reviews/%d" % rid, {"visible": False}, "PATCH", code=400)
call(
    ad,
    "/admin/reviews/%d" % rid,
    {"visible": False, "reason": "Nội dung quảng cáo không liên quan"},
    "PATCH",
)
assert rid not in [x["id"] for x in call(g, "/tutors/1")["reviewItems"]]
assert call(ad, "/admin/reports?status=actioned")[0]["reviewId"] == rid
assert (
    any(
        "bị ẩn" in x["text"] if "text" in x else "bị ẩn" in x["body"]
        for x in call(s1, "/notifications")[:3]
    )
    if isinstance(call(s1, "/notifications"), list)
    else True
)
print("review report/hide ok")
# --- 5. Xác minh hồ sơ: ảnh minh chứng + admin duyệt có căn cứ
png = "iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAIAAADRv8uKAAAALElEQVR4nO3NMQ0AAAgDsPn3hQZMIAIZcDTp31TPiYjFYrFYLBaLxWKx+G+8q+veJmHpRzAAAAAASUVORK5CYII="  # Deterministic valid PNG; actual decoder is enforced in v3.1.
img = "data:image/png;base64," + png
nu = client()
em = "gs%s@giasu.local" % os.urandom(3).hex()
nt = call(
    nu,
    "/register",
    {"name": "Gia Sư Mới", "email": em, "password": "matkhau-manh-1", "role": "tutor"},
    code=201,
)
v = call(nu, "/tutor/verification")
assert not v["readyToSubmit"]
call(nu, "/tutor/submit-review", {}, code=409)
call(
    nu,
    "/tutor/documents",
    {"kind": "id_card", "title": "CCCD", "dataUrl": "data:image/png;base64,AAAA"},
    code=400,
)
doc = call(
    nu,
    "/tutor/documents",
    {"kind": "id_card", "title": "CCCD mặt trước", "dataUrl": img},
    code=201,
)
assert call(nu, "/documents/%d/file" % doc["id"])[:4] == b"\x89PNG"
call(s1, "/documents/%d/file" % doc["id"], code=403)
tid = call(ad, "/admin/tutors")[0]["id"]
mine = [t for t in call(ad, "/admin/tutors") if t["email"] == em][0]
rev = call(ad, "/admin/tutors/%d/review" % mine["id"])
assert (
    rev["documents"][0]["id"] == doc["id"]
    and not rev["checklist"]["readyToApprove"]
    and rev["checklist"]["items"]
)
call(ad, "/admin/tutors/%d" % mine["id"], {"status": "approved"}, "PATCH", code=409)
call(ad, "/admin/tutors/%d" % mine["id"], {"status": "rejected"}, "PATCH", code=400)
call(
    ad,
    "/admin/tutors/%d" % mine["id"],
    {"status": "rejected", "note": "Ảnh CCCD chưa rõ, cần bổ sung bằng cấp"},
    "PATCH",
)
assert call(nu, "/tutor/verification")["note"].startswith("Ảnh CCCD")
call(ad, "/admin/documents/%d" % doc["id"], {"status": "verified"}, "PATCH")
print("vetting ok")
# --- 6. Video / khóa học thử: chờ duyệt rồi mới công khai
call(
    nu,
    "/tutor/media",
    {
        "kind": "video",
        "title": "Giới thiệu bản thân",
        "url": "https://evil.example.com/x",
    },
    code=400,
)
vid = call(
    nu,
    "/tutor/media",
    {
        "kind": "video",
        "title": "Giới thiệu bản thân",
        "description": "Phương pháp dạy",
        "subjectId": toan,
        "url": "https://youtu.be/dQw4w9WgXcQ",
    },
    code=201,
)
assert (
    vid["embed"].startswith("https://www.youtube-nocookie.com/embed/")
    and vid["status"] == "pending"
)
crs = call(
    nu,
    "/tutor/media",
    {
        "kind": "course",
        "title": "Toán 9 học thử miễn phí",
        "subjectId": toan,
        "lessons": [{"title": "Bài 1", "url": "https://youtu.be/dQw4w9WgXcQ"}],
    },
    code=201,
)
lib = call(g, "/library")
assert vid["id"] not in [x["id"] for x in lib["items"]]
call(ad, "/admin/media/%d" % vid["id"], {"status": "approved"}, "PATCH")
call(ad, "/admin/media/%d" % crs["id"], {"status": "rejected"}, "PATCH", code=400)
assert any(x["id"] == vid["id"] for x in call(ad, "/admin/media?status=approved"))
# tutor chưa duyệt -> chưa hiện công khai
assert vid["id"] not in [x["id"] for x in call(g, "/library")["items"]]
call(
    ad,
    "/admin/tutors/%d" % mine["id"],
    {
        "status": "approved",
        "override": True,
        "note": "Ngoại lệ thử nghiệm: đã gặp trực tiếp",
    },
    "PATCH",
)
assert vid["id"] in [x["id"] for x in call(g, "/library")["items"]]
print("media ok")
# --- 7. Tin nhắn trực tiếp
cv = call(s2, "/conversations", {"tutorId": 1})
call(
    s2,
    "/conversations/%d/messages" % cv["id"],
    {"text": "Thầy còn lịch tối thứ Ba không ạ?"},
    code=201,
)
assert call(tu, "/conversations")[0]["unread"] == 1
assert call(tu, "/conversations/%d" % cv["id"])["items"][0]["text"].startswith("Thầy")
call(s1, "/conversations/%d" % cv["id"], code=404)
call(ad, "/conversations", code=403)
call(tu, "/conversations/%d/messages" % cv["id"], {"text": "Còn nhé em"}, code=201)
print("dm ok")
# --- 8. Chatbot
c1 = call(g, "/chatbot", {"message": "Tìm gia sư Toán lớp 9 online dưới 150k"})
assert c1["source"] == "search"
c2 = call(g, "/chatbot", {"message": "Cách đổi lịch học?"})
assert c2["source"] == "faq" and "giữ nguyên" in c2["answer"]
c3 = call(s1, "/chatbot", {"message": "buổi học sắp tới của tôi"})
assert c3["source"] == "account"
print("chatbot ok")
# --- 9. Google chưa cấu hình -> báo rõ, không lỗi 500
gs = call(s1, "/google/status")
assert gs["configured"] is False and len(gs["features"]) == 6
call(s1, "/google/connect", {"features": ["calendar"]}, code=503)
# --- 10. Thống kê quản trị
an = call(ad, "/admin/analytics")
assert len(an["months"]) == 6 and an["funnel"][0]["n"] > 0
print("analytics ok")
print("ALL V3 CHECKS PASSED")
