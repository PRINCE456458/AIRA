"""Fetch the public reference model at build time; verify the exact approved bytes."""
from hashlib import sha256
from pathlib import Path
import urllib.request
import time

MODEL = Path(__file__).resolve().parent / "public" / "aira-portrait.glb"
URL = "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261115_071021_742152ba-5554-4270-9dc5-286bcff36a1a.glb"
EXPECTED = "83788c5d5146e897484c861774d96472e096bc0de618c7324f6eb412d442afa1"

def valid(path):
    return path.is_file() and sha256(path.read_bytes()).hexdigest() == EXPECTED

if not valid(MODEL):
    MODEL.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(URL, timeout=30) as response:
                data = response.read(3_000_001)
            if sha256(data).hexdigest() != EXPECTED:
                raise ValueError("Portrait source differs from reviewed asset")
            MODEL.write_bytes(data)
            break
        except Exception:
            if attempt == 2:
                raise
            time.sleep(2)
if not valid(MODEL):
    raise RuntimeError("Portrait checksum verification failed")
print("COMING_SOON_MODEL verified", MODEL.stat().st_size, "bytes")
