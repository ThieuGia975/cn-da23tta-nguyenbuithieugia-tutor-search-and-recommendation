"""LearnBridge display-name regression; execute only on a disposable local installation."""
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = os.environ["TC_URL"].rstrip("/")
assert re.fullmatch(r"http://(?:localhost|127\.0\.0\.1):\d+", BASE)
OUT = Path(os.environ.get("TC_SCREEN_DIR", "/tmp/lb48-brand-test"))
OUT.mkdir(parents=True, exist_ok=True)
PATHS = ["/", "/tutors", "/recommend", "/compare", "/assistant", "/library", "/courses",
         "/tutors/1", "/login", "/login/student", "/login/tutor", "/register",
         "/admin/login", "/terms", "/privacy"]
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path=os.environ.get("TC_CHROMIUM") or "/tmp/chromium",
                                args=["--no-sandbox"])
    api = p.request.new_context()
    manifest = api.get(BASE + "/manifest.webmanifest").json()
    assert manifest["name"].startswith("LearnBridge") and manifest["short_name"] == "LearnBridge"
    for icon in manifest["icons"]:
        assert api.get(BASE + icon["src"]).ok
    assert "LearnBridge" in api.get(BASE + "/offline.html").text()
    assert "TutorConnect" not in api.get(BASE + "/offline.html").text()
    assert "LearnBridge" in api.get(BASE + "/tutors/1").text()
    print("PASS brand manifest, icons, offline page, SEO title")
    for width, dark in [(1440, False), (390, True)]:
        ctx = browser.new_context(viewport={"width":width,"height":900}, color_scheme="dark" if dark else "light",
                                  reduced_motion="reduce", service_workers="block")
        ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE+"/") else route.abort())
        page=ctx.new_page()
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        for path in PATHS:
            page.goto(BASE+path,wait_until="domcontentloaded")
            expect(page.locator("main h1").first).to_be_visible(timeout=12000)
            assert "LearnBridge" in page.title(),(path,page.title())
            body=page.locator("body").inner_text()
            assert not re.search("tutorconnect",body,re.I), (path,"obsolete visible brand")
            assert page.evaluate("document.documentElement.scrollWidth")<=width+1,(path,width)
            if path in ["/","/admin/login"]:
                page.screenshot(path=str(OUT / (("home" if path=="/" else "admin-login")+f"-{width}.png")))
        assert not errors,errors
        ctx.close()
        print("PASS 15 public routes",width,"dark" if dark else "light")
    for role, email in [("student","lananh"),("tutor","triet"),("admin","admin")]:
        for width in [1440,390]:
            ctx=browser.new_context(viewport={"width":width,"height":900}, color_scheme="light" if width>500 else "dark",
                                    reduced_motion="reduce", service_workers="block")
            ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE+"/") else route.abort())
            page=ctx.new_page()
            errors=[]
            page.on("pageerror",lambda e: errors.append(str(e)))
            page.goto(BASE+("/admin/login" if role=="admin" else "/login/"+role),wait_until="domcontentloaded")
            page.locator("input[name=email]").fill(email+"@giasu.local")
            page.locator("input[name=password]").fill("password")
            page.locator("form button[type=submit]").first.click()
            page.wait_for_url("**/"+role)
            expect(page.locator("main h1").first).to_be_visible(timeout=12000)
            expect(page.locator(".tc38-admin-shell" if role=="admin" else ".ws-modern").first).to_be_visible(timeout=12000)
            if role!="admin": expect(page.locator(".ws-dashboard, .ws-overview, .ws-page-title").first).to_be_visible(timeout=12000)
            page.wait_for_timeout(350)
            mark=page.locator(".lb-brand-icon").first
            expect(mark).to_be_attached()
            assert mark.evaluate("el=>el.complete && el.naturalWidth>0")
            assert "LearnBridge" in page.title()
            assert not re.search("tutorconnect",page.locator("body").inner_text(),re.I)
            assert page.evaluate("document.documentElement.scrollWidth")<=width+1,(role,width)
            page.screenshot(path=str(OUT/f"{role}-{width}.png"))
            assert not errors, errors
            ctx.close()
            print("PASS brand workspace",role,width)
    browser.close()
