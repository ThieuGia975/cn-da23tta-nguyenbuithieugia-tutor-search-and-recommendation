"""Run against a seeded, disposable local TutorConnect Demo100 instance."""

import os, sys
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

base = sys.argv[1].rstrip("/")
assert urlsplit(base).hostname in {"localhost", "127.0.0.1"}
out = os.environ.get("TC392_PREVIEWS")


def shot(p, n, loc=None):
    if not out:
        return
    Path(out).mkdir(parents=True, exist_ok=True)
    p.evaluate("document.fonts.ready")
    target = loc or p
    target.screenshot(path=str(Path(out) / (n + ".png")), animations="disabled")


def seen(p, selector, wait=12000):
    expect(p.locator(selector).first).to_be_visible(timeout=wait)


def login(p, email, role):
    p.goto(base + "/login", wait_until="domcontentloaded")
    p.get_by_role("textbox", name="Email").fill(email + "@tc100.test")
    p.locator("input[type=password]").fill("TutorDemo100!")
    p.locator("form button[type=submit]").click()
    p.wait_for_url("**/" + role, timeout=12000)
    seen(p, "#workspace-main")


def check_width(p):
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")


def check_rail(p, label):
    region = p.get_by_role("region", name=label, exact=True)
    track = region.get_by_role("list", name=label + " · cuộn ngang", exact=True)
    before = region.get_by_role("button", name="Trước: " + label, exact=True)
    after = region.get_by_role("button", name="Sau: " + label, exact=True)
    expect(before).to_have_attribute("aria-disabled", "true")
    expect(after).to_have_attribute("aria-disabled", "false")
    after.click()
    expect(before).to_have_attribute("aria-disabled", "false")
    track.focus()
    p.keyboard.press("End")
    expect(after).to_have_attribute("aria-disabled", "true")
    p.keyboard.press("Home")
    expect(before).to_have_attribute("aria-disabled", "true")
    return region, track


with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"]
    )
    errors = []
    d = b.new_page(viewport={"width": 1440, "height": 960}, service_workers="block")
    d.on("pageerror", lambda err: errors.append(str(err)))
    d.goto(base + "/#subjects", wait_until="domcontentloaded")
    regions = [
        "Danh mục môn học",
        "Chương trình và cấp lớp",
        "Đội ngũ gia sư nổi bật",
        "Học liệu miễn phí",
        "Ba bước từ tìm kiếm đến buổi học",
        "Đánh giá từ học viên",
    ]
    for label in regions:
        expect(d.get_by_role("region", name=label, exact=True)).to_be_visible()
    region, track = check_rail(d, regions[0])
    assert region.locator("[data-subject-glyph]").count() == 10
    shot(d, "01-mon-hoc", d.locator("#subjects"))
    shot(d, "02-cap-lop", d.locator(".tc32-home-grade"))
    shot(d, "03-hoc-lieu", d.locator("#hoc-thu"))
    check_width(d)
    d.close()
    for who, role in [
        ("hocsinh001", "student"),
        ("giasu001", "tutor"),
        ("admin", "admin"),
    ]:
        p = b.new_page(
            viewport={"width": 390, "height": 844},
            has_touch=True,
            is_mobile=True,
            device_scale_factor=1,
            reduced_motion="reduce",
            service_workers="block",
        )
        p.on("pageerror", lambda err: errors.append(str(err)))
        if role == "student":
            p.goto(base + "/#subjects", wait_until="domcontentloaded")
            region, track = check_rail(p, regions[0])
            rect = track.bounding_box()
            assert rect
            assert (
                track.evaluate("(el)=>getComputedStyle(el).scrollSnapType")
                == "x mandatory"
            )
            # Use genuine Chromium touch movement, not a wheel or a script scroll.
            client = p.context.new_cdp_session(p)
            x = rect["x"] + rect["width"] * 0.82
            y = rect["y"] + rect["height"] * 0.5
            client.send(
                "Input.dispatchTouchEvent",
                {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]},
            )
            for i in range(1, 9):
                client.send(
                    "Input.dispatchTouchEvent",
                    {"type": "touchMove", "touchPoints": [{"x": x - i * 27, "y": y}]},
                )
            client.send(
                "Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}
            )
            expect(
                region.get_by_role("button", name="Trước: " + regions[0])
            ).to_have_attribute("aria-disabled", "false")
            shot(p, "04-vuot-mon-mobile")
            check_width(p)
        login(p, who, role)
        label = "Chỉ số vận hành" if role == "admin" else "Chỉ số tổng quan"
        region, track = check_rail(p, label)
        check_width(p)
        shot(p, "05-" + role, region)
        p.close()
    assert not errors, errors
    b.close()
print(
    "PASS: six home rails, boundaries, keyboard, touch swipe, ten icons and three mobile dashboard rails"
)
