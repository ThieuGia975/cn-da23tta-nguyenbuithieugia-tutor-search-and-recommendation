"""Acceptance tests for v3.1 series, trial and participant-only issue reports. Disposable DB only."""

from datetime import datetime, timedelta, timezone
from v3lib import call, client, login
import os
import subprocess

guest, tutor, other_tutor, student, other, admin = (
    client(),
    login("triet"),
    login("ha"),
    login("lananh"),
    login("huy"),
    login("admin"),
)
now = datetime.now(timezone(timedelta(hours=7)))
day = next(
    (now.date() + timedelta(days=i)).isoformat()
    for i in range(5, 12)
    if (now.date() + timedelta(days=i)).weekday() == 0
)
assert "13:00" in call(guest, "/bookings/slots?tutorId=1&date=" + day)["slots"]
p = {"tutorId": 1, "subjectId": 1, "mode": "online", "date": day, "time": "13:00"}
second = (datetime.fromisoformat(day).date() + timedelta(days=7)).isoformat()
block = call(other, "/bookings", dict(p, date=second), code=201)
before = len(call(student, "/bookings"))
call(student, "/lesson-series", dict(p, weeks=8, childId=999999), code=404)
out = call(student, "/lesson-series", dict(p, weeks=8), code=409)
assert second in out["error"] and len(call(student, "/bookings")) == before
call(other, "/bookings/" + str(block["id"]), {"action": "cancel"}, "PATCH")
first = call(student, "/lesson-series", dict(p, weeks=8), code=201)
assert (
    len(first["bookingIds"]) == 8 and first["totalPrice"] == first["pricePerLesson"] * 8
)
all_rows = {b["id"]: b for b in call(student, "/bookings")}
assert all(
    all_rows[i]["lessonKind"] == "series"
    and all_rows[i]["seriesId"] == first["seriesId"]
    for i in first["bookingIds"]
)

assert call(guest, "/tutors/1/trial")["mode"] == "off"
call(student, "/lesson-trials", dict(p, time="14:00"), code=409)
call(tutor, "/profile/trial-settings", {"mode": "free", "price": 0}, "PUT")
trial = call(
    student, "/lesson-trials", dict(p, time="14:00", expectedPrice=0), code=201
)
assert trial["pricePerLesson"] == 0 and trial["kind"] == "trial-free"
tid = trial["bookingIds"][0]
call(tutor, f"/bookings/{tid}", {"action": "accept"}, "PATCH")
assert call(student, f"/bookings/{tid}/payment")["canPay"] is False
call(student, f"/bookings/{tid}/payment", {}, code=409)
call(student, "/lesson-trials", dict(p, time="15:00"), code=409)
call(tutor, "/profile/trial-settings", {"mode": "paid", "price": 60000}, "PUT")
call(other, "/lesson-trials", dict(p, time="15:00", expectedPrice=0), code=409)
paid = call(
    other, "/lesson-trials", dict(p, time="15:00", expectedPrice=60000), code=201
)
pid = paid["bookingIds"][0]
call(tutor, f"/bookings/{pid}", {"action": "accept"}, "PATCH")
assert call(other, f"/bookings/{pid}/payment")["amount"] == 60000

call(
    other_tutor,
    "/reviews/1/reply",
    {"body": "Không phải người được đánh giá."},
    "PUT",
    404,
)
call(tutor, "/reviews/1/reply", {"body": "Cảm ơn em đã chia sẻ phản hồi."}, "PUT")
assert any(x["reviewId"] == 1 for x in call(guest, "/tutors/1/review-replies")["items"])
assert not call(other_tutor, "/tutors/1/review-replies")["editable"]
call(tutor, "/reviews/1/reply", method="DELETE")
assert not any(
    x["reviewId"] == 1 for x in call(guest, "/tutors/1/review-replies")["items"]
)

call(other, f"/bookings/{tid}/dispute", code=404)
call(
    student,
    f"/bookings/{tid}/dispute",
    {"kind": "no-show", "evidence": "Vẫn chưa đến giờ học."},
    code=409,
)
call(student, "/admin/lesson-disputes", code=403)
# Optional secure fixture SQL for a local disposable database: never run outside its fixture harness.
dbcli = os.getenv("TC_DISPOSABLE_DB_CLI")
if dbcli:
    env = dict(os.environ, MYSQL_PWD=os.environ["DB_PASSWORD"])
    assert os.environ["DB_HOST"] == "127.0.0.1" and os.environ["DB_NAME"].startswith(
        ("tc31_", "tc23_")
    )
    start = now + timedelta(hours=2)
    stmt = (
        "UPDATE tutor_requests SET LessonDate='%s',LessonTime='%s' WHERE RequestID=%d"
        % (start.date().isoformat(), start.strftime("%H:%M:%S"), tid)
    )
    subprocess.run(
        [
            dbcli,
            "--no-defaults",
            "-h",
            env["DB_HOST"],
            "-P",
            env["DB_PORT"],
            "-u",
            env["DB_USER"],
            env["DB_NAME"],
            "-e",
            stmt,
        ],
        env=env,
        check=True,
    )
    call(student, f"/bookings/{tid}", {"action": "cancel"}, "PATCH", 409)
    result = call(
        student,
        f"/bookings/{tid}/dispute",
        {"kind": "late-cancel", "evidence": "Em có việc đột xuất cần hủy."},
        code=201,
    )
    assert result["item"]["status"] == "open"
    call(
        tutor,
        f"/bookings/{tid}/dispute/evidence",
        {"evidence": "Tôi đã thấy thông báo hủy."},
        "PUT",
    )
    report = call(
        admin,
        f"/admin/lesson-disputes/{tid}",
        {
            "decision": "late-cancel-confirmed",
            "note": "Đã kiểm tra ghi nhận của hai bên.",
        },
        "PATCH",
    )
    assert (
        len(report["notes"]) == 2
        and report["item"]["decision"] == "late-cancel-confirmed"
    )
    start = now - timedelta(hours=2)
    stmt = (
        "UPDATE tutor_requests SET LessonDate='%s',LessonTime='%s' WHERE RequestID=%d"
        % (start.date().isoformat(), start.strftime("%H:%M:%S"), pid)
    )
    subprocess.run(
        [
            dbcli,
            "--no-defaults",
            "-h",
            env["DB_HOST"],
            "-P",
            env["DB_PORT"],
            "-u",
            env["DB_USER"],
            env["DB_NAME"],
            "-e",
            stmt,
        ],
        env=env,
        check=True,
    )
    call(
        other,
        f"/bookings/{pid}/dispute",
        {"kind": "no-show", "evidence": "Không có mặt sau 15 phút."},
        code=201,
    )
    call(tutor, f"/bookings/{pid}", {"action": "complete"}, "PATCH", 409)
    call(
        admin,
        f"/admin/lesson-disputes/{pid}",
        {"decision": "tutor-no-show", "note": "Đã xác minh thông tin của cả hai."},
        "PATCH",
    )
    assert (
        next(b for b in call(other, "/bookings") if b["id"] == pid)["status"]
        == "cancelled"
    )
    print("PASS: late cancellation, no-show, private evidence and admin decision.")
print(
    "PASS: recurring atomicity, trial pricing and payment gate, review reply ownership and visibility, dispute permissions."
)
