"""Tests for the deterministic offline quality gates used by CI."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.run_ai_quality_benchmark import evaluate_quality_gates


class AIQualityGateTests(unittest.TestCase):
    def setUp(self):
        self.results = [
            {"id": "clear_explanation", "score": 90.0, "passed": True},
            {
                "id": "missing_required_coverage",
                "score": 66.7,
                "passed": False,
                "dimensions": {"completeness": 50.0},
            },
            {
                "id": "invalid_requested_json",
                "score": 55.0,
                "passed": False,
                "checks": {"format": False},
            },
            {
                "id": "missing_citation",
                "score": 58.3,
                "passed": False,
                "checks": {"citations": False},
            },
            {"id": "empty_output", "score": 0.0, "passed": False},
        ]
        self.consistency = [
            {"score": 71.4, "passed": True},
            {"score": 0.0, "passed": False},
            {"score": 0.0, "passed": False},
        ]

    def test_all_expected_quality_gates_pass(self):
        gates = evaluate_quality_gates(self.results, self.consistency)
        self.assertEqual(len(gates), 8)
        self.assertTrue(all(gate["passed"] for gate in gates))

    def test_clear_answer_below_minimum_score_fails_gate(self):
        self.results[0]["score"] = 79.9
        gates = evaluate_quality_gates(self.results, self.consistency)
        self.assertFalse(gates[0]["passed"])

    def test_required_point_json_and_citation_guards_cannot_regress(self):
        self.results[1]["passed"] = True
        self.results[2]["checks"]["format"] = True
        self.results[3]["checks"]["citations"] = True
        gates = evaluate_quality_gates(self.results, self.consistency)
        self.assertFalse(gates[1]["passed"])
        self.assertFalse(gates[2]["passed"])
        self.assertFalse(gates[3]["passed"])

    def test_empty_answer_must_keep_zero_score(self):
        self.results[4]["score"] = 0.1
        gates = evaluate_quality_gates(self.results, self.consistency)
        self.assertFalse(gates[4]["passed"])


    def test_unicode_mark_distinction_is_a_required_quality_gate(self):
        self.consistency[2]["score"] = 100.0
        self.consistency[2]["passed"] = True
        gates = evaluate_quality_gates(self.results, self.consistency)
        self.assertFalse(gates[7]["passed"])


    def test_evidence_traceability_gates_accept_known_and_reject_unknown_sources(self):
        evidence = [
            {
                "id": "claim_with_known_source",
                "expectation_met": True,
                "coverage_score": 100.0,
                "passed": True,
                "unknown_source_ids": [],
            },
            {
                "id": "claim_with_unknown_source",
                "expectation_met": True,
                "coverage_score": 0.0,
                "passed": False,
                "unknown_source_ids": ["missing-source"],
            },
        ]
        gates = evaluate_quality_gates(self.results, self.consistency, evidence)
        self.assertEqual(len(gates), 10)
        self.assertTrue(gates[8]["passed"])
        self.assertTrue(gates[9]["passed"])

    def test_evidence_gate_fails_when_unknown_source_is_accepted(self):
        evidence = [
            {
                "id": "claim_with_known_source",
                "expectation_met": True,
                "coverage_score": 100.0,
                "passed": True,
                "unknown_source_ids": [],
            },
            {
                "id": "claim_with_unknown_source",
                "expectation_met": False,
                "coverage_score": 100.0,
                "passed": True,
                "unknown_source_ids": [],
            },
        ]
        gates = evaluate_quality_gates(self.results, self.consistency, evidence)
        self.assertFalse(gates[9]["passed"])

    def test_consistency_thresholds_detect_both_directions_of_drift(self):
        self.consistency[0]["score"] = 64.9
        self.consistency[1]["score"] = 20.1
        gates = evaluate_quality_gates(self.results, self.consistency)
        self.assertFalse(gates[5]["passed"])
        self.assertFalse(gates[6]["passed"])


if __name__ == "__main__":
    unittest.main()
