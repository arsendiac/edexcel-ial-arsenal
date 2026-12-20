# Security policy

Edexcel IAL Arsenal is used by students all over the world, so we take security problems seriously, even though
the site is small and run by students.

## Reporting a problem

**Please don't open a public issue for a security problem.** Report it privately instead:

1. Go to the repository's [Security tab](https://github.com/TheCodeHeist/edexcel-ial-arsenal/security).
2. Choose **Report a vulnerability**.
3. Say what you found, how to make it happen, and what someone could do with it.

Only the maintainers can see the report. If you can't use GitHub, open a public issue that just says you have a
security problem to report, without the details, and we'll find a private way to talk.

## What happens next

The maintainers are students, so we can't promise fixed response times. We aim to:

- reply within a week to say we've read the report;
- fix serious problems first, before any other work;
- tell you when the fix is live, and credit you in the fix (by name and GitHub account) unless you'd rather we
  didn't.

Please give us a fair chance to fix the problem before you tell anyone else about it.

## What counts

The site has no server, database or accounts of its own, so the problems that matter most are:

- **anything that runs code in a visitor's browser** that we didn't write: through Kernel's replies, a community
  resource or suggestion, a paper page, a lab, or the address bar;
- **anything that could expose a student's own data**: their Gemini key, their Puter session, or the progress the
  site keeps in their browser;
- **the contribution workflow**: a GitHub issue that makes our GitHub Action run something it shouldn't, or changes
  the site without a maintainer approving it;
- **secrets** committed to the repository by mistake.

These aren't security problems, but please still report them through the
[Contribute page](https://ial-arsenal.thecodeheist.is-a.dev/contribute/):

- a wrong answer, mark scheme or explanation on a past paper (to students this matters just as much!);
- broken links, or a resource that has gone bad.

Problems in Puter, Google's Gemini API, GeoGebra or Vercel themselves belong to those projects, though we'd like to
hear if the site uses one of them in an unsafe way.

## What's already in place

- Every page has a Content Security Policy, so the browser refuses to run scripts the site didn't ship.
- Kernel's replies are cleaned (DOMPurify) before they're shown.
- Community suggestions are checked by `pipeline/contribute.py` and only reach the site after a maintainer approves
  them.
- GitHub's CodeQL scanning, Dependabot and secret scanning (with push protection) watch every change.
