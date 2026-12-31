"""Explicit, owner-scoped automation plans for existing AIRA tools and Google connectors."""
import hashlib
import json
import re
import secrets
import time
from datetime import datetime, timedelta

from flask import Blueprint, jsonify, redirect, request
from . import automation_google as G, automation_catalog as C, automation_managed as M

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS automation_runs(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       goal TEXT NOT NULL,plan TEXT NOT NULL,digest TEXT NOT NULL,cursor INTEGER NOT NULL DEFAULT 0,
       state TEXT NOT NULL,results TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS automation_owner ON automation_runs(user_id,updated)",
] + G.SCHEMA + M.SCHEMA

# Parameters are precisely allowlisted. No arbitrary HTTP operations, shell, or automatic posting.
ACTIONS = {
    "aira.task_create": ("AIRA Tasks", {"title":"text 160","due":"optional datetime-local"}),
    "aira.task_list": ("AIRA Tasks", {}),
    "aira.note_create": ("AIRA Library", {"title":"text 120","content":"text 12000"}),
    "aira.files_list": ("AIRA Files", {}),
    "aira.file_read": ("AIRA Files", {"document_id":"text 80"}),
    "aira.web_research": ("AIRA Research", {"query":"text 200"}),
    "aira.calendar_create": ("AIRA Calendar", {"title":"text 160","start":"datetime-local","end":"datetime-local"}),
    "aira.calendar_list": ("AIRA Calendar", {"days":"integer 1–30"}),
    "aira.reminder_create": ("AIRA Tasks", {"title":"text 160","due":"datetime-local"}),
    "google.gmail_draft": ("Gmail", {"to":"one email","subject":"text 200","body":"text 12000"}),
    "google.drive_list": ("Google Drive", {}),
    "google.calendar_list": ("Google Calendar", {"days":"integer 1–30"}),
    "google.calendar_create": ("Google Calendar", {"title":"text 160","start":"RFC3339 with offset","end":"RFC3339 with offset"}),
    "google.docs_create": ("Google Docs", {"title":"text 120","content":"text 12000"}),
    "google.sheets_create": ("Google Sheets", {"title":"text 120","content":"CSV text 12000, no formulas"}),
}
BP=Blueprint("automation",__name__)
A=None

class Problem(Exception):
    def __init__(self,message,status=400):
        super().__init__(message); self.status=status

def need(ok,message,status=400):
    if not ok: raise Problem(message,status)

def body():
    d=request.get_json(silent=True)
    need(isinstance(d,dict),"Expected an object.")
    return d

def owner():
    u=A.current_user()
    need(u,"Sign in to use AIRA automation.",401)
    if request.path.startswith("/api/automation"):
        claimed=request.headers.get("X-Aira-Owner")
        if claimed is not None or not request.headers.get("Authorization","").startswith("Bearer "):
            need(claimed==str(u[0]),"Account session changed. Reopen automation.",409)
    return u[0]

def now(): return int(time.time())

def dump(x): return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(",",":"))

def digest(x): return hashlib.sha256(dump(x).encode()).hexdigest()

def clean_text(v,limit):
    need(isinstance(v,str) and 0<len(v.strip())<=limit and len(v)<=limit and "\0" not in v,"Check text length.")
    return v.strip()

def dt(v,aware=False):
    need(isinstance(v,str) and bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})?" if aware else r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}",v)),
         "Use an exact date and time"+(" with timezone offset." if aware else " (YYYY-MM-DDTHH:MM)."))
    try:
        d=datetime.fromisoformat(v.replace("Z","+00:00"))
        need((d.tzinfo is not None)==aware,"Provide the correct timezone format.")
        return d
    except ValueError: raise Problem("Invalid date or time.") from None

