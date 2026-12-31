"""Optional managed connector linking, with an identity-verification callback.
No generic tool execution or shared/instant accounts. Activation needs explicit owner setup.
"""
import hashlib
import hmac
import json
import os
import re
import time
from urllib.parse import urlsplit
from . import automation_google as T

BASE="https://backend.composio.dev/api/v3.1"
CALLBACK="/auth/automation/managed/callback"
SCHEMA=[
    """CREATE TABLE IF NOT EXISTS automation_managed_links(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        toolkit TEXT NOT NULL, account_id TEXT NOT NULL, state TEXT NOT NULL, updated INTEGER NOT NULL,
        PRIMARY KEY(user_id,toolkit))"""
]
ID=re.compile(r"^[A-Za-z0-9_-]{3,120}$")
SLUG=re.compile(r"^[a-z0-9_-]{1,80}$")

def config(host):
    if (os.getenv("AIRA_AUTOMATION_MANAGED_ENABLED")!="1" or
        os.getenv("AIRA_AUTOMATION_MANAGED_VERIFIER_READY")!="1" or
        (os.getenv("VERCEL_ENV")=="production" and os.getenv("AIRA_AUTOMATION_PRODUCTION_ENABLED")!="1")):
        raise T.GoogleError("Managed connections require owner-approved setup.")
    uri=os.getenv("AIRA_AUTOMATION_MANAGED_VERIFIER_URL","")
    key=os.getenv("AIRA_AUTOMATION_MANAGED_KEY","")
    namespace=os.getenv("AIRA_AUTOMATION_MANAGED_NAMESPACE_KEY","")
    try:
        u=urlsplit(uri)
        auth_map=json.loads(os.getenv("AIRA_AUTOMATION_MANAGED_AUTH_CONFIGS","{}"))
        if (u.scheme!="https" or u.netloc!=host or u.path!=CALLBACK or u.query or u.fragment or u.username or u.password
            or len(key)<10 or len(namespace)<32 or not isinstance(auth_map,dict) or len(auth_map)>200 or
            any(not isinstance(k,str) or not SLUG.fullmatch(k) or not isinstance(v,str) or not ID.fullmatch(v)
                for k,v in auth_map.items())):
            raise ValueError()
    except (TypeError,ValueError):
        raise T.GoogleError("Managed connection configuration is incomplete.") from None
    return key,namespace,auth_map

def user_ref(namespace,uid):
    return "aira_"+hmac.new(namespace.encode(),str(uid).encode(),hashlib.sha256).hexdigest()

def request_api(key,method,path,**kwargs):
    try:
        return T.json_request(method,BASE+path,headers={"x-api-key":key},**kwargs)
    except T.GoogleError:
        raise T.GoogleError("Managed provider could not verify this operation.") from None

def status(A,uid,host):
    try: _,_,m=config(host)
    except T.GoogleError:return []
    with A.db() as c:
        rows={k:s for k,s in c.execute("SELECT toolkit,state FROM automation_managed_links WHERE user_id=?",(uid,)).fetchall()}
    return [{"toolkit":k,"status":rows.get(k,"connect"),"actions":"not_enabled"} for k in sorted(m)]

def start(A,uid,host,toolkit):
    key,ns,m=config(host)
    if toolkit not in m:raise T.GoogleError("This app has no reviewed authorization configuration.")
    # Do not replace an existing verified connection without the explicit disconnect step.
    with A.db() as c:
        row=c.execute("SELECT state FROM automation_managed_links WHERE user_id=? AND toolkit=?",(uid,toolkit)).fetchone()
        if row and row[0]=="verified":raise T.GoogleError("Disconnect the current managed connection before replacing it.")
    data=request_api(key,"POST","/connected_accounts/link",mutation=True,
        json={"auth_config_id":m[toolkit],"user_id":user_ref(ns,uid)})
    aid,url=data.get("connected_account_id"),data.get("redirect_url")
    if not isinstance(aid,str) or not ID.fullmatch(aid) or not isinstance(url,str):
        raise T.GoogleError("Managed provider did not return a valid connection link.")
    u=urlsplit(url)
    if u.scheme!="https" or u.netloc!="connect.composio.dev" or not u.path.startswith("/link/") or u.username or u.password:
        raise T.GoogleError("Managed connection link is invalid.")
    with A.db() as c:
        c.execute("INSERT OR REPLACE INTO automation_managed_links VALUES(?,?,?,'pending',?)",(uid,toolkit,aid,int(time.time())))
    return url

