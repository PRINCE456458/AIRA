"""Read-only SQLite snapshot, verify and restore to new paths. Never imports Flask."""

import argparse
from contextlib import closing, contextmanager
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3


def readonly(path):
    return sqlite3.connect(path.resolve(strict=True).as_uri() + "?mode=ro", uri=True)


def fingerprint(path):
    with path.open("rb") as file:
        digest = hashlib.sha256()
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
        return digest.hexdigest()


def inventory(conn):
    conn.execute("PRAGMA trusted_schema=OFF")
    if conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
        raise ValueError("SQLite integrity check failed")
    if conn.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("Foreign key check failed")
    rows = conn.execute(
        "SELECT type,name,sql FROM sqlite_master ORDER BY type,name"
    ).fetchall()
    counts = {}
    for kind, name, _ in rows:
        if kind == "table":
            quoted = '"' + name.replace('"', '""') + '"'
            counts[name] = conn.execute("SELECT count(*) FROM " + quoted).fetchone()[0]
    if not counts:
        raise ValueError("Empty database")
    return {
        "tables": counts,
        "schema": hashlib.sha256(json.dumps(rows).encode()).hexdigest(),
    }


def manifest(path):
    return Path(str(path) + ".json")


def standalone(path):
    for suffix in ("-wal", "-shm", "-journal"):
        if os.path.lexists(str(path) + suffix):
            raise ValueError("Use an isolated, closed backup file without sidecars")


@contextmanager
def new_file(path):
    # O_EXCL also refuses links. Clean up only an unsuccessful output created here.
    standalone(path)
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(fd)
    try:
        yield
    except BaseException:
        path.unlink(missing_ok=True)
        raise


def verify(path):
    standalone(path)
    report = json.loads(manifest(path).read_text(encoding="utf-8"))
    if report["sha256"] != fingerprint(path):
        raise ValueError("Backup checksum mismatch")
    with closing(readonly(path)) as conn:
        if inventory(conn) != report["inventory"]:
            raise ValueError("Backup inventory mismatch")
    return report


def snapshot(source, dest):
    with (
        closing(readonly(source)) as original,
        new_file(dest),
        new_file(manifest(dest)),
    ):
        original.execute("BEGIN")
        expected = inventory(original)
        with closing(sqlite3.connect(dest)) as copy:
            original.backup(copy)
            # Keep portable snapshots self-contained even for WAL-mode sources.
            copy.execute("PRAGMA journal_mode=DELETE")
            if inventory(copy) != expected:
                raise ValueError("Source and backup differ")
        report = {"inventory": expected, "sha256": fingerprint(dest)}
        manifest(dest).write_text(
            json.dumps(report, sort_keys=True) + "\n", encoding="utf-8"
        )
        return verify(dest)


def restore(source, dest):
    report = verify(source)
    with new_file(dest):
        with source.open("rb") as before, dest.open("wb") as after:
            shutil.copyfileobj(before, after)
        if fingerprint(dest) != report["sha256"]:
            raise ValueError("Restore checksum mismatch")
        with closing(readonly(dest)) as conn:
            if inventory(conn) != report["inventory"]:
                raise ValueError("Restore inventory mismatch")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("snapshot", "verify", "restore"):
        command = commands.add_parser(name)
        command.add_argument("source", type=Path)
        if name != "verify":
            command.add_argument("dest", type=Path)
    args = parser.parse_args()
    result = (
        verify(args.source)
        if args.command == "verify"
        else {"snapshot": snapshot, "restore": restore}[args.command](
            args.source, args.dest
        )
    )
    print(
        "Verified",
        len(result["inventory"]["tables"]),
        "tables. SHA-256",
        result["sha256"],
    )
