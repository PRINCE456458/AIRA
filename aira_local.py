"""Run from an AIRA checkout after starting OpenJarvis on 127.0.0.1:8000.
Only this local entry point registers the bridge. No browser-specified hosts.
"""
import json
import os
from http.client import HTTPConnection, HTTPException

HOST = "127.0.0.1:5000"
ORIGIN = "http://" + HOST


def exchange(model=None, messages=None):
    headers = {"Content-Type": "application/json"}
    token = os.getenv("OPENJARVIS_API_KEY")
    if token:
        headers["Authorization"] = "Bearer " + token
    conn = HTTPConnection("127.0.0.1", 8000, timeout=105 if model else 4)
    try:
        if model:
            payload = dict(model=model, messages=messages, stream=False, max_tokens=2048)
            conn.request("POST", "/v1/chat/completions", json.dumps(payload), headers)
        else:
            conn.request("GET", "/v1/models", headers=headers)
        reply = conn.getresponse()
        if reply.status != 200:
            raise ValueError("OpenJarvis returned HTTP %d" % reply.status)
        raw = reply.read(2000001)
        if len(raw)>2000000:
            raise ValueError("Response too large")
        data = json.loads(raw)
        if not model:
            return [item["id"] for item in data["data"] if isinstance(item.get("id"), str)
                    and 0 < len(item["id"]) <= 180][:60]
        answer = data["choices"][0]["message"]["content"]
        if not isinstance(answer,str) or not answer.strip():
            raise ValueError("Empty response")
        return answer
    finally:
        conn.close()


def run():
    from app import app, clean_messages, ensure_db
    from flask import request, jsonify, Response
    ensure_db()

    @app.post("/api/device")
    def device():
        if (request.remote_addr != "127.0.0.1" or request.host != HOST or
                request.headers.get("Origin") != ORIGIN or not request.is_json):
            return jsonify(error="Open AIRA on its original loopback address."), 403
        body = request.get_json(silent=True)
        if not isinstance(body,dict):
            return jsonify(error="Expected JSON."), 400
        try:
            models = exchange()
            if body.get("list") is True:
                return jsonify(models=models)
            if body.get("model") not in models or body.get("temporary") is not True:
                return jsonify(error="Choose an available OpenJarvis model in a new session."), 400
            messages, error = clean_messages(body)
            if error:
                return jsonify(error=error), 400
            instruction = "You are AIRA. Answer in the language of the user. Be accurate about tool limits."
            if body.get("study") is True:
                instruction += " Tutor one step at a time. Ask a short question and wait for the learner."
            messages.insert(0,dict(role="system",content=instruction))
            return Response(exchange(body["model"],messages),mimetype="text/plain")
        except (HTTPException,OSError,KeyError,IndexError,AttributeError,TypeError,ValueError):
            return jsonify(error="Check OpenJarvis, the model and OPENJARVIS_API_KEY. No cloud retry was made."), 502

    app.run(host="127.0.0.1", port=5000, debug=False, use_reloader=False)


if __name__ == "__main__":
    run()
