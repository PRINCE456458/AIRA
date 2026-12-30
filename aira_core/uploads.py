"""Check bytes before storing, parsing or forwarding an upload."""

from io import BytesIO
import os
from pathlib import PurePosixPath
import socket
import struct
import zipfile

from flask import jsonify
from .shield import production


class Rejected(Exception):
    def __init__(self, message="Invalid or unsupported file.", status=400):
        self.message = message
        self.status = status


def error(exc):
    return jsonify(error=exc.message), exc.status


def malware(raw):
    path = os.getenv("AIRA_CLAMD_SOCKET")
    if not path and not production():
        return
    unavailable = Rejected("The file safety scanner is unavailable.", 503)
    if not path:
        raise unavailable
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
            s.settimeout(5)
            s.connect(path)
            s.sendall(b"zINSTREAM\0")
            for i in range(0, len(raw), 65536):
                chunk = raw[i : i + 65536]
                s.sendall(struct.pack("!I", len(chunk)) + chunk)
            s.sendall(b"\0" * 4)
            result = b""
            while len(result) < 2048 and not result.endswith(b"\0"):
                b = s.recv(512)
                if not b:
                    break
                result += b
    except OSError:
        raise unavailable from None
    if result.endswith(b" FOUND\0"):
        raise Rejected("The file failed the malware check.", 422)
    if result != b"stream: OK\0":
        raise unavailable


def check(name, raw, limit):
    if not raw or len(raw) > limit:
        raise Rejected("Empty file or size limit exceeded.", 413)
    ext = PurePosixPath(name.lower()).suffix
    if not ext or "\0" in name:
        raise Rejected()
    malware(raw)
    try:
        if ext in (
            ".txt",
            ".md",
            ".csv",
            ".json",
            ".py",
            ".ts",
            ".js",
            ".css",
            ".sql",
            ".cpp",
            ".java",
        ):
            if "\0" in raw.decode("utf-8-sig") or raw.startswith(
                (b"MZ", b"%PDF", b"PK\x03\x04", b"\x7fELF")
            ):
                raise Rejected()
        elif ext == ".pdf":
            if (
                not raw.startswith(b"%PDF-")
                or b"%%EOF" not in raw[-1024:]
                or any(
                    v in raw.lower()
                    for v in (
                        b"/javascript",
                        b"/launch",
                        b"/embeddedfile",
                        b"/openaction",
                    )
                )
            ):
                raise Rejected()
        elif ext in (".docx", ".pptx", ".xlsx"):
            with zipfile.ZipFile(BytesIO(raw)) as z:
                files = z.infolist()
                root = {
                    ".docx": "word/document.xml",
                    ".pptx": "ppt/presentation.xml",
                    ".xlsx": "xl/workbook.xml",
                }[ext]
                if (
                    len(files) > 1500
                    or root not in z.namelist()
                    or "[Content_Types].xml" not in z.namelist()
                    or sum(i.file_size for i in files) > 20 * 1024 * 1024
                ):
                    raise Rejected()
                for i in files:
                    if (
                        i.flag_bits & 1
                        or i.filename.startswith("/")
                        or ".." in i.filename.split("/")
                        or "\\" in i.filename
                        or i.filename.lower().endswith(
                            (".bin", ".exe", ".vbs", ".js", ".dll")
                        )
                    ):
                        raise Rejected()
        elif ext in (".jpg", ".jpeg", ".gif", ".png", ".webp"):
            from PIL import Image

            kind = {
                ".jpg": "JPEG",
                ".jpeg": "JPEG",
                ".png": "PNG",
                ".gif": "GIF",
                ".webp": "WEBP",
            }[ext]
            with Image.open(BytesIO(raw), formats=[kind]) as im:
                if im.width * im.height > 12_000_000:
                    raise Rejected()
                im.verify()
            with Image.open(BytesIO(raw), formats=[kind]) as im:
                im.load()
        elif ext in (".webm", ".wav", ".ogg", ".mp4"):
            if (
                len(raw) < 12
                or not {
                    ".webm": raw.startswith(b"\x1aE\xdf\xa3"),
                    ".wav": raw.startswith(b"RIFF") and raw[8:12] == b"WAVE",
                    ".ogg": raw.startswith(b"OggS"),
                    ".mp4": raw[4:8] == b"ftyp",
                }[ext]
            ):
                raise Rejected()
        else:
            raise Rejected()
    except Rejected:
        raise
    except Exception:
        raise Rejected() from None
