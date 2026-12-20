"""Run the complete AIRA unittest suite with standard discovery.

Run from any working directory with: python run_tests.py
Import/discovery failures are reported by unittest and cause a non-zero exit.
"""
from __future__ import annotations

import sys
from pathlib import Path
import unittest


REPO_ROOT = Path(__file__).resolve().parent
TESTS_DIR = REPO_ROOT / "tests"


def main() -> int:
    if not TESTS_DIR.is_dir():
        print(f"ERROR: test directory not found: {TESTS_DIR}", file=sys.stderr)
        return 2

    loader = unittest.TestLoader()
    suite = loader.discover(
        start_dir=str(TESTS_DIR),
        pattern="test_*.py",
        top_level_dir=str(REPO_ROOT),
    )

    # unittest discovery records import failures as failed tests. Keep this
    # explicit check so a future loader change cannot silently hide them.
    if loader.errors:
        print("ERROR: one or more test modules could not be imported:", file=sys.stderr)
        for error in loader.errors:
            print(error, file=sys.stderr)

    result = unittest.TextTestRunner(verbosity=2).run(suite)
    return 0 if result.wasSuccessful() and not loader.errors else 1


if __name__ == "__main__":
    raise SystemExit(main())
