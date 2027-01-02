"""Fresh loopback server per suite. No production credentials, mail or billing."""

import logging, os
from pathlib import Path
import subprocess, sys, tempfile, threading
from werkzeug.serving import make_server

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
suites = ("quiz_ui", "personal_ui", "shield_ui", "brain_ui", "model_hub_ui", "workspace_tools_ui", "spaces_hub_ui", "open_spaces_tabs_ui", "local_skills_ui", "private_retrieval_ui", "smart_library_ui", "study_roadmap_ui", "files_insights_ui", "login_redesign", "image_studio_ui", "shopping_research_ui", "shopping_profile_ui", "task_templates_ui", "explore_canvas_ui", "day_ui", "home_phone", "chat_v3_context_ui", "automation_ui", "live_voice_ui", "cosmic_ui", "motion_lab_ui", "cinematic_home_ui", "cinematic_workspace_ui", "ocean_home_ui", "ecosystem_ui")


def run(name):
    if name not in suites:
        raise ValueError("Unknown suite")
    with tempfile.TemporaryDirectory() as d:
        browser = {
            k: os.environ[k]
            for k in ("PATH", "NODE_PATH", "AIRA_CHROME", "PLAYWRIGHT_BROWSERS_PATH", "AIRA_CI_BROWSER", "AIRA_AUTOMATION_SCREENSHOTS", "AIRA_ORBIT_CAPTURE_DIR", "AIRA_MOTION_TARGETS", "AIRA_MOTION_SHOTS", "LD_LIBRARY_PATH", "TMPDIR")
            if os.getenv(k)
        }
        os.environ.clear()
        os.environ.update(
            PATH=browser["PATH"],
            HOME=d,
            DB_PATH=d + "/test.db",
            AIRA_ENV="development",
            AIRA_TEST_BILLING="1",
            AIRA_IGNORE_DOTENV="1",
            PASSWORD_LOGIN="1",
        )
        import app as A

        assert (
            A.CFG.db_path == d + "/test.db"
            and not A.CFG.turso_url
            and not A.custom_api_ready()
        )
        logging.getLogger("werkzeug").disabled = True
        server = make_server("127.0.0.1", 0, A.app, threaded=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            subprocess.run(
                ["node", "tests/" + name + ".cjs"],
                cwd=root,
                check=True,
                env=dict(
                    browser, HOME=d, DAY_ORIGIN=f"http://127.0.0.1:{server.server_port}", SPACE_TEST_ORIGIN=f"http://127.0.0.1:{server.server_port}", AIRA_TEST_BASE=f"http://127.0.0.1:{server.server_port}"
                ),
            )
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    if len(sys.argv) == 2:
        run(sys.argv[1])
    else:
        for name in suites:
            subprocess.run([sys.executable, __file__, name], check=True)
