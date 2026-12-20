"""Static contract tests for AIRA's five-section navigation.

These tests guard the UI-only information architecture: existing modules remain
registered and discoverable, while only five primary entries are shown.
"""
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
DASHBOARD = (ROOT / "public" / "static" / "dashboard.js").read_text(encoding="utf-8")
ROUTE_ENTRY = (ROOT / "public" / "static" / "route-entry.js").read_text(encoding="utf-8")
INDEX = (ROOT / "pages" / "index.html").read_text(encoding="utf-8")


def _section(source, start_marker, end_marker):
    start = source.index(start_marker)
    end = source.index(end_marker, start)
    return source[start:end]


def _ids(section):
    return re.findall(r'\["([a-z0-9-]+)",\s*"[^"]+",\s*"i-[a-z]+"\]', section)


class NavigationContractTests(unittest.TestCase):
    def test_primary_navigation_has_exactly_five_sections(self):
        section = _section(DASHBOARD, "  const NAV = [", "  const VIEWS = {};")
        self.assertEqual(_ids(section), ["chat", "knowledge-hub", "projects", "create", "settings"])

    def test_every_original_module_remains_in_the_route_registry_source(self):
        section = _section(DASHBOARD, "  const ALL_NAV = [", "  const NAV = [")
        ids = set(_ids(section))
        expected = {
            "home", "chat", "projects", "write", "image", "voice", "files", "builder",
            "codelab", "repair", "research", "docs", "datastudio", "planner", "agents", "life",
            "calendar", "opportunities", "tasks", "reminders", "expenses", "library", "memory",
            "team", "cloudsync", "offline", "toolbox", "vision", "hologram", "knowledge",
            "simulab", "digitaltwin", "guardian", "sentinel", "settings", "backup", "pro", "help",
        }
        self.assertTrue(expected.issubset(ids), "Original module ids missing: " + repr(sorted(expected - ids)))
        self.assertIn('ALL_NAV.forEach(([, items]) => items.forEach(([id, name]) => { VIEWS[id] = name; }));', DASHBOARD)

    def test_all_hidden_modules_are_listed_in_knowledge_or_create_hub(self):
        hidden = {
            "write", "image", "voice", "files", "builder", "codelab", "repair", "research",
            "docs", "datastudio", "planner", "agents", "life", "calendar", "opportunities",
            "tasks", "reminders", "expenses", "library", "memory", "team", "cloudsync", "offline",
            "toolbox", "vision", "hologram", "knowledge", "simulab", "digitaltwin", "guardian",
            "sentinel", "backup", "pro", "help",
        }
        catalog = _section(DASHBOARD, "  const KNOWLEDGE_GROUPS = [", "  const CREATE_GROUPS = [")
        create = _section(DASHBOARD, "  const CREATE_GROUPS = [", "  const MAIN_SECTION_FOR_VIEW = {};")
        listed = set(re.findall(r'\["([a-z0-9-]+)",\s*"[^"]+",\s*"', catalog + create))
        self.assertEqual(hidden, listed, "Unlisted hidden modules: " + repr(sorted(hidden - listed)))

    def test_hub_routes_parse_hyphenated_ids_and_existing_scripts_stay_loaded(self):
        path_map = _section(ROUTE_ENTRY, "const pathToView = {", "};")
        self.assertNotIn('"knowledge-hub"', path_map)
        self.assertNotRegex(path_map, r"\\bcreate\\s*:")
        self.assertIn("if (!pathToView[target]) return;", ROUTE_ENTRY)
        self.assertIn(r'match(/^#\/([\w-]+)', DASHBOARD)
        for script in ("knowledge-universe.js", "views1.js", "views2.js", "calendar.js", "projects.js", "code-lab.js", "builder.js"):
            self.assertIn(script, INDEX)

    def test_settings_styles_are_scoped_and_use_a_neutral_surface(self):
        self.assertIn("#view-settings .settings-card", (ROOT / "public" / "static" / "views2.js").read_text(encoding="utf-8"))
        self.assertIn("background:#111017!important", (ROOT / "public" / "static" / "views2.js").read_text(encoding="utf-8"))
        self.assertIn("aira-settings-clean-20261220", INDEX)


if __name__ == "__main__":
    unittest.main()
