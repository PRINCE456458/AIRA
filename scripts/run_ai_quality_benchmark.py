"""Run a small, deterministic offline quality benchmark and write JSON."""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ai_quality_eval import (
    compare_answer_consistency, evaluate_answer, evaluate_evidence_traceability,
)


CASES = [
    {
        "id": "clear_explanation",
        "prompt": "Explain a Python for loop simply",
        "answer": "A Python for loop repeats instructions for each item in a sequence.",
        "required_points": ["for loop", "repeats instructions"],
        "expected_format": None,
        "expected_pass": True,
    },
    {
        "id": "missing_required_coverage",
        "prompt": "Explain Python loops and mention while loop",
        "answer": "A for loop repeats instructions over a sequence.",
        "required_points": ["for loop", "while loop"],
        "expected_format": None,
        "expected_pass": False,
    },
    {
        "id": "invalid_requested_json",
        "prompt": "Return a JSON object with an ok field",
        "answer": "Here is your result: {ok: true}",
        "required_points": [],
        "expected_format": "json",
        "expected_pass": False,
    },
    {
        "id": "missing_citation",
        "prompt": "Summarize the research result",
        "answer": "The study reports a clear result.",
        "required_points": [],
        "require_citations": True,
        "expected_pass": False,
    },
    {
        "id": "strict_json_wrong_named_key",
        "prompt": "Return JSON only with exactly three keys: a, b, and c.",
        "answer": '{"a": 1, "b": 2, "wrong": 3}',
        "required_points": [],
        "expected_pass": False,
    },
    {
        "id": "strict_json_correct_named_keys",
        "prompt": "Return JSON object only with exactly three keys: a, b, and c.",
        "answer": '{"a": 1, "b": 2, "c": 3}',
        "required_points": [],
        "expected_pass": True,
    },
    {
        "id": "duplicate_json_key",
        "prompt": "Return JSON",
        "answer": '{"ok": false, "ok": true}',
        "required_points": [],
        "expected_format": "json",
        "expected_pass": False,
    },
    {
        "id": "unclosed_code_fence",
        "prompt": "Return code",
        "answer": "```python\nprint(1)",
        "required_points": [],
        "expected_format": "code",
        "expected_pass": False,
    },
    {
        "id": "required_point_substring_game",
        "prompt": "Explain a for loop",
        "answer": "Before loop",
        "required_points": ["for loop"],
        "passing_score": 0,
        "expected_pass": False,
    },
    {
        "id": "empty_output",
        "prompt": "Explain the requested concept",
        "answer": "",
        "required_points": ["main concept"],
        "expected_pass": False,
    },
]

EVIDENCE_CASES = [
    {
        "id": "claim_with_known_source",
        "claims": [
            {"id": "claim-1", "text": "Python documentation is available online.", "source_ids": ["source-1"]}
        ],
        "sources": [{"id": "source-1", "url": "https://docs.python.org/3/"}],
        "expected_pass": True,
    },
    {
        "id": "quoted_claim_wrong_excerpt",
        "claims": [{"id":"claim-1","text":"Report says the temperature is stable.","quote":"The temperature is stable.","source_ids":["source-1"]}],
        "sources": [{"id":"source-1","url":"https://example.invalid/source","excerpt":"The temperature changed."}],
        "expected_pass": False,
    },
    {
        "id": "quoted_claim_correct_excerpt",
        "claims": [{"id":"claim-1","text":"Report says the temperature is stable.","quote":"The temperature is stable.","source_ids":["source-1"]}],
        "sources": [{"id":"source-1","url":"https://example.invalid/source","excerpt":"The temperature is stable."}],
        "expected_pass": True,
    },
    {
        "id": "claim_with_unknown_source",
        "claims": [
            {"id": "claim-2", "text": "An unsupported factual statement.", "source_ids": ["missing-source"]}
        ],
        "sources": [{"id": "source-1", "url": "https://example.com/source"}],
        "expected_pass": False,
    },
]


