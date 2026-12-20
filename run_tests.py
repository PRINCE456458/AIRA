"""Run the complete AIRA test suite from any machine."""

import os
import sys
import unittest

REPO_ROOT = os.path.dirname(os.path.abspath(__file__))

if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)


def run_tests():
    """Discover and execute every test module in the tests directory."""

    loader = unittest.TestLoader()

    suite = loader.discover(
        start_dir=os.path.join(REPO_ROOT, "tests"),
        pattern="test_*.py",
        top_level_dir=REPO_ROOT,
    )

    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)

    return result.wasSuccessful()


if __name__ == "__main__":
    sys.exit(0 if run_tests() else 1)
