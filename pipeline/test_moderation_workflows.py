"""Offline shell checks for the moderation workflows. No real gh calls or pushes."""
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent.parent
WORKFLOWS = ROOT / ".github" / "workflows"


def run_blocks(name):
    # Extract YAML literal run blocks at the existing step indentation, without PyYAML.
    text = (WORKFLOWS / name).read_text()
    return [re.sub(r"(?m)^          ", "", block)
            for block in re.findall(r"(?m)^        run: \|\n((?: {10}[^\n]*\n|\n)+)", text)]


class WorkflowTests(unittest.TestCase):
    def test_shell_syntax(self):
        for name, count in (("contribution.yml", 4), ("resource-links.yml", 1)):
            blocks = run_blocks(name)
            self.assertEqual(len(blocks), count)
            for block in blocks:
                subprocess.run(["bash", "-n"], input=block, text=True, check=True)

    def test_failed_link_check_does_not_touch_an_issue(self):
        run, = run_blocks("resource-links.yml")
        with tempfile.TemporaryDirectory() as directory:
            d = Path(directory)
            for name, script in {
                "python3": '#!/bin/bash\nprintf "%s\\n" "$REPORT"\nexit "$CODE"\n',
                "gh": '#!/bin/bash\nprintf "%s\\n" "$*" >> "$LOG"\n'
                      'if [[ "$1 $2" == "issue list" ]]; then echo 123; fi\n',
            }.items():
                f = d / name
                f.write_text(script)
                f.chmod(0o755)
            for code, report, expected in (
                ("1", "Traceback ...", None),
                ("2", "The weekly link check found 0 dead link(s)", None),
                ("0", "The weekly link check found 0 dead link(s)", "issue close"),
                ("1", "The weekly link check found 2 dead link(s)", "issue edit"),
            ):
                with self.subTest(code=code, report=report):
                    log = d / "calls"
                    log.write_text("")
                    result = subprocess.run(["bash", "-e", "-c", run], cwd=d, capture_output=True,
                                            env={**os.environ, "PATH": str(d) + ":" + os.environ["PATH"],
                                                 "CODE": code, "REPORT": report, "LOG": str(log),
                                                 "REPO": "synthetic"}, text=True)
                    if expected is None:
                        self.assertNotEqual(result.returncode, 0)
                        self.assertEqual(log.read_text(), "")
                    else:
                        self.assertEqual(result.returncode, 0)
                        self.assertIn(expected, log.read_text())

    def test_site_posts_are_labelled_then_checked(self):
        # The real check step, with a fake gh that only records what it was asked to do.
        run = run_blocks("contribution.yml")[0]
        correction = "\n\n".join(["<!-- arsenal-form: correction -->", "### Paper\n\nnot-a-paper"])
        for labels, body, expected, checked in (
            ([], correction, ["contribution", "correction"], True),
            ([], "<!-- arsenal-form: feedback -->\n\n### What kind?\n\nAn idea", ["feedback"], False),
            ([], "<!-- arsenal-form: $(touch pwned) -->", [], False),
            (["contribution", "correction"], "### Paper\n\nnot-a-paper", [], True),
        ):
            with self.subTest(labels=labels, body=body), tempfile.TemporaryDirectory() as directory:
                d = Path(directory)
                gh, log = d / "gh", d / "calls"
                gh.write_text('#!/bin/bash\nprintf "%s\\n" "$*" >> "$LOG"\n')
                gh.chmod(0o755)
                log.write_text("")
                (d / "event.json").write_text(json.dumps({"action": "opened"}))
                subprocess.run(["bash", "-e", "-c", run], cwd=ROOT, check=True, capture_output=True, env={
                    **os.environ, "PATH": str(d) + ":" + os.environ["PATH"], "LOG": str(log), "REPO": "synthetic",
                    "NUMBER": "1", "AUTHOR": "student", "LABELS": json.dumps(labels), "BODY": body,
                    "GITHUB_EVENT_PATH": str(d / "event.json"), "RUNNER_TEMP": directory})
                calls = log.read_text().splitlines()
                added = [c.split("--add-label ")[1] for c in calls if c.startswith("issue edit") and "--add-label" in c]
                self.assertEqual(added, expected + (["needs-changes"] if checked else []))
                self.assertEqual(any(c.startswith("issue comment") for c in calls), checked)

    def test_creation_only_git_lease(self):
        # Exercise the exact lease syntax in a temporary bare remote, never GitHub.
        with tempfile.TemporaryDirectory() as directory:
            remote = Path(directory) / "remote"
            local = Path(directory) / "local"
            subprocess.run(["git", "init", "--bare", "-q", str(remote)], check=True)
            subprocess.run(["git", "init", "-q", str(local)], check=True)
            def git(*args, check=True):
                return subprocess.run(["git", "-C", str(local), *args], check=check,
                                      capture_output=True, text=True)
            for message in ("base", "candidate"):
                git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.org",
                    "commit", "-q", "--allow-empty", "-m", message)
            base = git("rev-parse", "HEAD^").stdout.strip()
            ref = "refs/heads/contribution/issue-1"
            lease = "--force-with-lease=" + ref + ":"
            git("push", lease, str(remote), "HEAD:" + ref)
            other = "refs/heads/contribution/issue-2"
            git("push", str(remote), base + ":" + other)
            rejected = git("push", "--force-with-lease=" + other + ":", str(remote),
                           "HEAD:" + other, check=False)
            self.assertNotEqual(rejected.returncode, 0)
            self.assertEqual(git("ls-remote", str(remote), other).stdout.split()[0], base)


if __name__ == "__main__":
    unittest.main()
