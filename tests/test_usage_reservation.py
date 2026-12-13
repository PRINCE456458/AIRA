"""Offline tests for atomic daily usage reservations."""
import sqlite3
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app as aira


class UsageReservationTests(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.execute("CREATE TABLE usage (day TEXT, who TEXT, count INTEGER, PRIMARY KEY(day, who))")
        self.conn.execute("CREATE TABLE hits (key TEXT, ts REAL)")
        self.patches = [
            patch.object(aira, "db", return_value=self.conn),
            patch.object(aira, "today", return_value="2026-12-13"),
            patch.object(aira.CFG, "per_minute", 8),
            patch.object(aira.CFG, "global_day", 5),
        ]
        for item in self.patches:
            item.start()
            self.addCleanup(item.stop)
        self.addCleanup(self.conn.close)

    def test_reservation_increments_user_and_global_counters_together(self):
        with patch.object(aira.CFG, "per_day", 3):
            allowed, reason, left = aira.reserve("u1")
        self.assertTrue(allowed)
        self.assertEqual(reason, "")
        self.assertEqual(left, 2)
        self.assertEqual(self.conn.execute("SELECT count FROM usage WHERE who='u1'").fetchone()[0], 1)
        self.assertEqual(self.conn.execute("SELECT count FROM usage WHERE who='*'").fetchone()[0], 1)
        self.assertEqual(self.conn.execute("SELECT COUNT(*) FROM hits").fetchone()[0], 1)

    def test_user_limit_rejects_without_incrementing_global_counter(self):
        self.conn.executemany("INSERT INTO usage VALUES (?, ?, ?)", [
            ("2026-12-13", "u1", 3), ("2026-12-13", "*", 3),
        ])
        with patch.object(aira.CFG, "per_day", 3):
            allowed, reason, left = aira.reserve("u1")
        self.assertFalse(allowed)
        self.assertIn("used all 3", reason)
        self.assertEqual(left, 0)
        self.assertEqual(self.conn.execute("SELECT count FROM usage WHERE who='*'").fetchone()[0], 3)

    def test_global_limit_rejects_without_incrementing_user_counter(self):
        self.conn.executemany("INSERT INTO usage VALUES (?, ?, ?)", [
            ("2026-12-13", "u1", 1), ("2026-12-13", "*", 5),
        ])
        with patch.object(aira.CFG, "per_day", 3):
            allowed, reason, left = aira.reserve("u1")
        self.assertFalse(allowed)
        self.assertIn("free limit for everyone", reason)
        self.assertEqual(left, 0)
        self.assertEqual(self.conn.execute("SELECT count FROM usage WHERE who='u1'").fetchone()[0], 1)

    def test_image_reservation_does_not_touch_global_counter(self):
        with patch.object(aira.CFG, "per_day", 2):
            allowed, reason, left = aira.reserve("u1|img", per_day=2, count_global=False)
        self.assertTrue(allowed)
        self.assertEqual(left, 1)
        self.assertIsNone(self.conn.execute("SELECT count FROM usage WHERE who='*'").fetchone())
        self.assertEqual(self.conn.execute("SELECT count FROM usage WHERE who='u1|img'").fetchone()[0], 1)

    def test_per_minute_limit_stops_before_reserving_daily_usage(self):
        self.conn.executemany("INSERT INTO hits VALUES (?, ?)", [
            ("min:u1", 1000.0 + i) for i in range(8)
        ])
        with patch.object(aira.time, "time", return_value=2000.0):
            allowed, reason, left = aira.reserve("u1")
        self.assertFalse(allowed)
        self.assertIn("sending messages very fast", reason)
        self.assertIsNone(left)
        self.assertIsNone(self.conn.execute("SELECT count FROM usage WHERE who='u1'").fetchone())


if __name__ == "__main__":
    unittest.main()
