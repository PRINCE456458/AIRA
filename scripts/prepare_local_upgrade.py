"""Rehearse an AIRA schema upgrade on an authorized local SQLite export only.

Creates an independently verified backup and separately verified migration
candidate. Never connects to Turso, changes a deployment, or alters the input.
A successful rehearsal is not permission to run a live database migration.
"""
from __future__ import annotations
import argparse
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from aira_core import backup


def prepare(source: Path, baseline: Path, candidate: Path, migrate, version: str):
    source = source.resolve(strict=True)
    baseline = baseline.absolute()
    candidate = candidate.absolute()
    if len({source, baseline.resolve(), candidate.resolve()}) != 3:
        raise ValueError("Source, backup and candidate must be different files.")
    for output in (baseline, candidate, backup.manifest(baseline), backup.manifest(candidate)):
        if os.path.lexists(output):
            raise FileExistsError("Choose new output files; existing backups are never overwritten.")
    original = backup.snapshot(source, baseline)
    with tempfile.TemporaryDirectory(prefix="aira-upgrade-") as directory:
        staging = Path(directory) / "staging.sqlite"
        backup.restore(baseline, staging)
        with closing(sqlite3.connect(staging)) as conn:
            conn.execute("PRAGMA foreign_keys=ON")
            with conn:
                migrate(conn)
                conn.execute("INSERT OR REPLACE INTO meta VALUES ('schema_v', ?)", (version,))
                # The preview marker is never copied onto a Production candidate.
                conn.execute("DELETE FROM meta WHERE key='preview_db_marker'")
            after = backup.inventory(conn)
        before = original["inventory"]["tables"]
        for table, rows in before.items():
            if table == "meta" or table.startswith("sqlite_"):
                continue
            if after["tables"].get(table) != rows:
                raise ValueError("Migration changed existing table row counts; candidate not written.")
        result = backup.snapshot(staging, candidate)
    # Verify backup again independently; no records, tokens or connection details leave this script.
    backup.verify(baseline)
    return {"backup_verified": True, "candidate_verified": True, "schema": version,
            "old_table_count": len(before), "new_table_count": len(result["inventory"]["tables"]),
            "existing_row_counts_preserved": True, "live_database_modified": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("backup", type=Path)
    parser.add_argument("candidate", type=Path)
    args = parser.parse_args()
    # Import the app only after forcing an isolated local config. Migrate below
    # receives a local sqlite3 connection; no live credentials are used.
    for name in ("VERCEL_ENV", "VERCEL_GIT_COMMIT_REF", "TURSO_DATABASE_URL",
                 "TURSO_AUTH_TOKEN", "AIRA_PREVIEW_TURSO_URL", "AIRA_PREVIEW_TURSO_TOKEN"):
        os.environ.pop(name, None)
    os.environ["AIRA_IGNORE_DOTENV"] = "1"
    with tempfile.TemporaryDirectory(prefix="aira-config-") as directory:
        os.environ["DB_PATH"] = str(Path(directory) / "unused.sqlite")
        import app as A
        if A.CFG.turso_url:
            raise RuntimeError("Refused a remote database configuration.")
        print(json.dumps(prepare(args.source, args.backup, args.candidate, A.migrate, A.schema_version())))


if __name__ == "__main__":
    main()
