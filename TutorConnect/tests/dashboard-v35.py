"""Read-only dashboard contract checks against an isolated sample TutorConnect."""

from v3lib import call, login, client

call(client(), "/admin/dashboard-insights", code=401)
call(login("lananh"), "/admin/dashboard-insights", code=403)
a = login("admin")
x = call(a, "/admin/dashboard-insights")
assert x["timezone"] == "Asia/Ho_Chi_Minh"
assert len(x["weeks"]) == 8 and x["weeks"][-1]["requests"] > 0
assert all(
    w["requests"] >= 0 and w["completed"] >= 0 and w["paidVnd"] >= 0 for w in x["weeks"]
)
assert any(r["city"] == "Trà Vinh" and r["count"] >= 1 for r in x["regions"])
y = call(a, "/admin/analytics")
assert x["totalRatings"] == sum(r["n"] for r in y["ratings"])
print("Dashboard insights: admin ACL, live dates, totals, geography and ranges OK")
