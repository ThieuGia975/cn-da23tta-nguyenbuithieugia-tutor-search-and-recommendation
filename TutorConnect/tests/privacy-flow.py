"""Run only against an isolated seeded demo server. Does not use real child data."""

import datetime as dt
import secrets
from v3lib import client, call, login
from urllib.parse import urlencode

parent = login("lananh")
admin = login("admin")
tutor = login("triet")
other = client()


def random_mail():
    return secrets.token_hex(8) + "@example.test"


call(
    other,
    "/register",
    {
        "email": random_mail(),
        "name": "Test guardian",
        "role": "student",
        "password": "test-fixture-only-2026",
    },
    code=201,
)
policy = call(parent, "/privacy/policy")
assert 1 <= policy["evidenceDays"] <= 90
data = {
    "nickname": "Mẫu Một",
    "grade": "THCS",
    "agree": True,
    "version": policy["version"],
}
call(parent, "/family/children", {**data, "agree": False}, code=400)
a = call(parent, "/family/children", data, code=201)["id"]
b = call(parent, "/family/children", {**data, "nickname": "Mẫu Hai"}, code=201)["id"]
assert a != b and a in [int(x["id"]) for x in call(parent, "/family/children")]
assert call(other, "/family/children") == []
call(other, f"/family/children/{a}/withdraw", {}, code=404)
call(
    other,
    "/privacy/requests",
    {"kind": "child", "childId": a, "acknowledge": True},
    code=404,
)
call(parent, "/privacy/admin/requests", code=403)
assert call(admin, "/privacy/admin/access")["scope"] == "super"
assert call(tutor, "/journal", code=200)["entries"] is not None
p = call(parent, "/tutors/1")
start = dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).date()
slot = None
for n in range(1, 35):
    date = (start + dt.timedelta(days=n)).isoformat()
    v = call(parent, "/bookings/slots?" + urlencode({"tutorId": p["id"], "date": date}))
    if v["slots"]:
        slot = {
            "tutorId": p["id"],
            "subjectId": p["subjectIds"][0],
            "mode": "offline" if p["mode"] == "offline" else "online",
            "date": date,
            "time": v["slots"][-1],
            "childId": a,
        }
        break
assert slot, "No seeded availability"
call(other, "/bookings", slot, code=404)
book = call(parent, "/bookings", slot, code=201)
assert any(
    z["id"] == book["id"] and z["childLinked"] for z in call(parent, "/bookings")
)
call(parent, f"/family/children/{a}/withdraw", {})
assert next(x for x in call(parent, "/family/children") if int(x["id"]) == a)[
    "withdrawnAt"
]
call(parent, f"/bookings/{book['id']}/journal", code=404)
r = call(
    parent,
    "/privacy/requests",
    {"kind": "child", "childId": a, "acknowledge": True},
    code=201,
)["id"]
assert (
    call(
        parent,
        "/privacy/requests",
        {"kind": "child", "childId": a, "acknowledge": True},
        code=201,
    )["id"]
    == r
)
call(admin, f"/privacy/admin/requests/{r}", {"action": "acknowledge"}, method="PATCH")
assert any(
    x["id"] == r and x["acknowledgedAt"] for x in call(parent, "/privacy/requests")
)
call(admin, f"/privacy/admin/requests/{r}", {"action": "execute"}, method="PATCH")
childs = call(parent, "/family/children")
assert next(x for x in childs if int(x["id"]) == a)["nickname"] == "Đã xóa"
assert next(x for x in childs if int(x["id"]) == b)["nickname"] == "Mẫu Hai"
assert (
    next(x for x in call(parent, "/privacy/requests") if x["id"] == r)["status"]
    == "partially_completed"
)
rows = call(admin, "/admin/tutors?status=pending")
verified_protected_document = False
for t in rows if isinstance(rows, list) else rows.get("items", []):
    tid = t.get("id")
    if not tid:
        continue
    dossier = call(admin, f"/admin/tutors/{tid}/review")
    if dossier["documents"]:
        d = dossier["documents"][0]
        if d["purgedAt"]:
            continue
        call(admin, f"/documents/{d['id']}/file")
        call(other, f"/documents/{d['id']}/file", code=403)
        verified_protected_document = True
        break
assert verified_protected_document, "Seeded evidence was not verified"
print(
    "PASS: family consent / isolation / withdrawal, private journal guard, request tracking/partial removal, protected document"
)
