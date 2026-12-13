"""Run a small, deterministic offline quality benchmark and write JSON."""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ai_quality_eval import compare_answer_consistency, evaluate_answer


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
        "id": "empty_output",
        "prompt": "Explain the requested concept",
        "answer": "",
        "required_points": ["main concept"],
        "expected_pass": False,
    },
]


def evaluate_quality_gates(results, consistency_checks):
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

    quality_gates = evaluate_quality_gates(results, consistency_checks)
    gate_failures = [item["id"] for item in quality_gates if not item["passed"]]

    report = {
        "benchmark": "AIRA offline answer quality",
        "version": 3,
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
        },
        "cases": results,
        "consistency": consistency_summary,
        "quality_gates": quality_gates,
        "limitations": [
            "Synthetic fixtures do not measure live model quality.",
            "The score is heuristic and is not proof of factual accuracy.",
            "Citation presence is checked, not citation validity.",
        ],
    }



    output = ROOT / "artifacts" / "ai-quality-report.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report["summary"], indent=2))
    print(f"Report written to {output.relative_to(ROOT)}")
    if mismatches or not consistency_summary["expected_outcomes_met"] or gate_failures:
        failures = mismatches + gate_failures
        print("Unexpected benchmark outcomes: " + ", ".join(failures), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
