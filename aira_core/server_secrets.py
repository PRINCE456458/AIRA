"""Optional Unix secret mounts. Do not expose sensitive values to Flask templates."""

from pathlib import Path
import os
import stat

NAMES = (
    "AIRA_API_KEY",
    "AIRA_OPENROUTER_API_KEY",
    "TURSO_AUTH_TOKEN",
    "SESSION_SECRET",
    "GOOGLE_CLIENT_SECRET",
    "VERCEL_TOKEN",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "ELEVENLABS_API_KEY",
    "RESEND_API_KEY",
    "TURNSTILE_SECRET_KEY",
    "CRON_SECRET",
    "ADMIN_PASSWORD",
    "CLOUDFLARE_API_TOKEN",
    "AIRA_AUTOMATION_GOOGLE_CLIENT_SECRET",
    "AIRA_AUTOMATION_TOKEN_KEY",
    "AIRA_AUTOMATION_CATALOG_KEY",
    "AIRA_AUTOMATION_MANAGED_KEY",
    "AIRA_AUTOMATION_MANAGED_NAMESPACE_KEY",
    "AIRA_LIVE_GEMINI_API_KEY",
)


def load():
    if not os.getenv("AIRA_SECRETS_DIR"):
        return
    d = Path(os.environ["AIRA_SECRETS_DIR"])
    root = Path(__file__).resolve().parent.parent
    if not d.is_absolute() or d.resolve().is_relative_to(root) or d.is_symlink():
        raise ValueError("Use a separate absolute private secret directory")
    st = d.stat()
    if not stat.S_ISDIR(st.st_mode) or st.st_mode & 0o077 or st.st_uid != os.getuid():
        raise PermissionError("Use a private secret directory")
    for name in NAMES:
        path = d / name
        if not os.path.lexists(path):
            continue
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as f:
            s = os.fstat(f.fileno())
            if (
                not stat.S_ISREG(s.st_mode)
                or s.st_mode & 0o077
                or s.st_uid != os.getuid()
                or s.st_nlink != 1
                or s.st_size > 8192
            ):
                raise PermissionError("Insecure secret mount")
            value = f.read(8193).decode().strip()
            if not value or "\n" in value or "\r" in value or "\0" in value:
                raise ValueError("Invalid secret mount")
            os.environ[name] = value
