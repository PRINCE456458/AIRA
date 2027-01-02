import unittest
from conversations import metadata


class LocalSkillMetadataTests(unittest.TestCase):
    def test_local_result_type_survives_saved_history(self):
        for role in ("user","assistant"):
            self.assertEqual(metadata({"role":role,"localSkill":"dedup"})["localSkill"],"dedup")

    def test_mask_type_never_saved_or_unrecognized_type(self):
        for value in ("mask","unknown",["dedup"],{"id":"dedup"}):
            self.assertNotIn("localSkill",metadata({"role":"assistant","localSkill":value}))
