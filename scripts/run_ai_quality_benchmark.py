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
    ]
    consistency_summary = {
        "comparisons": len(consistency_checks),
        "average_similarity": round(
            sum(item["score"] for item in consistency_checks) / len(consistency_checks), 1
        ),
        "expected_outcomes_met": (
            consistency_checks[0]["passed"] and not consistency_checks[1]["passed"]
        ),
        "limitations": consistency_checks[0]["limitations"],
    }

    report = {
        "benchmark": "AIRA offline answer quality",
        "version": 1,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "mode": "offline deterministic fixtures; no provider calls",
        "summary": {
            "cases": len(results),
            "expectations_met": len(results) - len(mismatches),
            "expectation_mismatches": len(mismatches),
            "average_score": round(
                sum(item["score"] for item in results) / len(results), 1
            ),
        },
        "cases": results,
        "consistency": consistency_summary,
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
    if mismatches or not consistency_summary["expected_outcomes_met"]:
        print("Unexpected benchmark outcomes: " + ", ".join(mismatches), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
