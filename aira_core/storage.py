"""Storage boundary. Keep SQLite transactions and libSQL pipeline semantics distinct."""

from contextlib import contextmanager
from dataclasses import dataclass, field
import sqlite3
import threading

import dbx


@dataclass(frozen=True)
class SQLiteStore:
    path: str

    @contextmanager
    def connect(self):
        conn = sqlite3.connect(self.path, timeout=10)
        try:
            conn.execute("PRAGMA foreign_keys=ON")
            with conn:
                yield conn
        finally:
            conn.close()


_local = threading.local()


@dataclass(frozen=True)
class TursoStore:
    url: str = field(repr=False)
    token: str = field(repr=False)

    @contextmanager
    def connect(self):
        # Never share the underlying requests.Session across threads or credentials.
        if getattr(_local, "store", None) != self:
            client = dbx.Turso(self.url, self.token)
            if hasattr(_local, "client"):
                _local.client.http.close()
            _local.store, _local.client = self, client
        yield _local.client


def store(config):
    if config.turso_url:
        return TursoStore(config.turso_url, config.turso_token)
    return SQLiteStore(config.db_path)
