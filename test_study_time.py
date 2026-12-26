from unittest import TestCase
from app import study_time_guidance


class StudyTime(TestCase):
    def test_plan_and_followups(self):
        turns = []
        def ask(text):
            turns.append({"role":"user","content":text})
            return study_time_guidance(turns)
        plan = ask("Create a 7-day revision schedule for my exams with 3 focused hours per day")
        self.assertIn("1260 focused minutes",plan)
        self.assertIn("180 minutes",plan)
        update = ask("Day 7 fix karo. 18:00 se start, Maths 95 min, C 55 min, baaki Physics. Beech me do 7-minute breaks extra.")
        self.assertIn("21:14",update)
        limit = ask("Ab 21:00 tak hi time hai, 18:00 start, dono breaks same. Kya 180 focused minutes possible hain?")
        self.assertIn("166 minutes",limit)
        self.assertIn("Shortfall: 14 minutes",limit)
        self.assertFalse(ask("What is the capital of France?"))
        self.assertIn("90 minutes",ask("Study plan with 1.5 focused hours daily"))
