"""Bounded, deterministic retrieval from pre-scoped active conversations."""

import json
import unicodedata

STOP = set(
    "please this that where what when from with about which would have your "
    "mera meri mere mujhe karo batao kaise kya hain mein aur abhi "
    "क्या कैसे कब बताओ कृपया मेरा मेरी मेरे मुझे और है हैं "
    "મને મારું મારી શું કેવી રીતે અને છે".split()
)
ALIASES = {
    "math":"mathematics", "maths":"mathematics", "ganit":"mathematics",
    "गणित":"mathematics", "ગણિત":"mathematics",
    "padhai":"study", "पढ़ाई":"study", "अध्ययन":"study", "અભ્યાસ":"study",
    "pariksha":"exam", "परीक्षा":"exam", "પરીક્ષા":"exam",
    "exams":"exam", "projects":"project", "प्रोजेक्ट":"project", "પ્રોજેક્ટ":"project",
    "due":"deadline", "colour":"color",
}


def terms(value):
    # Keep Indic-script combining marks attached to letters. The aliases are
    # explicit topic equivalents, not speculative semantic or identity matching.
    words, current = [], []
    for char in unicodedata.normalize("NFKC", value).casefold():
        kind=unicodedata.category(char)[0]
        if kind in ("L","N") or (kind=="M" and current):
            current.append(char)
        else:
            if current:words.append("".join(current));current=[]
    if current:words.append("".join(current))
    return {ALIASES.get(word,word) for word in words
            if word not in STOP and (len(word)>=3 or word in ALIASES)}


def excerpts(rows, question):
    """Use user-authored turns only. The caller supplies newest threads first."""
    query = terms(question)
    if not query:
        return []
    ranked = []
    for index, (title, blob) in enumerate(rows):
        if not isinstance(blob, str) or len(blob) > 1_000_000:
            continue
        try:
            turns = json.loads(blob)
        except (ValueError, RecursionError):
            continue
        if not isinstance(turns, list):
            continue
        # Scan the complete bounded saved transcript, not just its last 12
        # turns. Ignore assistant messages and preserve owner/project filtering
        # in the caller. The 1 MB per-thread input cap bounds processing.
        for distance, turn in enumerate(reversed(turns)):
            if not isinstance(turn, dict) or turn.get("role") != "user":
                continue
            text = turn.get("content")
            if not isinstance(text, str):
                continue
            text = text.strip()[:1500]
            score = len(query & terms(text))
            if score:
                ranked.append((-score, index, distance, str(title)[:140], text))
    threads, seen, result = set(), set(), []
    for _, index, _, title, text in sorted(ranked):
        key = " ".join(text.casefold().split())
        if index in threads or key in seen:
            continue
        result.append([title, text])
        seen.add(key)
        threads.add(index)
        if len(result) == 3:
            break
    return result
