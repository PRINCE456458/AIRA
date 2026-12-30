"""Browser origin, passkey step-up, device revocation and one-use action approvals."""

import hashlib, json, os, secrets, time
from urllib.parse import urlsplit
import webauthn
from webauthn.helpers import bytes_to_base64url as encode, base64url_to_bytes as decode
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    UserVerificationRequirement,
)
from flask import jsonify, redirect, request, g

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS credentials(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, pub TEXT NOT NULL,counter INTEGER NOT NULL,created REAL NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS key_owner ON credentials(user_id)",
    """CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,scope TEXT NOT NULL,binding TEXT NOT NULL,expires REAL NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS expiring ON tickets(expires)",
    "CREATE INDEX IF NOT EXISTS user_sessions ON sessions(user_id,expires)",
]
UV = UserVerificationRequirement.REQUIRED
PENDING = "aira_pending"


def production():
    return bool(
        os.getenv("VERCEL")
        or os.getenv("VERCEL_ENV")
        or os.getenv("AIRA_ENV") == "production"
    )


def origin():
    if not production() and request.host.split(":")[0] in ("localhost", "127.0.0.1"):
        return request.host_url.rstrip("/")
    stage = os.getenv("VERCEL_ENV")
    if stage == "preview":
        # Only the exact hosts supplied by the platform for this build qualify.
        for key in ("VERCEL_URL", "VERCEL_BRANCH_URL"):
            host = os.getenv(key, "")
            if host and request.host == host:
                return "https://" + host
        return ""
    explicit = os.getenv("AIRA_PUBLIC_ORIGIN", "").rstrip("/")
    if not explicit and stage == "production":
        host = os.getenv("VERCEL_PROJECT_PRODUCTION_URL", "")
        if host:
            return "https://" + host
    return explicit


def canonical_navigation(base):
    """Move a production deployment-link visit to its canonical HTTPS site.

    Exact platform hosts only; never redirect API, OAuth, form writes, query
    strings or requests with explicit credentials across origins. Passkeys,
    cookies and all API requests remain bound to the canonical origin.
    """
    if os.getenv("VERCEL_ENV") != "production" or request.method not in ("GET", "HEAD"):
        return None
    if request.path not in ("/", "/chat", "/login", "/spaces", "/tracker", "/coming-soon", "/experience", "/privacy"):
        return None
    if request.query_string or request.headers.get("Authorization") or not request.is_secure:
        return None
    try:
        canonical = urlsplit(base)
        if (canonical.scheme != "https" or not canonical.hostname or canonical.username
                or canonical.password or canonical.path or canonical.query or canonical.fragment
                or canonical.port not in (None, 443)):
            return None
    except ValueError:
        return None
    trusted = {os.getenv(key, "") for key in (
        "VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"
    )} - {""}
    if request.host not in trusted or request.host_url.rstrip("/") != "https://" + request.host:
        return None
    if request.host_url.rstrip("/") == base:
        return None
    response = redirect(base + request.path, code=302)
    response.headers["Cache-Control"] = "no-store"
    return response


def guard(A):
    base = origin()
    if production() or base and base.startswith("https://"):
        if (
            not base.startswith("https://")
            or request.host_url.rstrip("/") != base
            or not request.is_secure
        ):
            navigation = canonical_navigation(base)
            if navigation is not None:
                return navigation
            return jsonify(error="Secure site origin required."), 503
    if not request.path.startswith("/api/"):
        return
    if "Authorization" in request.headers and not request.headers[
        "Authorization"
    ].startswith("Bearer "):
        return jsonify(error="Invalid authorization."), 401
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        src = request.headers.get("Origin")
        cookies = "aira_session" in request.cookies or PENDING in request.cookies
        if (src and base and src != base) or (
            cookies
            and not src
            and (
                production()
                or request.path.startswith(
                    (
                        "/api/security/",
                        "/api/billing/simulate",
                        "/api/study/",
                        "/api/personal",
                    )
                )
            )
        ):
            return jsonify(error="Use the same AIRA site to continue."), 403
    if production():
        A.ensure_db()
        if A.too_many("api-ip:" + A.who_is(), 240, 60):
            return jsonify(error="Slow down."), 429, {"Retry-After": "60"}
        u = A.current_user()
        if u and A.too_many("api-account:" + str(u[0]), 180, 60):
            return jsonify(error="Slow down."), 429, {"Retry-After": "60"}
        if u and request.path in (
            "/api/export",
            "/api/delete-account",
            "/api/builder/publish",
        ):
            with A.db() as c:
                if not recent(A, c, u[0]):
                    return jsonify(
                        error="Sign in again within 5 minutes of this action."
                    ), 403


def audit(A, response):
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
        if request.endpoint and (
            response.status_code >= 400
            or request.path.startswith(
                (
                    "/api/security",
                    "/api/login",
                    "/api/logout",
                    "/api/delete-account",
                    "/api/export",
                    "/api/billing",
                    "/api/builder/publish",
                )
            )
        ):
            A.diag.log(
                "info",
                "security",
                route=request.endpoint,
                status=response.status_code,
                account=getattr(g, "audit_uid", None),
                ref=getattr(g, "rid", None),
            )


def token():
    if "Authorization" in request.headers:
        return request.headers["Authorization"][7:]
    return request.cookies.get("aira_session", "")


def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()


def recent(A, c, uid):
    row = c.execute(
        "SELECT expires FROM sessions WHERE token=? AND user_id=?",
        (digest(token()), uid),
    ).fetchone()
    return bool(
        row
        and time.time() - 300 <= row[0] - A.SESSION_DAYS * 86400 <= time.time() + 1
        and token().startswith(("s1.", "s2."))
    )


def issue(c, uid, scope, binding, ttl=180):
    value = secrets.token_urlsafe(32)
    c.execute(
        "INSERT INTO tickets VALUES(?,?,?,?,?)",
        (digest(value), uid, scope, binding, time.time() + ttl),
    )
    return value


def consume(c, uid, scope, binding, value):
    return (
        isinstance(value, str)
        and len(value) < 200
        and c.execute(
            "DELETE FROM tickets WHERE id=? AND user_id=? AND scope=? AND binding=? AND expires>?",
            (digest(value), uid, scope, binding, time.time()),
        ).rowcount
        == 1
    )


def clear_pending(c):
    c.execute(
        "DELETE FROM tickets WHERE id=? AND scope='primary'",
        (digest(request.cookies.get(PENDING, "")),),
    )


def primary(A, uid, response, verified):
    g.audit_uid = uid
    with A.db() as c:
        clear_pending(c)
        if (
            verified
            or not c.execute(
                "SELECT 1 FROM credentials WHERE user_id=?", (uid,)
            ).fetchone()
        ):
            return
        c.execute(
            "DELETE FROM sessions WHERE token=?",
            (digest(request.cookies.get("aira_session", "")),),
        )
        key = issue(c, uid, "primary", "")
    if response.status_code in (301, 302, 303):
        response.headers["Location"] = "/login?second=1"
    else:
        response = jsonify(second=True)
        response.status_code = 202
    response.set_cookie(
        PENDING,
        key,
        max_age=180,
        httponly=True,
        samesite="Strict",
        path="/api",
        secure=request.is_secure,
    )
    response.delete_cookie("aira_session", path="/")
    return response


def register(A):
    @A.app.route("/api/security/devices", methods=["GET", "POST"])
    def devices():
        u, err = A.login_needed()
        if err:
            return err
        uid = u[0]
        current = digest(token())
        with A.db() as c:
            if request.method == "POST":
                d = request.get_json(silent=True)
                if not isinstance(d, dict) or not isinstance(d.get("id"), str):
                    return jsonify(error="Select a device."), 400
                for (key,) in c.execute(
                    "SELECT token FROM sessions WHERE user_id=?", (uid,)
                ).fetchall():
                    if key != current and digest(key) == d["id"]:
                        c.execute(
                            "DELETE FROM sessions WHERE user_id=? AND token=?",
                            (uid, key),
                        )
                        return jsonify(ok=True)
                return jsonify(error="Session unavailable."), 404
            return jsonify(
                sessions=[
                    dict(id=digest(k), expires=end, current=k == current)
                    for k, end in c.execute(
                        "SELECT token,expires FROM sessions WHERE user_id=? AND expires>? ORDER BY expires DESC",
                        (uid, time.time()),
                    ).fetchall()
                ],
                passkeys=[
                    dict(id=digest(k), created=ts)
                    for k, ts in c.execute(
                        "SELECT id,created FROM credentials WHERE user_id=? ORDER BY created",
                        (uid,),
                    ).fetchall()
                ],
            )

    @A.app.post("/api/security/<op>")
    def factor(op):
        d = request.get_json(silent=True)
        base = origin()
        rp = urlsplit(base).hostname
        if (
            not rp
            or not isinstance(d, dict)
            or op
            not in {"enroll", "register", "remove", "challenge", "verify", "recover"}
        ):
            return jsonify(error="Invalid security request."), 400
        if A.too_many("factor:" + A.who_is(), 25, 600):
            return jsonify(error="Try again later."), 429
        adding = op in ("enroll", "register", "remove")
        pending = request.cookies.get(PENDING, "")
        bind = digest(token() if adding else pending)
        invalid = (jsonify(error="Verification failed or expired. Sign in again."), 403)
        if adding:
            user, error = A.login_needed()
            if error:
                return error
        with A.db() as c:
            if adding:
                uid = user[0]
                if not recent(A, c, uid):
                    return invalid
            else:
                row = c.execute(
                    "SELECT user_id FROM tickets WHERE id=? AND scope='primary' AND expires>?",
                    (bind, time.time()),
                ).fetchone()
                if not row:
                    return invalid
                uid = row[0]
            g.audit_uid = uid
            keys = c.execute(
                "SELECT id,pub,counter FROM credentials WHERE user_id=?", (uid,)
            ).fetchall()
            if adding and keys and not token().startswith("s2."):
                return invalid
            if op == "remove":
                real = next((k for k, _, _ in keys if digest(k) == d.get("id")), None)
                if not real:
                    return invalid
                c.execute(
                    "DELETE FROM credentials WHERE user_id=? AND id=?", (uid, real)
                )
                c.execute(
                    "DELETE FROM sessions WHERE user_id=? AND token<>?", (uid, bind)
                )
                c.execute(
                    "DELETE FROM tickets WHERE user_id=? AND (scope<>'recovery' OR NOT EXISTS(SELECT 1 FROM credentials WHERE user_id=?))",
                    (uid, uid),
                )
                return jsonify(ok=True)
            if op in ("enroll", "challenge"):
                if adding and len(keys) >= 5:
                    return jsonify(error="Remove an old passkey first."), 409
                challenge = issue(c, uid, op, bind)
                ids = [PublicKeyCredentialDescriptor(id=decode(k)) for k, _, _ in keys]
                if adding:
                    opts = webauthn.generate_registration_options(
                        rp_id=rp,
                        rp_name="AIRA",
                        user_name=user[1] or "AIRA member",
                        user_id=digest(str(uid) + A.salt()).encode(),
                        challenge=decode(challenge),
                        exclude_credentials=ids,
                        authenticator_selection=AuthenticatorSelectionCriteria(
                            user_verification=UV
                        ),
                    )
                else:
                    opts = webauthn.generate_authentication_options(
                        rp_id=rp,
                        challenge=decode(challenge),
                        allow_credentials=ids,
                        user_verification=UV,
                    )
                return jsonify(json.loads(webauthn.options_to_json(opts)))
            if op == "recover":
                if not consume(c, uid, "recovery", "", d.get("code")):
                    return invalid
            else:
                challenge = d.get("challenge")
                if not consume(
                    c, uid, "enroll" if adding else "challenge", bind, challenge
                ):
                    return invalid
                credential = d.get("credential")
                if not isinstance(credential, dict):
                    return invalid
                try:
                    args = dict(
                        credential=credential,
                        expected_challenge=decode(challenge),
                        expected_origin=base,
                        expected_rp_id=rp,
                        require_user_verification=True,
                    )
                    if adding:
                        proof = webauthn.verify_registration_response(**args)
                    else:
                        key, pub, count = next(
                            r for r in keys if r[0] == credential.get("id")
                        )
                        proof = webauthn.verify_authentication_response(
                            **args,
                            credential_public_key=decode(pub),
                            credential_current_sign_count=count,
                        )
                except Exception:
                    return invalid
                if adding:
                    if not c.execute(
                        """INSERT OR IGNORE INTO credentials SELECT ?,?,?,?,? WHERE
                       (SELECT COUNT(*) FROM credentials WHERE user_id=?)=? AND ?<5""",
                        (
                            encode(proof.credential_id),
                            uid,
                            encode(proof.credential_public_key),
                            proof.sign_count,
                            time.time(),
                            uid,
                            len(keys),
                            len(keys),
                        ),
                    ).rowcount:
                        return invalid
                    c.execute(
                        "DELETE FROM sessions WHERE user_id=? AND token<>?", (uid, bind)
                    )
                    c.execute("DELETE FROM tickets WHERE user_id=?", (uid,))
                    return jsonify(
                        codes=[
                            issue(c, uid, "recovery", "", 365 * 86400) for _ in range(6)
                        ]
                    )
                if not c.execute(
                    "UPDATE credentials SET counter=? WHERE user_id=? AND id=? AND counter=?",
                    (proof.new_sign_count, uid, key, count),
                ).rowcount:
                    return invalid
            if not consume(c, uid, "primary", "", pending):
                return invalid
        return A.start_session(jsonify(ok=True), uid, verified=True)
