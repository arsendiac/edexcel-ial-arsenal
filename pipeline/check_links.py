"""Check that every community resource link still works (registry/<subject>/resources.json).

Resources link out to other people's sites, and videos get taken down or made private, so a weekly workflow
(.github/workflows/resource-links.yml) runs this and keeps one issue open listing the dead links. A person then
fixes or removes them; nothing is changed automatically, because a link that fails once may only be down for now.

    python pipeline/check_links.py              print a report; exit 1 if any link is dead
    python pipeline/check_links.py --markdown   the same report as Markdown, for the issue

YouTube pages answer 200 even for a removed video, so YouTube links are checked through its oEmbed endpoint,
which answers 4xx for a video that is gone or private. Other links get a HEAD request, then a GET if the site
refuses HEAD. Only a 404 or 410, or a failed connection twice in a row, counts as dead: a 403 or 429 usually
means the site blocks robots, not that the page is gone.

Standard library only, like contribute.py, so the workflow needs no install step.
"""
import argparse
import json
import sys
import time
import urllib.parse
import http.client
from resource_safety import UnsafeResourceURL, validate_url, probe
from pathlib import Path

REG = Path(__file__).resolve().parent.parent / "registry"
UA = "Mozilla/5.0 (compatible; ial-arsenal-link-check)"
YT = ("youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be")
DEAD = {404, 410}


def status(url, method="HEAD"):
    code, _ = probe(url, method, {"User-Agent": UA, **({"Range": "bytes=0-0"} if method == "GET" else {})}, timeout=20)
    return code


def check(url):
    """None if the link works (or can't be judged), else why it looks dead."""
    try:
        _, host, _ = validate_url(url)
    except UnsafeResourceURL:
        return "unsafe resource address; review or remove"
    target = url
    if host in YT:
        target = "https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote(url, safe="")
    for attempt in range(2):
        try:
            code = status(target, "GET" if host in YT else "HEAD")
            if code in (405, 501) or (code >= 400 and code not in DEAD and host not in YT):
                code = status(target, "GET")
            if host in YT and code in (400, 401, 403, 404):
                return f"video gone or private ({code})"
            return f"HTTP {code}" if code in DEAD else None
        except UnsafeResourceURL:
            return "unsafe address or redirect; review or remove"
        except (TimeoutError, OSError, http.client.HTTPException) as e:
            if attempt:
                return f"no answer ({getattr(e, 'reason', e)})"
            time.sleep(5)
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--markdown", action="store_true")
    args = ap.parse_args()
    dead = []
    total = 0
    for f in sorted(REG.glob("*/resources.json")):
        for r in json.loads(f.read_text()).get("resources", []):
            total += 1
            why = check(r["url"])
            if why:
                dead.append((f.parent.name, r, why))
    if args.markdown:
        lines = [f"The weekly link check found {len(dead)} dead link(s) among {total} resources. Fix the link or "
                 "remove the entry from `registry/<subject>/resources.json`, then this issue closes itself on the "
                 "next clean run.", ""]
        lines += [f"- **{s}** `{r['id']}` [{r['title']}]({r['url']}) by {r['creator']}: {why}" for s, r, why in dead]
        print("\n".join(lines))
    else:
        print(f"{total} resources, {len(dead)} dead")
        for s, r, why in dead:
            print(f"  {s} {r['id']} {r['url']}: {why}")
    sys.exit(1 if dead else 0)


if __name__ == "__main__":
    main()
