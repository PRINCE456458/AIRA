"""Deterministic, offline evaluation of answer-contract quality.

This module measures observable response properties only. It does not establish
factual correctness, truthfulness, or live-model intelligence.
"""
import json
import re
import unicodedata

_WORD_RE = re.compile(r"[^\W_]+(?:_[^\W_]+)*", re.UNICODE | re.IGNORECASE)
_SENTENCE_RE = re.compile(r"[^.!?]+[.!?]?")
_STOP_WORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from",
    "how", "i", "in", "is", "it", "of", "on", "or", "that", "the",
    "this", "to", "what", "when", "where", "which", "with", "you",
}


def _unicode_words(value):
    """Split text while retaining Unicode letters, numbers and combining marks.

    NFKC normalisation makes canonically equivalent spellings compare alike.
    Combining marks remain attached to their base character, which is important
    for Indic scripts and decomposed accented text.
    """
    text = unicodedata.normalize("NFKC", str(value or "")).casefold()
    words = []
    current = []

    for index, char in enumerate(text):
        category = unicodedata.category(char)
        if category[0] in ("L", "N") or (category[0] == "M" and current):
            current.append(char)
        elif (
            char == "_"
            and current
            and index + 1 < len(text)
            and unicodedata.category(text[index + 1])[0] in ("L", "N")
        ):
            current.append(char)
        else:
            if current:
                words.append("".join(current))
                current = []

    if current:
        words.append("".join(current))
    return words


def _normalise(value):
    return " ".join(_unicode_words(value))


def _tokens(value):
    return {word for word in _unicode_words(value)
            if word not in _STOP_WORDS and len(word) > 1}


def _valid_json(text):
    candidate = str(text or "").strip()
    if candidate.startswith(chr(96) * 3):
        lines = candidate.splitlines()
        if lines and lines[0].strip().lower() in (chr(96) * 3, chr(96) * 3 + "json"):
            lines = lines[1:]
        if lines and lines[-1].strip() == chr(96) * 3:
            lines = lines[:-1]
        candidate = "\n".join(lines).strip()
    try:
        json.loads(candidate)
        return True
    except (TypeError, ValueError):
        return False


def _format_check(answer, expected_format):
    kind = (expected_format or "").strip().lower()
    if not kind:
        return None
    checks = {
        "bullets": lambda text: bool(re.search(r"(?m)^\s*[-*+]\s+\S", text)),
        "numbered": lambda text: bool(re.search(r"(?m)^\s*\d+[.)]\s+\S", text)),
        "json": _valid_json,
        "code": lambda text: (chr(96) * 3) in text,
        "table": lambda text: "|" in text and bool(re.search(r"(?m)^\s*\|?\s*:?-{3,}", text)),
    }
    if kind not in checks:
        raise ValueError("Unsupported expected_format: " + kind)
    return bool(checks[kind](str(answer or "")))


def evaluate_answer(prompt, answer, required_points=(), require_citations=False,
                    expected_format=None, passing_score=70):
    """Return transparent 0-100 contract metrics without calling an AI provider."""
    prompt_tokens = _tokens(prompt)
    answer_tokens = _tokens(answer)
    required_points = tuple(str(point) for point in (required_points or ()))
    answer_text = str(answer or "")
    normal_answer = _normalise(answer_text)

    if not answer_text.strip():
        return {
            "score": 0.0,
            "passed": False,
            "dimensions": {
                "relevance": 0.0,
                "completeness": 0.0,
                "instruction_following": 0.0,
                "clarity_heuristic": 0.0,
            },
            "checks": {
                "required_points_total": len(required_points),
                "required_points_covered": 0,
                "format": False if expected_format else None,
                "citations": False if require_citations else None,
            },
            "limitations": [
                "Empty answers receive zero in every quality dimension.",
                "This evaluator does not verify factual accuracy or detect hallucinations.",
            ],
        }

    relevance = (100.0 if not prompt_tokens else
                 100.0 * len(prompt_tokens & answer_tokens) / len(prompt_tokens))
    covered = [point for point in required_points
               if _normalise(point) and _normalise(point) in normal_answer]
    completeness = (100.0 if not required_points else
                    100.0 * len(covered) / len(required_points))

    format_ok = _format_check(answer_text, expected_format)
    citation_ok = (bool(re.search(r"\[[0-9]+\]|https?://\S+", answer_text))
                   if require_citations else None)

    sentences = [part.strip() for part in _SENTENCE_RE.findall(answer_text) if part.strip()]
    average_sentence_words = (
        sum(len(_tokens(sentence)) for sentence in sentences) / len(sentences)
        if sentences else 0
    )
    clarity = 100.0 if answer_text.strip() and average_sentence_words <= 35 else (
        70.0 if answer_text.strip() and average_sentence_words <= 50 else 0.0
    )

    instruction_checks = [value for value in (format_ok, citation_ok)
                          if value is not None]
    instruction_following = (100.0 if not instruction_checks else
                             100.0 * sum(instruction_checks) / len(instruction_checks))

    dimensions = {
        "relevance": round(relevance, 1),
        "completeness": round(completeness, 1),
        "instruction_following": round(instruction_following, 1),
        "clarity_heuristic": round(clarity, 1),
    }
    score = round(sum(dimensions.values()) / len(dimensions), 1)
    passed = bool(answer_text.strip()) and score >= float(passing_score)
    if format_ok is False or citation_ok is False:
        passed = False

    return {
        "score": score,
        "passed": passed,
        "dimensions": dimensions,
        "checks": {
            "required_points_total": len(required_points),
            "required_points_covered": len(covered),
            "format": format_ok,
            "citations": citation_ok,
        },
        "limitations": [
            "Lexical relevance and required-point matching are approximate.",
            "Clarity is a simple length heuristic.",
            "This evaluator does not verify factual accuracy or detect hallucinations.",
        ],
    }



def compare_answer_consistency(answer_a, answer_b, minimum_similarity=0.6):
    """Compare two answer drafts lexically; this is not semantic fact checking.

    Returns a stable 0-100 token-set similarity score and transparent diagnostics.
    Empty outputs never pass. Similar wording does not prove that either answer is
    correct, and different wording does not necessarily mean the answers conflict.
    """
    left_text = str(answer_a or "").strip()
    right_text = str(answer_b or "").strip()
    left_tokens = _tokens(left_text)
    right_tokens = _tokens(right_text)

    union = left_tokens | right_tokens
    intersection = left_tokens & right_tokens
    similarity = 100.0 * len(intersection) / len(union) if union else 0.0
    length_ratio = (
        min(len(left_tokens), len(right_tokens)) / max(len(left_tokens), len(right_tokens))
        if union else 0.0
    )
    both_present = bool(left_text and right_text)

    return {
        "score": round(similarity, 1),
        "passed": bool(both_present and similarity >= float(minimum_similarity) * 100),
        "metrics": {
            "shared_key_terms": len(intersection),
            "unique_key_terms": len(union),
            "token_set_similarity": round(similarity, 1),
            "length_balance": round(length_ratio * 100, 1),
        },
        "limitations": [
            "Lexical similarity is not semantic equivalence or contradiction detection.",
            "Paraphrases can score low even when their meaning matches.",
            "Similar answers can both be incorrect; factual accuracy is not verified.",
        ],
    }