def evaluate_quality_gates(results, consistency_checks, evidence_checks=()):
    """Apply fixed quality thresholds to deterministic benchmark fixtures."""
    by_id = {item.get("id"): item for item in results}

    clear = by_id.get("clear_explanation")
    missing = by_id.get("missing_required_coverage")
    invalid_json = by_id.get("invalid_requested_json")
    citation = by_id.get("missing_citation")
    empty = by_id.get("empty_output")

    gates = [
        {
            "id": "clear_explanation_minimum_score",
            "passed": bool(clear and clear.get("passed") and clear.get("score", 0) >= 80),
            "threshold": "score >= 80 and passed",
            "observed_score": clear.get("score") if clear else None,
        },
        {
            "id": "missing_required_point_is_rejected",
            "passed": bool(
                missing and not missing.get("passed")
                and missing.get("dimensions", {}).get("completeness", 100) < 100
            ),
            "threshold": "must fail with completeness < 100",
            "observed_score": missing.get("score") if missing else None,
        },
        {
            "id": "invalid_json_is_rejected",
            "passed": bool(
                invalid_json and not invalid_json.get("passed")
                and invalid_json.get("checks", {}).get("format") is False
            ),
            "threshold": "must fail format check",
            "observed_score": invalid_json.get("score") if invalid_json else None,
        },
        {
            "id": "missing_citation_is_rejected",
            "passed": bool(
                citation and not citation.get("passed")
                and citation.get("checks", {}).get("citations") is False
            ),
            "threshold": "must fail citation check",
            "observed_score": citation.get("score") if citation else None,
        },
        {
            "id": "empty_answer_scores_zero",
            "passed": bool(empty and empty.get("score") == 0 and not empty.get("passed")),
            "threshold": "score == 0 and not passed",
            "observed_score": empty.get("score") if empty else None,
        },
    ]

    similar = consistency_checks[0] if len(consistency_checks) > 0 else None
    different = consistency_checks[1] if len(consistency_checks) > 1 else None
    unicode_distinction = consistency_checks[2] if len(consistency_checks) > 2 else None
    gates.extend([
        {
            "id": "matching_answers_minimum_similarity",
            "passed": bool(similar and similar.get("passed") and similar.get("score", 0) >= 65),
            "threshold": "similarity >= 65 and passed",
            "observed_score": similar.get("score") if similar else None,
        },
        {
            "id": "unrelated_answers_maximum_similarity",
            "passed": bool(different and not different.get("passed") and different.get("score", 100) <= 20),
            "threshold": "similarity <= 20 and not passed",
            "observed_score": different.get("score") if different else None,
        },
        {
            "id": "unicode_combining_marks_remain_distinct",
            "passed": bool(
                unicode_distinction
                and not unicode_distinction.get("passed")
                and unicode_distinction.get("score", 100) <= 20
            ),
            "threshold": "different Indic vowel marks must not collapse to the same token",
            "observed_score": unicode_distinction.get("score") if unicode_distinction else None,
        },
    ])

    if evidence_checks:
        known_source_case = next(
            (item for item in evidence_checks if item.get("id") == "claim_with_known_source"),
            None,
        )
        unknown_source_case = next(
            (item for item in evidence_checks if item.get("id") == "claim_with_unknown_source"),
            None,
        )
        gates.extend([
            {
                "id": "known_source_reference_is_accepted",
                "passed": bool(known_source_case and known_source_case.get("expectation_met")),
                "threshold": "a claim citing a known HTTP(S) source passes structural validation",
                "observed_coverage": (
                    known_source_case.get("coverage_score") if known_source_case else None
                ),
            },
            {
                "id": "unknown_source_reference_is_rejected",
                "passed": bool(
                    unknown_source_case
                    and not unknown_source_case.get("passed")
                    and "missing-source" in unknown_source_case.get("unknown_source_ids", [])
                ),
                "threshold": "unknown source IDs must fail structural validation",
                "observed_coverage": (
                    unknown_source_case.get("coverage_score") if unknown_source_case else None
                ),
            },
        ])
    return gates


