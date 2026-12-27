"""Offline regression coverage for AIRA's existing feature modules.

Tests use an in-memory SQLite database and Flask's test client. They never call external AI,
image, search, OAuth, publishing, or database services.
"""
import io
import sqlite3
import sys
import unittest
import zipfile
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as aira
import features
import site_workspace


class FeatureHelpersTests(unittest.TestCase):
    def test_text_file_extraction_preserves_utf8(self):
        text, pages = features.extract_text("notes.txt", "Café\nAI notes".encode("utf-8"))
        self.assertEqual(text, "Café\nAI notes")
        self.assertEqual(pages, 1)

    def test_empty_and_unsupported_documents_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "empty"):
            features.extract_text("empty.txt", b"  ")
        with self.assertRaisesRegex(ValueError, "Choose a PDF, DOCX, PPTX, XLSX"):
            features.extract_text("image.png", b"\x89PNG")

    def test_invalid_pdf_signature_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "real PDF"):
            features.extract_text("notes.pdf", b"not a pdf")

    def test_ddgs_dependency_is_installed_and_web_search_uses_supported_api(self):
        from ddgs import DDGS

        self.assertTrue(callable(DDGS))
        fake_results = [
            {
                "title": "  AIRA Search Result  ",
                "href": "https://example.test/search-result",
                "body": "  A normalized search snippet.  ",
                "date": "2026-12-01",
            },
            {"title": "Ignore unsafe URL", "href": "javascript:alert(1)", "body": "not a URL"},
        ]
        with patch("ddgs.DDGS") as ddgs:
            ddgs.return_value.text.return_value = fake_results
            results = aira.web_search("sample query", max_results=99)

        ddgs.assert_called_once_with(timeout=8)
        ddgs.return_value.text.assert_called_once_with("sample query", max_results=10)
        self.assertEqual(results, [{
            "title": "AIRA Search Result",
            "url": "https://example.test/search-result",
            "body": "A normalized search snippet.",
            "date": "2026-12-01",
        }])

    def test_research_url_canonicalization_removes_tracking(self):
        canonical = features._canonical_source_url(
            "HTTPS://Example.COM/story/?utm_source=newsletter&gclid=abc&topic=ai#section"
        )
        self.assertEqual(canonical, "https://example.com/story?topic=ai")

    def test_research_sources_deduplicate_tracking_variants(self):
        sources = features._research_sources([
            {"title": "Original", "url": "https://example.com/a?utm_source=x", "body": "Evidence"},
            {"title": "Duplicate", "url": "https://example.com/a#part", "body": "Same story"},
            {"title": "Second", "url": "https://another.example/b", "body": "Other evidence"},
        ])
        self.assertEqual(len(sources), 2)
        self.assertEqual(sources[0]["title"], "Original")
        self.assertEqual(sources[1]["domain"], "another.example")

    def test_pick_context_prioritizes_relevant_paragraph(self):
        text = (
            "Overview of a project and its general background. " * 8
            + "\n\nPython database transaction rollback preserves data integrity. " * 8
            + "\n\nA completely unrelated section about gardening. " * 8
        )
        selected = features.pick_context(text, "database transaction rollback", budget=700)
        self.assertIn("database transaction rollback", selected.lower())
        self.assertLessEqual(len(selected), 700)

    def test_document_blocks_are_parsed_into_expected_types(self):
        blocks = features._parse_blocks("# Title\n\n## Section\n- First\n* Second\nBody")
        self.assertEqual(
            blocks,
            [
                ("h1", "Title"), ("gap", ""), ("h2", "Section"),
                ("li", "First"), ("li", "Second"), ("p", "Body"),
            ],
        )

    def test_generated_docx_is_a_readable_zip_with_document_xml(self):
        raw = features.make_docx("Test title", "# Heading\n- Item")
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            xml = archive.read("word/document.xml").decode("utf-8")
        self.assertIn("Test title", xml)
        self.assertIn("Heading", xml)
        self.assertIn("Item", xml)

    def test_docx_rejects_main_document_xml_over_decompression_limit(self):
        expanded_xml = (
            b"<?xml version='1.0' encoding='UTF-8'?>"
            b"<w:document xmlns:w='http://schemas.openxmlformats.org/wordprocessingml/2006/main'>"
            b"<w:body><w:p><w:r><w:t>"
            + (b"A" * (features.DOCX_XML_MAX_BYTES + 1))
            + b"</w:t></w:r></w:p></w:body></w:document>"
        )
        bomb = io.BytesIO()
        with zipfile.ZipFile(bomb, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("word/document.xml", expanded_xml)

        with zipfile.ZipFile(io.BytesIO(bomb.getvalue())) as archive:
            self.assertGreater(
                archive.getinfo("word/document.xml").file_size,
                features.DOCX_XML_MAX_BYTES,
            )

        with self.assertRaisesRegex(ValueError, "too large to extract safely"):
            features.extract_text("oversized.docx", bomb.getvalue())

    def test_generated_pdf_has_pdf_signature(self):
        raw = features.make_pdf("Test title", "A short document body.")
        self.assertTrue(raw.startswith(b"%PDF-"))
        self.assertGreater(len(raw), 100)

    def test_study_schedule_covers_study_and_revision_days(self):
        start = date(2026, 1, 1)
        exam = date(2026, 1, 9)
        schedule = features.build_schedule(["Maths", "Physics"], start, exam, 3)
        self.assertTrue(schedule)
        self.assertTrue(all(start <= day < exam for day, _title in schedule))
        self.assertTrue(any("revise" in title for _day, title in schedule))
        self.assertTrue(any("study" in title for _day, title in schedule))


class SiteWorkspaceValidationTests(unittest.TestCase):
    def valid_files(self):
        return [
            {"path": "index.html", "content": "<html><head><title>Test</title></head><body>Hello</body></html>"},
            {"path": "styles.css", "content": "body { color: purple; }"},
            {"path": "app.js", "content": "console.log('ready');"},
        ]

    def test_valid_workspace_files_are_normalized(self):
        files, error = site_workspace._clean_files(self.valid_files())
        self.assertIsNone(error)
        self.assertEqual(len(files), 3)
        self.assertEqual(files[0]["path"], "index.html")

    def test_workspace_rejects_path_traversal(self):
        files = self.valid_files()
        files.append({"path": "../secret.txt", "content": "not allowed"})
        cleaned, error = site_workspace._clean_files(files)
        self.assertIsNone(cleaned)
        self.assertIn("unsafe", error.lower())

    def test_workspace_rejects_case_insensitive_duplicate_paths(self):
        files = self.valid_files()
        files.append({"path": "INDEX.HTML", "content": "<html></html>"})
        cleaned, error = site_workspace._clean_files(files)
        self.assertIsNone(cleaned)
        self.assertIn("Duplicate", error)

    def test_workspace_requires_index_html(self):
        cleaned, error = site_workspace._clean_files([
            {"path": "styles.css", "content": "body {}"}
        ])
        self.assertIsNone(cleaned)
        self.assertIn("index.html", error)

    def test_static_checks_detect_css_errors_missing_assets_and_dynamic_code(self):
        files = [
            {"path": "index.html", "content": "<html><head></head><body><script src='missing.js'></script></body></html>"},
            {"path": "styles.css", "content": "body { color: red;"},
            {"path": "app.js", "content": "eval('unsafe')"},
        ]
        result = site_workspace._checks(files)
        self.assertFalse(result["ok"])
        messages = " ".join(item["message"] for item in result["errors"] + result["warnings"])
        self.assertIn("unbalanced", messages)
        self.assertIn("not found", messages)
        self.assertIn("Dynamic code execution", messages)

    def test_workspace_routes_require_login(self):
        with patch.object(aira, "ensure_db"), patch.object(aira, "current_user", return_value=None):
            client = aira.app.test_client()
            response = client.post("/api/builder/workspaces", json={"files": self.valid_files()})
        self.assertEqual(response.status_code, 401)


class FeatureApiRegressionTests(unittest.TestCase):
    USER = (7, "regression@example.test")

    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.row_factory = None
        features.create_tables(self.conn)
        self.client = aira.app.test_client()
        aira.app.config.update(TESTING=True)
        self.patches = [
            patch.object(aira, "ensure_db"),
            patch.object(aira, "db", return_value=self.conn),
            patch.object(aira, "login_needed", return_value=(self.USER, None)),
            patch.object(aira, "today", return_value="2026-01-01"),
        ]
        for item in self.patches:
            item.start()
            self.addCleanup(item.stop)
        self.addCleanup(self.conn.close)

    def test_task_create_update_list_and_delete(self):
        created = self.client.post("/api/tasks", json={
            "title": "Prepare maths notes", "kind": "task", "due": "2026-01-05", "priority": 2
        })
        self.assertEqual(created.status_code, 201)
        task = created.get_json()["task"]
        self.assertEqual(task["title"], "Prepare maths notes")

        updated = self.client.patch(f"/api/tasks/{task['id']}", json={"done": True})
        self.assertEqual(updated.status_code, 200)
        listed = self.client.get("/api/tasks").get_json()["tasks"]
        self.assertTrue(next(row for row in listed if row["id"] == task["id"])["done"])

        deleted = self.client.delete(f"/api/tasks/{task['id']}")
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(self.client.get("/api/tasks").get_json()["tasks"], [])

    def test_reminder_requires_a_time(self):
        response = self.client.post("/api/tasks", json={
            "title": "Call mentor", "kind": "reminder", "due": "2026-01-05"
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn("date and a time", response.get_json()["error"])

    def test_calendar_rejects_end_before_start_and_accepts_valid_event(self):
        invalid = self.client.post("/api/calendar/events", json={
            "title": "Invalid", "start_at": "2026-01-03T11:00",
            "end_at": "2026-01-03T10:00", "all_day": False, "category": "study"
        })
        self.assertEqual(invalid.status_code, 400)

        valid = self.client.post("/api/calendar/events", json={
            "title": "Physics lab", "start_at": "2026-01-03T10:00",
            "end_at": "2026-01-03T11:00", "all_day": False, "category": "study"
        })
        self.assertEqual(valid.status_code, 201)
        self.assertEqual(valid.get_json()["event"]["title"], "Physics lab")

    def test_opportunity_create_and_csv_formula_protection(self):
        created = self.client.post("/api/opportunities", json={
            "title": "Student hackathon", "kind": "Hackathon", "stage": "Preparing",
            "priority": "High", "notes": "=HYPERLINK('https://example.com')",
        })
        self.assertEqual(created.status_code, 201)

        exported = self.client.get("/api/opportunities.csv")
        self.assertEqual(exported.status_code, 200)
        self.assertIn("text/csv", exported.mimetype)
        self.assertIn("'=HYPERLINK", exported.get_data(as_text=True))

    def test_memory_add_list_edit_and_delete(self):
        created = self.client.post("/api/memories", json={"text": "Prefer concise answers"})
        self.assertEqual(created.status_code, 201)
        memory_id = created.get_json()["id"]
        self.assertEqual(self.client.get("/api/memories").get_json()["memories"][0]["text"],
                         "Prefer concise answers")
        updated = self.client.put(f"/api/memories/{memory_id}", json={"text": "Prefer short answers"})
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(self.client.get("/api/memories").get_json()["memories"][0]["text"],
                         "Prefer short answers")
        deleted = self.client.delete(f"/api/memories/{memory_id}")
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(self.client.get("/api/memories").get_json()["memories"], [])

    def test_memory_rejects_obvious_secrets(self):
        for note in ("My password is abc123", "My OTP is 123456", "Card number 4111 1111 1111 1111"):
            response = self.client.post("/api/memories", json={"text": note})
            self.assertEqual(response.status_code, 400)
            self.assertIn("cannot", response.get_json()["error"].lower())

    def test_explicit_memory_capture_is_opt_in_and_phrase_based(self):
        self.assertFalse(features.capture_explicit_memory(self.USER[0], "Remember that I prefer examples"))
        self.client.put("/api/settings", json={"memory_auto_capture": True})
        self.assertTrue(features.capture_explicit_memory(self.USER[0], "Remember that I prefer examples"))
        self.assertEqual(
            self.client.get("/api/memories").get_json()["memories"][0]["text"],
            "I prefer examples",
        )
        self.assertFalse(features.capture_explicit_memory(self.USER[0], "I like examples"))
        self.assertFalse(features.capture_explicit_memory(self.USER[0], "Remember that my password is secret"))

    def test_settings_accept_valid_preferences_and_reject_unknown_modes(self):
        valid = self.client.put("/api/settings", json={
            "default_mode": "aira", "answer_length": "detailed",
            "explanation_style": "simple", "response_format": "steps", "memory_on": True
        })
        self.assertEqual(valid.status_code, 200)
        self.assertEqual(valid.get_json()["settings"]["answer_length"], "detailed")

        invalid = self.client.put("/api/settings", json={"default_mode": "not-a-mode"})
        self.assertEqual(invalid.status_code, 400)

    def test_manual_note_create_read_and_delete(self):
        created = self.client.post("/api/items", json={
            "kind": "note", "title": "Revision", "body": "Review KCL and KVL examples."
        })
        self.assertEqual(created.status_code, 201)
        item_id = created.get_json()["id"]
        fetched = self.client.get(f"/api/items/{item_id}")
        self.assertEqual(fetched.status_code, 200)
        self.assertIn("KCL and KVL", fetched.get_json()["item"]["body"])
        self.assertEqual(self.client.delete(f"/api/items/{item_id}").status_code, 200)

    def test_document_upload_read_and_delete(self):
        response = self.client.post(
            "/api/docs",
            data={"file": (io.BytesIO(b"These are readable document notes for AIRA."), "notes.txt")},
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 201)
        doc_id = response.get_json()["doc"]["id"]
        fetched = self.client.get(f"/api/docs/{doc_id}")
        self.assertEqual(fetched.status_code, 200)
        self.assertIn("readable document notes", fetched.get_json()["doc"]["preview"])
        self.assertEqual(self.client.delete(f"/api/docs/{doc_id}").status_code, 200)

    def test_expense_validation_and_csv_export(self):
        invalid = self.client.post("/api/expenses", json={"amount": True, "note": "invalid"})
        self.assertEqual(invalid.status_code, 400)

        created = self.client.post("/api/expenses", json={
            "amount": 125.5, "category": "Study", "note": "=1+1", "day": "2026-01-02"
        })
        self.assertEqual(created.status_code, 201)
        expenses = self.client.get("/api/expenses?month=2026-01").get_json()
        self.assertEqual(expenses["total"], 125.5)
        export = self.client.get("/api/expenses.csv").get_data(as_text=True)
        self.assertIn("'=1+1", export)


    def test_workflow_stage_supports_research_writing_and_chat_tools(self):
        source_results = [{
            "title": "Official source", "url": "https://example.test/official",
            "body": "A relevant source excerpt.", "date": "2026-12-01",
        }]
        with (
            patch.object(features, "ai_text", return_value=("A completed stage result with evidence [1].", None)),
            patch.object(features, "_save_item", return_value="a" * 16),
            patch.object(aira, "too_many", return_value=False),
            patch.object(aira, "search_available", return_value=True),
            patch.object(aira, "web_search", return_value=source_results),
        ):
            for tool in ("research", "writing", "chat"):
                response = self.client.post("/api/workflow-stage", json={
                    "tool": tool, "goal": "Prepare a useful AI project report",
                    "task": "Complete the requested report stage",
                })
                self.assertEqual(response.status_code, 200, response.get_json())
                payload = response.get_json()
                self.assertEqual(payload["tool"], tool)
                self.assertGreaterEqual(len(payload["output"]), 20)
                if tool == "research":
                    self.assertEqual(payload["citation_check"]["available"], 1)
                    self.assertEqual(payload["sources"][0]["title"], "Official source")

    def test_workflow_research_stage_requires_search_and_reports_empty_sources(self):
        with patch.object(aira, "too_many", return_value=False), patch.object(aira, "search_available", return_value=False):
            unavailable = self.client.post("/api/workflow-stage", json={
                "tool": "research", "goal": "Prepare an AI project report",
                "task": "Find reliable recent sources",
            })
        self.assertEqual(unavailable.status_code, 503)

        with (
            patch.object(aira, "too_many", return_value=False),
            patch.object(aira, "search_available", return_value=True),
            patch.object(aira, "web_search", return_value=[]),
        ):
            empty = self.client.post("/api/workflow-stage", json={
                "tool": "research", "goal": "Prepare an AI project report",
                "task": "Find reliable recent sources",
            })
        self.assertEqual(empty.status_code, 502)
        self.assertIn("no usable sources", empty.get_json()["error"].lower())

    def test_workflow_cannot_skip_dependencies_or_complete_without_results(self):
        workflow_id = "a" * 16
        stages = [
            {"name": "Research", "tool": "research", "task": "Find evidence",
             "status": "pending", "output": "", "depends_on": []},
            {"name": "Build", "tool": "builder", "task": "Create prototype",
             "status": "pending", "output": "", "depends_on": [0]},
        ]
        self.conn.execute(
            "INSERT INTO workflows (id,user_id,title,goal,plan,status,created,updated) VALUES (?,?,?,?,?,?,?,?)",
            (workflow_id, self.USER[0], "Test workflow", "Build after research",
             __import__("json").dumps(stages), "approved", 1, 1),
        )

        skipped = self.client.patch(f"/api/workflows/{workflow_id}", json={
            "status": "running", "stage_index": 1, "stage_status": "running"
        })
        self.assertEqual(skipped.status_code, 409)
        self.assertIn("dependency", skipped.get_json()["error"].lower())

        missing_output = self.client.patch(f"/api/workflows/{workflow_id}", json={
            "status": "running", "stage_index": 0, "stage_status": "completed"
        })
        self.assertEqual(missing_output.status_code, 400)

        first_done = self.client.patch(f"/api/workflows/{workflow_id}", json={
            "status": "running", "stage_index": 0, "stage_status": "completed",
            "output": "Research completed with relevant evidence and source limitations."
        })
        self.assertEqual(first_done.status_code, 200)

        second_running = self.client.patch(f"/api/workflows/{workflow_id}", json={
            "status": "running", "stage_index": 1, "stage_status": "running"
        })
        self.assertEqual(second_running.status_code, 200)

        premature_finish = self.client.patch(f"/api/workflows/{workflow_id}", json={
            "status": "completed"
        })
        self.assertEqual(premature_finish.status_code, 409)

    def test_workflow_rejects_boolean_stage_index(self):
        workflow_id = "b" * 16
        stages = [{"name": "Only stage", "task": "Do work", "status": "pending",
                   "output": "", "depends_on": []}]
        self.conn.execute(
            "INSERT INTO workflows (id,user_id,title,goal,plan,status,created,updated) VALUES (?,?,?,?,?,?,?,?)",
            (workflow_id, self.USER[0], "Index test", "Validate stage index",
             __import__("json").dumps(stages), "approved", 1, 1),
        )
        response = self.client.patch(f"/api/workflows/{workflow_id}", json={
            "status": "running", "stage_index": True, "stage_status": "running"
        })
        self.assertEqual(response.status_code, 400)


if __name__ == "__main__":
    unittest.main()
