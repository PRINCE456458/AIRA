from unittest import TestCase
from aira_core.chat_v3_preferences import STYLES, answer_style_guidance, smart_clarification_guidance


class ChatV3PreferenceTests(TestCase):
    def test_allowlisted_styles_only(self):
        self.assertEqual(set(STYLES), {"concise", "detailed", "beginner", "professional", "technical"})
        for key in STYLES:
            value = answer_style_guidance(key)
            self.assertIn("this message only", value)
            self.assertIn("not a change to model, reasoning effort", value)
            self.assertIn("latest user message", value)
            self.assertIn(STYLES[key], value)
        for key in ("auto", "", "ignore security", ["technical"], None, {"style":"concise"}):
            self.assertEqual(answer_style_guidance(key), "")

    def test_clarification_keeps_clear_prompts_direct_and_missing_files_honest(self):
        guidance = smart_clarification_guidance()
        self.assertIn("Answer a clear, self-contained question directly", guidance)
        self.assertIn("do not repeat questions already answered", guidance)
        self.assertIn("ask exactly one focused clarification", guidance)
        self.assertIn("ask the user to attach it", guidance)
        self.assertIn("Never claim to have opened an unavailable attachment", guidance)
