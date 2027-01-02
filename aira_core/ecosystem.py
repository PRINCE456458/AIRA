"""Homepage launch links for the separately hosted, access-controlled AIRA products."""
import json
import os
import re
from urllib.parse import urlsplit

PRODUCTS = {
    "aira-2": "AIRA 2.0",
    "director": "AIRA Director",
    "study-planner": "AIRA Study Planner",
    "agents": "AIRA Agents",
    "ceo": "AIRA CEO",
}
HOST = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,62})\.[a-z0-9](?:[a-z0-9-]{0,62})\.chatgpt\.site\Z")


def destination(slug):
    """Resolve only deployment-owned, root HTTPS Site URLs, never user input."""
    if slug not in PRODUCTS:
        return None
    raw = os.environ.get("AIRA_ECOSYSTEM_LINKS_JSON", "")
    if not raw or len(raw) > 8192:
        return None
    try:
        links = json.loads(raw)
        if not isinstance(links, dict) or set(links) - set(PRODUCTS):
            return None
        value = links.get(slug)
        if not isinstance(value, str) or len(value) > 253:
            return None
        parsed = urlsplit(value)
        if (parsed.scheme != "https" or not HOST.fullmatch(parsed.netloc) or
                parsed.path not in ("", "/") or parsed.query or parsed.fragment or any(c.isspace() for c in value)):
            return None
        return f"https://{parsed.netloc}/"
    except (TypeError, ValueError):
        return None


def register(A):
    from flask import Response, redirect, send_from_directory

    @A.app.get("/ecosystem")
    def ecosystem_page():
        return send_from_directory(A.PAGES_DIR, "ecosystem.html", max_age=0)

    @A.app.get("/ecosystem/<slug>")
    def ecosystem_launch(slug):
        headers = {"Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer"}
        if slug not in PRODUCTS:
            return Response("Unknown AIRA product.", status=404, headers=headers, mimetype="text/plain")
        target = destination(slug)
        # The separate private Sites enforce their own sign-in/owner policy.
        # Reveal URLs only in an explicitly enabled protected Preview or to the
        # existing Google-verified AIRA administrator in a configured environment.
        preview = os.environ.get("VERCEL_ENV") == "preview" and os.environ.get("AIRA_ECOSYSTEM_PREVIEW_LINKS") == "1"
        if not target:
            return Response("This private AIRA product is not linked in this deployment yet. Return to the AIRA homepage.", status=503, headers=headers, mimetype="text/plain")
        if not preview:
            A.ensure_db()
            user = A.current_user()
            if not user:
                response = redirect("/login?next=/ecosystem/" + slug)
                response.headers.update(headers)
                return response
            if not A.auth_google.is_admin(user[0]):
                return Response("This AIRA product is private to its owner.", status=403, headers=headers, mimetype="text/plain")
        response = redirect(target, code=302)
        response.headers.update(headers)
        return response
