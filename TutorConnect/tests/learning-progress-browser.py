"""Browser checks for progress module; fixture file must be produced on same isolated DB."""
import os, re, json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

assert os.environ.get("TC_RUN_ISOLATED") == "1"
assert re.fullmatch(r"tc23_\d+_\d+",os.environ["DB_NAME"])
base=os.environ["TC_URL"].rstrip("/")
assert re.fullmatch(r"http://(?:localhost|127\.0\.0\.1):\d+",base)
fixture=json.loads(Path(os.environ["TC_PROGRESS_FIXTURE"]).read_text())
assert fixture["database"]==os.environ["DB_NAME"]
out=Path(os.environ.get("TC_PROGRESS_SCREEN_DIR","/tmp/lb48-progress-browser"))
out.mkdir(parents=True,exist_ok=True)

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get("TC_CHROMIUM","/tmp/chromium"),args=["--no-sandbox"])
    errors=[]
    def login(role,email,width,dark=False):
        ctx=browser.new_context(viewport={"width":width,"height":900},color_scheme="dark" if dark else "light",reduced_motion="reduce",service_workers="block")
        ctx.route("**/*",lambda route:route.continue_() if route.request.url.startswith(base+"/") else route.abort())
        page=ctx.new_page()
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto(base+"/login/"+role,wait_until="domcontentloaded")
        page.locator("input[name=email]").fill(email+"@giasu.local")
        page.locator("input[name=password]").fill("password")
        page.locator("form button[type=submit]").first.click()
        page.wait_for_url(base+"/"+role)
        expect(page.locator("main h1").first).to_be_visible(timeout=12000)
        return ctx,page
    def no_overflow(page,width):
        assert page.evaluate("document.documentElement.scrollWidth")<=width+1,(width,page.evaluate("document.documentElement.scrollWidth"))
    focus=fixture["main"]
    tutor_ctx,tutor=login("tutor","triet",390,True)
    tutor.goto(base+f"/tutor/progress?booking={focus}",wait_until="domcontentloaded")
    expect(tutor.get_by_role("heading",name="Tiến độ & kết quả học tập")).to_be_visible()
    card=tutor.locator(f"#lp-result-{focus}")
    expect(card).to_be_visible(timeout=12000)
    card.get_by_role("button",name="Sửa đánh giá").click()
    card.get_by_label("Điểm /10 (tùy chọn)").fill("8.75")
    card.get_by_label("Nhận xét và đề xuất cải thiện").fill("Nhận xét xác nhận từ giao diện")
    card.get_by_role("button",name="Lưu kết quả").click()
    expect(card).to_contain_text("8,75/10")
    expect(card).to_contain_text("Nhận xét xác nhận từ giao diện")
    tutor.get_by_role("button",name="Tháng",exact=True).click()
    expect(tutor.get_by_role("heading",name="Dữ liệu theo tháng")).to_be_visible()
    no_overflow(tutor,390)
    tutor.evaluate("window.scrollTo(0, 0)")
    tutor.locator(".lp-workspace").scroll_into_view_if_needed()
    tutor.evaluate("window.scrollTo(0, 0)")
    tutor.screenshot(path=str(out/"tutor-progress-mobile-dark.png"),full_page=False)
    print("PASS tutor mobile/dark edit, chart interval, reload result")
    student_ctx,student=login("student","lananh",1440)
    student.get_by_role("link",name="Xem tiến độ & kết quả học tập").click()
    expect(student).to_have_url(base+"/student/progress")
    expect(student.locator(f"#lp-result-{focus}")).to_contain_text("8,75/10",timeout=15000)
    expect(student.locator(f"#lp-result-{focus}")).to_contain_text("Nhận xét xác nhận từ giao diện")
    goal=student.locator(".lp-entry").filter(has=student.get_by_role("heading",name="Hoàn thành 20 bài mẫu")).first
    expect(goal).to_be_visible()
    goal.get_by_role("button",name="Cập nhật tiến độ").click()
    goal.get_by_label("Đã thực hiện").fill("20")
    goal.get_by_role("button",name="Lưu mục tiêu").click()
    expect(goal).to_contain_text("Đã đạt")
    expect(goal).to_contain_text("20/20")
    no_overflow(student,1440)
    student.evaluate("window.scrollTo(0, 0)")
    student.screenshot(path=str(out/"student-progress-desktop.png"),full_page=False)
    student.emulate_media(media="print")
    expect(student.locator(".ws-sidebar")).not_to_be_visible()
    expect(student.get_by_role("button",name="In báo cáo / lưu PDF")).not_to_be_visible()
    expect(student.locator(".lp-chart-table table")).to_be_visible()
    expect(student.locator(f"#lp-result-{focus}")).to_be_visible()
    student.pdf(path=str(out/"synthetic-progress-report.pdf"),format="A4",print_background=False)
    student.emulate_media(media="screen")
    print("PASS dashboard navigation, received score, goal completion and printable report")
    course=fixture["course"]
    student.goto(base+f"/courses/{course}",wait_until="domcontentloaded")
    expect(student.get_by_text("Đã hoàn thành 1/2 bài",exact=False)).to_be_visible(timeout=12000)
    details=student.locator(".tc-course-lessonlist details").first
    details.locator("summary").click()
    details.get_by_role("checkbox",name="Đã hoàn thành bài học").check()
    expect(student.get_by_text("Đã hoàn thành 2/2 bài",exact=False)).to_be_visible(timeout=12000)
    student.reload(wait_until="domcontentloaded")
    expect(student.get_by_text("Đã hoàn thành 2/2 bài",exact=False)).to_be_visible(timeout=12000)
    student.goto(base+"/student/progress",wait_until="domcontentloaded")
    course_card=student.locator(".lp-entry").filter(has=student.get_by_role("heading",name="Khóa kiểm thử tiến độ"))
    expect(course_card).to_contain_text("2/2")
    student.evaluate("window.scrollTo(0, 0)")
    student.screenshot(path=str(out/"student-progress-final.png"),full_page=False)
    print("PASS course lesson check and persistence on progress report")
    assert not errors,errors
    tutor_ctx.close();student_ctx.close()
    browser.close()
