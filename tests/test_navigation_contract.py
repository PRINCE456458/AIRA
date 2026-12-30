"""Check the visible workspace rail, registered tools and shell assets."""

from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
DASHBOARD = (ROOT / "public" / "static" / "dashboard.js").read_text(encoding="utf-8")
ROUTE_ENTRY = (ROOT / "public" / "static" / "route-entry.js").read_text(
    encoding="utf-8"
)
INDEX = (ROOT / "pages" / "index.html").read_text(encoding="utf-8")


def _section(source, start_marker, end_marker):
    start = source.index(start_marker)
    end = source.index(end_marker, start)
    return source[start:end]


def _ids(section):
    return re.findall(r'\["([a-z0-9-]+)",\s*"[^"]+",\s*"i-[a-z]+"\]', section)


class NavigationContractTests(unittest.TestCase):
    def test_primary_navigation_matches_workspace_rail(self):
        section = _section(DASHBOARD, "  const NAV = [", "  const VIEWS = {};")
        self.assertEqual(
            _ids(section),
            [
                "chat",
                "dot",
                "team",
                "plugins",
                "business",
                "projects",
                "image",
                "builder",
                "reminders",
                "maps",
                "agents",
                "research",
                "codelab",
                "settings",
            ],
        )

    def test_every_original_module_remains_in_the_route_registry_source(self):
        section = _section(DASHBOARD, "  const ALL_NAV = [", "  const NAV = [")
        ids = set(_ids(section))
        expected = {
            "home",
            "chat",
            "projects",
            "write",
            "image",
            "voice",
            "files",
            "builder",
            "codelab",
            "repair",
            "research",
            "docs",
            "datastudio",
            "planner",
            "agents",
            "life",
            "calendar",
            "opportunities",
            "tasks",
            "reminders",
            "expenses",
            "library",
            "memory",
            "team",
            "cloudsync",
            "offline",
            "toolbox",
            "vision",
            "hologram",
            "knowledge",
            "simulab",
            "digitaltwin",
            "guardian",
            "sentinel",
            "settings",
            "backup",
            "pro",
            "help",
        }
        self.assertTrue(
            expected.issubset(ids),
            "Original module ids missing: " + repr(sorted(expected - ids)),
        )
        self.assertIn(
            "ALL_NAV.forEach(([, items]) => items.forEach(([id, name]) => { VIEWS[id] = name; }));",
            DASHBOARD,
        )

    def test_all_hidden_modules_are_listed_in_knowledge_or_create_hub(self):
        hidden = {
            "write",
            "voice",
            "files",
            "builder",
            "codelab",
            "repair",
            "docs",
            "datastudio",
            "planner",
            "life",
            "calendar",
            "opportunities",
            "tasks",
            "reminders",
            "expenses",
            "library",
            "memory",
            "team",
            "cloudsync",
            "offline",
            "vision",
            "hologram",
            "knowledge",
            "simulab",
            "digitaltwin",
            "guardian",
            "activity",
            "sentinel",
            "backup",
            "pro",
            "help",
        }
        catalog = _section(
            DASHBOARD, "  const KNOWLEDGE_GROUPS = [", "  const CREATE_GROUPS = ["
        )
        create = _section(
            DASHBOARD,
            "  const CREATE_GROUPS = [",
            "  const MAIN_SECTION_FOR_VIEW = {};",
        )
        listed = set(re.findall(r'\["([a-z0-9-]+)",\s*"[^"]+",\s*"', catalog + create))
        self.assertEqual(
            hidden, listed, "Unlisted hidden modules: " + repr(sorted(hidden - listed))
        )

    def test_create_workspace_uses_fresh_browser_simulation_assets(self):
        self.assertRegex(INDEX, r'src="/static/dashboard\.js\?v=[^"]+"')
        self.assertIn("aira-interactive-simulation-20261220-3", INDEX)
        self.assertIn("aira-simulation-browser", DASHBOARD)
        self.assertIn("aira-simulation-browser-bar", DASHBOARD)
        self.assertIn("aira-simulation-url", DASHBOARD)

    def test_research_image_and_agents_are_features_in_the_create_workspace(self):
        for feature in ("research", "image", "agents"):
            self.assertIn('id:"' + feature + '"', DASHBOARD)
        self.assertIn("aira-studio-layout", DASHBOARD)
        self.assertIn("openFeature(feature.id)", DASHBOARD)
        catalog = _section(
            DASHBOARD, "  const KNOWLEDGE_GROUPS = [", "  const CREATE_GROUPS = ["
        )
        create = _section(
            DASHBOARD,
            "  const CREATE_GROUPS = [",
            "  const MAIN_SECTION_FOR_VIEW = {};",
        )
        self.assertNotRegex(catalog + create, r'\["(?:research|image|agents)",\s*"')

    def test_toolbox_is_hidden_from_hubs_but_remains_registered(self):
        catalog = _section(
            DASHBOARD, "  const KNOWLEDGE_GROUPS = [", "  const CREATE_GROUPS = ["
        )
        create = _section(
            DASHBOARD,
            "  const CREATE_GROUPS = [",
            "  const MAIN_SECTION_FOR_VIEW = {};",
        )
        self.assertNotRegex(catalog + create, r'\["toolbox",\s*"Toolbox"')
        all_nav = _section(DASHBOARD, "  const ALL_NAV = [", "  const NAV = [")
        self.assertIn('["toolbox", "Toolbox", "i-plug"]', all_nav)

    def test_client_side_hubs_are_not_redirected_to_missing_flask_pages(self):
        self.assertIn(
            'if (target === "knowledge-hub" || target === "create" || target === "activity")',
            ROUTE_ENTRY,
        )
        self.assertIn('location.hash = "#/" + target;', ROUTE_ENTRY)
        app_source = (ROOT / "app.py").read_text(encoding="utf-8")
        self.assertIn('"activity": "activity"', app_source)

    def test_ai_activity_imports_every_shared_kit_helper_it_uses(self):
        agents = (ROOT / "public" / "static" / "agents.js").read_text(encoding="utf-8")
        activity = _section(agents, "  V.activity = {", "\n  };")
        expected_import = "const { el, pageHead, toast, needLogin, card, button, status, empty, call, say } = K;"
        self.assertIn(expected_import, agents)
        for helper in ("needLogin", "card", "button", "status", "empty", "call", "say"):
            self.assertIn(helper + "(", activity)

    def test_settings_uses_scoped_neutral_readable_colors(self):
        self.assertIn(
            '"settings-shell aira-settings"',
            (ROOT / "public" / "static" / "views2.js").read_text(encoding="utf-8"),
        )
        rail = (ROOT / "public" / "static" / "rail.css").read_text(encoding="utf-8")
        self.assertIn("/static/rail.css?", INDEX)
        self.assertRegex(rail, r"\.settings-card\{[^}]*background:var\(--panel\)")

    def test_hub_routes_parse_hyphenated_ids_and_existing_scripts_stay_loaded(self):
        self.assertIn('"knowledge-hub":"knowledge-hub"', ROUTE_ENTRY)
        self.assertIn('create:"create"', ROUTE_ENTRY)
        self.assertIn('activity:"activity"', ROUTE_ENTRY)
        worker = (ROOT / "public" / "service-worker.js").read_text(encoding="utf-8")
        self.assertRegex(worker, r'const CACHE = "aira-shell-v[0-9]+[-a-z0-9]*"')
        for script in ("dashboard.js", "study-quiz.js", "personal.js", "agents.js"):
            asset = re.search(
                r'src="(/static/' + re.escape(script) + r'\?[^"]+)"', INDEX
            )
            self.assertIsNotNone(asset)
            self.assertIn(asset.group(1), worker)
        self.assertIn("aira-openjarvis-activity-20261220", INDEX)
        self.assertIn("aira-interactive-simulation-20261220-3", INDEX)
        self.assertIn('VIEWS.activity = "AI Activity";', DASHBOARD)
        self.assertIn('["activity", "AI Activity"', DASHBOARD)
        self.assertIn(r"match(/^#\/([\w-]+)", DASHBOARD)
        for script in (
            "knowledge-universe.js",
            "views1.js",
            "views2.js",
            "agents.js",
            "calendar.js",
            "projects.js",
            "code-lab.js",
            "builder.js",
        ):
            self.assertIn(script, INDEX)


if __name__ == "__main__":
    unittest.main()
