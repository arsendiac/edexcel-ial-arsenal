"""Which kind a suggestion is, and failing closed on stale approval events. No network or registry writes here."""
import json
import re
import sys
from pathlib import Path

KINDS = frozenset(("correction", "resource", "mcq-explanation", "recall"))


# The site's posts are ordinary issues, which a student can't label, so their first line says which kind they are
# (contributionPost in src/lib/contribute.ts). Only the first line counts: anything further down is the student's text.
FORM_RE = re.compile(r"\s*<!-- arsenal-form: ([a-z-]+) -->")


class StaleApproval(ValueError):
    pass


def form_kind(labels, body):
    """(kind to check, labels to add) for a new or edited issue. The kind is "" when there's nothing to check:
    feedback goes straight to the maintainers, and other issues aren't ours. Labels already there win."""
    labels = set(labels)
    if labels & (KINDS | {"contribution", "feedback"}):
        kinds = labels & KINDS
        return (next(iter(kinds)) if "contribution" in labels and len(kinds) == 1 else ""), []
    m = FORM_RE.match(body or "")
    kind = m.group(1) if m else ""
    if kind == "feedback":
        return "", ["feedback"]
    return (kind, ["contribution", kind]) if kind in KINDS else ("", [])


def issue_kind(issue):
    labels = {label["name"] for label in issue["labels"]}
    kinds = labels & KINDS
    if "contribution" not in labels or len(kinds) != 1:
        raise StaleApproval("Expected exactly one supported contribution kind.")
    return next(iter(kinds))


def approved_kind(event, current):
    """Return the approved kind only when the current issue matches the approval event."""
    original = event["issue"]
    if (event.get("action") != "labeled" or event.get("label", {}).get("name") != "approved"
            or event.get("sender", {}).get("type") != "User"):
        raise StaleApproval("Expected a human approval event.")
    kind = issue_kind(original)
    if issue_kind(current) != kind:
        raise StaleApproval("The contribution kind changed. Review again.")
    for issue in (original, current):
        labels = {label["name"] for label in issue["labels"]}
        if issue.get("state") != "open" or "approved" not in labels or "pr-open" in labels:
            raise StaleApproval("The issue is no longer eligible for a new PR.")
    if original["number"] != current["number"] or original.get("body") != current.get("body"):
        raise StaleApproval("The approved issue or its draft changed. Review again.")
    if any(original["user"].get(k) != current["user"].get(k) for k in ("id", "login", "type")):
        raise StaleApproval("The contribution author changed. Review again.")
    return kind


def main():
    try:
        event, current = (json.loads(Path(path).read_text(encoding="utf-8")) for path in sys.argv[1:])
        print(approved_kind(event, current))
    except StaleApproval as exc:
        sys.exit(str(exc))
    except (ValueError, KeyError, TypeError, OSError, AttributeError):
        sys.exit("Could not verify the approval snapshot.")


if __name__ == "__main__":
    main()
