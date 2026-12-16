"""Final offline moderation checks. No real registry or GitHub writes."""
import copy
import json
import shutil
import unittest

import contribute
from contribution_guard import StaleApproval, approved_kind
from test_contribute import body, sandbox
from test_contribution_guard import fixture

APP = "example-contributions[bot]"


class FinalModeration(unittest.TestCase):
    def setUp(self):
        old_reg, old_root, old_preview = contribute.REG, contribute.reviews.ROOT, contribute.PREVIEW
        self.root = sandbox()
        self.addCleanup(shutil.rmtree, self.root)
        self.addCleanup(setattr, contribute, "REG", old_reg)
        self.addCleanup(setattr, contribute.reviews, "ROOT", old_root)
        self.addCleanup(setattr, contribute, "PREVIEW", old_preview)
        self.fields = {"Subject": "Physics", "Spec points": "28",
                       "Link": "https://example.org/fixture", "Title": "Synthetic test resource",
                       "Type": "Video", "Made by": "Test creator", "Start at": "",
                       "Why it's good": "Synthetic moderation fixture only.",
                       "Checks": "- [x] This links to the original",
                       "Credit": "The name below", "Name to show": "Test Student"}

    def snapshot(self):
        return {str(p.relative_to(self.root)): p.read_bytes()
                for p in self.root.rglob("*") if p.is_file()}

    def author(self, text):
        return contribute.validated_contribution_author(text, APP, "Bot", APP)

    def test_named_credit_survives_apply(self):
        text = body(self.fields)
        before = self.snapshot()
        self.assertTrue(contribute.check("resource", text, 101, self.author(text))["ok"])
        self.assertEqual(before, self.snapshot())
        result = contribute.apply("resource", text, 101, self.author(text))
        resource = json.loads((contribute.REG / "physics/resources.json").read_text())["resources"][0]
        credit = json.loads((contribute.REG / "contributors.json").read_text())["contributions"][0]
        self.assertEqual(resource["by"], {"name": "Test Student"})
        self.assertEqual(credit["name"], "Test Student")
        self.assertNotIn("github", credit)
        self.assertNotIn(APP, result["body"])

    def test_anonymous_credit_not_written(self):
        text = body({**self.fields, "Credit": "Don't credit me", "Name to show": ""})
        contribute.apply("resource", text, 102, self.author(text))
        resource = json.loads((contribute.REG / "physics/resources.json").read_text())["resources"][0]
        self.assertNotIn("by", resource)
        self.assertFalse((contribute.REG / "contributors.json").exists())

    def test_invalid_content_leaves_registry_untouched(self):
        for changes in ({"Spec points": "not-a-point"}, {"Checks": "- [ ] no"},
                        {"Link": "javascript:alert(1)"}, {"Why it's good": ""}):
            with self.subTest(changes=changes):
                text = body({**self.fields, **changes})
                before = self.snapshot()
                self.assertFalse(contribute.check("resource", text, 103, self.author(text))["ok"])
                with self.assertRaises(contribute.Invalid):
                    contribute.apply("resource", text, 103, self.author(text))
                self.assertEqual(before, self.snapshot())

    def test_duplicate_resource_no_write(self):
        text = body(self.fields)
        contribute.apply("resource", text, 104, self.author(text))
        before = self.snapshot()
        self.assertFalse(contribute.check("resource", text, 105, self.author(text))["ok"])
        with self.assertRaises(contribute.Invalid):
            contribute.apply("resource", text, 105, self.author(text))
        self.assertEqual(before, self.snapshot())

    def test_edited_and_closed_contribution_cannot_use_old_approval(self):
        event, current = fixture()
        before = self.snapshot()
        for changed in ({"body": "changed after approval"}, {"state": "closed"},
                        {"labels": [{"name": "contribution"}, {"name": "recall"}]}):
            with self.subTest(changed=changed):
                with self.assertRaises(StaleApproval):
                    approved_kind(event, {**copy.deepcopy(current), **changed})
        self.assertEqual(before, self.snapshot())


if __name__ == "__main__":
    unittest.main()
