"""Local-only security checks. Never contact real providers or reveal credentials."""
import contextlib
import io
import json
import os
import re
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

import diag
from aira_core.server_secrets import NAMES

class FiveBoundaryAudit(unittest.TestCase):
    def test_all_current_secret_names_and_future_credentials_are_redacted(self):
        names = set(NAMES) | {
            "AIRA_API_OPENROUTER", "AIRA_PREVIEW_TURSO_TOKEN",
            "AIRA_PREVIEW_TURSO_URL", "AI_GEMINI_API_KEY", "AI_OPENROUTER_API_KEY",
            "AI_CEREBRAS_API_KEY", "SPACE_EMBEDDINGS_KEY", "RESEND_WEBHOOK_SECRET",
            "FUTURE_PROVIDER_ACCESS_TOKEN", "FUTURE_PROVIDER_API_KEY"
        }
        fake = {name:"synthetic-verification-sensitive-"+str(i).zfill(4) for i,name in enumerate(sorted(names))}
        with patch.dict(os.environ,fake,clear=True):
            for name,value in fake.items():
                self.assertNotIn(value, diag.redact("diagnostic "+value), name)
            captured=io.StringIO()
            with contextlib.redirect_stderr(captured):
                diag.log("info","security_fixture",provider=fake["ELEVENLABS_API_KEY"],reason=fake["STRIPE_SECRET_KEY"],message="private prompt",body="private response",query="private search",elapsed_ms=12,route="api.fixture",password=87462931,user_id=96251123,account=9811342)
            record=json.loads(captured.getvalue())
            for value in fake.values():
                self.assertNotIn(value,captured.getvalue())
            self.assertNotIn("private prompt",captured.getvalue())
            self.assertNotIn("private response",captured.getvalue())
            self.assertNotIn("private search",captured.getvalue())
            self.assertEqual(record["elapsed_ms"],12)
            self.assertEqual(record["route"],"api.fixture")
            self.assertTrue(record["authenticated"])
            self.assertNotIn("password",record)
            self.assertNotIn("user_id",record)
            self.assertNotIn("account",record)
    def test_unconfigured_credential_formats_also_masked(self):
        values=["sk-"+"x"*32,"AIza"+"x"*35,"ghp_"+"q"*36,"Bearer "+"s"*24,"api_key="+"k"*24,"client_secret="+ "z"*24]
        with patch.dict(os.environ,{},clear=True):
            for value in values:
                self.assertNotIn(value,diag.redact(value))
    def test_tracked_browser_assets_have_no_high_confidence_credentials(self):
        root=Path(__file__).resolve().parents[1]
        tracked=subprocess.check_output(["git","ls-files","public","pages"],cwd=root,text=True).splitlines()
        pattern=re.compile(r'(?<![\w-])(?:sk-(?:proj-|or-v1-|live-|test-)?[A-Za-z0-9_-]{24,}|AIza[0-9A-Za-z_-]{35}|(?:ghp_|gho_|ghu_|ghs_|github_pat_)[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{20,}|eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}|-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----)')
        hits=[]
        for name in tracked:
            p=root/name
            if p.suffix.lower() not in {".js",".mjs",".html",".css",".json",".svg",".txt",".webmanifest"}: continue
            text=p.read_text(encoding="utf-8",errors="ignore")
            for match in pattern.finditer(text):
                hits.append((name,text.count("\n",0,match.start())+1))
        self.assertEqual(hits,[], "Only file locations shown, never credential values")
    def test_private_dotenv_and_database_paths_are_not_public(self):
        import app as A
        root=Path(__file__).resolve().parents[1]
        tracked=subprocess.check_output(["git","ls-files"],cwd=root,text=True).splitlines()
        forbidden=[f for f in tracked if ((Path(f).name.startswith(".env") and not f.endswith(".example")) or Path(f).suffix.lower() in {".db",".sqlite",".sqlite3"})]
        self.assertEqual(forbidden,[])
        fixture=root/".env.security-audit-fixture"
        marker="SYNTHETIC_PRIVATE_DOTENV_SENTINEL"
        if fixture.exists():
            self.fail("Unexpected audit fixture already exists")
        fixture.write_text(marker,encoding="utf-8")
        try:
            client=A.app.test_client()
            for route in ("/.env","/.env.example","/aira.db","/static/.env","/static/../.env","/static/%2e%2e/.env","/.env.security-audit-fixture","/static/%2e%2e/.env.security-audit-fixture"):
                response=client.get(route)
                self.assertNotIn(marker,response.get_data(as_text=True),route)
                self.assertIn(response.status_code,(403,404),route)
        finally:
            fixture.unlink()

    def test_public_config_never_returns_synthetic_server_keys(self):
        import app as A
        fake={"ELEVENLABS_API_KEY":"synthetic-fake-listen-key", "AIRA_OPENROUTER_API_KEY":"synthetic-fake-openrouter-key", "STRIPE_SECRET_KEY":"synthetic-fake-stripe-key", "AIRA_LIVE_GEMINI_API_KEY":"synthetic-fake-live-key"}
        with patch.dict(os.environ,fake):
            response=A.app.test_client().get("/api/config")
            self.assertEqual(response.status_code,200)
            body=response.get_data(as_text=True)
            for name,value in fake.items():
                self.assertNotIn(value,body,name)

if __name__=="__main__":
    unittest.main()