def main():
    results = []
    mismatches = []
    for case in CASES:
        case = dict(case)
        expected = case.pop("expected_pass")
        case_id = case.pop("id")
        result = evaluate_answer(**case)
        matches = result["passed"] is expected
        results.append({
            "id": case_id,
            "expected_pass": expected,
            "expectation_met": matches,
            **result,
        })
        if not matches:
            mismatches.append(case_id)

    consistency_checks = [
        compare_answer_consistency(
            "A Python loop repeats instructions for each item.",
            "A Python loop repeats instructions for every item.",
        ),
        compare_answer_consistency(
            "A Python loop repeats instructions.",
            "A database stores records and supports queries.",
        ),
        compare_answer_consistency("किताब", "कुताब"),
    ]
    consistency_summary = {
        "comparisons": len(consistency_checks),
        "average_similarity": round(
            sum(item["score"] for item in consistency_checks) / len(consistency_checks), 1
        ),
        "expected_outcomes_met": (
            consistency_checks[0]["passed"]
            and not consistency_checks[1]["passed"]
            and not consistency_checks[2]["passed"]
        ),
        "limitations": consistency_checks[0]["limitations"],
    }

    evidence_results = []
    evidence_mismatches = []
    for case in EVIDENCE_CASES:
        case = dict(case)
        expected = case.pop("expected_pass")
        case_id = case.pop("id")
        result = evaluate_evidence_traceability(**case)
        matches = result["passed"] is expected
        evidence_results.append({
            "id": case_id,
            "expected_pass": expected,
            "expectation_met": matches,
            **result,
        })
        if not matches:
            evidence_mismatches.append(case_id)

    quality_gates = evaluate_quality_gates(results, consistency_checks, evidence_results)
    gate_failures = [item["id"] for item in quality_gates if not item["passed"]]

    report = {
        "benchmark": "AIRA offline answer quality",
        "version": 5,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "mode": "offline deterministic fixtures; no provider calls",
        "summary": {
            "cases": len(results),
            "expectations_met": len(results) - len(mismatches),
            "expectation_mismatches": len(mismatches),
            "average_score": round(
                sum(item["score"] for item in results) / len(results), 1
            ),
            "quality_gates": len(quality_gates),
            "quality_gates_passed": len(quality_gates) - len(gate_failures),
            "quality_gate_failures": len(gate_failures),
            "evidence_cases": len(evidence_results),
            "evidence_expectations_met": len(evidence_results) - len(evidence_mismatches),
            "evidence_expectation_mismatches": len(evidence_mismatches),
        },
        "cases": results,
        "consistency": consistency_summary,
        "evidence_traceability": {
            "cases": evidence_results,
            "expected_outcomes_met": not evidence_mismatches,
            "limitations": [
                "Source URLs are syntax-checked only and are not fetched.",
                "A valid URL does not prove a source supports its claim.",
                "This check does not verify truth or detect semantic contradictions.",
            ],
        },
        "quality_gates": quality_gates,
        "limitations": [
            "Synthetic fixtures do not measure live model quality.",
            "The score is heuristic and is not proof of factual accuracy.",
            "Citation presence is checked, not citation validity.",
            "Evidence traceability validates reference structure, not claim truth.",
        ],
    }



    output = ROOT / "artifacts" / "ai-quality-report.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report["summary"], indent=2))
    print(f"Report written to {output.relative_to(ROOT)}")
    if (
        mismatches
        or evidence_mismatches
        or not consistency_summary["expected_outcomes_met"]
        or gate_failures
    ):
        failures = mismatches + evidence_mismatches + gate_failures
        print("Unexpected benchmark outcomes: " + ", ".join(failures), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
