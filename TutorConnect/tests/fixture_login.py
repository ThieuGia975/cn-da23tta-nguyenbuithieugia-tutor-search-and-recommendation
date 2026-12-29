"""Role-specific login routing for synthetic fixtures, not for app user data."""


def fixture_login(name):
    value = name.split("@", 1)[0]
    role = (
        "admin"
        if "admin" in value
        else ("tutor" if value in {"triet", "phuc", "tutor", "tu-vet"} else "student")
    )
    return "/login/" + role


def fixture_api_path(path, opener=None):
    """Use the active admin cookie only for existing admin fixture clients."""
    import urllib.request

    admin = path == "/login/admin"
    if opener:
        admin = admin or any(
            c.name == "tc_admin_session"
            for h in opener.handlers
            if isinstance(h, urllib.request.HTTPCookieProcessor)
            for c in h.cookiejar
        )
    return ("/admin-api" if admin else "/api") + path
