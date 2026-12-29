"""Bounded, deterministic retrieval from pre-scoped active conversations."""

import json
import re

STOP = set(
    "please this that where what when from with about which would have your "
    "mera meri mere mujhe karo batao kaise kya hain mein aur abhi".split()
)


def terms(value):
    return set(re.findall(r"[\w\u0900-\u097f]{3,}", value.casefold())) - STOP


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
        for distance, turn in enumerate(reversed(turns[-12:])):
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
