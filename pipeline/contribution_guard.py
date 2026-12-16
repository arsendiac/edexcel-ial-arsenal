"""Fail closed on stale approval events. No network or registry writes here."""
import json
import sys
from pathlib import Path

KINDS = frozenset(("correction", "resource", "mcq-explanation", "recall"))


class StaleApproval(ValueError):
    pass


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