def validate_steps(steps):
    need(isinstance(steps,list) and 1<=len(steps)<=8,"Choose one to eight actions.")
    out=[]
    for step in steps:
        need(isinstance(step,dict) and set(step)=={"action","params"} and isinstance(step.get("action"),str)
             and step["action"] in ACTIONS and isinstance(step["params"],dict),"Unknown or unsupported action.")
        action,p=step["action"],step["params"]
        fields=ACTIONS[action][1]
        required=set(fields)-({"due"} if action=="aira.task_create" else set())
        need(required<=set(p)<=set(fields),"Review the action fields; unexpected or missing field.")
        q={}
        for k,value in p.items():
            if k=="days":
                need(type(value) is int and 1<=value<=30,"Choose 1–30 days.")
                q[k]=value
            elif k in ("start","end","due"):
                if k=="due" and not value and action=="aira.task_create":
                    q[k]=""; continue
                dt(value,action.startswith("google.")); q[k]=value
            elif k=="to":
                need(isinstance(value,str) and bool(re.fullmatch(r"[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}",value)) and len(value)<=254,
                     "Enter one valid recipient address.")
                q[k]=value
            else:
                q[k]=clean_text(value, int(re.search(r"\d+",fields[k]).group()))
                if k=="subject":
                    need("\r" not in q[k] and "\n" not in q[k],"Email subject must be one line.")
        if "start" in q:
            a,b=dt(q["start"],action.startswith("google.")),dt(q["end"],action.startswith("google."))
            need(a<b<=a+timedelta(hours=72),"Event must end after it starts and last at most 72 hours.")
        for k in ("content","body"):
            value=q.get(k,"")
            if isinstance(value,str) and value.startswith("@result:"):
                m=re.fullmatch(r"@result:([1-8])",value)
                need(m and action in ("aira.note_create","google.docs_create","google.gmail_draft") and
                     int(m[1])<=len(out) and out[int(m[1])-1]["action"] in ("aira.web_research","aira.file_read"),
                     "Reference an earlier research or file-reading step. Only notes, Docs and email drafts accept evidence.")
        if action=="google.sheets_create":
            try: G.safe_csv(q["content"])
            except G.GoogleError as e: raise Problem(str(e)) from None
        if action=="aira.task_create": q.setdefault("due","")
        out.append({"action":action,"params":q})
    return out

def simple_plan(goal):
    # Explicit narrow command grammar when no model is needed. Never execute on recognition.
    patterns=[
        (r"(?:create|add) (?:a )?task\s*[:：]\s*(.+)", "aira.task_create","title"),
        (r"(?:task|कार्य|टास्क)\s*[:：]\s*(.+)", "aira.task_create","title"),
    ]
    for rx,act,field in patterns:
        m=re.fullmatch(rx,goal,re.I|re.S)
        if m:return [{"action":act,"params":{field:m.group(1)}}]
    if re.fullmatch(r"(?:show|list) (?:my )?(?:tasks|to-do list)",goal,re.I):
        return [{"action":"aira.task_list","params":{}}]
    if re.fullmatch(r"(?:show|list) (?:my )?files",goal,re.I):
        return [{"action":"aira.files_list","params":{}}]
    if re.fullmatch(r"(?:show|list) (?:my )?(?:calendar|upcoming events)",goal,re.I):
        return [{"action":"aira.calendar_list","params":{"days":7}}]
    return None

def resolve_step(run):
    """Resolve an explicit earlier evidence reference, never an instruction from that evidence."""
    idx=run["cursor"]
    need(idx<len(run["steps"]),"Workflow finished.",409)
    step=validate_steps(run["steps"])[idx]
    p=dict(step["params"])
    for field in ("content","body"):
        v=p.get(field,"")
        if isinstance(v,str) and re.fullmatch(r"@result:[1-8]",v):
            j=int(v.split(":")[1])-1
            need(j<len(run["results"]) and run["results"][j]["state"]=="completed","Earlier evidence is unavailable.",409)
            result=run["results"][j].get("result",{})
            if "excerpt" in result:
                text="Source: "+str(result.get("name",""))+"\n"+str(result.get("coverage",""))+"\n"+result["excerpt"]
            elif "sources" in result:
                text="Search snippets (not full-page verification) for "+str(result.get("query",""))+"\n"+json.dumps(result["sources"],ensure_ascii=False,indent=2)
            else:
                raise Problem("Earlier evidence is unavailable.",409)
            need(len(text)<=12000,"Evidence exceeds the destination limit. Create a smaller reviewed draft.",409)
            p[field]=text
    return {"action":step["action"],"params":p}


def row_to_run(row):
    rid,goal,plan,dig,cursor,state,results,created,updated=row
    if state=="running" and updated<now()-180:
        # No automatic retry after a crash: the provider may have executed the action.
        state="uncertain"
    run=dict(id=rid,goal=goal,steps=json.loads(plan),digest=dig,cursor=cursor,state=state,
             results=json.loads(results),created=created,updated=updated)
    if state in ("review","ready"):
        try:
            run["next_step"]=resolve_step(run)
            run["approval_digest"]=digest(run["next_step"])
        except Problem as e:
            run["approval_error"]=str(e)
    return run

def load(c,uid,rid):
    row=c.execute("SELECT id,goal,plan,digest,cursor,state,results,created,updated FROM automation_runs WHERE id=? AND user_id=?",
                  (rid,uid)).fetchone()
    need(row,"Workflow unavailable.",404)
    return row_to_run(row)

