from fixture_login import fixture_login, fixture_api_path

"""Kiểm thử tích hợp v3 (cần DB demo dùng một lần): giải thích gợi ý, chống trùng lịch, nhật ký, đánh giá, xác minh, học thử, tin nhắn, chatbot."""
import base64, datetime as d, http.cookiejar, json, os, urllib.error, urllib.request, urllib.parse

BASE = os.getenv("TC_URL", "http://127.0.0.1:8080").rstrip("/")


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


import urllib.error
