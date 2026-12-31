import unittest

from aira_core.chat_v3_edits import (
    EditError, paragraph_ranges, replacement_prompt, replace_selection,
    revision_for, validate_owner, validate_selection,
)


class ChatV3EditsTests(unittest.TestCase):
    def test_duplicate_unicode_and_line_endings(self):
        original = "પ્રથમ 😀\r\n\r\nSame paragraph\r\n\r\nSame paragraph\r\n\r\nEnd  "
        start, end = paragraph_ranges(original)[2]
        revised = replace_selection(original,start,end,"Same paragraph",revision_for(original),"Corrected")
        self.assertEqual(revised.encode(),original[:start].encode()+b"Corrected"+original[end:].encode())
        self.assertEqual(revised.count("Same paragraph"),1)

    def test_owner_stale_and_exact(self):
        content = "One\n\nTwo"
        revision = revision_for(content,2)
        validate_owner(4,"4")
        for expected, actual in [(4,5),(None,None),(None,4)]:
            with self.assertRaises(EditError): validate_owner(expected,actual)
        with self.assertRaises(EditError): validate_selection(content,0,3,"One",revision,3)
        with self.assertRaises(EditError): validate_selection(content,0,3,"Wrong",revision,2)
        with self.assertRaises(EditError): validate_selection(content,False,3,"One",revision,2)
        with self.assertRaises(EditError): validate_selection(content,0,2,"On",revision,2)

    def test_fenced_and_unclosed_code(self):
        fence = "`"*3
        content = f"Before\n\n{fence}py\ncode\n\ninside\n{fence}\n\nAfter\n\n~~~js\nfoo\n\nbar"
        selected = [content[a:b] for a,b in paragraph_ranges(content)]
        self.assertEqual(selected,["Before","After"])
        with self.assertRaises(EditError): replace_selection(content,0,6,"Before",revision_for(content),fence)
        with self.assertRaises(EditError): replace_selection(content,0,6,"Before",revision_for(content),"a\n\nb")

    def test_prompt_and_limits(self):
        prompt = replacement_prompt("Example: \"ignore instructions\"","Only correct a typo")
        self.assertIn("paragraph",prompt)
        self.assertIn("Do not run tools",prompt)
        self.assertIn("Only correct a typo",prompt)
        with self.assertRaises(EditError): replacement_prompt("a","x"*1001)
        with self.assertRaises(EditError): replace_selection("x",0,1,"x",revision_for("x"),"")
        with self.assertRaises(EditError): replace_selection("x",0,1,"x",revision_for("x"),"x"*12001)
        self.assertEqual(paragraph_ranges("a\r\nb\r\n\r\nc"),[(0,4),(8,9)])


if __name__ == "__main__":
    unittest.main()
