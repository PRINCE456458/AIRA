"""Regression checks for AIRA's offline service-worker asset manifest."""
import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SERVICE_WORKER = ROOT / "public" / "service-worker.js"
OFFLINE_WORKSPACE = ROOT / "public" / "static" / "offline-workspace.js"


def read_manifest():
    source = SERVICE_WORKER.read_text(encoding="utf-8")
    match = re.search(r"const CORE_URLS = \[(.*?)\];", source, re.DOTALL)
    if not match:
        raise AssertionError("CORE_URLS array was not found in service-worker.js")
    return re.findall(r"""["']([^"'\n]+)["']""", match.group(1))


class OfflineAssetManifestTests(unittest.TestCase):
    def test_offline_workspace_expected_count_matches_service_worker(self):
        source = OFFLINE_WORKSPACE.read_text(encoding="utf-8")
        match = re.search(r"const EXPECTED_ASSETS = (\d+);", source)
        self.assertIsNotNone(match, "EXPECTED_ASSETS constant was not found")
        self.assertEqual(
            int(match.group(1)),
            len(read_manifest()),
            "Update EXPECTED_ASSETS when CORE_URLS changes.",
        )

    def test_precache_covers_all_exact_workspace_assets(self):
        from scripts.sync_offline_manifest import workspace_assets
        missing = set(workspace_assets()) - set(read_manifest())
        self.assertEqual(missing, set(), "Run scripts/sync_offline_manifest.py: " + ", ".join(sorted(missing)))

    def test_service_worker_manifest_has_no_duplicate_urls(self):
        urls = read_manifest()
        self.assertEqual(len(urls), len(set(urls)), "CORE_URLS contains duplicate entries")

    def test_every_static_manifest_asset_exists(self):
        missing = []
        for url in read_manifest():
            path = url.split("?", 1)[0]
            if path in ("/", "/chat"):
                continue
            local_file = ROOT / "public" / path.lstrip("/")
            if not local_file.is_file():
                missing.append(path)
        self.assertEqual(missing, [], "Missing cached static assets: " + ", ".join(missing))


if __name__ == "__main__":
    unittest.main()
