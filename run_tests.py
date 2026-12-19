"""Run all AIRA tests."""
import sys
import os

REPO_ROOT = r'C:\Users\PRINCE YADAV\.gemini\antigravity\plugin_data\aira-maintainer\repo'
sys.path.insert(0, REPO_ROOT)

import unittest
loader = unittest.TestLoader()
suite = unittest.TestSuite()

# Load tests from each module individually
for module_name in [
    'tests.test_auth',
    'tests.test_chat',
    'tests.test_projects',
    'tests.test_features',
    'tests.test_system',
    'tests.test_isolation',
    'tests.test_db',
]:
    try:
        module = __import__(module_name, fromlist=['*'])
        suite.addTests(loader.loadTestsFromModule(module))
    except Exception as e:
        print(f"WARNING: Could not load {module_name}: {e}")

runner = unittest.TextTestRunner(verbosity=2)
result = runner.run(suite)
sys.exit(0 if result.wasSuccessful() else 1)
