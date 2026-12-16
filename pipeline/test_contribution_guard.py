"""Offline approval snapshot tests; never call GitHub or change registry data."""
import copy
import unittest

from contribution_guard import StaleApproval, approved_kind


def fixture():
    issue = {"number": 17, "state": "open", "body": "original draft",
             "user": {"id": 123, "login": "contributions[bot]", "type": "Bot"},
             "labels": [{"name": x} for x in ("contribution", "recall", "approved")]}
    event = {"action": "labeled", "label": {"name": "approved"},
             "sender": {"type": "User"}, "issue": issue}
    return event, copy.deepcopy(issue)


class ApprovalTests(unittest.TestCase):
    def test_matching_approval(self):
        event, current = fixture()
        current["labels"].append({"name": "needs-review"})
        self.assertEqual(approved_kind(event, current), "recall")

    def test_stale_issue(self):
        for key, value in (("body", "edited draft"), ("number", 18), ("state", "closed")):
            with self.subTest(key=key):
                event, current = fixture()
                current[key] = value
                with self.assertRaises(StaleApproval):
                    approved_kind(event, current)

    def test_revoked_approval(self):
        event, current = fixture()
        current["labels"].pop()
        with self.assertRaises(StaleApproval):
            approved_kind(event, current)

    def test_existing_pr(self):
        event, current = fixture()
        current["labels"].append({"name": "pr-open"})
        with self.assertRaises(StaleApproval):
            approved_kind(event, current)

    def test_changed_or_ambiguous_kind(self):
        for extra in (["resource"], ["recall", "resource"], []):
            with self.subTest(extra=extra):
                event, current = fixture()
                current["labels"] = [{"name": x} for x in ["contribution", "approved", *extra]]
                with self.assertRaises(StaleApproval):
                    approved_kind(event, current)

    def test_wrong_event(self):
        for action, label, sender in (("edited", "approved", "User"), ("labeled", "other", "User"),
                                      ("labeled", "approved", "Bot")):
            with self.subTest(action=action, label=label, sender=sender):
                event, current = fixture()
                event.update(action=action, label={"name": label}, sender={"type": sender})
                with self.assertRaises(StaleApproval):
                    approved_kind(event, current)

    def test_author_change(self):
        for key, value in (("login", "other[bot]"), ("type", "User"), ("id", 456)):
            with self.subTest(key=key):
                event, current = fixture()
                current["user"][key] = value
                with self.assertRaises(StaleApproval):
                    approved_kind(event, current)


if __name__ == "__main__":
    unittest.main()