def details(key,ns,uid,toolkit,aid,expected_auth):
    r=request_api(key,"GET","/connected_accounts/"+aid)
    if (r.get("id")!=aid or r.get("user_id")!=user_ref(ns,uid) or
        r.get("status")!="ACTIVE" or r.get("is_disabled") is True or
        not isinstance(r.get("toolkit"),dict) or r["toolkit"].get("slug")!=toolkit or
        not isinstance(r.get("auth_config"),dict) or r["auth_config"].get("id")!=expected_auth or
        r["auth_config"].get("is_disabled") is True or
        (isinstance(r.get("experimental"),dict) and r["experimental"].get("account_type","PRIVATE")!="PRIVATE")):
        raise T.GoogleError("Managed connection identity or permission could not be verified.")
    # Credentials, alias, raw account data and provider response are not returned to the app.
    return True

def finish(A,uid,host,session_uri):
    key,ns,m=config(host)
    if not isinstance(session_uri,str) or not 5<=len(session_uri)<=1000:
        raise T.GoogleError("Managed connection callback is invalid.")
    with A.db() as c:
        pending=dict(c.execute("SELECT toolkit,account_id FROM automation_managed_links WHERE user_id=? AND state='pending' AND updated>?",
            (uid,int(time.time())-600)).fetchall())
    if not pending:raise T.GoogleError("No pending connection for this account.")
    data=request_api(key,"POST","/connected_accounts/complete_auth",mutation=True,
        json={"session_uri":session_uri,"user_id":user_ref(ns,uid)})
    toolkit,aid=data.get("toolkit_slug"),data.get("connected_account_id")
    if toolkit not in m or pending.get(toolkit)!=aid or not isinstance(aid,str) or not ID.fullmatch(aid):
        raise T.GoogleError("Managed connection did not match the current account's pending request.")
    details(key,ns,uid,toolkit,aid,m[toolkit])
    with A.db() as c:
        changed=c.execute("UPDATE automation_managed_links SET state='verified',updated=? WHERE user_id=? AND toolkit=? AND account_id=? AND state='pending'",
            (int(time.time()),uid,toolkit,aid)).rowcount
        if changed!=1:raise T.GoogleError("Managed connection changed. Reopen the app.")
    return toolkit

def refresh(A,uid,host,toolkit):
    key,ns,m=config(host)
    if toolkit not in m:raise T.GoogleError("App configuration unavailable.")
    with A.db() as c:
        row=c.execute("SELECT account_id,state FROM automation_managed_links WHERE user_id=? AND toolkit=?",(uid,toolkit)).fetchone()
    if not row or row[1]!="verified":raise T.GoogleError("Connect the app first.")
    details(key,ns,uid,toolkit,row[0],m[toolkit])
    return True

def disconnect(A,uid,host,toolkit):
    key,ns,m=config(host)
    if toolkit not in m:raise T.GoogleError("App configuration unavailable.")
    with A.db() as c:
        row=c.execute("SELECT account_id FROM automation_managed_links WHERE user_id=? AND toolkit=?",(uid,toolkit)).fetchone()
    if row:
        # No provider-wide credential deletion. This only removes the owner-bound mapping.
        with A.db() as c:c.execute("DELETE FROM automation_managed_links WHERE user_id=? AND toolkit=? AND account_id=?",(uid,toolkit,row[0]))
