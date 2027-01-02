"""Ephemeral SQL practice; never connects to AIRA's account database."""
from __future__ import annotations

import sqlite3
import time
import math

MAX_SQL = 12_000
MAX_STATEMENTS = 24
MAX_ROWS = 50
MAX_TEXT = 500

# No attached databases, virtual tables, PRAGMAs, extensions, triggers, recursive
# CTEs, custom I/O functions or application database handles are available.
ALLOWED = frozenset(getattr(sqlite3, name) for name in (
    "SQLITE_SELECT", "SQLITE_READ", "SQLITE_INSERT", "SQLITE_UPDATE", "SQLITE_DELETE",
    "SQLITE_CREATE_TABLE", "SQLITE_DROP_TABLE", "SQLITE_CREATE_INDEX", "SQLITE_DROP_INDEX",
    "SQLITE_TRANSACTION", "SQLITE_FUNCTION", "SQLITE_ALTER_TABLE",
))
FUNCTIONS = frozenset("count sum avg min max total abs round lower upper length trim ltrim rtrim coalesce ifnull nullif substr substring replace typeof like glob date time datetime strftime julianday unixepoch hex quote instr concat concat_ws sqlite_version last_insert_rowid changes".split())


def _authorize(action, arg1, arg2, database, origin):
    if action not in ALLOWED or (database not in (None, "main")) or origin is not None:
        return sqlite3.SQLITE_DENY
    if action == sqlite3.SQLITE_FUNCTION and str(arg2 or "").lower() not in FUNCTIONS:
        return sqlite3.SQLITE_DENY
    return sqlite3.SQLITE_OK


def _statements(source):
    if not isinstance(source, str) or not source.strip() or len(source)>MAX_SQL or "\x00" in source:
        raise ValueError("Enter 1–12,000 characters of SQL without binary data.")
    start=0
    out=[]
    for i, ch in enumerate(source):
        if ch==";" and sqlite3.complete_statement(source[start:i+1]):
            segment=source[start:i+1].strip()
            if segment:out.append(segment)
            start=i+1
            if len(out)>MAX_STATEMENTS:raise ValueError("Run at most 24 statements per scratch session.")
    remaining=source[start:].strip()
    if remaining:
        candidate=remaining+"\n;"
        if not sqlite3.complete_statement(candidate):raise ValueError("An SQL statement or quote is incomplete.")
        out.append(candidate)
    if len(out)>MAX_STATEMENTS or not out:raise ValueError("Run 1–24 statements per scratch session.")
    return out


def _cell(value):
    if type(value) is float:return value if math.isfinite(value) else str(value)
    if value is None or type(value) is int:return value
    if isinstance(value,bytes):return f"[binary: {len(value)} bytes]"
    text=str(value)
    return text[:MAX_TEXT]+("…" if len(text)>MAX_TEXT else "")


def run(source):
    statements=_statements(source)
    results=[]
    conn=sqlite3.connect(":memory:", isolation_level=None)
    deadline=time.monotonic()+.4
    calls=0
    def progress():
        nonlocal calls
        calls+=1
        return int(calls>1200 or time.monotonic()>deadline)
    try:
        conn.execute("PRAGMA temp_store=MEMORY")
        conn.execute("PRAGMA trusted_schema=OFF")
        conn.execute("PRAGMA foreign_keys=ON")
        for category, limit in (("SQLITE_LIMIT_LENGTH",100_000),("SQLITE_LIMIT_SQL_LENGTH",MAX_SQL+4),
                                ("SQLITE_LIMIT_COLUMN",32),("SQLITE_LIMIT_EXPR_DEPTH",50),
                                ("SQLITE_LIMIT_COMPOUND_SELECT",12),("SQLITE_LIMIT_VDBE_OP",25_000),
                                ("SQLITE_LIMIT_FUNCTION_ARG",24),("SQLITE_LIMIT_ATTACHED",0),
                                ("SQLITE_LIMIT_TRIGGER_DEPTH",0),("SQLITE_LIMIT_VARIABLE_NUMBER",0)):
            if hasattr(sqlite3,category):conn.setlimit(getattr(sqlite3,category),limit)
        conn.set_authorizer(_authorize)
        conn.set_progress_handler(progress,500)
        total_cells=0
        for idx,statement in enumerate(statements,1):
            try:
                cur=conn.execute(statement)
                if cur.description:
                    columns=[str(col[0])[:100] for col in cur.description]
                    n=min(MAX_ROWS,max(0,(800-total_cells)//max(1,len(columns))))
                    raw=cur.fetchmany(n+1)
                    rows=[[_cell(v) for v in row] for row in raw[:n]]
                    total_cells+=sum(len(row) for row in rows)
                    results.append({"statement":idx,"status":"complete","columns":columns,"rows":rows,"truncated":len(raw)>n})
                else:
                    results.append({"statement":idx,"status":"complete","affected":max(0,cur.rowcount)})
                cur.close()
            except (sqlite3.Error, MemoryError, OverflowError) as exc:
                code=getattr(exc,"sqlite_errorname","")
                messages={"SQLITE_AUTH":"Operation is not permitted in SQL scratch. No external database or files are accessible.","SQLITE_INTERRUPT":"Query exceeded the execution budget.","SQLITE_TOOBIG":"Query or value exceeded the sandbox size limit.","SQLITE_CONSTRAINT":"A database constraint failed in this temporary session."}
                results.append({"statement":idx,"status":"failed","message":messages.get(code,"SQLite could not execute this statement. Check syntax, supported functions, and available tables.")})
                return {"ok":False,"runtime":"isolated_sqlite_memory","results":results,"persistent":False}
        return {"ok":True,"runtime":"isolated_sqlite_memory","results":results,"persistent":False}
    finally:
        conn.close()