def rate(uid,kind,limit=30):
    need(not A.too_many("automation:"+kind+":"+str(uid),limit,3600),"Automation limit reached.",429)

@BP.errorhandler(Problem)
def err(e):return jsonify(error=str(e)),e.status

@BP.errorhandler(G.GoogleError)
def gerr(e):return jsonify(error=str(e)),503

@BP.after_request
def private(r):
    r.headers["Cache-Control"]="private, no-store"
    r.headers["Referrer-Policy"]="no-referrer"
    return r

@BP.get("/api/automation")
def index():
    uid=owner()
    with A.db() as c:
        runs=[row_to_run(r) for r in c.execute(
            "SELECT id,goal,plan,digest,cursor,state,results,created,updated FROM automation_runs WHERE user_id=? ORDER BY updated DESC LIMIT 20",(uid,)).fetchall()]
    states=G.states(A,uid,request.host)
    counts={s:sum(r["state"]==s for r in runs) for s in ("review","ready","running","completed","failed","uncertain","cancelled")}
    return jsonify(actions=[dict(id=k,service=v[0],fields=v[1],connection=G.SERVICES.get(k) or "local") for k,v in ACTIONS.items()],
        connectors=[dict(id=s,status=state) for s,state in states.items()],
        planned_integrations=["Notion","Instagram","Slack","GitHub","Trello","Microsoft 365","WhatsApp"],
        runs=runs,counts=counts,planner=bool(A.custom_api_ready()),catalog=C.enabled(),search=bool(A.search_available()),managed=M.status(A,uid,request.host))

@BP.get("/api/automation/catalog")
def catalog():
    uid=owner(); rate(uid,"catalog",60)
    return jsonify(C.list_apps(request.args.get("search",""),request.args.get("cursor","")))

@BP.post("/api/automation/plans")
def create():
    uid=owner(); rate(uid,"plan")
    d=body(); need(set(d)<={"goal","steps","ai"},"Unknown plan field.")
    goal=clean_text(d.get("goal"),2000)
    if "steps" in d:
        steps=d["steps"]
    else:
        steps=simple_plan(goal)
        if steps is None:
            need(d.get("ai") is True,"Use the action editor or explicitly choose AI planning.",422)
            # No connector data, credentials, history, tools or memory in the planning request.
            schema={a:fields for a,(_,fields) in ACTIONS.items()}
            sys=("Draft a reviewable workflow only; never claim execution. Output exactly a JSON array of "
                 "1-8 objects with action and params. Do not invent required details or dates; if missing return [] "
                 "so the user can fill them. Only use these action schemas: "+json.dumps(schema))
            result,error=A.features.ai_text(uid,sys,goal,1500)
            if error:return error
            try: steps=json.loads(result)
            except (ValueError,TypeError):raise Problem("The model did not return a valid workflow. Edit actions manually.",422) from None
    steps=validate_steps(steps); rid=secrets.token_hex(16); stamp=now()
    d=digest(steps)
    with A.db() as c:
        need(c.execute("SELECT count(*) FROM automation_runs WHERE user_id=?",(uid,)).fetchone()[0]<100,
             "Workflow storage limit is 100; remove an old completed plan.",429)
        c.execute("INSERT INTO automation_runs VALUES(?,?,?,?,?,0,'review','[]',?,?)",(rid,uid,goal,dump(steps),d,stamp,stamp))
        return jsonify(load(c,uid,rid)),201

@BP.get("/api/automation/plans/<rid>")
def detail(rid):
    uid=owner()
    with A.db() as c:return jsonify(load(c,uid,rid))

@BP.post("/api/automation/plans/<rid>/cancel")
def cancel(rid):
    uid=owner()
    with A.db() as c:
        run=load(c,uid,rid)
        need(run["state"] in ("review","ready"),"This run cannot be cancelled while a step may be executing.",409)
        changed=c.execute("UPDATE automation_runs SET state='cancelled',updated=? WHERE id=? AND user_id=? AND state IN ('review','ready')",
                         (now(),rid,uid)).rowcount
        need(changed==1,"Run changed. Refresh first.",409)
        return jsonify(load(c,uid,rid))

@BP.delete("/api/automation/plans/<rid>")
def delete(rid):
    uid=owner()
    with A.db() as c:
        load(c,uid,rid)
        need(c.execute("DELETE FROM automation_runs WHERE id=? AND user_id=? AND state IN ('review','completed','cancelled','failed')",
                       (rid,uid)).rowcount==1,"Finish or cancel the workflow first.",409)
    return jsonify(ok=True)

