# The suggestion gateway

Lets a student send a suggestion from the site without a GitHub account. It's one small Cloudflare Worker. The site
works without it: when it's closed or fails, the form still offers GitHub. Why it exists, and what it may and may not
keep, is in [docs/decisions.md](../docs/decisions.md) ("Issue #8 — the suggestion gateway").

```
form → Worker: are the answers valid? is it a person? sent already? too many today?
     → post in the private queue repo
     → a maintainer reads it there, takes out anything personal, adds `publish`
     → within ten minutes the Worker copies it to the public repo and closes the queue post
     → the usual bot check, `approved` label and PR
```

| File | Job |
|---|---|
| `src/index.ts` | The two addresses (`/status`, `/submit`), the person check and the replies students see |
| `src/suggestion.ts` | Checks the answers with the form's own code from `../src/lib/`, and writes the post |
| `src/ledger.ts` | Remembers what has arrived, so nothing is posted twice, and counts today's suggestions |
| `src/github.ts` | Signs in as the GitHub App and posts |
| `src/publish.ts` | Copies posts labelled `publish` to the public repo |
| `wrangler.jsonc` | Settings: repos, allowed sites, daily limits. No secrets |

The form shares its checking code with the Worker, so after changing `src/lib/contribute.ts`, `correctionDraft.ts` or
`suggestionDraft.ts`, run the tests here and deploy again.

## Working on it

```sh
cd gateway
pnpm install --ignore-workspace
pnpm run check
pnpm test        # runs the Worker in Cloudflare's runtime on your computer, with a pretend GitHub
```

It has its own `package.json` so the site doesn't install Cloudflare's tools.

To try the form with it, build the site with `PUBLIC_GATEWAY_URL` and `PUBLIC_GATEWAY_SITE_KEY` set. Turnstile has
public test keys for this.

## What the form sends

`POST /submit` with JSON. The form has to run Turnstile with the action `suggest`, and get a new token for every try.

```js
{
  kind: 'correction',              // or mcq-explanation, resource, recall, feedback
  receipt: crypto.randomUUID(),    // one per suggestion: keep it when trying again, make a new one if the answers change
  token: '…',                      // from Turnstile
  fields: { paper: '…', … },       // the form's fields by name, as FormData gives them
  questions: [ … ],                // recall only: RecallQuestion[] from suggestionDraft.ts
}
```

The reply is `{ok: true}`, or `{ok: false, code, message, again}`. `message` is written for students, so show it as it
is. `again` says whether trying again could help; if not, offer GitHub. `My GitHub username` isn't allowed as credit
here. `GET /status` gives `{open: true}` when it's worth showing "Send" at all.

The form's side is `src/lib/gateway.ts`. The note it shows above the Send button (`ContributionDialog.astro`) is our
privacy promise: if the gateway ever keeps or shares more than it says, change the note first.

## Setting it up (owner)

Secrets go from you to Cloudflare. Never put one in a chat, an issue, a file in the repo or an AI agent's prompt.

1. **Cloudflare:** make a free account, without adding a card. Invite the other maintainer, so either of you can
   switch it off.
2. **Turnstile:** add a widget for `ial-arsenal.thecodeheist.is-a.dev` and `edexcel-ial-arsenal.vercel.app`. The site
   key is public and goes in the form. The secret key is for step 5.
3. **GitHub App:** give it the public repo as well as the queue repo (App settings → Install App → Configure). It needs
   Issues: write and nothing else. Generate a fresh private key, and delete the older ones.
4. **Deploy:** `pnpm exec wrangler login`, then `pnpm run deploy`. It starts closed.
5. **Secrets:** run each of these and paste the value when it asks.
   ```sh
   pnpm exec wrangler secret put GITHUB_PRIVATE_KEY < the-key.pem   # then delete the file
   pnpm exec wrangler secret put TURNSTILE_SECRET
   openssl rand -hex 32 | pnpm exec wrangler secret put HASH_SECRET
   ```
6. **Queue repo:** add the labels `publish` and `published`.
7. **Public repo:** set the Actions variable `CONTRIBUTION_APP_LOGIN` to the App's login, like `name-of-app[bot]`.
   Without it the bot refuses the copies.

8. **The site:** put the Worker's address and the Turnstile site key in `src/lib/gatewayConfig.mjs`, and say in
   CONTRIBUTING.md that an account isn't needed. The address is public, and by default it's named after your Cloudflare
   account's email, so change the `workers.dev` name in the dashboard first if you don't want that shown.

Before opening it to students, try it from start to finish with a test suggestion, and check in Cloudflare's dashboard
that the Worker stays inside the free plan's 10 ms of CPU time.

## Switching it on and off

In Cloudflare: Workers → `arsenal-gateway` → Settings → Variables → `GATEWAY_ENABLED`. `true` opens it. Anything else,
or no variable, closes it at once. Deploying never changes it. If Cloudflare can't be reached, suspending the GitHub
App stops everything too.

## When something goes wrong

- **Students say it won't send:** Workers → `arsenal-gateway` → Logs. The lines say what failed, never what was sent.
- **Spam gets through:** close it, or lower `PERSON_DAY_LIMIT` and `TOTAL_DAY_LIMIT` in `wrangler.jsonc` and deploy.
- **A post labelled `publish` stays open:** it's tried again every ten minutes. Check the logs, and step 3.
- **The key may have leaked:** delete it in the App's settings, then generate a new one and do step 5 again.
- **Before adding `publish`,** look for `@names` as well as personal details: in public, GitHub notifies that person.
