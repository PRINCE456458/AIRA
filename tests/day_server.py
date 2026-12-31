"""Exercise the private organizer in Chromium against local Flask and a disposable DB."""
import logging
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading

from werkzeug.serving import make_server

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def run():
    with tempfile.TemporaryDirectory() as folder:
        path = os.environ["PATH"]
        os.environ.clear()
        os.environ.update(PATH=path, HOME=folder, DB_PATH=folder+"/day.db", PASSWORD_LOGIN="1")
        import app as A
        assert not A.CFG.turso_url and A.CFG.db_path == folder+"/day.db"
        logging.getLogger("werkzeug").disabled = True
        server = make_server("127.0.0.1", 0, A.app, threaded=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            subprocess.run(["sh", "tests/run_brain_ui.sh"], check=True,
                           env=dict(PATH=path, HOME=folder, AIRA_PYTHON=sys.executable, DAY_ORIGIN=f"http://127.0.0.1:{server.server_port}"))
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    run()
