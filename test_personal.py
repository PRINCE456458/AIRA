"""Only synthetic accounts and disposable local databases."""

import time, unittest, tempfile, os
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
from datetime import date, timedelta
import app as A


class Workspace(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.enterContext(
            patch.multiple(A.CFG, db_path=tmp.name + "/test.db", turso_url="")
        )
        self.enterContext(
            patch.dict(
                os.environ, {"AIRA_ENV": "development", "AIRA_TEST_BILLING": "1"}
            )
        )
        A.init_db()
        self.c = A.app.test_client()
        with A.db() as c:
            for uid in [1, 2]:
                c.execute(
                    "INSERT INTO users(id,email) VALUES(?,?)",
                    (uid, f"pilot{uid}@example.org"),
                )
                c.execute(
                    "INSERT INTO sessions VALUES(?,?,?)",
                    (A.token_hash(str(uid)), uid, time.time() + 300),
                )
        self.one = {"Authorization": "Bearer 1"}
        self.two = {"Authorization": "Bearer 2"}
        self.url = "/api/study/topics"
        self.topic = dict(
            subject="C",
            topic="Loops",
            question="Number of iterations?",
            answer="Four",
            notes="Private",
            hint="Chaar baar",
        )

    def quiz_cards(self, n=2, who=None):
        answers = []
        for i in range(n):
            r = self.c.post(
                self.url,
                json=dict(self.topic, topic=f"Topic {i:02}"),
                headers=who or self.one,
            )
            self.assertEqual(r.status_code, 201)
            item = r.json["topics"][-1]
            answers.append(
                {
                    "id": item["id"],
                    "revision": item["revision"],
                    "response": "  ＦＯＵＲ ",
                }
            )
        return answers

    def submit_quiz(self, answers, who=None):
        return self.c.post(
            "/api/study/quiz", json={"answers": answers}, headers=who or self.one
        )

    def test_quiz_matches_single_card_and_retest(self):
        answers = self.quiz_cards()
        answers[0]["response"] = "wrong private attempt"
        with patch.object(A, "today", return_value="2026-12-31"):
            result = self.submit_quiz(answers)
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json["score"], 1)
            self.assertEqual(
                [r["due"] for r in result.json["results"]], ["2026-12-31", "2027-01-01"]
            )
            self.assertNotIn("private attempt", result.get_data(as_text=True))
            self.assertIn("no-store", result.headers["Cache-Control"])
            self.assertEqual(self.submit_quiz(answers).status_code, 409)
            retry = dict(answers[0], revision=2, response="four")
            self.assertEqual(self.submit_quiz([retry]).json["score"], 1)
            rows = self.c.get(self.url, headers=self.one).json
            self.assertEqual(
                (rows["attempts"], rows["correct"], rows["review"]), (3, 2, [])
            )
            self.assertNotIn(
                "private attempt", str(self.c.get("/api/export", headers=self.one).json)
            )

    def test_quiz_isolation_and_expired_revisions(self):
        answers = self.quiz_cards()
        other = self.quiz_cards(1, self.two)
        self.assertEqual(self.submit_quiz(answers, self.two).status_code, 409)
        self.assertEqual(self.submit_quiz([answers[0], other[0]]).status_code, 409)
        self.assertEqual(
            self.submit_quiz([answers[0], dict(answers[1], revision=8)]).status_code,
            409,
        )
        for auth in [self.one, self.two]:
            self.assertEqual(self.c.get(self.url, headers=auth).json["attempts"], 0)

    def test_quiz_same_origin_and_limits(self):
        data = {"answers": self.quiz_cards(1)}
        path = "/api/study/quiz"
        self.assertEqual(self.c.post(path, json=data).status_code, 401)
        self.c.set_cookie("aira_session", "1")
        for origin in ["", "https://another.example"]:
            self.assertEqual(
                self.c.post(path, json=data, headers={"Origin": origin}).status_code,
                403,
            )
        with patch.object(A, "too_many", return_value=True):
            res = self.c.post(path, json=data, headers={"Origin": "http://localhost"})
            self.assertEqual((res.status_code, res.headers["Retry-After"]), (429, "60"))

    def test_quiz_rejects_untrusted_grades_and_duplicate_items(self):
        (card,) = self.quiz_cards(1)
        invalid = [
            [],
            None,
            [card, card],
            [card] * 31,
            ["question"],
            [dict(card, matched=True)],
            [dict(card, response=" ")],
            [dict(card, response="x" * 1001)],
            [dict(card, response="\0")],
            [dict(card, id="not-an-id")],
            [dict(card, revision=True)],
            [dict(card, revision=2**60)],
        ]
        for item in invalid:
            self.assertEqual(self.submit_quiz(item).status_code, 400)
        self.assertEqual(self.c.get(self.url, headers=self.one).json["attempts"], 0)

    def test_quiz_atomic_conflict_after_read(self):
        answers = self.quiz_cards()
        with A.db() as c:

            class Racer:
                def execute(self, sql, args):
                    if "WITH submitted" in sql:
                        c.execute(
                            "UPDATE study_topics SET revision=revision+1 WHERE id=?",
                            (answers[-1]["id"],),
                        )
                    return c.execute(sql, args)

            self.assertIsNone(A.study.grade_quiz(Racer(), 1, answers, A.today()))
            self.assertEqual(
                c.execute("SELECT sum(attempts) FROM study_topics").fetchone()[0], 0
            )

    def test_quiz_concurrent_submissions_write_once(self):
        answers = self.quiz_cards(3)

        def submit(_):
            return (
                A.app.test_client()
                .post("/api/study/quiz", headers=self.one, json={"answers": answers})
                .status_code
            )

        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(submit, range(2))), [200, 409])
        self.assertEqual(self.c.get(self.url, headers=self.one).json["attempts"], 3)

    def test_quiz_thirty_cards(self):
        answers = self.quiz_cards(30)
        self.assertEqual(self.submit_quiz(answers).json["score"], 30)
        self.assertEqual(self.c.get(self.url, headers=self.one).json["attempts"], 30)

    def test_study(self):
        self.assertEqual(self.c.get(self.url).status_code, 401)
        r = self.c.post(self.url, json=self.topic, headers=self.one)
        self.assertEqual(r.status_code, 201)
        path = self.url + "/" + r.json["review"][0]
        self.assertEqual(
            self.c.post(self.url, json=self.topic, headers=self.one).status_code, 409
        )
        self.assertEqual(self.c.get(self.url, headers=self.two).json["topics"], [])
        for method in [self.c.patch, self.c.delete]:
            self.assertEqual(
                method(
                    path, json=dict(revision=1, done=True), headers=self.two
                ).status_code,
                404,
            )

        def grade(rev, value):
            return self.c.patch(
                path, json={"revision": rev, "response": value}, headers=self.one
            )

        self.assertEqual(grade(1, "five").json["weak"], 1)
        self.assertEqual(grade(1, "four").status_code, 409)
        r = grade(2, "  FOUR ")
        self.assertEqual(r.json["review"], [])
        self.assertEqual(r.json["attempts"], 2)
        self.assertNotIn(
            "five",
            str(self.c.get("/api/export", headers=self.one).json["study_topics"]),
        )
        self.assertEqual(
            self.c.get("/api/export", headers=self.two).json["study_topics"], []
        )
        r = self.c.patch(
            path,
            json=dict(self.topic, revision=3, question="New question"),
            headers=self.one,
        )
        self.assertEqual(r.json["attempts"], 0)
        self.assertEqual(
            self.c.delete(path, json={"revision": 4}, headers=self.one).json["topics"],
            [],
        )

    def test_local_schedule(self):
        exam = date.fromisoformat(A.today()) + timedelta(days=4)
        data = dict(
            exam_date=exam.isoformat(), hours=1, subjects=["C"], local_only=True
        )
        with patch("features.ai_text") as ai:
            r = self.c.post("/api/study-plan", headers=self.one, json=data)
            self.assertEqual(r.status_code, 201)
            ai.assert_not_called()
        self.assertEqual(
            len(self.c.get("/api/tasks", headers=self.one).json["tasks"]), 4
        )
        self.assertFalse(self.c.get("/api/tasks", headers=self.two).json["tasks"])

    def test_validation(self):
        for d in [
            dict(self.topic, user_id=2),
            dict(self.topic, notes="z" * 4001),
            [],
            {},
            dict(self.topic, answer=False),
        ]:
            self.assertEqual(
                self.c.post(self.url, json=d, headers=self.one).status_code, 400
            )
        self.assertEqual(
            self.c.post(
                self.url,
                json=self.topic,
                headers={**self.one, "Origin": "https://sibling.example.org"},
            ).status_code,
            403,
        )

    def change(self, action="subscribe", plan="pro", version=None, headers=None):
        return self.c.post(
            "/api/billing/simulate",
            headers=headers or self.one,
            json=dict(action=action, plan=plan, version=version, confirm=True),
        )

    def test_entitlements(self):
        url = "/api/study/import"
        data = {"subject": "Maths", "cards": [{"front": "Question", "back": "Answer"}]}
        self.assertEqual(self.c.post(url, json=data, headers=self.one).status_code, 403)
        r = self.change()
        self.assertEqual(r.json["plan"], "pro")
        self.assertEqual(self.change().status_code, 409)
        self.assertEqual(self.c.post(url, json=data, headers=self.two).status_code, 403)
        self.assertEqual(self.c.post(url, json=data, headers=self.one).status_code, 201)
        self.assertEqual(self.c.post(url, json=data, headers=self.one).status_code, 409)
        self.assertEqual(
            len(
                self.c.get("/api/billing", headers=self.one).json["subscriptions"][0][
                    "invoices"
                ]
            ),
            1,
        )
        self.assertFalse(
            self.c.get("/api/billing", headers=self.two).json["subscriptions"]
        )
        v = r.json["subscription"]["started"]
        self.assertEqual(
            self.change("cancel", version=v).json["subscription"]["status"],
            "test_cancelled",
        )
        self.assertEqual(
            self.change("resume", version=v).json["subscription"]["status"],
            "test_active",
        )
        self.assertEqual(self.change(plan="power", version=v).json["plan"], "power")
        with A.db() as c:
            c.execute("UPDATE subscriptions SET renewal_date=0 WHERE user_id=1")
        self.assertEqual(
            self.c.get("/api/personal", headers=self.one).json["plan"], "free"
        )
        self.assertEqual(len(self.c.get(self.url, headers=self.one).json["topics"]), 1)

    def test_sandbox_closed(self):
        for env in [
            {"AIRA_ENV": "production"},
            {"VERCEL": "1"},
            {"AIRA_TEST_BILLING": "0"},
        ]:
            with patch.dict(os.environ, env):
                self.assertIn(self.change().status_code, (403, 503))
        with patch.dict(
            os.environ,
            {
                "STRIPE_SECRET_KEY": "sk_live_fixture",
                "AIRA_STRIPE_TEST": "1",
                "STRIPE_WEBHOOK_SECRET": "fixture",
                "AIRA_PUBLIC_URL": "https://example.org",
            },
        ):
            self.assertFalse(A.billing.enabled())

    def test_meter(self):
        from aira_core.contracts import Settings

        api = Settings.load({"AIRA_API_CONTRACT": "mock", "AIRA_ENV": "development"})
        with patch.multiple(A.CFG, api=api, engine=A.Engine(api, log=A.diag.log)):

            def run(_):
                try:
                    return "".join(
                        A.stream_ai(
                            [dict(role="user", content="private test")],
                            account=1,
                            feature="study",
                        )
                    )
                except A.AIError:
                    return None

            with (
                patch.dict(A.product.PLANS["free"], {"daily_calls": 2}),
                ThreadPoolExecutor(6) as ex,
            ):
                self.assertEqual(sum(bool(x) for x in ex.map(run, range(6))), 2)
        r = self.c.get("/api/personal", headers=self.one)
        self.assertEqual(r.json["meter"][0]["calls"], 2)
        self.assertEqual(r.json["meter"][0]["kind"], "mock")
        self.assertNotIn("private test", r.text)
        self.assertFalse(self.c.get("/api/personal", headers=self.two).json["meter"])

    def test_analytics(self):
        r = self.c.post(self.url, json=self.topic, headers=self.one)
        self.assertEqual(
            self.c.get("/api/personal", headers=self.one).json["active_days"], 0
        )

        def share(v):
            return self.c.post(
                "/api/personal", headers=self.one, json=dict(analytics=v)
            ).json

        self.assertTrue(share(True)["analytics"])
        self.c.patch(
            self.url + "/" + r.json["review"][0],
            json=dict(revision=1, done=True),
            headers=self.one,
        )
        self.assertEqual(
            self.c.get("/api/personal", headers=self.one).json["active_days"], 1
        )
        self.assertEqual(share(False)["active_days"], 0)

    def test_custom_cost_success_and_failure(self):
        from aira_core.contracts import Settings

        api = Settings(
            "https://example.invalid", "fake", "test", "example-v1", "bearer", True
        )

        def reply(turn, trace, cancel):
            trace["attempts"] = 1
            yield "okay"

        with (
            patch.multiple(A.CFG, api=api),
            patch.object(A.CFG.engine, "stream", side_effect=reply),
            patch.dict(
                os.environ,
                AIRA_INPUT_PAISE_PER_MILLION="10",
                AIRA_OUTPUT_PAISE_PER_MILLION="20",
            ),
        ):
            self.assertTrue(api.ready())
            self.assertEqual(
                "".join(
                    A.stream_ai(
                        [dict(role="user", content="abcd")], system="1234", account=1
                    )
                ),
                "okay",
            )
        meter = self.c.get("/api/personal", headers=self.one).json["meter"][0]
        self.assertEqual(
            (meter["input_est"], meter["output_est"], meter["cost_nano"]), (2, 1, 400)
        )
        with (
            patch.multiple(A.CFG, api=api),
            patch.object(A.CFG.engine, "stream", side_effect=A.AIError("unavailable")),
        ):
            with self.assertRaises(A.AIError):
                list(A.stream_ai([], account=1))
        meter = self.c.get("/api/personal", headers=self.one).json["meter"][0]
        self.assertEqual(meter["errors"], 1)
        self.assertIsNone(meter["inr"])

    def test_tutor_privacy_and_consent(self):
        from aira_core.contracts import Settings

        r = self.c.post(self.url, json=self.topic, headers=self.one)
        endpoint = self.url + "/" + r.json["review"][0] + "/explain"
        payload = dict(revision=1, confirm=True)
        self.assertEqual(
            self.c.post(endpoint, headers=self.one, json={}).status_code, 400
        )
        self.assertEqual(
            self.c.post(endpoint, headers=self.two, json=payload).status_code, 404
        )
        self.assertEqual(
            self.c.post(endpoint, headers=self.one, json=payload).status_code, 503
        )
        with (
            patch.object(
                A.CFG,
                "api",
                Settings(
                    "https://example.invalid",
                    "fixture",
                    "model",
                    "example-v1",
                    "bearer",
                    True,
                ),
            ),
            patch("features.ai_text", return_value=("Synthetic", None)) as mock,
        ):
            self.assertEqual(
                self.c.post(endpoint, headers=self.one, json=payload).json[
                    "explanation"
                ],
                "Synthetic",
            )
            self.assertNotIn("Private", mock.call_args.args[2])
            self.assertNotIn("Chaar baar", mock.call_args.args[2])

    def test_consent_cohorts(self):
        self.assertEqual(
            self.c.get("/api/admin/retention", headers=self.one).status_code, 403
        )
        day = date.fromisoformat(A.today())
        with A.db() as c:
            for uid in range(3, 8):
                c.execute(
                    "INSERT INTO users(id,email) VALUES(?,?)",
                    (uid, f"cohort{uid}@example.org"),
                )
                c.execute(
                    "INSERT INTO product_optin VALUES (?,?)",
                    (uid, (day - timedelta(days=8)).isoformat()),
                )
                for age in [7, 0, 6] if uid == 3 else [7, 6]:
                    c.execute(
                        "INSERT INTO product_activity VALUES(?,?,'study',1)",
                        (uid, (day - timedelta(days=age)).isoformat()),
                    )
                if uid == 6:
                    self.assertFalse(A.product.retention(c, A.today()))
        with patch.object(A.auth_google, "is_admin", return_value=True):
            row = self.c.get("/api/admin/retention", headers=self.one).json["cohorts"][
                0
            ]
            self.assertEqual((row["users"], row["d1"], row["d7"]), (5, 5, 1))

    def test_even_schedule(self):
        day = date.fromisoformat(A.today())
        subjects = ["Physics", "Maths", "C", "English", "AI"]
        for duration in (1, 2, 7):
            rows = A.features.build_schedule(
                subjects, day, day + timedelta(days=duration), 2.5
            )
            self.assertEqual(set(subjects), set(s.split(":")[0] for _, s in rows))
            for d in {row[0] for row in rows}:
                self.assertEqual(
                    sum(int(s.split()[-2]) for k, s in rows if k == d), 150
                )
