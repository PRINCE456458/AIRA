"""Tests for AIRA's deterministic offline answer-quality evaluator."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from ai_quality_eval import compare_answer_consistency, evaluate_answer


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


    def test_consistency_scores_matching_answers(self):
        result = compare_answer_consistency(
            "Python loops repeat instructions over a sequence.",
            "Python loops repeat instructions over a sequence.",
        )
        self.assertEqual(result["score"], 100.0)
        self.assertTrue(result["passed"])

    def test_consistency_detects_major_lexical_drift(self):
        result = compare_answer_consistency(
            "Python loops repeat instructions over a sequence.",
            "Databases store records and support queries.",
        )
        self.assertLess(result["score"], 20.0)
        self.assertFalse(result["passed"])

    def test_consistency_does_not_treat_empty_answers_as_consistent(self):
        result = compare_answer_consistency("", "")
        self.assertFalse(result["passed"])
        self.assertEqual(result["score"], 0.0)

    def test_consistency_discloses_semantic_and_factuality_limits(self):
        result = compare_answer_consistency(
            "The result is 42.", "The answer equals 42."
        )
        self.assertTrue(any("not semantic equivalence" in item
                            for item in result["limitations"]))
        self.assertTrue(any("factual accuracy" in item
                            for item in result["limitations"]))


    def test_unicode_hindi_text_is_tokenized_for_relevance(self):
        result = evaluate_answer(
            "पायथन लूप कैसे काम करता है",
            "पायथन लूप निर्देशों को दोहराता है",
        )
        self.assertGreater(result["dimensions"]["relevance"], 0)

    def test_unicode_consistency_handles_hindi_and_accented_words(self):
        result = compare_answer_consistency(
            "पायथन लूप निर्देश दोहराता है café",
            "पायथन लूप निर्देश दोहराता है café",
        )
        self.assertEqual(result["score"], 100.0)
        self.assertTrue(result["passed"])

    def test_unicode_consistency_preserves_hindi_vowel_marks(self):
        result = compare_answer_consistency("किताब", "कुताब")
        self.assertEqual(result["score"], 0.0)
        self.assertFalse(result["passed"])

    def test_unicode_normalization_matches_decomposed_accents(self):
        result = compare_answer_consistency("café", "cafe\\u0301")
        self.assertEqual(result["score"], 100.0)
        self.assertTrue(result["passed"])

    def test_required_point_matching_preserves_indic_script_marks(self):
        result = evaluate_answer(
            "किताब का अर्थ बताइए",
            "किताब पढ़ने की एक पुस्तक है।",
            required_points=("किताब",),
        )
        self.assertEqual(result["checks"]["required_points_covered"], 1)


if __name__ == "__main__":
    unittest.main()
