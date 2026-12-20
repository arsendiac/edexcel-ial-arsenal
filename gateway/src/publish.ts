/* Copies suggestions to the public repo once a maintainer has read them in the private queue and added the `publish`
   label. The copy is what the queue post says at that moment, so a maintainer can take personal details out first. The
   public repo's own workflow then checks it and waits for `approved`, like any other suggestion.
   This polls instead of listening for GitHub's webhooks, so there's no second public address or secret to look after. */
import { ledger, type Env } from './env.ts';
import { github, postOnce, type Issue } from './github.ts';
import { receiptIn } from './suggestion.ts';

export async function publishLabelled(env: Env) {
  const queue = await github(env, [env.QUEUE_REPO]);
  const waiting = await queue.labelled(env.QUEUE_REPO, 'publish');
  if (!waiting.length) return;

  async function copy(issue: Issue) {
    const line = receiptIn(issue.body);
    const labels = issue.labels.map((l) => l.name).filter((l) => l !== 'publish');
    if (!line) {
      await queue.update(env.QUEUE_REPO, issue.number, { labels });
      await queue.comment(env.QUEUE_REPO, issue.number, "Not copied: the two hidden lines at the top of the post are missing, so it can't be matched to a suggestion from the site. Put them back, or post it by hand.");
      return;
    }
    const claim = await ledger(env).claimCopy(issue.number);
    if (claim === 'busy') return;
    let number = typeof claim === 'number' ? claim : undefined;
    if (!number) {
      const posted = await postOnce(env, env.PUBLIC_REPO, { title: issue.title, body: issue.body! }, line, claim === 'look');
      await ledger(env).finishCopy(issue.number, posted.outcome, posted.number);
      number = posted.number;
      if (!number) return;   // still labelled, so the next run tries again
    }
    await queue.update(env.QUEUE_REPO, issue.number, { labels: [...labels, 'published'], state: 'closed' });
    await queue.comment(env.QUEUE_REPO, issue.number, `Copied to https://github.com/${env.PUBLIC_REPO}/issues/${number}`);
  }

  // One that fails stays labelled for the next run and doesn't hold up the others.
  for (const issue of waiting) {
    try { await copy(issue); } catch (error) { console.error('copy failed', issue.number, error instanceof Error ? error.message : error); }
  }
}
