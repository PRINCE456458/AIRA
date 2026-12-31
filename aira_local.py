"""Run from an AIRA checkout after starting OpenJarvis on 127.0.0.1:8000.
Only this local entry point registers the bridge. No browser-specified hosts.
"""
import json
import base64
import secrets
import os
from http.client import HTTPConnection, HTTPException

HOST = "127.0.0.1:5000"
ORIGIN = "http://" + HOST


REPORTS = {
    "Agent roster": "/v1/agents", "Installed skills": "/v1/skills",
    "Recent sessions": "/v1/sessions", "Execution traces": "/v1/traces",
    "Memory stats": "/v1/memory/stats", "Channel status": "/v1/channels/status",
    "Connectors": "/v1/connectors", "Usage limits": "/v1/budget",
    "Energy": "/v1/telemetry/energy", "Token usage": "/v1/telemetry/stats",
    "Savings": "/v1/savings", "Learning stats": "/v1/learning/stats",
    "Optimization runs": "/v1/optimize/runs", "Speech input": "/v1/speech/health",
    "Speech output": "/v1/speech/tts/health", "Today's digest": "/api/digest",
    "Digest history": "/api/digest/history", "Digest schedule": "/api/digest/schedule",
    "Pending approvals": "/v1/approvals/pending",
}
WRITES = {"research": "/api/research", "transcribe": "/v1/speech/transcribe",
          "recall": "/v1/memory/search", "remember": "/v1/memory/store",
          "speak": "/v1/speech/synthesize", "schedule": "/api/digest/schedule"}


def local_request(path, payload=None):
    headers = {"Content-Type": "application/json"}
    token = os.getenv("OPENJARVIS_API_KEY")
    if token:
        headers["Authorization"] = "Bearer " + token
    conn = HTTPConnection("127.0.0.1", 8000, timeout=4 if path == "/v1/models" else 105)
    try:
        if path == WRITES["transcribe"]:
            boundary = secrets.token_hex(20)
            headers["Content-Type"] = "multipart/form-data; boundary=" + boundary
            data = (("--"+boundary+'\r\nContent-Disposition: form-data; name="file"; filename="clip.wav"\r\nContent-Type: audio/wav\r\n\r\n').encode()
                    + payload + ("\r\n--"+boundary+"--\r\n").encode())
            conn.request("POST", path, data, headers)
        elif payload is None:
            conn.request("GET", path, headers=headers)
        else:
            conn.request("POST", path, json.dumps(payload), headers)
        reply = conn.getresponse()
        if reply.status != 200:
            raise ValueError("Local assistant returned HTTP %d" % reply.status)
        audio = path == WRITES["speak"]
        limit = 12000000 if audio else 2000000
        raw = reply.read(limit+1)
        if len(raw)>limit:
            raise ValueError("Response too large")
        if audio:
            if not raw.startswith(b"RIFF") or raw[8:12]!=b"WAVE":
                raise ValueError("Expected WAV")
            return raw
        if path == WRITES["research"]:
            parts, sources = [], []
            for line in raw.decode("utf-8").splitlines():
                if not line.startswith("data: "):
                    continue
                event = json.loads(line[6:])
                kind = event.get("type")
                if kind == "error":
                    raise ValueError("Research failed")
                if kind == "synthesis":
                    parts.append(event["text"])
                if kind in ("final_sources", "done"):
                    sources = event.get("sources") or sources
                if kind == "done" and parts:
                    return {"answer":"".join(parts), "sources":report_data(sources)}
            raise ValueError("Research incomplete")
        return json.loads(raw)
    finally:
        conn.close()


def exchange(model=None, messages=None):
    if not model:
        data = local_request("/v1/models")
        return [item["id"] for item in data["data"] if isinstance(item.get("id"), str)
                and 0 < len(item["id"]) <= 180][:60]
    data = local_request("/v1/chat/completions", dict(model=model, messages=messages,
                                                    stream=False, max_tokens=2048))
    answer = data["choices"][0]["message"]["content"]
    if not isinstance(answer,str) or not answer.strip():
        raise ValueError("Empty response")
    return answer


