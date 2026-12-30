"""HTTP contract tests. Run only against a clean synthetic TutorConnect demo."""

from v3lib import call, client
import os

assert (
    os.environ.get("TC_V34_FIXTURE") == "1"
), "Set TC_V34_FIXTURE=1 only for a synthetic demo"
g = client()


def ask(message, criteria=None, session=g):
    return call(
        session,
        "/chatbot",
        {
            "message": message,
            **({"criteria": criteria} if criteria is not None else {}),
        },
    )


r = ask("tôi cần tìm gia sư dạy toán ở trà vinh")
assert (
    r["source"] == "search"
    and r["total"] == 1
    and all(
        t["city"] == "Trà Vinh" and "Toán" in t["subjects"] and t["approved"]
        for t in r["items"]
    )
), r
assert (
    r["items"][0]["id"] == 3
    and not r["alternatives"]
    and {"subject", "city"} <= set(r["criteria"]["must"])
), r
r2 = ask("online thôi", r["criteria"])
assert (
    r2["criteria"]["subjectIds"] == r["criteria"]["subjectIds"]
    and r2["criteria"]["city"] == "Trà Vinh"
    and r2["criteria"]["mode"] == "online"
), r2
r3 = ask("dưới 100k", r2["criteria"])
assert (
    r3["criteria"]["budget"] == 100000
    and not r3["items"]
    and all(x["price"] <= 100000 for b in r3["alternatives"] for x in b["items"])
), r3
r4 = ask("tìm gia sư luyện hóa ở trà vinh")
assert not r4["items"] and len(r4["alternatives"]) == 2, r4
by = {x["label"]: x["items"] for x in r4["alternatives"]}
assert all(
    "Hóa học" in x["subjects"]
    and x["city"] != "Trà Vinh"
    and any(m["key"] == "city" for m in x["missed"])
    for x in by["Đúng môn, khác khu vực"]
), r4
assert all(
    x["city"] == "Trà Vinh"
    and "Hóa học" not in x["subjects"]
    and any(m["key"] == "subject" for m in x["missed"])
    for x in by["Cùng khu vực, chưa đúng môn hoặc mục tiêu"]
), r4
i = ask("chào, tôi cần học ielst")
assert (
    i["items"][0]["id"] == 10
    and 4 not in [x["id"] for x in i["items"]]
    and i["criteria"]["goal"] == "IELTS"
), i
i = ask("chỉ dưới 220k", i["criteria"])
assert not i["items"] and [4] == [
    x["id"] for arc in i["alternatives"] for x in arc["items"] if x["id"] == 4
], i
assert all(t["price"] <= 220000 for arc in i["alternatives"] for t in arc["items"]), i
assert ask("tìm gia sư Toán ở Phú Diễn")["items"] == []
assert ask("Cách đổi lịch học?")["source"] == "faq"
# A fresh stated need replaces prior constraints rather than intersecting stale context.
fresh = ask("Tìm gia sư IELTS trực tuyến", r["criteria"])
assert fresh["criteria"].get("city") is None and fresh["items"][0]["id"] == 10, fresh
print(
    "v3.4 assistant HTTP: exact, optional alternatives, 2 turn refinements, IELTS typo, old-context reset, price cap and unknown locality OK"
)
