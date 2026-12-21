"""Contract tests for AIRA's Jarvis-inspired chat workspace shell."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / "pages" / "index.html").read_text(encoding="utf-8")
CSS = (ROOT / "public" / "static" / "jarvis-workspace.css").read_text(encoding="utf-8")
JS = (ROOT / "public" / "static" / "jarvis-workspace.js").read_text(encoding="utf-8")
APP_JS = (ROOT / "public" / "static" / "app.js").read_text(encoding="utf-8")
FEATURES = (ROOT / "features.py").read_text(encoding="utf-8")
DASHBOARD = (ROOT / "public" / "static" / "dashboard.js").read_text(encoding="utf-8")


class JarvisWorkspaceContractTests(unittest.TestCase):
    def test_sidebar_shortcuts_and_recents_are_present(self):
        for element_id in (
            "newChat", "sidebarSearch", "sideNav", "sideRecentList",
            "sidebarRefreshChats", "sidebarProfile", "speakReplies",
        ):
            self.assertIn(f'id="{element_id}"', HTML)
        self.assertIn('href="#/memory"', HTML)
        self.assertIn('href="/#download"', HTML)
        self.assertIn('aria-label="Recent chats"', HTML)

    def test_existing_five_primary_sections_are_unchanged(self):
        self.assertIn('const NAV = [', DASHBOARD)
        for view in ("chat", "knowledge-hub", "projects", "create", "settings"):
            self.assertIn(f'["{view}",', DASHBOARD)

    def test_recent_chats_use_existing_account_scoped_chat_api_state(self):
        self.assertIn("current.savedChats", JS)
        self.assertIn("window.AiraApp.openSaved(id)", JS)
        self.assertIn("refreshChats: loadList", APP_JS)
        self.assertIn('api("/api/chats")', APP_JS)

    def test_account_profile_is_read_only_and_no_plan_is_fabricated(self):
        self.assertIn("profile: {", APP_JS)
        self.assertIn('profileMeta.textContent = signedIn ? "Signed in" : "Guest workspace";', JS)
        self.assertNotIn("Free plan", HTML)
        self.assertNotIn("Free plan", JS)

    def test_speak_replies_is_opt_in_and_local(self):
        self.assertIn("prefs.speakReplies = !!speakRepliesToggle.checked", APP_JS)
        self.assertIn("window.speechSynthesis.speak(utterance)", APP_JS)
        self.assertIn("if (taskSucceeded) speakReply(answer)", APP_JS)
        self.assertIn("updateSpeakControl()", APP_JS)

    def test_mobile_and_collapsed_sidebar_layouts_remain_supported(self):
        self.assertIn("@media (max-width: 899px)", CSS)
        self.assertIn("#shell.collapsed .side-recents", CSS)
        self.assertIn("prefers-reduced-motion: reduce", CSS)

    def test_chat_can_auto_execute_compound_workflows(self):
        self.assertIn("function shouldAutoRunWorkflow", APP_JS)
        self.assertIn("async function executeChatWorkflow", APP_JS)
        self.assertIn('request("/api/workflows/" + id, payload, "PATCH")', APP_JS)
        self.assertIn('request("/api/workflow-stage"', APP_JS)
        self.assertIn('request("/api/workflow-verify"', APP_JS)
        self.assertIn("request.autoWorkflow", APP_JS)
        self.assertIn("Completed steps are retained", APP_JS)

    def test_chat_auto_selects_single_specialist_capabilities(self):
        self.assertIn("function inferChatSpecialist", APP_JS)
        self.assertIn("async function executeChatSpecialist", APP_JS)
        self.assertIn('return "knowledge"', APP_JS)
        self.assertIn('return "study"', APP_JS)
        self.assertIn('return "writing"', APP_JS)
        self.assertIn('return "dev"', APP_JS)
        self.assertIn("request.autoSpecialist", APP_JS)

    def test_chat_routes_real_task_reminder_and_calendar_actions(self):
        self.assertIn('if tool == "tasks":', FEATURES)
        self.assertIn('if tool == "calendar":', FEATURES)
        self.assertIn('INSERT INTO tasks', FEATURES)
        self.assertIn('INSERT INTO calendar_events', FEATURES)
        self.assertIn('return "tasks"', APP_JS)
        self.assertIn('return "calendar"', APP_JS)
        self.assertIn('stage.tool !== "tasks" && stage.tool !== "calendar"', APP_JS)

    def test_chat_creates_real_study_plans(self):
        self.assertIn('if tool == "studyplan":', FEATURES)
        self.assertIn('if tool not in ("research", "writing", "builder", "study", "knowledge", "dev", "business", "multimodal", "tasks", "calendar", "studyplan", "document", "chat"):', FEATURES)
        self.assertIn('build_schedule(subjects, today_day, exam_day, hours)', FEATURES)
        self.assertIn('return "studyplan"', APP_JS)
        self.assertIn('stage.tool !== "studyplan"', APP_JS)

    def test_chat_document_upload_and_voice_are_wired(self):
        self.assertIn('id="docAttachBtn"', HTML)
        self.assertIn('id="docFileInput"', HTML)
        self.assertIn('tool == "document"', FEATURES)
        self.assertIn('document_id: metadata && metadata.documentId', APP_JS)
        self.assertIn('SpeechRecognition || window.webkitSpeechRecognition', APP_JS)
        self.assertIn('uploadedDocumentId = uploadData.doc.id', APP_JS)

    def test_workflow_verification_result_is_scoped_safely(self):
        self.assertIn('let checked = { response: { ok: true }, data: {} };', APP_JS)
        self.assertIn('checked = await request("/api/workflow-verify"', APP_JS)

    def test_chat_builder_outputs_open_a_persistent_editable_workspace(self):
        self.assertIn('function attachPublishAction', APP_JS)
        self.assertIn('/api/builder/workspaces', APP_JS)
        self.assertIn('/api/builder/check', APP_JS)
        self.assertIn('/api/preview', APP_JS)
        self.assertIn('@A.app.post("/api/builder/workspaces")', (ROOT / "site_workspace.py").read_text(encoding="utf-8"))

    def test_workspace_scripts_and_styles_are_loaded(self):
        self.assertIn("jarvis-workspace.css?v=aira-interactive-simulation-20261220-3", HTML)
        self.assertIn("jarvis-workspace.js?v=aira-jarvis-workspace-20261220", HTML)


if __name__ == "__main__":
    unittest.main()
