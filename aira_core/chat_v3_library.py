"""V3 private prompt templates, server-attested answer ratings and measured quality.

No prompt/answer body is stored in telemetry. No training data export or consent
is inferred. Attempts and benchmark observations can only be recorded by trusted
server code, never by a public API. Temporary turns bypass all persistence.
"""
import hashlib
import json
import math
import re
import time
import uuid

from flask import jsonify, request

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS v3_quality_consent (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, enabled INTEGER NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS v3_prompt_templates (
        id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL, body TEXT NOT NULL, rev INTEGER NOT NULL, updated REAL NOT NULL)""",
    """CREATE INDEX IF NOT EXISTS v3_prompt_owner ON v3_prompt_templates(user_id,updated)""",
    """CREATE TABLE IF NOT EXISTS v3_chat_attempts (
        run_id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        chat_id TEXT NOT NULL, message_index INTEGER, answer_digest TEXT,
        model TEXT NOT NULL, mode TEXT NOT NULL, language TEXT NOT NULL, completion TEXT NOT NULL,
        created REAL NOT NULL, ttft_ms REAL, duration_ms REAL, input_tokens INTEGER,
        output_tokens INTEGER, cost_estimate REAL)""",
    """CREATE INDEX IF NOT EXISTS v3_attempt_owner ON v3_chat_attempts(user_id,created)""",
    """CREATE INDEX IF NOT EXISTS v3_attempt_answer ON v3_chat_attempts(user_id,chat_id,answer_digest)""",
    """CREATE TABLE IF NOT EXISTS v3_answer_feedback (
        run_id TEXT PRIMARY KEY REFERENCES v3_chat_attempts(run_id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        message_index INTEGER NOT NULL, revision TEXT NOT NULL, rating INTEGER NOT NULL,
        reason TEXT NOT NULL, correction TEXT NOT NULL, updated REAL NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS v3_benchmark_observations (
        id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        benchmark TEXT NOT NULL, case_id TEXT NOT NULL, criteria TEXT NOT NULL,
        source TEXT NOT NULL, model TEXT NOT NULL, mode TEXT NOT NULL, language TEXT NOT NULL,
        objective_correct INTEGER, rubric_score REAL, created REAL NOT NULL)""",
    """CREATE INDEX IF NOT EXISTS v3_benchmark_owner ON v3_benchmark_observations(user_id,created)""",
]
ID = re.compile(r"^[A-Za-z0-9_-]{1,96}$")
MODEL = re.compile(r"^[A-Za-z0-9._:/-]{1,205}$")
DIM = re.compile(r"^[A-Za-z0-9._ -]{1,80}$")
VARIABLE = re.compile(r"\{\{([A-Za-z][A-Za-z0-9_]{0,39})\}\}")
COMPLETIONS = {"completed", "length_limited", "partial", "failed", "incomplete", "cancelled", "refused"}
FAILED = {"failed", "partial", "incomplete"}
MAX_BODY = 50000
MAX_TEMPLATES = 100
MAX_ROWS = 10000


def _valid(pattern, value):
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def _digest(answer):
    return hashlib.sha256(answer.encode("utf-8")).hexdigest()


def revision(chat_id, index, answer):
    """Compatible with the V3 context quote revision for the same saved answer."""
    raw = json.dumps([chat_id, index, "assistant", answer], ensure_ascii=False, separators=(",", ":"))
    return _digest(raw)


def _dimension(value):
    return value if _valid(DIM, value) else "unknown"


def _metric(value, integer=False):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0<=value<=10**12:
        return None
    if not math.isfinite(value) or (integer and type(value) is not int):
        return None
    return value


def quality_enabled(A, user_id):
    """Separate explicit V3 consent; existing AI Activity is not authorization."""
    with A.db() as conn:
        row=conn.execute("SELECT enabled FROM v3_quality_consent WHERE user_id=?",(user_id,)).fetchone()
    return bool(row and row[0]==1)


def _quality_enabled(conn, user_id):
    row=conn.execute("SELECT enabled FROM v3_quality_consent WHERE user_id=?",(user_id,)).fetchone()
    return bool(row and row[0]==1)


def record_attempt(A, *, user_id, chat_id, run_id, model, mode="unknown", language="unknown",
                   completion, answer=None, ttft_ms=None, duration_ms=None, input_tokens=None,
                   output_tokens=None, cost_estimate=None, temporary=False, message_index=None):
    """Record the single observed outcome of a trusted provider run.

    The caller supplies the actual selected model and a server-created run ID.
    Return False rather than creating data for guest/temporary or invalid runs.
    ttft_ms measures server-observed first visible-text emission, not browser latency.
    """
    if temporary or type(user_id) is not int or not _valid(ID, chat_id) or not _valid(ID, run_id):
        return False
    if not _valid(MODEL, model) or completion not in COMPLETIONS:
        return False
    if message_index is not None and (type(message_index) is not int or not 0 <= message_index < 200):
        return False
    if answer is not None and (not isinstance(answer, str) or len(answer) > 65000):
        answer = None
    first, duration = _metric(ttft_ms), _metric(duration_ms)
    if first is not None and duration is not None and first > duration:
        first = None
    digest = _digest(answer) if answer else None
    with A.db() as conn:
        if not _quality_enabled(conn,user_id):return False
        other = conn.execute("SELECT user_id FROM chats WHERE id=?", (chat_id,)).fetchone()
        if other and other[0] != user_id:
            return False
        conn.execute(
            """INSERT INTO v3_chat_attempts(run_id,user_id,chat_id,message_index,answer_digest,model,mode,language,completion,
                       created,ttft_ms,duration_ms,input_tokens,output_tokens,cost_estimate)
               VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(run_id) DO NOTHING""",
            (run_id,user_id,chat_id,message_index,digest,model,_dimension(mode),_dimension(language),
             completion,time.time(),first,duration,_metric(input_tokens,True),_metric(output_tokens,True),
             _metric(cost_estimate)))
    return True


def record_benchmark(A, *, user_id, benchmark, case_id, criteria, source, model, mode="unknown",
                     language="unknown", objective_correct=None, rubric_score=None, temporary=False):
    """Server-only observation from an authorized benchmark runner; never mock live."""
    if temporary or type(user_id) is not int or source not in ("held_out", "fixture"):
        return False
    if not _valid(MODEL, model) or not _valid(DIM, benchmark) or not _valid(DIM, case_id):
        return False
    if not isinstance(criteria,str) or not criteria.strip() or len(criteria)>300:
        return False
    if objective_correct is not None and type(objective_correct) is not bool:
        return False
    if rubric_score is not None and (_metric(rubric_score) is None or not 0<=rubric_score<=100):
        return False
    if objective_correct is None and rubric_score is None:
        return False
    with A.db() as conn:
        if not _quality_enabled(conn,user_id):return False
        conn.execute("""INSERT INTO v3_benchmark_observations VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
                     (uuid.uuid4().hex,user_id,benchmark,case_id,criteria,source,model,_dimension(mode),
                      _dimension(language),None if objective_correct is None else int(objective_correct),
                      rubric_score,time.time()))
    return True


def delete_chat(A, user_id, chat_id):
    """Call on explicit chat deletion, alongside the existing owner-scoped delete."""
    with A.db() as conn:
        conn.execute("""DELETE FROM v3_answer_feedback WHERE user_id=? AND run_id IN
                     (SELECT run_id FROM v3_chat_attempts WHERE user_id=? AND chat_id=?)""",
                     (user_id,user_id,chat_id))
        conn.execute("DELETE FROM v3_chat_attempts WHERE user_id=? AND chat_id=?", (user_id,chat_id))


def template_variables(body):
    if not isinstance(body,str) or not body.strip() or len(body)>MAX_BODY:
        raise ValueError("Enter a template of 1–50,000 characters.")
    variables = list(dict.fromkeys(VARIABLE.findall(body)))
    if len(variables)>30 or "{{" in VARIABLE.sub("",body):
        raise ValueError("Use up to 30 named variables, such as {{language}} or {{topic}}.")
    return variables


def render_template(body, values):
    variables = template_variables(body)
    if not isinstance(values,dict) or set(values)-set(variables):
        raise ValueError("Fill only the variables in this template.")
    if any(not isinstance(value,str) or len(value)>MAX_BODY for value in values.values()):
        raise ValueError("Variable values must be text within the chat limit.")
    unresolved=[v for v in variables if not values.get(v,"").strip()]
    # A variable value is literal text, never parsed as another variable or HTML.
    length=len(body)
    for match in VARIABLE.finditer(body):
        name=match.group(1)
        if name not in unresolved:
            length+=len(values[name])-len(match.group(0))
    if length>MAX_BODY:
        raise ValueError("The resulting prompt exceeds 50,000 characters. Shorten the values.")
    result=VARIABLE.sub(lambda m: values[m.group(1)] if m.group(1) not in unresolved else m.group(0),body)
    return result, unresolved


def _template_row(row):
    return dict(id=row[0],name=row[1],body=row[2],revision=row[3],updated=row[4],
                variables=template_variables(row[2]))


def _owned_template(conn, uid, key):
    return conn.execute("SELECT id,name,body,rev,updated FROM v3_prompt_templates WHERE id=? AND user_id=?",(key,uid)).fetchone()


def _is_temporary(data=None):
    return request.args.get("temporary") in ("1","true") or (isinstance(data,dict) and data.get("temporary") is True)


def _private(data, status=200):
    return jsonify(data), status, {"Cache-Control":"private, no-store"}


def _saved_answer(conn, uid, chat_id, index, wanted_revision):
    if not _valid(ID,chat_id) or type(index) is not int or not 0<=index<200 or not isinstance(wanted_revision,str):
        return None
    row=conn.execute("SELECT messages FROM chats WHERE id=? AND user_id=?",(chat_id,uid)).fetchone()
    if not row:
        return None
    try:
        item=json.loads(row[0])[index]
        if item.get("role")!="assistant":
            return None
        choices=[item["content"]]+(item.get("versions") or [])
        for answer in choices:
            if isinstance(answer,str) and revision(chat_id,index,answer)==wanted_revision:
                return answer
    except (ValueError,IndexError,KeyError,TypeError,AttributeError):
        pass
    return None


def _resolve_attempt(conn, uid, data):
    chat_id, index, rev=data.get("chat_id"),data.get("message_index"),data.get("revision")
    answer=_saved_answer(conn,uid,chat_id,index,rev)
    if answer is None:
        return None,"Answer revision is unavailable. Save or reload the regular chat first."
    run=data.get("run_id")
    if run is not None and not _valid(ID,run):
        return None,"Answer provenance is unavailable."
    rows=conn.execute("""SELECT run_id,model,mode,language,completion FROM v3_chat_attempts
        WHERE user_id=? AND chat_id=? AND answer_digest=? AND (message_index IS NULL OR message_index=?)
        AND (? IS NULL OR run_id=?) LIMIT 2""",(uid,chat_id,_digest(answer),index,run,run)).fetchall()
    if len(rows)!=1:
        return None,"Verified model provenance is unavailable or ambiguous for this answer version. Enable V3 quality recording for future regular-chat answers."
    return rows[0],None


def _rating(conn, uid, run):
    row=conn.execute("""SELECT rating,reason,correction,revision,message_index,updated FROM v3_answer_feedback
                     WHERE user_id=? AND run_id=?""",(uid,run)).fetchone()
    return dict(zip(("rating","reason","correction","revision","message_index","updated"),row)) if row else None


def _ratio(correct,total):
    return dict(numerator=correct,denominator=total,percent=round(100*correct/total,2) if total else None)


def _distribution(values):
    a=sorted(v for v in values if v is not None)
    if not a:
        return {"samples":0,"median":None,"p95":None}
    n=len(a);mid=n//2
    return dict(samples=n,median=round(a[mid] if n%2 else (a[mid-1]+a[mid])/2,2),
                p95=round(a[max(0,math.ceil(.95*n)-1)],2))


def quality_metrics(attempts, benchmarks, ratings):
    """Input rows are real server-observed metrics; fixtures must declare source."""
    eligible=[r for r in attempts if r["completion"]!="cancelled"]
    failures=sum(r["completion"] in FAILED for r in eligible)
    benchmark_groups={}
    for row in benchmarks:
        key=(row["source"],row["benchmark"],row["criteria"])
        benchmark_groups.setdefault(key,[]).append(row)
    reports=[]
    for (source,version,criteria),rows in sorted(benchmark_groups.items()):
        correct=[r["objective_correct"] for r in rows if r["objective_correct"] is not None]
        rubric=[r["rubric_score"] for r in rows if r["rubric_score"] is not None]
        reports.append(dict(source=source,version=version,criteria=criteria,
                            sample_size=len(rows),objective=_ratio(sum(correct),len(correct)),
                            rubric=dict(samples=len(rubric),mean=round(sum(rubric)/len(rubric),2) if rubric else None)))
    def total(name):
        numbers=[r[name] for r in attempts if r[name] is not None]
        return dict(samples=len(numbers),total=round(sum(numbers),8) if numbers else None)
    return dict(attempts=len(attempts),failures=_ratio(failures,len(eligible)),
                cancelled=sum(r["completion"]=="cancelled" for r in attempts),
                length_limited=sum(r["completion"]=="length_limited" for r in attempts),
                refused=sum(r["completion"]=="refused" for r in attempts),
                ttft_ms=_distribution([r["ttft_ms"] for r in attempts]),
                duration_ms=_distribution([r["duration_ms"] for r in attempts]),
                input_tokens=total("input_tokens"),output_tokens=total("output_tokens"),
                estimated_cost_usd=total("cost_estimate"),
                feedback=_ratio(sum(r==1 for r in ratings),len(ratings)),benchmarks=reports)


def register(A):
    @A.app.route("/api/v3/templates", methods=["GET","POST"])
    def v3_templates():
        user,bad=A.login_needed()
        if bad:return bad
        uid=user[0]
        data=request.get_json(silent=True) if request.method=="POST" else None
        if _is_temporary(data):return _private({"error":"Templates are unavailable in Temporary Chat."},403)
        if request.method=="GET":
            q=request.args.get("q","")[:120].casefold()
            with A.db() as conn:
                rows=conn.execute("SELECT id,name,body,rev,updated FROM v3_prompt_templates WHERE user_id=? ORDER BY updated DESC,id LIMIT ?",(uid,MAX_TEMPLATES)).fetchall()
            return _private({"templates":[_template_row(r) for r in rows if not q or q in (r[1]+" "+r[2]).casefold()]})
        if not isinstance(data,dict):return _private({"error":"Invalid template."},400)
        name,body=data.get("name"),data.get("body")
        if not isinstance(name,str) or not 0<len(name.strip())<=100:return _private({"error":"Name must be 1–100 characters."},400)
        try:template_variables(body)
        except ValueError as e:return _private({"error":str(e)},400)
        if A.too_many("v3template:"+str(uid),60,3600):return _private({"error":"Too many template changes."},429)
        key=uuid.uuid4().hex
        with A.db() as conn:
            if conn.execute("SELECT COUNT(*) FROM v3_prompt_templates WHERE user_id=?",(uid,)).fetchone()[0]>=MAX_TEMPLATES:
                return _private({"error":"You have 100 templates. Delete one first."},409)
            conn.execute("INSERT INTO v3_prompt_templates VALUES(?,?,?,?,?,?)",(key,uid,name.strip(),body,1,time.time()))
            row=_owned_template(conn,uid,key)
        return _private({"template":_template_row(row)},201)

    @A.app.route("/api/v3/templates/<key>", methods=["PUT","DELETE"])
    def v3_template_edit(key):
        user,bad=A.login_needed()
        if bad:return bad
        data=request.get_json(silent=True) or {}
        if _is_temporary(data):return _private({"error":"Templates are unavailable in Temporary Chat."},403)
        uid=user[0]
        if not isinstance(data,dict) or not _valid(ID,key):return _private({"error":"Invalid template."},400)
        if A.too_many("v3template:"+str(uid),60,3600):return _private({"error":"Too many template changes."},429)
        with A.db() as conn:
            current=_owned_template(conn,uid,key)
            if not current:return _private({"error":"Template unavailable."},404)
            rev=data.get("revision")
            if type(rev) is not int or rev!=current[3]:return _private({"error":"Template changed. Reload before editing."},409)
            if request.method=="DELETE":
                conn.execute("DELETE FROM v3_prompt_templates WHERE id=? AND user_id=? AND rev=?",(key,uid,rev))
                return _private({"ok":True})
            name,body=data.get("name"),data.get("body")
            if not isinstance(name,str) or not 0<len(name.strip())<=100:return _private({"error":"Name must be 1–100 characters."},400)
            try:template_variables(body)
            except ValueError as e:return _private({"error":str(e)},400)
            changed=conn.execute("UPDATE v3_prompt_templates SET name=?,body=?,rev=rev+1,updated=? WHERE id=? AND user_id=? AND rev=?",
                                 (name.strip(),body,time.time(),key,uid,rev)).rowcount
            if changed!=1:return _private({"error":"Template changed. Reload before editing."},409)
            row=_owned_template(conn,uid,key)
        return _private({"template":_template_row(row)})

    @A.app.post("/api/v3/templates/<key>/preview")
    def v3_template_preview(key):
        user,bad=A.login_needed()
        if bad:return bad
        data=request.get_json(silent=True)
        if _is_temporary(data):return _private({"error":"Templates are unavailable in Temporary Chat."},403)
        if not isinstance(data,dict):return _private({"error":"Invalid preview."},400)
        if A.too_many("v3preview:"+str(user[0]),120,3600):return _private({"error":"Too many previews."},429)
        with A.db() as conn:row=_owned_template(conn,user[0],key)
        if not row:return _private({"error":"Template unavailable."},404)
        if data.get("revision")!=row[3]:return _private({"error":"Template changed. Reopen it."},409)
        try:rendered,unresolved=render_template(row[2],data.get("values"))
        except ValueError as e:return _private({"error":str(e)},400)
        return _private({"draft":rendered,"unresolved":unresolved,"ready":not unresolved})

    @A.app.post("/api/v3/feedback/resolve")
    def v3_feedback_resolve():
        user,bad=A.login_needed()
        if bad:return bad
        data=request.get_json(silent=True)
        if _is_temporary(data):return _private({"error":"Feedback is unavailable in Temporary Chat."},403)
        if not isinstance(data,dict):return _private({"error":"Invalid answer revision."},400)
        with A.db() as conn:
            run,error=_resolve_attempt(conn,user[0],data)
            if not run:return _private({"error":error},409)
            feedback=_rating(conn,user[0],run[0])
        return _private({"run_id":run[0],"model":run[1],"mode":run[2],"language":run[3],
                         "completion":run[4],"feedback":feedback,"training":False})

    @A.app.put("/api/v3/feedback")
    def v3_feedback_save():
        user,bad=A.login_needed()
        if bad:return bad
        data=request.get_json(silent=True)
        if _is_temporary(data):return _private({"error":"Feedback is unavailable in Temporary Chat."},403)
        if not isinstance(data,dict) or type(data.get("rating")) is not int or data["rating"] not in (-1,1):
            return _private({"error":"Choose thumbs up or down."},400)
        reason,correction=data.get("reason",""),data.get("correction","")
        if not isinstance(reason,str) or not isinstance(correction,str) or len(reason)>500 or len(correction)>3000:
            return _private({"error":"Reason: 500 characters; correction: 3,000 characters."},400)
        uid=user[0]
        if A.too_many("v3feedback:"+str(uid),60,3600):return _private({"error":"Too many feedback changes."},429)
        with A.db() as conn:
            run,error=_resolve_attempt(conn,uid,data)
            if not run:return _private({"error":error},409)
            old=_rating(conn,uid,run[0])
            if old and (old["revision"]!=data["revision"] or old["message_index"]!=data["message_index"]):
                return _private({"error":"Feedback is bound to another revision."},409)
            conn.execute("""INSERT INTO v3_answer_feedback VALUES(?,?,?,?,?,?,?,?)
                         ON CONFLICT(run_id) DO UPDATE SET rating=excluded.rating,reason=excluded.reason,
                         correction=excluded.correction,updated=excluded.updated WHERE user_id=excluded.user_id""",
                         (run[0],uid,data["message_index"],data["revision"],data["rating"],reason,correction,time.time()))
        return _private({"saved":True,"run_id":run[0],"model":run[1],"training":False})

    @A.app.delete("/api/v3/feedback/<run>")
    def v3_feedback_delete(run):
        user,bad=A.login_needed()
        if bad:return bad
        if _is_temporary(request.get_json(silent=True)):return _private({"error":"Feedback is unavailable in Temporary Chat."},403)
        with A.db() as conn:
            changed=conn.execute("DELETE FROM v3_answer_feedback WHERE user_id=? AND run_id=?",(user[0],run)).rowcount
        if not changed:return _private({"error":"Feedback unavailable."},404)
        return _private({"ok":True})

    @A.app.get("/api/v3/feedback")
    def v3_feedback_list():
        user,bad=A.login_needed()
        if bad:return bad
        if _is_temporary():return _private({"error":"Feedback is unavailable in Temporary Chat."},403)
        offset=max(0,request.args.get("offset",0,type=int))
        with A.db() as conn:
            rows=conn.execute("""SELECT f.run_id,a.chat_id,f.message_index,f.revision,a.model,f.rating,f.reason,
                    f.correction,f.updated FROM v3_answer_feedback f JOIN v3_chat_attempts a
                    ON a.run_id=f.run_id AND a.user_id=f.user_id WHERE f.user_id=? ORDER BY f.updated DESC LIMIT 101 OFFSET ?""",
                    (user[0],offset)).fetchall()
        keys=("run_id","chat_id","message_index","revision","model","rating","reason","correction","updated")
        return _private({"feedback":[dict(zip(keys,r)) for r in rows[:100]],"more":len(rows)>100,"training":False})

    @A.app.route("/api/v3/quality/consent",methods=["GET","PUT"])
    def v3_quality_consent():
        user,bad=A.login_needed()
        if bad:return bad
        data=request.get_json(silent=True) if request.method=="PUT" else None
        if _is_temporary(data):return _private({"error":"Quality preferences are unavailable in Temporary Chat."},403)
        uid=user[0]
        if request.method=="GET":
            return _private({"enabled":quality_enabled(A,uid)})
        if not isinstance(data,dict) or type(data.get("enabled")) is not bool or type(data.get("clear",False)) is not bool:
            return _private({"error":"Choose whether to record V3 quality and feedback provenance."},400)
        if data.get("clear") and data["enabled"]:
            return _private({"error":"Turn off recording before clearing quality history."},400)
        with A.db() as conn:
            conn.execute("""INSERT INTO v3_quality_consent VALUES(?,?) ON CONFLICT(user_id)
                         DO UPDATE SET enabled=excluded.enabled""",(uid,int(data["enabled"])))
            if data.get("clear"):
                conn.execute("DELETE FROM v3_answer_feedback WHERE user_id=?",(uid,))
                conn.execute("DELETE FROM v3_chat_attempts WHERE user_id=?",(uid,))
                conn.execute("DELETE FROM v3_benchmark_observations WHERE user_id=?",(uid,))
        return _private({"enabled":data["enabled"],"cleared":data.get("clear",False)})

    @A.app.get("/api/v3/quality")
    def v3_quality():
        user,bad=A.login_needed()
        if bad:return bad
        if _is_temporary():return _private({"error":"Quality history is unavailable in Temporary Chat."},403)
        days=request.args.get("days",30,type=int)
        if not 1<=days<=90:return _private({"error":"Choose a date range of 1–90 days."},400)
        model,mode,language=[request.args.get(k,"") for k in ("model","mode","language")]
        if ((model and not _valid(MODEL,model)) or (mode and not _valid(DIM,mode)) or
                (language and not _valid(DIM,language))):
            return _private({"error":"Invalid filter."},400)
        start=time.time()-days*86400
        condition="user_id=? AND created>=? AND (?='' OR model=?) AND (?='' OR mode=?) AND (?='' OR language=?)"
        values=(user[0],start,model,model,mode,mode,language,language)
        attempt_keys=("run_id","completion","ttft_ms","duration_ms","input_tokens","output_tokens","cost_estimate")
        bench_keys=("benchmark","criteria","source","objective_correct","rubric_score")
        with A.db() as conn:
            attempts=conn.execute("SELECT "+",".join(attempt_keys)+" FROM v3_chat_attempts WHERE "+condition+
                                  " ORDER BY created DESC LIMIT ?",(*values,MAX_ROWS+1)).fetchall()
            benchmarks=conn.execute("SELECT "+",".join(bench_keys)+" FROM v3_benchmark_observations WHERE "+condition+
                                    " ORDER BY created DESC LIMIT ?",(*values,MAX_ROWS+1)).fetchall()
            # Same eligible attempt sample; do not count ratings outside the filtered runs.
            rating_rows=conn.execute("""SELECT f.run_id,f.rating FROM v3_answer_feedback f JOIN v3_chat_attempts a
                            ON a.run_id=f.run_id AND a.user_id=f.user_id WHERE f.user_id=? AND a.created>=?""",
                            (user[0],start)).fetchall()
            dimensions=conn.execute("""SELECT DISTINCT model,mode,language FROM v3_chat_attempts WHERE user_id=? AND created>=?
                            UNION SELECT DISTINCT model,mode,language FROM v3_benchmark_observations WHERE user_id=? AND created>=?
                            LIMIT 1000""",(user[0],start,user[0],start)).fetchall()
        truncated=len(attempts)>MAX_ROWS or len(benchmarks)>MAX_ROWS
        attempts=attempts[:MAX_ROWS]; selected={r[0] for r in attempts}
        metrics=quality_metrics([dict(zip(attempt_keys,r)) for r in attempts],
                              [dict(zip(bench_keys,r)) for r in benchmarks[:MAX_ROWS]],
                              [r[1] for r in rating_rows if r[0] in selected])
        return _private(dict(metrics=metrics,recording_enabled=quality_enabled(A,user[0]),days=days,truncated=truncated,sample_limit=MAX_ROWS,
                             filters=dict(model=model,mode=mode,language=language),
                             options={k:sorted(set(r[i] for r in dimensions)) for i,k in enumerate(("model","mode","language"))},
                             notes=["Only your recorded regular-chat attempts; no raw chats in this dashboard.",
                                    "Failure = failed, partial or incomplete; cancellations excluded. Length-limited and refused reported separately.",
                                    "TTFT is server-observed first visible-text emission, not browser paint. Missing metrics are unavailable.",
                                    "Feedback is subjective, not benchmark accuracy. Fixture and held-out score groups are kept separate.",
                                    "Estimated cost is USD, only when supplied by trusted provider metadata. No training."]))
