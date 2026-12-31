"""Scoped Google connectors for AIRA automation. Credentials never enter model prompts."""
import base64
import csv
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import hashlib
import io
import json
import os
import re
import secrets
import time
from urllib.parse import urlencode, urlsplit

import requests
from cryptography.fernet import Fernet, InvalidToken

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS automation_google_grants(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        service TEXT NOT NULL, sealed TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(user_id,service))""",
    """CREATE TABLE IF NOT EXISTS automation_google_state(state_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, service TEXT NOT NULL,
        sealed TEXT NOT NULL, expires INTEGER NOT NULL)""",
]
CALLBACK = "/auth/automation/google/callback"
AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN = "https://oauth2.googleapis.com/token"
SCOPES = {
    "gmail": "https://www.googleapis.com/auth/gmail.compose",
    "drive": "https://www.googleapis.com/auth/drive.metadata.readonly",
    "calendar": "https://www.googleapis.com/auth/calendar.events.owned",
    "docs": "https://www.googleapis.com/auth/drive.file",
    "sheets": "https://www.googleapis.com/auth/drive.file",
}
SERVICES = {"google.gmail_draft":"gmail", "google.drive_list":"drive",
            "google.calendar_list":"calendar", "google.calendar_create":"calendar",
            "google.docs_create":"docs", "google.sheets_create":"sheets"}


class GoogleError(Exception):
    def __init__(self, message, uncertain=False):
        super().__init__(message)
        self.uncertain = uncertain


def settings(host):
    uri = os.getenv("AIRA_AUTOMATION_GOOGLE_REDIRECT_URI", "")
    p = urlsplit(uri)
    if (os.getenv("VERCEL_ENV")=="production" and os.getenv("AIRA_AUTOMATION_PRODUCTION_ENABLED")!="1"):
        raise GoogleError("Production automation connectors are not enabled.")
    if (os.getenv("AIRA_AUTOMATION_EXTERNAL_ENABLED") != "1" or not host or
        p.netloc != host or p.path != CALLBACK or p.query or p.fragment or
        p.username or p.password or not (p.scheme == "https" or
            (p.scheme == "http" and p.hostname in ("localhost", "127.0.0.1")))):
        raise GoogleError("Google connector setup required for this host.")
    try:
        return (os.environ["AIRA_AUTOMATION_GOOGLE_CLIENT_ID"], os.environ["AIRA_AUTOMATION_GOOGLE_CLIENT_SECRET"],
                uri, Fernet(os.environ["AIRA_AUTOMATION_TOKEN_KEY"].encode()))
    except (KeyError, ValueError):
        raise GoogleError("Google connector server configuration is incomplete.") from None


def configured(host):
    try:
        a,b,_,_ = settings(host)
        return bool(a and b)
    except (GoogleError, ValueError):
        return False


def b64(data):
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def hash_state(state):
    return hashlib.sha256(state.encode()).hexdigest()


def start(A, uid, service, host):
    if service not in SCOPES:
        raise GoogleError("Unknown Google connector.")
    client, secret, redirect, cipher = settings(host)
    if not client or not secret:
        raise GoogleError("Google connector server configuration is incomplete.")
    state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
    with A.db() as c:
        c.execute("DELETE FROM automation_google_state WHERE expires<? OR user_id=?", (int(time.time()),uid))
        c.execute("INSERT INTO automation_google_state VALUES(?,?,?,?,?)",
                  (hash_state(state),uid,service,cipher.encrypt(verifier.encode()).decode(),int(time.time())+600))
    query = urlencode({"client_id":client,"redirect_uri":redirect,"response_type":"code",
                       "scope":SCOPES[service],"state":state,"code_challenge":b64(hashlib.sha256(verifier.encode()).digest()),
                       "code_challenge_method":"S256","access_type":"online","prompt":"select_account consent"})
    return AUTH+"?"+query


def json_request(method, url, *, mutation=False, **kwargs):
    """Fixed caller URLs only. Do not follow redirects or return raw provider errors."""
    try:
        with requests.request(method, url, timeout=(4,20), stream=True, allow_redirects=False, **kwargs) as r:
            if not 200 <= r.status_code < 300:
                ambiguous = mutation and (r.status_code >= 500 or r.status_code == 408)
                if r.status_code in (401,403):
                    raise GoogleError("Google declined the connection or permission. Reconnect.")
                if r.status_code == 429:
                    raise GoogleError("Google quota reached. Review before retrying.")
                raise GoogleError("Google request was not verified (HTTP %d)." % r.status_code, ambiguous)
            raw = bytearray()
            for part in r.iter_content(8192):
                raw.extend(part)
                if len(raw)>512000:
                    raise GoogleError("Google response exceeded its safety limit.", mutation)
            data = json.loads(raw)
            if not isinstance(data,dict):
                raise ValueError()
            return data
    except (requests.RequestException, ValueError):
        raise GoogleError("Google response could not be verified. Check the service before retrying.", mutation) from None


def finish(A, uid, host, state, code):
    if not isinstance(state,str) or not re.fullmatch(r"[A-Za-z0-9_-]{30,100}",state):
        raise GoogleError("Connection state expired.")
    client, secret, redirect, cipher = settings(host)
    digest, now = hash_state(state), int(time.time())
    with A.db() as c:
        row = c.execute("SELECT service,sealed FROM automation_google_state WHERE state_hash=? AND user_id=? AND expires>?",
                        (digest,uid,now)).fetchone()
        if not row or c.execute("DELETE FROM automation_google_state WHERE state_hash=? AND user_id=?",(digest,uid)).rowcount!=1:
            raise GoogleError("Connection state expired.")
    if not isinstance(code,str) or not code or len(code)>2048:
        raise GoogleError("Connection cancelled.")
    service,sealed = row
    try:
        verifier = cipher.decrypt(sealed.encode()).decode()
    except InvalidToken:
        raise GoogleError("Connection state expired.") from None
    data = json_request("POST",TOKEN,data={"client_id":client,"client_secret":secret,
        "redirect_uri":redirect,"code":code,"code_verifier":verifier,"grant_type":"authorization_code"})
    token=data.get("access_token")
    if (not isinstance(token,str) or not 20<=len(token)<=4096 or
        SCOPES[service] not in str(data.get("scope","")).split() or
        str(data.get("token_type","")).lower()!="bearer"):
        raise GoogleError("Requested Google permission was not granted.")
    expires=data.get("expires_in")
    if type(expires) is not int or expires<60:
        raise GoogleError("Google returned an invalid expiry.")
    with A.db() as c:
        c.execute("INSERT OR REPLACE INTO automation_google_grants VALUES(?,?,?,?)",
                  (uid,service,cipher.encrypt(token.encode()).decode(),now+min(expires,3600)))
    return service


def states(A, uid, host):
    ready=configured(host)
    with A.db() as c:
        grants=dict(c.execute("SELECT service,expires FROM automation_google_grants WHERE user_id=?",(uid,)).fetchall())
    now=int(time.time())
    return {s:("connected" if ready and grants.get(s,0)>now+30 else
                "reconnect" if ready and s in grants else "connect" if ready else "setup_required") for s in SCOPES}


def disconnect(A, uid, service):
    if service not in SCOPES:
        raise GoogleError("Unknown Google connector.")
    with A.db() as c:
        c.execute("DELETE FROM automation_google_grants WHERE user_id=? AND service=?",(uid,service))
        c.execute("DELETE FROM automation_google_state WHERE user_id=? AND service=?",(uid,service))


def access(A, uid, service, host):
    _,_,_,cipher=settings(host)
    with A.db() as c:
        row=c.execute("SELECT sealed,expires FROM automation_google_grants WHERE user_id=? AND service=?",(uid,service)).fetchone()
    if not row or row[1]<=time.time()+30:
        raise GoogleError("Connect or reconnect this Google account first.")
    try:
        return cipher.decrypt(row[0].encode()).decode()
    except InvalidToken:
        raise GoogleError("Google connection needs to be renewed.") from None


def clipped(value,limit=500):
    return value[:limit] if isinstance(value,str) else ""


def identity(result):
    rid=result.get("id")
    if not isinstance(rid,str) or not 1<=len(rid)<=500:
        raise GoogleError("Google may have created the item, but no verified identifier was returned.",True)
    return rid


def safe_csv(content):
    """Reject formulas rather than silently changing approved cell values."""
    try:
        rows=list(csv.reader(io.StringIO(content),strict=True))
    except csv.Error:
        raise GoogleError("Use valid CSV rows.") from None
    if not rows or len(rows)>200 or any(len(row)>30 for row in rows):
        raise GoogleError("CSV supports 1–200 rows and at most 30 columns.")
    if any(cell.lstrip().startswith(("=","+","-","@")) and not re.fullmatch(r"[+-]?\d+(?:\.\d+)?",cell.strip())
           for row in rows for cell in row):
        raise GoogleError("Spreadsheet formulas are not supported in automation uploads.")
    return content


def execute(A, uid, action, p, host, operation_id):
    token=access(A,uid,SERVICES[action],host)
    headers={"Authorization":"Bearer "+token}
    if action=="google.gmail_draft":
        message=EmailMessage()
        message["To"]=p["to"]; message["Subject"]=p["subject"]; message.set_content(p["body"])
        result=json_request("POST","https://gmail.googleapis.com/gmail/v1/users/me/drafts",
            mutation=True,headers=headers,json={"message":{"raw":b64(message.as_bytes())}})
        return {"id":identity(result),"message":"Gmail draft created. Not sent."}
    if action=="google.drive_list":
        r=json_request("GET","https://www.googleapis.com/drive/v3/files",headers=headers,
            params={"q":"trashed=false","pageSize":20,"fields":"nextPageToken,files(id,name,mimeType,modifiedTime)",
                    "orderBy":"modifiedTime desc"})
        return {"files":[{k:clipped(v) for k,v in x.items() if k in ("id","name","mimeType","modifiedTime")}
                         for x in r.get("files",[])[:20] if isinstance(x,dict)],
                "more":bool(r.get("nextPageToken"))}
    if action=="google.calendar_list":
        now=datetime.now(timezone.utc)
        r=json_request("GET","https://www.googleapis.com/calendar/v3/calendars/primary/events",headers=headers,
            params={"timeMin":now.isoformat(),"timeMax":(now+timedelta(days=p["days"])).isoformat(),
                    "maxResults":30,"singleEvents":"true","orderBy":"startTime",
                    "fields":"nextPageToken,items(id,summary,start,end)"})
        return {"events":[{"id":clipped(x.get("id")),"summary":clipped(x.get("summary")),
                         "start":clipped((x.get("start") or {}).get("dateTime") or (x.get("start") or {}).get("date")),
                         "end":clipped((x.get("end") or {}).get("dateTime") or (x.get("end") or {}).get("date"))}
                          for x in r.get("items",[])[:30] if isinstance(x,dict)
                          and isinstance(x.get("start"),dict) and isinstance(x.get("end"),dict)],
                "more":bool(r.get("nextPageToken"))}
    if action=="google.calendar_create":
        # No guests, messages, shares or invitations. Stable event ID helps reconciliation.
        r=json_request("POST","https://www.googleapis.com/calendar/v3/calendars/primary/events",
            mutation=True,headers=headers,json={"id":operation_id,"summary":p["title"],
                "start":{"dateTime":p["start"]},"end":{"dateTime":p["end"]}})
        return {"id":identity(r),"message":"Private Google Calendar event created."}
    if action in ("google.docs_create","google.sheets_create"):
        sheet=action.endswith("sheets_create")
        data=safe_csv(p["content"]) if sheet else p["content"]
        mime="text/csv" if sheet else "text/plain"
        kind="spreadsheet" if sheet else "document"
        boundary="aira_"+secrets.token_hex(16)
        meta=json.dumps({"name":p["title"],"mimeType":"application/vnd.google-apps."+kind},ensure_ascii=False)
        body=("--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+meta+
              "\r\n--"+boundary+"\r\nContent-Type: "+mime+"; charset=UTF-8\r\n\r\n"+data+
              "\r\n--"+boundary+"--\r\n").encode()
        r=json_request("POST","https://www.googleapis.com/upload/drive/v3/files",mutation=True,
           params={"uploadType":"multipart","fields":"id,name,mimeType"},data=body,
           headers={**headers,"Content-Type":"multipart/related; boundary="+boundary})
        return {"id":identity(r),"message":"Google "+("Sheet" if sheet else "Doc")+" created privately."}
    raise GoogleError("Unknown Google action.")
