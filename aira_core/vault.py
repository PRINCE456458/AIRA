"""Private SQLite snapshots. Only newly created destinations are ever written."""

import argparse
import json
import os
from pathlib import Path
import stat
import tempfile

from cryptography.fernet import Fernet
from . import backup

LIMIT = 128 * 1024 * 1024


def private(path):
    st = path.stat(follow_symlinks=False)
    if (
        not stat.S_ISREG(st.st_mode)
        or st.st_mode & 0o077
        or st.st_uid != os.getuid()
        or st.st_nlink != 1
    ):
        raise ValueError("Use a private regular file owned by the current user")
    return path


def keygen(path):
    with backup.new_file(path):
        path.write_bytes(Fernet.generate_key())


def seal(source, dest, key):
    if source.stat().st_size > LIMIT:
        raise ValueError("Use a larger streaming backup service")
    cipher = Fernet(private(key).read_bytes())
    with tempfile.TemporaryDirectory() as folder:
        tmp = Path(folder) / "backup.db"
        report = backup.snapshot(source, tmp)
        if tmp.stat().st_size > LIMIT:
            raise ValueError("Backup too large")
        payload = json.dumps(report, sort_keys=True).encode() + b"\n" + tmp.read_bytes()
        with backup.new_file(dest):
            dest.write_bytes(cipher.encrypt(payload))
            if cipher.decrypt(dest.read_bytes()) != payload:
                raise ValueError("Archive verification failed")
        return report


def recover(source, dest, key):
    if private(source).stat().st_size > 2 * LIMIT:
        raise ValueError("Archive too large")
    info, raw = (
        Fernet(private(key).read_bytes()).decrypt(source.read_bytes()).split(b"\n", 1)
    )
    with tempfile.TemporaryDirectory() as folder:
        tmp = Path(folder) / "verified.db"
        tmp.write_bytes(raw)
        backup.manifest(tmp).write_bytes(info)
        return backup.restore(tmp, dest)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("action", choices=["keygen", "seal", "recover"])
    cli.add_argument("key", type=Path)
    cli.add_argument("paths", nargs="*", type=Path)
    args = cli.parse_args()
    if args.action == "keygen" and not args.paths:
        keygen(args.key)
    elif args.action != "keygen" and len(args.paths) == 2:
        result = (seal if args.action == "seal" else recover)(*args.paths, args.key)
        print(
            "Verified tables",
            len(result["inventory"]["tables"]),
            "SHA256",
            result["sha256"],
        )
    else:
        cli.error("Supply a key path and, for seal/recover, input and new destination")
