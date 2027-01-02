"""Deterministic, offline evaluation of answer-contract quality.

This module measures observable response properties only. It does not establish
factual correctness, truthfulness, or live-model intelligence.
"""
import re
import unicodedata
from urllib.parse import urlparse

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


_CODE_BLOCK = re.compile(r"(?ms)^\s*```[^\n`]*\n(.*?)^\s*```[ \t]*(?=\n|$)")


def _valid_json(text):
    from aira_core.response_format import load_strict_json
    candidate = str(text or "").strip()
    if candidate.startswith("```"):
        match = re.fullmatch(r"(?is)```(?:json)?[ \t]*\n(.*?)\n```",candidate)
        if match is None:return False
        candidate=match[1]
    try:
        load_strict_json(candidate)
        return True
    except (TypeError, ValueError):
        return False


def _outside_code(text):
    # A list/table shown only as a code example is not an actual formatted reply.
    return _CODE_BLOCK.sub("\n", text)


def _table_check(text):
    def cells(line):
        if "|" not in line:return []
        return [part.strip() for part in re.split(r"(?<!\\)\|",line.strip().strip("|"))]
    lines=_outside_code(text).splitlines()
    for i in range(1,len(lines)-1):
        header,separator,row=cells(lines[i-1]),cells(lines[i]),cells(lines[i+1])
        if (len(header)>=2 and len(header)==len(separator)==len(row)
                and all(header) and all(re.fullmatch(r":?-{3,}:?",cell) for cell in separator)):
            return True
    return False


def _format_check(answer, expected_format):
    kind = (expected_format or "").strip().lower()
    if not kind:
        return None
    checks = {
        "bullets": lambda text: bool(re.search(r"(?m)^\s*[-*+]\s+\S", _outside_code(text))),
        "numbered": lambda text: bool(re.search(r"(?m)^\s*\d+[.)]\s+\S", _outside_code(text))),
        "json": _valid_json,
        "code": lambda text: any(bool(m[1].strip()) for m in _CODE_BLOCK.finditer(text)),
        "table": _table_check,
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
    # Independently check explicit results-only arithmetic. This is an objective
    # contract, not a lexical similarity heuristic or a general fact checker.
    from aira_core.verified_math import exact_arithmetic
    from aira_core.chat_v3_policy import strict_contract, check_strict
    from aira_core.contracts import AIError
    strict = strict_contract(str(prompt or ""))
    strict_ok = None
    if strict is not None:
        try:
            check_strict(answer_text, strict)
            strict_ok = True
        except AIError:
            strict_ok = False
    verified = exact_arithmetic(prompt)
    exact_ok = None
    if verified and verified[1]:
        exact_ok = answer_text.strip() == verified[0]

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
                "format": False if expected_format or strict is not None else None,
                "strict_json": strict_ok,
                "citations": False if require_citations else None,
                "exact_arithmetic": exact_ok,
            },
            "limitations": [
                "Empty answers receive zero in every quality dimension.",
                "This evaluator does not verify factual accuracy or detect hallucinations.",
            ],
        }

    relevance = (100.0 if not prompt_tokens else
                 100.0 * len(prompt_tokens & answer_tokens) / len(prompt_tokens))
    covered = [point for point in required_points
               if _normalise(point) and " " + _normalise(point) + " " in " " + normal_answer + " "]
    completeness = (100.0 if not required_points else
                    100.0 * len(covered) / len(required_points))

    format_ok = _format_check(answer_text, expected_format)
    if strict_ok is not None:
        format_ok = strict_ok and format_ok is not False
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
    # A high average cannot hide an explicit unmet requirement. This is a
    # contract pass/fail gate, not a general factuality score.
    if format_ok is False or citation_ok is False or len(covered) != len(required_points):
        passed = False
    if strict_ok is False:
        # Explicit machine-readable contract failures are decisive, not a
        # nearly-perfect lexical score hiding an invalid response.
        score = 0.0
    if exact_ok is not None:
        # The objective answer is decisive for this narrowly supported request.
        # Do not award a high correctness score for a wrong number or penalize
        # the correct one for having little lexical overlap with the prompt.
        score = 100.0 if exact_ok else 0.0
        passed = exact_ok and format_ok is not False and citation_ok is not False and len(covered) == len(required_points)

    return {
        "score": score,
        "passed": passed,
        "dimensions": dimensions,
        "checks": {
            "required_points_total": len(required_points),
            "required_points_covered": len(covered),
            "format": format_ok,
            "strict_json": strict_ok,
            "citations": citation_ok,
            "exact_arithmetic": exact_ok,
        },
        "limitations": [
            "Lexical relevance and required-point matching are approximate; missing explicit requirements fail the contract gate.",
            "Clarity is a simple length heuristic.",
            "This evaluator does not verify factual accuracy or detect hallucinations.",
        ],
    }



