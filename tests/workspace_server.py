"""Fresh loopback server per suite. No production credentials, mail or billing."""

import logging, os
from pathlib import Path
import subprocess, sys, tempfile, threading
from werkzeug.serving import make_server

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
suites = ("quiz_ui", "personal_ui", "shield_ui", "brain_ui", "model_hub_ui", "workspace_tools_ui", "spaces_hub_ui", "open_spaces_tabs_ui", "local_skills_ui", "private_retrieval_ui", "smart_library_ui", "study_roadmap_ui", "files_insights_ui", "login_redesign", "image_studio_ui", "shopping_research_ui", "shopping_profile_ui", "task_templates_ui", "explore_canvas_ui", "day_ui", "home_phone", "chat_v3_context_ui", "automation_ui", "live_voice_ui", "cosmic_ui", "motion_lab_ui", "cinematic_home_ui", "cinematic_workspace_ui", "ocean_home_ui", "ecosystem_ui", "brain_high_ui", "brain_large_ui", "website_code_ui", "paste_txt_ui", "brain_cooldown_ui")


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
        if name in ("brain_high_ui","brain_large_ui"):
            # Explicit isolated provider fixture for real browser -> Flask -> SSE.
            # If deterministic high-mode math ever reaches this model, fail the UI test.
            A.custom_api_ready=lambda: True
            def fixture(messages, system, *args, **kwargs):
                latest=messages[-1]["content"]
                if name=="brain_large_ui":
                    assert len(latest)==100000 and latest.endswith("FINAL-ONE-LAKH-नमस्ते")
                    return iter(["One lakh fixture ", "complete"])
                if "Calculate 7/8" in latest:
                    raise AssertionError("Exact math must not invoke the model")
                if latest == "FIXTURE EMPTY RESPONSE":
                    return iter([" ", "\n"])
                if latest.endswith("FINAL-MARKER-नमस्ते"):
                    assert any("Calculate 7/8" in m["content"] for m in messages if m["role"]=="user")
                    assert kwargs.get("effort")=="high"
                    return iter(["Local fixture ", "complete: FINAL-MARKER-नमस्ते"])
                raise AssertionError("Unexpected fixture model call")
            A.stream_ai=fixture
        if name=="brain_cooldown_ui":
            A.custom_api_ready=lambda: True
            seen=set()
            def cooldown_fixture(messages, system, *args, **kwargs):
                latest=messages[-1]["content"]
                if latest not in seen:
                    seen.add(latest)
                    trace=kwargs.get("trace_context")
                    if trace is not None:trace.update(transport_status="rate_limited",retry_after_seconds=3)
                    raise A.AIError("API is busy. Retry in 3 seconds.")
                return iter(["Cooldown fixture complete."])
            A.stream_ai=cooldown_fixture
        if name=="paste_txt_ui":
            A.custom_api_ready=lambda: True
            A.stream_ai=lambda *a, **kw: iter(["Local pasted TXT fixture response."])
        if name=="website_code_ui":
            A.custom_api_ready=lambda: True
            def code_fixture(messages,system,*args,**kwargs):
                return iter(["### File: main.py\n```python\nprint('AIRA Python')\n```\n### File: schema.sql\n```sql\nCREATE TABLE study (id INTEGER PRIMARY KEY);\n```\n### File: main.cpp\n```cpp\n#include <iostream>\nint main(){std::cout << 42;}\n```"])
            A.stream_ai=code_fixture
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
