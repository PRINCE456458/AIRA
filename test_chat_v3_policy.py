from unittest import TestCase
from aira_core.chat_v3_policy import strict_contract,check_strict,only_files,missing_file_comparison,style_guidance,active_numbered_choice,current_correction_guidance
from aira_core.contracts import AIError

class Policy(TestCase):
    def test_json_addition_objective(self):
        c=strict_contract("Only JSON with exactly two keys, total and unit. Add 250 g to 750 g in grams")
        self.assertEqual(check_strict('{"total":1000,"unit":"g"}',c),'{"total":1000,"unit":"g"}')
        for bad in ['{"total":999,"unit":"g"}','{"total":1000,"unit":"kg"}','{"total":1000,"total":1000,"unit":"g"}','{"total":1000,"unit":"g","extra":true}','```json\n{"total":1000,"unit":"g"}\n```','{"total":NaN,"unit":"g"}']:
            with self.subTest(bad=bad),self.assertRaises(AIError):check_strict(bad,c)
    def test_no_guessed_strict_format_and_scope(self):
        self.assertIsNone(strict_contract("Explain a Python loop to a beginner"))
        self.assertTrue(only_files("Use only my PDF"))
        self.assertFalse(only_files("Compare these two files"))
        self.assertTrue(missing_file_comparison("Compare these two files",["a"]))
        self.assertFalse(missing_file_comparison("Compare these two files",["a","b"]))
        self.assertIn("professional",style_guidance("professional"))
        self.assertEqual(style_guidance({"invalid":"value"}),"")


    def test_multilingual_short_choice_same_path_only(self):
        history=[{"role":"assistant","content":"1. SQLite\n2. PostgreSQL"},{"role":"user","content":"doosra wala Gujarati mein samjhao"}]
        self.assertIn("PostgreSQL",active_numbered_choice(history,history[-1]["content"]))
        history.extend([{"role":"assistant","content":"PostgreSQL explanation"},{"role":"user","content":"ab pehle wale ka example"}])
        self.assertIn("SQLite",active_numbered_choice(history,history[-1]["content"]))
        self.assertEqual(active_numbered_choice([{"role":"user","content":"haan"}],"haan"),"")
        self.assertEqual(active_numbered_choice(history+[{"role":"user","content":"new topic"},{"role":"user","content":"doosra wala"}],"doosra wala"),"")


    def test_current_correction_without_optional_memory(self):
        messages=[{"role":"user","content":"Use port 8000"},{"role":"assistant","content":"The port is 8000"},{"role":"user","content":"Correction, use 8007 for this chat."},{"role":"assistant","content":"Noted."},{"role":"user","content":"Next example"}]
        guidance=current_correction_guidance(messages,"Next example")
        self.assertIn("8007",guidance)
        self.assertEqual(current_correction_guidance([{"role":"user","content":"Next example"}],"Next example"),"")