def evaluate_evidence_traceability(claims, sources):
    """Validate claim-to-source reference structure without judging truth.

    Claims use {"id", "text", "source_ids": [...]} and sources use
    {"id", "url"}. URLs are syntax-checked only; no network access or semantic
    claim verification is performed.
    """
    issues = []
    claim_rows = claims if isinstance(claims, (list, tuple)) else []
    source_rows = sources if isinstance(sources, (list, tuple)) else []
    if not isinstance(claims, (list, tuple)):
        issues.append({"code": "claims_must_be_list"})
    if not isinstance(sources, (list, tuple)):
        issues.append({"code": "sources_must_be_list"})

    claim_ids = set()
    source_ids = {}
    source_references = set()
    cited_claim_count = 0
    unknown_references = []
    invalid_sources = []
    malformed_claims = 0
    malformed_sources = 0

    if not claim_rows:
        issues.append({"code": "no_claims_provided"})

    for index, claim in enumerate(claim_rows):
        if not isinstance(claim, dict):
            malformed_claims += 1
            issues.append({"code": "malformed_claim", "claim_index": index})
            continue

        claim_id = str(claim.get("id") or "").strip()
        claim_text = str(claim.get("text") or "").strip()
        raw_refs = claim.get("source_ids", [])
        if not claim_id:
            issues.append({"code": "missing_claim_id", "claim_index": index})
        elif claim_id in claim_ids:
            issues.append({"code": "duplicate_claim_id", "claim_id": claim_id})
        claim_ids.add(claim_id) if claim_id else None

        if not claim_text:
            issues.append({"code": "empty_claim_text", "claim_id": claim_id or None})

        if not isinstance(raw_refs, (list, tuple)):
            issues.append({"code": "claim_source_ids_must_be_list", "claim_id": claim_id or None})
            raw_refs = []
        refs = []
        for raw_ref in raw_refs:
            ref_id = str(raw_ref or "").strip()
            if not ref_id:
                issues.append({"code": "empty_source_reference", "claim_id": claim_id or None})
                continue
            if ref_id in refs:
                issues.append({
                    "code": "duplicate_source_reference",
                    "claim_id": claim_id or None,
                    "source_id": ref_id,
                })
                continue
            refs.append(ref_id)
            source_references.add(ref_id)
        if refs:
            cited_claim_count += 1
        else:
            issues.append({"code": "claim_has_no_source", "claim_id": claim_id or None})

    for index, source in enumerate(source_rows):
        if not isinstance(source, dict):
            malformed_sources += 1
            issues.append({"code": "malformed_source", "source_index": index})
            continue

        source_id = str(source.get("id") or "").strip()
        source_url = str(source.get("url") or "").strip()
        if not source_id:
            issues.append({"code": "missing_source_id", "source_index": index})
            continue
        if source_id in source_ids:
            issues.append({"code": "duplicate_source_id", "source_id": source_id})
            continue

        url_valid = False
        try:
            parsed = urlparse(source_url)
            url_valid = (
                parsed.scheme in ("http", "https")
                and bool(parsed.netloc)
                and bool(parsed.hostname)
                and parsed.username is None and parsed.password is None
                and not any(char.isspace() for char in source_url)
            )
        except ValueError:
            url_valid = False

        excerpt = source.get("excerpt")
        source_ids[source_id] = {"url_valid": url_valid,
                                 "excerpt": excerpt if isinstance(excerpt, str) and len(excerpt) <= 100_000 else ""}
        if not url_valid:
            invalid_sources.append(source_id)
            issues.append({"code": "invalid_source_url", "source_id": source_id})

    known_references = set()
    for ref_id in sorted(source_references):
        if ref_id in source_ids:
            known_references.add(ref_id)
        else:
            unknown_references.append(ref_id)
            issues.append({"code": "unknown_source_reference", "source_id": ref_id})

    valid_reference_ids = {
        ref_id for ref_id in known_references if source_ids[ref_id]["url_valid"]
    }
    validly_cited_claims = 0
    quoted_claims_total = quoted_claims_verified = 0
    for claim in claim_rows:
        if not isinstance(claim, dict):
            continue
        refs = claim.get("source_ids", [])
        if not isinstance(refs, (list, tuple)):
            continue
        citation_verified=any(str(ref or "").strip() in valid_reference_ids for ref in refs)
        if "quote" in claim:
            quoted_claims_total += 1
            quote=claim.get("quote")
            if (isinstance(quote,str) and quote.strip() and len(quote)<=20_000
                    and any(quote in source_ids[ref_id]["excerpt"] for ref_id in
                            (str(ref or "").strip() for ref in refs) if ref_id in valid_reference_ids)):
                quoted_claims_verified += 1
            else:
                citation_verified=False
                issues.append({"code":"quote_not_in_cited_excerpt","claim_id":str(claim.get("id") or "")})
        if citation_verified:
            validly_cited_claims += 1

    total_claims = len(claim_rows)
    coverage = (100.0 * validly_cited_claims / total_claims) if total_claims else 0.0
    passed = bool(
        total_claims > 0
        and malformed_claims == 0
        and malformed_sources == 0
        and validly_cited_claims == total_claims
        and not unknown_references
        and not invalid_sources
        and quoted_claims_total == quoted_claims_verified
        and not any(item["code"] in (
            "missing_claim_id", "duplicate_claim_id", "empty_claim_text",
            "claim_source_ids_must_be_list", "empty_source_reference",
            "duplicate_source_reference", "claim_has_no_source",
            "missing_source_id", "duplicate_source_id",
        ) for item in issues)
    )

    referenced_source_ids = known_references
    orphan_source_ids = sorted(set(source_ids) - referenced_source_ids)
    return {
        "passed": passed,
        "coverage_score": round(coverage, 1),
        "metrics": {
            "claims_total": total_claims,
            "claims_with_valid_source": validly_cited_claims,
            "source_records_total": len(source_rows),
            "known_source_references": len(known_references),
            "unknown_source_references": len(unknown_references),
            "invalid_source_urls": len(invalid_sources),
            "orphan_source_records": len(orphan_source_ids),
            "quoted_claims_total": quoted_claims_total,
            "quoted_claims_verified": quoted_claims_verified,
        },
        "unknown_source_ids": unknown_references,
        "invalid_source_ids": invalid_sources,
        "orphan_source_ids": orphan_source_ids,
        "issues": issues,
        "limitations": [
            "URL syntax is checked, but sources are not fetched or authenticated.",
            "A valid source URL does not prove that the source supports its claim.",
            "When an explicit quote is supplied, only its exact presence in a cited supplied excerpt is checked.",
            "This evaluator does not verify factual accuracy or detect contradictions.",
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