@BP.post("/api/automation/plans/<rid>/repeat")
def repeat(rid):
    uid=owner(); rate(uid,"plan")
    with A.db() as c:
        run=load(c,uid,rid)
        need(run["state"] in ("completed","cancelled","failed"),"Resolve the existing workflow first.",409)
        need(c.execute("SELECT count(*) FROM automation_runs WHERE user_id=?",(uid,)).fetchone()[0]<100,"Workflow storage limit.",429)
        key=secrets.token_hex(16)
        c.execute("INSERT INTO automation_runs VALUES(?,?,?,?,?,0,'review','[]',?,?)",
                  (key,uid,run["goal"],dump(run["steps"]),run["digest"],now(),now()))
        return jsonify(load(c,uid,key)),201

def local_execute(uid,act,p,key):
    if act=="aira.web_research":
        need(A.search_available(),"Web research needs configuration.",503)
        need(not A.declines_search(p["query"]),"Search is disabled by this instruction.")
        need(not A.too_many("automation-search:"+str(uid),15,3600),"Search limit reached.",429)
        sources=A.features._research_sources(A.web_search(p["query"],max_results=6),limit=6)
        need(sources,"No verified search results were returned.",502)
        return {"query":p["query"],"sources":sources,"coverage":"Search snippets only; full source pages not independently read."}
    with A.db() as c:
        if act in ("aira.task_create","aira.reminder_create"):
            k="reminder" if act.endswith("reminder_create") else "task"
            result=c.execute("INSERT INTO tasks(id,user_id,title,kind,due,done,priority,tag,created) "
                "SELECT ?,?,?,?,?,0,1,'',? WHERE (SELECT count(*) FROM tasks WHERE user_id=?)<300",
                (key,uid,p["title"],k,p["due"],now(),uid))
            need(result.rowcount==1,"AIRA Tasks limit reached.",409)
            return {"id":key,"message":"Saved in AIRA Tasks"+(" as an in-app reminder." if k=="reminder" else ".")}
        if act=="aira.note_create":
            result=c.execute("INSERT INTO items(id,user_id,kind,title,body,meta,created) "
                "SELECT ?,?,'note',?,?,'{}',? WHERE (SELECT count(*) FROM items WHERE user_id=? AND kind='note')<100",
                (key,uid,p["title"],p["content"],now(),uid))
            need(result.rowcount==1,"AIRA Library note limit reached.",409)
            return {"id":key,"message":"Private note saved in AIRA Library."}
        if act=="aira.calendar_create":
            result=c.execute("INSERT INTO calendar_events(id,user_id,title,description,start_at,end_at,all_day,category,created,updated) "
                "SELECT ?,?,?,'',?,?,0,'personal',?,? WHERE (SELECT count(*) FROM calendar_events WHERE user_id=?)<500",
                (key,uid,p["title"],p["start"],p["end"],now(),now(),uid))
            need(result.rowcount==1,"AIRA Calendar limit reached.",409)
            return {"id":key,"message":"AIRA Calendar event saved."}
        if act=="aira.task_list":
            return {"tasks":[dict(title=t,due=d,done=bool(f)) for t,d,f in c.execute(
                "SELECT title,due,done FROM tasks WHERE user_id=? ORDER BY done,due LIMIT 30",(uid,)).fetchall()]}
        if act=="aira.files_list":
            return {"files":[dict(id=i,name=n,chars=z) for i,n,z in c.execute(
                "SELECT id,name,chars FROM docs WHERE user_id=? ORDER BY created DESC LIMIT 20",(uid,)).fetchall()]}
        if act=="aira.file_read":
            row=c.execute("SELECT name,text,chars FROM docs WHERE user_id=? AND id=?",(uid,p["document_id"])).fetchone()
            need(row,"Document unavailable.",404)
            name,text,chars=row
            return {"name":name,"excerpt":(text or "")[:10000],"extracted_chars":chars,
                    "truncated":len(text or "")>10000,"coverage":"Saved extracted text, not original page images."}
        if act=="aira.calendar_list":
            # Date only is an explicitly bounded local-calendar query; timezone not inferred.
            today=datetime.utcnow().date()
            return {"events":[dict(title=t,start=s,end=e) for t,s,e in c.execute(
                "SELECT title,start_at,end_at FROM calendar_events WHERE user_id=? AND substr(end_at,1,10)>=? "
                "AND substr(start_at,1,10)<=? ORDER BY start_at LIMIT 30",(uid,today.isoformat(),(today+timedelta(days=p["days"])).isoformat())).fetchall()]}
    raise Problem("Unknown local action.")

