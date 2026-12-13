"""Tests for deterministic evidence-reference traceability checks."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from ai_quality_eval import evaluate_evidence_traceability


class EvidenceTraceabilityTests(unittest.TestCase):
    def test_fully_referenced_claims_with_http_sources_pass(self):
        result = evaluate_evidence_traceability(
            [
                {"id": "claim-1", "text": "Python is a programming language.", "source_ids": ["src-1"]},
                {"id": "claim-2", "text": "Python supports functions.", "source_ids": ["src-1", "src-2"]},
            ],
            [
                {"id": "src-1", "url": "https://docs.python.org/3/"},
                {"id": "src-2", "url": "https://peps.python.org/"},
            ],
        )
        self.assertTrue(result["passed"])
        self.assertEqual(result["coverage_score"], 100.0)
        self.assertEqual(result["metrics"]["claims_with_valid_source"], 2)

    def test_uncited_claim_is_reported_and_fails(self):
        result = evaluate_evidence_traceability(
            [
                {"id": "claim-1", "text": "A factual statement.", "source_ids": []},
            ],
            [{"id": "src-1", "url": "https://example.com/source"}],
        )
        self.assertFalse(result["passed"])
        self.assertEqual(result["coverage_score"], 0.0)
        self.assertIn("claim_has_no_source", [item["code"] for item in result["issues"]])

    def test_unknown_source_reference_is_not_accepted(self):
        result = evaluate_evidence_traceability(
            [{"id": "claim-1", "text": "A factual statement.", "source_ids": ["missing"]}],
            [{"id": "src-1", "url": "https://example.com/source"}],
        )
        self.assertFalse(result["passed"])
        self.assertEqual(result["unknown_source_ids"], ["missing"])

    def test_invalid_or_non_http_source_url_is_rejected(self):
        result = evaluate_evidence_traceability(
            [{"id": "claim-1", "text": "A factual statement.", "source_ids": ["src-1"]}],
            [{"id": "src-1", "url": "javascript:alert(1)"}],
        )
        self.assertFalse(result["passed"])
        self.assertEqual(result["invalid_source_ids"], ["src-1"])

    def test_duplicate_claim_and_source_ids_are_rejected(self):
        result = evaluate_evidence_traceability(
            [
                {"id": "claim-1", "text": "First statement.", "source_ids": ["src-1"]},
                {"id": "claim-1", "text": "Second statement.", "source_ids": ["src-1"]},
            ],
            [
                {"id": "src-1", "url": "https://example.com/one"},
                {"id": "src-1", "url": "https://example.com/two"},
            ],
        )
        self.assertFalse(result["passed"])
        codes = [item["code"] for item in result["issues"]]
        self.assertIn("duplicate_claim_id", codes)
        self.assertIn("duplicate_source_id", codes)

    def test_malformed_records_fail_closed(self):
        result = evaluate_evidence_traceability(
            [None, {"id": "claim-2", "text": "", "source_ids": "src-1"}],
            [None],
        )
        self.assertFalse(result["passed"])
        codes = [item["code"] for item in result["issues"]]
        self.assertIn("malformed_claim", codes)
        self.assertIn("malformed_source", codes)
        self.assertIn("empty_claim_text", codes)
        self.assertIn("claims_source_ids_must_be_list", codes)

    def test_empty_input_does_not_pass_vacuously(self):
        result = evaluate_evidence_traceability([], [])
        self.assertFalse(result["passed"])
        self.assertIn("no_claims_provided", [item["code"] for item in result["issues"]])

    def test_unreferenced_source_is_reported_without_failing_claim_coverage(self):
        result = evaluate_evidence_traceability(
            [{"id": "claim-1", "text": "A factual statement.", "source_ids": ["src-1"]}],
            [
                {"id": "src-1", "url": "https://example.com/used"},
                {"id": "src-2", "url": "https://example.com/unused"},
            ],
        )
        self.assertTrue(result["passed"])
        self.assertEqual(result["orphan_source_ids"], ["src-2"])

    def test_valid_url_does_not_claim_semantic_evidence_verification(self):
        result = evaluate_evidence_traceability(
            [{"id": "claim-1", "text": "An unsupported assertion.", "source_ids": ["src-1"]}],
            [{"id": "src-1", "url": "https://example.com/irrelevant"}],
        )
        self.assertTrue(result["passed"])
        self.assertTrue(any("does not prove" in item for item in result["limitations"]))


if __name__ == "__main__":
    unittest.main()