def report_data(value):
    if isinstance(value, dict):
        return {k: report_data(v) for k,v in value.items()
                if not any(term in k.lower() for term in
                           ("secret","password","authorization","access_token","refresh_token","api_key","cookie","credential"))}
    if isinstance(value, list):
        return [report_data(v) for v in value[:40]]
    return value


def extension(body):
    import re
    op = body.get("op")
    if not isinstance(op,str):
        raise ValueError
    if op in REPORTS:
        return report_data(local_request(REPORTS[op]))
    if op == "schedule":
        when = body.get("time")
        if not isinstance(when,str) or not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d",when):
            raise ValueError
        h,m = map(int,when.split(":"))
        if not isinstance(body.get("enabled"),bool):
            raise ValueError
        return local_request(WRITES[op], {"enabled":body["enabled"],"cron":f"{m} {h} * * *"})
    if op == "transcribe":
        audio = body.get("wav")
        if not isinstance(audio,str) or len(audio)>2800000:
            raise ValueError
        raw = base64.b64decode(audio,validate=True)
        if not raw.startswith(b"RIFF") or raw[8:12]!=b"WAVE":
            raise ValueError
        return local_request(WRITES[op],raw)["text"]
    text = body.get("text")
    if not isinstance(text,str) or not 0 < len(text.strip()) <= 1500:
        raise ValueError
    if op == "research":
        return local_request(WRITES[op], {"query":text})
    if op == "recall":
        rows = local_request(WRITES[op], {"query":text,"top_k":5})["results"]
        return [row["content"][:2000] for row in rows[:5] if isinstance(row.get("content"),str)]
    if op == "remember":
        return local_request(WRITES[op], {"content":text})
    if op == "speak":
        return local_request(WRITES[op], {"text":text})
    raise ValueError


def trusted(request):
    return (request.remote_addr == "127.0.0.1" and request.host == HOST and
            request.headers.get("Origin") == ORIGIN and request.is_json)


def run():
    from app import app, clean_messages, ensure_db
    from flask import request, jsonify, Response
    ensure_db()

    import aira_controls
    import subprocess

    @app.post("/api/native")
    def native():
        if not trusted(request):
            return jsonify(error="Use AIRA on this computer."), 403
        body = request.get_json(silent=True)
        if not isinstance(body,dict):
            return jsonify(error="Expected JSON."), 400
        if body.get("list") is True:
            return jsonify(**aira_controls.inventory(), reports=list(REPORTS))
        target, action = body.get("target"), body.get("action")
        if not isinstance(target,str) or not isinstance(action,str):
            return jsonify(error="Choose an action."), 400
        try:
            return jsonify(message=aira_controls.perform(target, action))
        except ValueError as err:
            return jsonify(error=str(err)), 400
        except (OSError, subprocess.SubprocessError):
            return jsonify(error="Device or application unavailable. Check setup."), 503

    @app.post("/api/device")
    def device():
        if not trusted(request):
            return jsonify(error="Open AIRA on its original loopback address."), 403
        body = request.get_json(silent=True)
        if not isinstance(body,dict):
            return jsonify(error="Expected JSON."), 400
        try:
            if "op" in body:
                result = extension(body)
                if isinstance(result,bytes):
                    return Response(result,mimetype="audio/wav")
                return jsonify(result=result)
            models = exchange()
            if body.get("list") is True:
                return jsonify(models=models)
            if body.get("model") not in models or body.get("temporary") is not True:
                return jsonify(error="Choose an available local-service model in a new session."), 400
            messages, error = clean_messages(body)
            if error:
                return jsonify(error=error), 400
            instruction = "You are AIRA. Answer in the language of the user. Be accurate about tool limits."
            if body.get("study") is True:
                instruction += " Tutor one step at a time. Ask a short question and wait for the learner."
            messages.insert(0,dict(role="system",content=instruction))
            return Response(exchange(body["model"],messages),mimetype="text/plain")
        except (HTTPException,OSError,RecursionError,KeyError,IndexError,AttributeError,TypeError,ValueError):
            return jsonify(error="Check the local assistant service, model and authentication. No cloud retry was made."), 502

    app.run(host="127.0.0.1", port=5000, debug=False, use_reloader=False)


if __name__ == "__main__":
    run()