@BP.post("/api/automation/plans/<rid>/execute")
def execute(rid):
    uid=owner(); rate(uid,"execute",60); d=body()
    need(set(d)=={"digest","cursor","approve","step_digest"} and d["approve"] is True and type(d["cursor"]) is int,
         "Explicit step approval required.",403)
    with A.db() as c:
        run=load(c,uid,rid)
        idx=run["cursor"]
        need(run["state"] in ("review","ready") and idx==d["cursor"] and
             secrets.compare_digest(run["digest"],str(d["digest"])),"Workflow already changed or executed. Refresh.",409)
        step=resolve_step(run)
        need(secrets.compare_digest(digest(step),str(d["step_digest"])),"Resolved evidence changed. Review this exact step again.",409)
        action,p=step["action"],step["params"]
        if action in G.SERVICES:
            # Check credentials before claiming a step, then recheck at actual provider call.
            need(G.states(A,uid,request.host).get(G.SERVICES[action])=="connected",
                 "Connect this Google account first.",409)
        changed=c.execute("UPDATE automation_runs SET state='running',updated=? WHERE id=? AND user_id=? AND cursor=? AND digest=? AND state IN ('review','ready')",
                          (now(),rid,uid,idx,run["digest"])).rowcount
        need(changed==1,"This step was already claimed.",409)
    key=hashlib.sha256((rid+":"+str(idx)).encode()).hexdigest()[:16]
    try:
        result=G.execute(A,uid,action,p,request.host,key) if action in G.SERVICES else local_execute(uid,action,p,key)
        status="completed" if idx+1==len(run["steps"]) else "ready"
        next_index=idx+1; outcome={"action":action,"state":"completed","result":result,"time":now()}
    except (Problem,G.GoogleError) as e:
        status="uncertain" if isinstance(e,G.GoogleError) and e.uncertain else "failed"
        next_index=idx;outcome={"action":action,"state":status,"error":str(e),"time":now()}
    except Exception:
        # Unknown DB/network outcome. Do not retry a write or report success.
        status="uncertain";next_index=idx
        outcome={"action":action,"state":status,"error":"Outcome not verified. Check the destination before creating another run.","time":now()}
    results=run["results"]+[outcome]
    with A.db() as c:
        changed=c.execute("UPDATE automation_runs SET state=?,cursor=?,results=?,updated=? WHERE id=? AND user_id=? AND cursor=? AND state='running'",
                         (status,next_index,dump(results),now(),rid,uid,idx)).rowcount
        need(changed==1,"Outcome needs reconciliation; do not repeat this step.",409)
        return jsonify(load(c,uid,rid))

@BP.post("/api/automation/google/<service>/connect")
def connect(service):
    uid=owner(); rate(uid,"connect",12)
    return jsonify(url=G.start(A,uid,service,request.host))

@BP.post("/api/automation/google/<service>/disconnect")
def disconnect(service):
    uid=owner(); G.disconnect(A,uid,service)
    return jsonify(ok=True,message="AIRA access removed. Revoke the app in Google settings to also revoke Google consent.")

@BP.post("/api/automation/managed/<toolkit>/connect")
def managed_connect(toolkit):
    uid=owner(); rate(uid,"managed-connect",12)
    return jsonify(url=M.start(A,uid,request.host,toolkit))

@BP.post("/api/automation/managed/<toolkit>/refresh")
def managed_refresh(toolkit):
    uid=owner(); rate(uid,"managed-status",30)
    return jsonify(verified=M.refresh(A,uid,request.host,toolkit))

@BP.post("/api/automation/managed/<toolkit>/disconnect")
def managed_disconnect(toolkit):
    uid=owner()
    M.disconnect(A,uid,request.host,toolkit)
    return jsonify(ok=True,message="AIRA mapping removed. Revoke the underlying authorization in the provider's dashboard.")

@BP.get(M.CALLBACK)
def managed_callback():
    uid=owner()
    try:
        M.finish(A,uid,request.host,request.args.get("session_uri"))
        outcome="connected"
    except G.GoogleError:
        outcome="failed"
    return redirect("/chat?automation="+outcome+"#/dot")

@BP.get(G.CALLBACK)
def callback():
    uid=owner()
    try:
        G.finish(A,uid,request.host,request.args.get("state"),request.args.get("code"))
        outcome="connected"
    except G.GoogleError:
        outcome="failed"
    return redirect("/chat?automation="+outcome+"#/dot")

def register(app_module):
    global A
    A=app_module
    A.app.register_blueprint(BP)
