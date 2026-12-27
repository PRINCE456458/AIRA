"""Run alongside AIRA against the same persistent database."""
import logging
import time
import app
import dot_agents

if __name__ == '__main__':
    app.init_db()
    while True:
        try:
            with app.app.test_request_context('/api/agents/worker/tick'):
                if dot_agents.tick():
                    continue
        except Exception:
            logging.exception('Agent worker tick failed')
        time.sleep(5)
