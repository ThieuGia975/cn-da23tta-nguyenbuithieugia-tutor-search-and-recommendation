"""Mutating integration test, only for an isolated local demo DB and web server.
Requires TC_HOLD_TEST_DISPOSABLE=1, DB_NAME ending _fixture, and the local mysql CLI.
Set BOOKING_HOLD_POLL_MS=120000 for this test; a separate CLI trigger runs scheduled work.
"""

import datetime as d
import json
import os
import pathlib
import secrets
import subprocess
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse, urlencode
from v3lib import BASE, call, client, login

assert os.getenv("TC_HOLD_TEST_DISPOSABLE") == "1"
assert urlparse(BASE).hostname in ("127.0.0.1", "localhost", "::1")
assert os.environ.get("DB_NAME", "").endswith("_fixture")
assert os.environ.get("DB_HOST", "127.0.0.1") in ("127.0.0.1", "localhost", "::1")
PROJECT = pathlib.Path(__file__).resolve().parents[1]
student = login("lananh")
tutor = login("triet")
admin = login("admin")
stranger = client()
call(
    stranger,
    "/register",
    {
        "email": "hold-" + secrets.token_hex(7) + "@example.test",
        "name": "Người học mẫu",
        "role": "student",
        "password": "fixture-not-a-real-password-2026",
    },
    code=201,
)
t = call(student, "/tutors/1")
policy = call(student, "/bookings/hold-policy")
assert policy["stopAtLessonStart"] and 1 <= policy["minutes"] <= 1440
now = d.datetime.now(d.timezone.utc)
today = d.datetime.now(d.timezone(d.timedelta(hours=7))).date()


def options(day):
    return call(
        student,
        "/bookings/slots?" + urlencode({"tutorId": t["id"], "date": day.isoformat()}),
    )


def schedule(weeks=1, offset=1):
    for idx in range(offset, offset + 14):
        f = today + d.timedelta(days=idx)
        times = set(options(f)["slots"])
        for n in range(1, weeks):
            times &= set(options(f + d.timedelta(weeks=n))["slots"])
        if times:
            return {
                "tutorId": t["id"],
                "subjectId": t["subjectIds"][0],
                "mode": "offline" if t["mode"] == "offline" else "online",
                "date": f.isoformat(),
                "time": sorted(times)[-1],
            }
    raise AssertionError("No available time for test")


def patch(c, i, action, code=200):
    return call(c, f"/bookings/{i}", {"action": action}, "PATCH", code)


def expired(ids):
    ids = ",".join(str(int(i)) for i in ids)
    return sql(
        f"UPDATE tutor_requests SET HoldUntilUtc=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 3 SECOND) WHERE RequestID IN ({ids})"
    )


def sql(command):
    return subprocess.check_output(
        [
            os.getenv("TC_TEST_MARIA", "mysql"),
            "--no-defaults",
            "--protocol=TCP",
            "-h",
            os.getenv("DB_HOST", "127.0.0.1"),
            "-P",
            os.getenv("DB_PORT", "3306"),
            "-u",
            os.getenv("DB_USER", "root"),
            "-N",
            os.environ["DB_NAME"],
            "-e",
            command,
        ],
        text=True,
        env={**os.environ, "MYSQL_PWD": os.getenv("DB_PASSWORD", "")},
    )


def scan():
    script = "import {expireBookingHolds} from './dist/booking-holds.js'; import {db} from './dist/db.js'; try{console.log(await expireBookingHolds());}finally{await db.end();}"
    return subprocess.check_output(
        ["node", "--input-type=module", "-e", script],
        cwd=PROJECT / "backend",
        text=True,
    ).strip()


def row(c, i):
    r = call(c, f"/bookings?id={i}")
    assert len(r) == 1, r
    return r[0]


s = schedule()
req = call(student, "/bookings", s, code=201)
i = req["id"]
deadline = d.datetime.fromisoformat(req["holdExpiresAt"].replace("Z", "+00:00"))
starts = d.datetime.fromisoformat(s["date"] + "T" + s["time"] + ":00+07:00")
assert now < deadline <= starts and deadline < now + d.timedelta(
    minutes=policy["minutes"], seconds=120
)
assert (
    next(
        st
        for st in options(d.date.fromisoformat(s["date"]))["states"]
        if st["time"] == s["time"]
    )["state"]
    == "held"
)
call(stranger, "/bookings", s, code=409)
expired([i])
assert row(student, i)["holdExpired"] and row(tutor, i)["status"] == "cancelled"
patch(tutor, i, "accept", 409)
assert call(stranger, f"/bookings?id={i}") == []
reused = call(stranger, "/bookings", s, code=201)
assert reused["id"] != i
patch(tutor, reused["id"], "accept")
p = schedule(weeks=3, offset=8)
bundle = call(student, "/lesson-series", {**p, "weeks": 3}, code=201)
a, b, c = bundle["bookingIds"]
sid = bundle["seriesId"]
patch(tutor, a, "accept")
patch(student, c, "cancel")
expired([b])
assert call(stranger, f"/lesson-series/{sid}", code=404)
assert call(admin, f"/lesson-series/{sid}", code=403)
for role in (student, tutor):
    group = call(role, f"/lesson-series/{sid}")["items"][0]
    assert group["counts"] == {
        "pending": 0,
        "accepted": 1,
        "completed": 0,
        "expired": 1,
        "cancelled": 1,
        "rejected": 0,
    }
    assert [z["status"] for z in group["sessions"]] == [
        "accepted",
        "expired",
        "cancelled",
    ]
    assert any(x["id"] == sid for x in call(role, "/lesson-series")["items"])
# Concurrent scans may compete, but a due request changes state only once, atomically with both notices.
with ThreadPoolExecutor(max_workers=2) as pool:
    metrics = list(pool.map(lambda _: scan(), range(2)))
assert sum(map(int, metrics)) == 2, metrics
scan()
for actor in (student, tutor):
    notices = [x for x in call(actor, "/notifications") if x["kind"] == "hold_expired"]
    assert len([x for x in notices if x["bookingId"] == i]) == 1
    assert len([x for x in notices if x["ref"] == sid]) == 1
assert row(tutor, a)["status"] == "accepted" and not row(tutor, a)["holdExpired"]
assert row(student, i)["holdExpiredAt"] and row(student, b)["holdExpiredAt"]
assert row(stranger, reused["id"])["status"] == "accepted"

call(tutor, "/profile/trial-settings", {"mode": "free", "price": 0}, "PUT")
trial = schedule(offset=5)
tr = call(student, "/lesson-trials", trial, code=201)["bookingIds"][0]
call(student, "/lesson-trials", schedule(offset=6), code=409)
expired([tr])
retry = call(student, "/lesson-trials", trial, code=201)["bookingIds"][0]
assert retry != tr
scan()
assert row(student, tr)["holdExpired"]
assert row(student, retry)["status"] == "pending"
print(
    json.dumps(
        {
            "pass": "hold policy, live release before scan, expired acceptance denial, isolated series statuses, deduplicated notices, retry expired trial",
            "seriesId": sid,
            "expiredBooking": i,
        },
        ensure_ascii=False,
    )
)
