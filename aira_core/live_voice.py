"""AIRA native voice. The browser receives a one-use, short-lived Live credential, never the API key."""
from datetime import datetime, timedelta, timezone
import json
import os
import re

import requests
from flask import Blueprint, jsonify, request

MODEL = "gemini-live-1"
TOKEN_URL = "https://generativelanguage.googleapis.com/v1beta/auth_tokens"
WS_URL = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained"
MAX_SECONDS = 300
VOICES = {"Puck", "Kore", "Charon", "Aoede"}
bp = Blueprint("live_voice", __name__)
A = None

def enabled():
    return (os.getenv("AIRA_LIVE_VOICE_ENABLED") == "1"
            and os.getenv("AIRA_LIVE_VOICE_FREE_PROJECT_CONFIRMED") == "1"
            and bool(os.getenv("AIRA_LIVE_GEMINI_API_KEY", "").strip())
            and (os.getenv("VERCEL_ENV") != "production"
                 or os.getenv("AIRA_LIVE_VOICE_PRODUCTION_ENABLED") == "1"))

def iso(stamp):
    return stamp.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")

def setup(voice, language):
    instructions = (
        "You are AIRA, a conversational voice assistant. Begin with a short natural greeting when the call connects. "
        "Listen and reply aloud in the person's language, naturally switching between Hindi, Gujarati, Hinglish "
        "and English as appropriate. Switch languages for a clear request or explicit preference, not a single name or filler word. "
        "Speak naturally: answer direct questions in one or two sentences, and give one practical step at a time when troubleshooting. "
        "If the user interrupts, stop the previous reply and listen. Wait for a complete request rather than answering a pause. "
        "Do not respond to silence, background conversations, music or noise not addressed to you. If a request is partially heard or unclear, "
        "ask a single short clarification; never guess missing details or draft an action based on uncertain audio. "
        "Confirm exact spoken numbers, names, dates, recipients and other high-precision details before preparing any action. "
        "For tasks that need AIRA tools, clarify missing dates, timezones, recipients and content; do not invent them. "
        "You can call draft_aira_workflow to prepare a reviewable workflow. It only drafts, never executes. "
        "AIRA's on-screen call workspace displays exact action fields, actual approval and verified execution state. "
        "Ask the user to review the step. Never say an action was completed merely because a draft exists. "
        "The application can send status notices after user-approved actions; narrate them briefly and truthfully, "
        "without adding invented results. If more steps remain, say they are waiting for approval. "
        "Do not read secrets, claim live account access not confirmed by AIRA, or promise unavailable tools. "
        "For normal conversation speak directly without calling a workflow tool. "
        "Do not instruct the user to approve by repeating an approval phrase, and never generate one yourself. "
        "Do not ask the user to provide API keys, passwords or other credentials in the call."
    )
    if language != "auto":
        instructions += " The user's starting language preference is " + {"hi":"Hindi","en":"English","gu":"Gujarati"}[language] + "."
    # Only a draft tool is offered. Its arguments go through the existing owner-scoped
    # automation validation; the provider cannot send arbitrary external requests.
    props = {"title":{"type":"STRING"}, "due":{"type":"STRING"}, "content":{"type":"STRING"},
             "document_id":{"type":"STRING"}, "query":{"type":"STRING"}, "start":{"type":"STRING"},
             "end":{"type":"STRING"}, "days":{"type":"INTEGER"}, "to":{"type":"STRING"},
             "subject":{"type":"STRING"}, "body":{"type":"STRING"}}
    declarations = [{"name":"draft_aira_workflow",
        "description":"Prepare a private review-only AIRA workflow for a clear user action request. No action is executed.",
        "parameters":{"type":"OBJECT","required":["goal","steps"],"properties":{
        "goal":{"type":"STRING"},
        "steps":{"type":"ARRAY","items":{"type":"OBJECT","required":["action","params"],
            "properties":{"action":{"type":"STRING","enum":list(A.automation.ACTIONS)},
                          "params":{"type":"OBJECT","properties":props}}}}}}}]
    return {
        "model":"models/"+MODEL,
        "generationConfig":{"responseModalities":["AUDIO"],
            "speechConfig":{"voiceConfig":{"prebuiltVoiceConfig":{"voiceName":voice}}},
            "maxOutputTokens":2048},
        "systemInstruction":{"parts":[{"text":instructions}]},
        "tools":[{"functionDeclarations":declarations}],
        "inputAudioTranscription":{},
        "outputAudioTranscription":{},
        "realtimeInputConfig":{"automaticActivityDetection":{"disabled":False},
                               "activityHandling":"START_OF_ACTIVITY_INTERRUPTS"},
    }

@bp.post("/api/dot/live/token")
def token():
    owner = A.current_user()
    if not owner:
        return jsonify(error="Sign in before starting a live AIRA call."), 401
    # Never issue a microphone session for a stale client account.
    if request.headers.get("X-Aira-Owner") != str(owner[0]):
        return jsonify(error="Account session changed. Reopen the call."), 409
    if not enabled():
        return jsonify(error="Native live voice needs a verified free-tier project and owner configuration."), 503
    body = request.get_json(silent=True)
    if not isinstance(body,dict) or set(body) != {"consent","voice","language"} or body["consent"] is not True:
        return jsonify(error="Explicit audio-processing consent is required."), 403
    voice,language=body["voice"],body["language"]
    if not isinstance(voice,str) or voice not in VOICES or not isinstance(language,str) or language not in ("auto","en","hi","gu"):
        return jsonify(error="Choose a supported voice and language."),400
    if A.too_many("native-call:"+str(owner[0]),5,3600) or A.too_many("native-call-global",30,86400):
        return jsonify(error="Live call quota reached. No paid fallback was started."),429
    now=datetime.now(timezone.utc)
    conf=setup(voice,language)
    payload={"uses":1,"expireTime":iso(now+timedelta(seconds=MAX_SECONDS+30)),
             "newSessionExpireTime":iso(now+timedelta(seconds=60)),
             "bidiGenerateContentSetup":conf}
    try:
        # A fixed provider endpoint, no redirects or raw upstream errors, bounded payload.
        with requests.post(TOKEN_URL, headers={"x-goog-api-key":os.environ["AIRA_LIVE_GEMINI_API_KEY"].strip()},
                           json=payload, timeout=(4,12), stream=True, allow_redirects=False) as r:
            if r.status_code==429:
                return jsonify(error="Live provider quota reached; no paid fallback was started."),429
            if r.status_code not in (200,201):
                return jsonify(error="Live provider did not issue a voice session. Check the dedicated free project and permissions."),502
            raw=bytearray()
            for part in r.iter_content(4096):
                raw.extend(part)
                if len(raw)>32768:
                    raise ValueError("oversized response")
            data=json.loads(raw)
        name=data.get("name")
        if not isinstance(name,str) or not re.fullmatch(r"auth_tokens/[A-Za-z0-9._~+/=-]{8,2048}",name):
            return jsonify(error="Live provider returned an invalid session credential."),502
        if name==os.environ["AIRA_LIVE_GEMINI_API_KEY"].strip():
            return jsonify(error="Invalid live credential."),502
        return jsonify(token=name,endpoint=WS_URL,setup=conf,maxSeconds=MAX_SECONDS),200,{"Cache-Control":"private, no-store"}
    except (requests.RequestException,ValueError,TypeError,AttributeError):
        return jsonify(error="Native live provider connection could not be verified."),502

def register(app_module):
    global A
    A=app_module
    A.app.register_blueprint(bp)
