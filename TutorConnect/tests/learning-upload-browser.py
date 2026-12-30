"""Role-to-role UI test; only against an isolated demo database."""

import os, tempfile, subprocess
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright, expect
from fixture_login import fixture_login

assert os.environ.get("TC_RUN_ISOLATED") == "1"
assert os.environ.get("DB_NAME", "").startswith("tc23_")
base = os.environ["TC_URL"]
with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
    image = Path(d) / "math.png"
    Image.new("RGB", (320, 200), (20, 120, 180)).save(image)
    video = Path(d) / "lesson.webm"
    subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=blue:s=320x180:d=2",
            "-c:v",
            "libvpx",
            "-an",
            "-y",
            str(video),
        ],
        check=True,
    )
    b = p.chromium.launch(
        executable_path=os.environ.get("TC_CHROMIUM") or None,
        args=["--no-sandbox", "--disable-dev-shm-usage"],
    )
    errors = []

    def page(w, who=None):
        ctx = b.new_context(viewport={"width": w, "height": 900})
        x = ctx.new_page()
        x.set_default_timeout(10000)
        x.on("pageerror", lambda e: errors.append(str(e)))
        x.route(
            "**/*",
            lambda r: (
                r.continue_() if r.request.url.startswith(base + "/") else r.abort()
            ),
        )
        if who:
            assert x.request.post(
                base
                + ("/admin-api" if who == "admin" else "/api")
                + fixture_login(who),
                data={"email": who + "@giasu.local", "password": "password"},
            ).ok
        return x

    t = page(1440, "triet")
    t.goto(base + "/tutor/learning")

    def create(kind, title, file, visibility):
        t.get_by_label("Loại", exact=True).select_option(kind)
        t.get_by_label("Tiêu đề", exact=True).fill(title)
        t.get_by_label("Môn học", exact=True).select_option("1")
        t.get_by_label("Ai được xem?", exact=True).select_option(visibility)
        t.get_by_label(
            "Tệp ảnh học liệu" if kind == "image" else "Tệp video học liệu"
        ).set_input_files(str(file))
        if kind == "image":
            expect(t.get_by_alt_text("Ảnh học liệu xem trước")).to_be_visible()
        t.get_by_role("button", name="Gửi duyệt", exact=True).click()
        expect(t.get_by_role("listitem").filter(has_text=title)).to_be_visible()

    create("image", "Ảnh học liệu Toán minh họa", image, "public")
    create("video", "Video học liệu Toán riêng", video, "enrolled")
    a = page(1440, "admin")
    a.goto(base + "/admin/media")
    img = a.locator("article").filter(has_text="Ảnh học liệu Toán minh họa")
    expect(img.get_by_role("img")).to_be_visible()
    img.get_by_role("img").evaluate("(img)=>img.decode()")
    img.locator("xpath=../..").get_by_role("button", name="✓ Duyệt").click()
    expect(img).to_have_count(0)
    card = a.locator("article").filter(has_text="Video học liệu Toán riêng")
    card.get_by_role("button", name="Phát: Video học liệu Toán riêng").click()
    card.locator("video").evaluate(
        '(v)=>new Promise((resolve,reject)=>{if(v.readyState>=1)resolve();else {v.addEventListener("loadedmetadata",resolve,{once:true});v.addEventListener("error",reject,{once:true});}})'
    )
    card.locator("xpath=../..").get_by_role("button", name="✓ Duyệt").click()
    expect(card).to_have_count(0)
    s = page(390, "lananh")
    s.goto(base + "/student/learning?booking=1")
    card = s.locator("article").filter(has_text="Video học liệu Toán riêng")
    card.get_by_role("button", name="Phát: Video học liệu Toán riêng").click()
    v = card.locator("video")
    v.evaluate("(v)=>v.play()")
    v.evaluate(
        '(v)=>new Promise((resolve,reject)=>{if(v.currentTime>0.1)resolve();else {v.addEventListener("timeupdate",()=>{if(v.currentTime>0.1)resolve();});setTimeout(()=>reject(new Error("Video did not advance")),4000);}})'
    )
    assert s.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    g = page(390)
    g.goto(base + "/library?kind=image")
    expect(g.get_by_role("heading", name="Ảnh học liệu Toán minh họa")).to_be_visible()
    expect(g.get_by_role("heading", name="Video học liệu Toán riêng")).to_have_count(0)
    assert g.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    assert not errors, errors
    b.close()
    print(
        "PASS tutor file picker & pending, admin image/video preview & approval, learner actual playback on mobile, public image filter, no page errors"
    )
