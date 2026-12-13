"""Tests for AIRA's deterministic offline answer-quality evaluator."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from ai_quality_eval import evaluate_answer


class AnswerQualityEvaluatorTests(unittest.TestCase):
    def test_scores_relevance_and_required_point_coverage(self):
        result = evaluate_answer(
            "Explain Python loops",
            "Python loops repeat instructions. A for loop iterates over a sequence.",
            required_points=("for loop", "repeat instructions"),
        )
        self.assertEqual(result["checks"]["required_points_covered"], 2)
        self.assertGreaterEqual(result["dimensions"]["relevance"], 50)
        self.assertTrue(result["passed"])

    def test_missing_required_point_reduces_completeness(self):
        result = evaluate_answer(
            "Explain Python loops",
            "Python loops repeat instructions.",
            required_points=("for loop", "while loop"),
        )
        self.assertEqual(result["dimensions"]["completeness"], 0.0)
        self.assertFalse(result["passed"])

    def test_bullet_format_is_checked(self):
        good = evaluate_answer("List benefits", "- Fast\n- Simple", expected_format="bullets")
        bad = evaluate_answer("List benefits", "Fast and simple.", expected_format="bullets")
        self.assertTrue(good["checks"]["format"])
        self.assertFalse(bad["checks"]["format"])
        self.assertFalse(bad["passed"])

    def test_json_format_accepts_plain_and_fenced_json(self):
        plain = evaluate_answer("Return JSON", '{"ok": true}', expected_format="json")
        fenced = evaluate_answer(
            "Return JSON", chr(96) * 3 + "json\n" + '{"ok": true}\n' + chr(96) * 3,
            expected_format="json",
        )
        self.assertTrue(plain["checks"]["format"])
        self.assertTrue(fenced["checks"]["format"])

    def test_citation_requirement_is_enforced(self):
        missing = evaluate_answer("Research this", "The result is clear.", require_citations=True)
        present = evaluate_answer("Research this", "The result is clear [1].", require_citations=True)
        self.assertFalse(missing["checks"]["citations"])
        self.assertTrue(present["checks"]["citations"])
        self.assertFalse(missing["passed"])

    def test_empty_answer_fails(self):
        result = evaluate_answer("Explain loops", "")
        self.assertFalse(result["passed"])
        self.assertEqual(result["score"], 0.0)

    def test_unsupported_format_is_rejected(self):
        with self.assertRaises(ValueError):
            evaluate_answer("Task", "Answer", expected_format="audio")

    def test_report_discloses_factual_accuracy_limit(self):
        result = evaluate_answer("Explain a fact", "A concise answer.")
        self.assertTrue(any("factual accuracy" in item for item in result["limitations"]))


if __name__ == "__main__":
    unittest.main()
