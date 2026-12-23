# Self-hosting Zorli

This guide takes you from a fresh Cloudflare account to a working instance of your own. Plan on about an hour, most of it in the BuildBase and Google consoles. You run one script; everything else is a few clicks or happens in the app's own setup page.

The instance is two Workers in your Cloudflare account: `<prefix>-api` (the API, with its database, storage, queues and background jobs) and `<prefix>-app` (the web app). The prefix is `zorli` unless you choose another. The only secret you set by hand is `MASTER_KEY`; everything else is worked out by the Workers or entered on the setup page (decision D-024, docs/configuration.md).

| Guide                                      | When you need it                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| This page                                  | Always: resources, deploy, `MASTER_KEY`, first-run setup                                   |
| [buildbase.md](buildbase.md)               | Always: sign-in, workspaces and roles come from BuildBase                                  |
| [google.md](google.md)                     | To connect Gmail or Google Workspace mailboxes                                             |
| [domains.md](domains.md)                   | To move the app and API from workers.dev to your own domain, and to set up sending domains |
| [tracking-domains.md](tracking-domains.md) | Optional: tracking and unsubscribe links on your customers' own subdomains                 |
| [connect-an-agent.md](connect-an-agent.md) | Optional: let people connect AI agents (Claude, ChatGPT, Cursor) over MCP                  |
| [upgrades.md](upgrades.md)                 | Every time you take a new version                                                          |
| [remove.md](remove.md)                     | To delete a test or old instance, or to start again from nothing                           |
| [branding.md](branding.md)                 | Optional: rebrand or white-label the instance (name, logo, colours, links)                 |

Mailboxes on any other host (Zoho, Fastmail, your own server) connect with SMTP and IMAP from the app and need no setup here.

## What you need

- A Cloudflare account on the **Workers Paid** plan (Queues, Workflows and Browser Run need it), with **R2** turned on once: in the dashboard open **R2 Object Storage** and accept the terms.
- A BuildBase organisation ([buildbase.md](buildbase.md)).
- Node.js 22 and Git on your machine. pnpm comes through Corepack.
- A GitHub account, if you want Cloudflare to deploy every change for you (optional, below).

## 1. Get the code

Fork the repository on GitHub (or copy it into a repository of your own), then clone your copy and install:

```bash
git clone https://github.com/<you>/<your-copy>.git zorli && cd zorli
```

```bash
corepack enable
```

```bash
pnpm install
```

## 2. Make a Cloudflare API token

In the dashboard: **My Profile** > **API Tokens** > **Create Token** > **Create Custom Token**. Give it these **Account** permissions. Under **Account Resources**, choose **Include** and the one account the instance will live in, not all accounts:

| Permission               | Why                                                                                       |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| Account Settings: Read   | Find your account                                                                         |
| D1: Edit                 | Create the database and apply migrations                                                  |
| Workers R2 Storage: Edit | Create the storage bucket                                                                 |
| Workers KV Storage: Edit | Create the cache namespace                                                                |
| Queues: Edit             | Create the eight queues and attach the API as their consumer                              |
| Vectorize: Edit          | Create the memory index                                                                   |
| AI Gateway: Edit         | Create the AI Gateway                                                                     |
| Workers Scripts: Edit    | Deploy the Workers, set `MASTER_KEY`, read the Durable Objects and Workflows they created |
| Workers Tail: Read       | Read the API's logs for the setup code                                                    |

Copy the token once Cloudflare shows it. Put it in your shell without it landing in your shell history (paste it, press Enter):

```bash
read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN
```

If you belong to more than one Cloudflare account, name the one to use as well. Its id is in the dashboard's address, `dash.cloudflare.com/<account id>`. The script and every Wrangler command below read it, so you need no `--account-id`:

```bash
export CLOUDFLARE_ACCOUNT_ID=<your account id>
```

A new terminal keeps neither value: set both again before you run a later step there.

Keep the token to yourself. The script sends it to Cloudflare's API and to Wrangler only; it never prints or saves it.

## 3. Create the resources

See what the script would do first. It only reads:

```bash
node scripts/setup-cloudflare.mjs --dry-run
```

Then run it. Add `--prefix <name>` to the first run if you want names other than `zorli-…` (later runs read it from `apps/api/wrangler.self-host.jsonc`), and `--location` with the region nearest your team, for the database and the bucket: `weur`, `eeur`, `enam`, `wnam`, `apac` or `oc`. Choose it now, because neither can be moved later:

```bash
node scripts/setup-cloudflare.mjs
```

It prints one line per resource: `created`, or `exists` for one it found (running it again is safe and creates nothing twice).

| Resource        | Name                                                                                               | Bound as                                 |
| --------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| D1 database     | `<prefix>`                                                                                         | `DB`                                     |
| R2 bucket       | `<prefix>`                                                                                         | `BLOBS`                                  |
| KV namespace    | `<prefix>-cache`                                                                                   | `CACHE`                                  |
| Queues          | `<prefix>-mail`, `-ai`, `-send`, `-research`, `-tracking`, `-delivery`, `-system`, `-dead-letters` | `QUEUE_*`                                |
| Vectorize index | `<prefix>-memory` (768 dimensions, cosine: Workers AI's default embedding model)                   | `VECTORIZE`                              |
| AI Gateway      | `<prefix>`                                                                                         | entered in the app (Settings, AI models) |

Cloudflare itself creates the rest when the API Worker is first deployed: the Durable Object namespaces `MailboxCoordinator`, `WorkspaceLive` and `PersonaBuilder`, the Workflows `<prefix>-sequence` and `<prefix>-research-workflow`, the queue consumers, the every-minute Cron Trigger, and the Analytics Engine dataset `<prefix>_metrics` (on its first write). Workers AI and Browser Run are bindings with nothing to create. The rate limiters (`MCP_RATE_LIMITER` for MCP, and since CR-144 `API_RATE_LIMITER` and `PUBLIC_RATE_LIMITER` for the REST API) also need nothing created, but Cloudflare keeps their counters per `namespace_id` across the whole account, so the script gives each prefix and limiter its own six-digit id, derived from the prefix (the same on every run): two instances in one account never share rate limits, and neither shares staging's.

The script then writes `apps/api/wrangler.self-host.jsonc` and `apps/app/wrangler.self-host.jsonc`: the repository's Wrangler settings with your names and ids. Commit both to your copy:

```bash
git add apps/api/wrangler.self-host.jsonc apps/app/wrangler.self-host.jsonc && git commit -m "Self-host configuration"
```

```bash
git push
```

## 4. Deploy

```bash
node scripts/setup-cloudflare.mjs --deploy
```

This runs the same setup again (nothing new is created), then, stopping at the first failure:

1. `pnpm --filter @ce/api run deploy:self-host`: applies every pending D1 migration to your database, and only if that succeeds deploys the API Worker. A new version never runs against an older schema.
2. `pnpm --filter @ce/app build`, then `pnpm --filter @ce/app run deploy:self-host`: builds the web app and deploys it.

It then lists the Durable Object namespaces and Workflows the deploy created and tells you whether `MASTER_KEY` is set.

## 5. Set MASTER_KEY

`MASTER_KEY` encrypts every secret the instance stores (BuildBase's secret, mailbox sign-ins, provider keys). Make one on your own machine and keep a copy somewhere safe, such as your password manager: without the same key, stored secrets cannot be read, so never replace it once secrets are stored.

```bash
openssl rand -base64 32
```

Then set it on the API Worker (Wrangler asks for the value; paste it):

```bash
pnpm --filter @ce/api exec wrangler secret put MASTER_KEY --config wrangler.self-host.jsonc
```

Or in the dashboard: **Workers & Pages** > `<prefix>-api` > **Settings** > **Variables and Secrets** > **Add**, type **Secret**, name `MASTER_KEY`. The form starts on **Text**, so change the type before you save: a text variable works too, but anyone who can open the Worker's settings can then read the key.

Check that it is a secret. This must list `MASTER_KEY`; an empty list means it was saved as text or not at all:

```bash
pnpm --filter @ce/api exec wrangler secret list --config wrangler.self-host.jsonc
```

## 6. Finish setup in the browser

1. Open `https://<prefix>-app.<your subdomain>.workers.dev` (the script printed the address). Every page leads to the setup wizard until setup is complete. It shows its six steps; press **Start setup**. You can stop at any step and come back: the wizard works out from the instance what is done and opens at the first step that is not.
2. **Setup code.** The wizard asks for a one-time setup code. The API wrote it once to its logs when the page first opened. Find it in the dashboard (**Workers & Pages** > `<prefix>-api` > **Observability**, search for "first-run setup code"), or watch the logs while you reload the setup page:

   ```bash
   pnpm --filter @ce/api exec wrangler tail zorli-api
   ```

   (Use `<prefix>-api` if you chose another prefix.) Only someone with this code can become the instance admin; if it is ever lost before the first admin signs in, see `SETUP_TOKEN` in docs/configuration.md.

3. **Vault key.** The wizard checks that `MASTER_KEY` opens the vault (step 5 above). If it does not, it says how to set it, as a **Secret**, never a plain-text variable.
4. **Connect BuildBase.** Enter BuildBase's details ([buildbase.md](buildbase.md)); the wizard shows the redirect URL to add to the auth client, with a Copy button, and tests the details with BuildBase before it saves them.
5. **First admin.** Sign in from the same browser to become the instance admin.
6. **Webhook.** Add the webhook the wizard shows in the BuildBase console and save its signing secret. The wizard sets up the workspaces BuildBase already has and shows when BuildBase's last event reached the instance.
7. **AI agents (optional).** Save the BuildBase agent client ([buildbase.md](buildbase.md), section 4), or skip it for now.
8. The finished page tests everything again (**Test all again**) and lists what to do next. It also reminds you to check, in Cloudflare, that `MASTER_KEY` is a secret: the instance cannot see that itself.
9. As the instance admin, open **Settings** > **AI models** > **AI Gateway** and enter your account id and the gateway id `<prefix>` (the script printed both). Without it the built-in Workers AI models still run; the gateway carries calls to any outside model provider a workspace adds. The script creates it with logging off, because prompts carry email bodies and a data-rights erase cannot reach the gateway's logs; keep it off. A gateway made by an earlier version of the script has logging on: turn logging off in that gateway's settings in the Cloudflare dashboard.
10. Add the provider apps your team signs in with: [google.md](google.md).

Check the API at any time: `https://<prefix>-api.<your subdomain>.workers.dev/health` answers `setup.status`, `setup.adminClaimed` and `vault.status`.

## Deploy every change automatically (optional)

Instead of running `--deploy` yourself, Cloudflare's Workers Builds can deploy both Workers whenever you push to your copy's `main` branch. Keep the prefix `zorli` for this: Workers Builds needs the Worker's name to match the `name` in the root directory's `wrangler.jsonc`, which is `zorli-api` and `zorli-app`.

Deploy once with `--deploy` first so both Workers exist, then for each of them: **Workers & Pages** > the Worker > **Settings** > **Builds** > **Connect**, pick your repository, and enter:

| Setting           | `zorli-api`                                                                           | `zorli-app`            |
| ----------------- | ------------------------------------------------------------------------------------------ | --------------------------- |
| Production branch | `main`                                                                                     | `main`                      |
| Root directory    | `apps/api`                                                                                 | `apps/app`                  |
| Build command     | `pnpm verify`                                                                              | `pnpm verify && pnpm build` |
| Deploy command    | `pnpm run deploy:self-host`                                                                | `pnpm run deploy:self-host` |
| Build variables   | `NODE_VERSION` = `22`, `TURBO_TELEMETRY_DISABLED` = `1`, `WRANGLER_SEND_METRICS` = `false` | the same                    |

Turn **non-production branch builds** off: the API's deploy command migrates your production database. Let Cloudflare create the build token, then edit it under **My Profile** > **API Tokens** and add **D1: Edit**, **Queues: Edit** and **Vectorize: Edit**, which the API's deploy needs. `pnpm verify` runs every check before a deploy (about ten minutes); drop it from the build commands if you would rather deploy faster. docs/deploy.md explains the same settings for the project's own staging Workers.

## Why no "Deploy to Cloudflare" button

Cloudflare's one-click button deploys one Worker from one folder that holds everything it needs. Zorli is two Workers built from shared packages in one repository, which the button does not support yet, so `node scripts/setup-cloudflare.mjs --deploy` is the one command that does the same job.

## Archived workspaces

When BuildBase deletes a workspace, Zorli archives it: nobody can act in it, its background work stops and its mailbox credentials are revoked and wiped at once. Everything else (contacts, threads, campaigns, the audit log, raw messages and exports in R2) is kept untouched for `ARCHIVED_WORKSPACE_RETENTION_DAYS` (90 days), so an archive made by mistake can still be undone from a database restore without losing data. After that, the `archived_workspace_purge` job of the every-minute Cron Trigger deletes the workspace's rows (up to `ARCHIVED_WORKSPACE_PURGE_ROWS` per table per run, each workspace visited once an hour), its objects under `raw/<ws_id>/` and `exports/<ws_id>/` in R2, and finally its record, writing an instance audit entry `workspace.purged`. The do-not-contact list keeps the addresses that opted out. Nothing needs setting up: the job runs with the existing Cron Trigger. To keep data longer, take a copy first ([operations/restore.md](../operations/restore.md)).

## When something goes wrong

| What you see                                                       | What to do                                                                                                                                               |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Set CLOUDFLARE_API_TOKEN in your shell first`                     | Step 2. A new terminal does not keep it.                                                                                                                 |
| `the API token sees 2 accounts; pass --account-id …`               | Set `CLOUDFLARE_ACCOUNT_ID` to the one you want (step 2). Better still, limit the token to that account.                                                 |
| `Cloudflare answered 403 …` or `Authentication error`              | The token lacks a permission from step 2, or is limited to another account.                                                                              |
| An error from `r2/buckets` mentioning R2                           | Turn on R2 once in the dashboard (R2 Object Storage), then run the script again.                                                                         |
| An error from `queues` or a deploy error about Workflows           | The account needs the Workers Paid plan.                                                                                                                 |
| `… does not know how to set up yet`                                | A newer version added a kind of resource this script does not create; see [upgrades.md](upgrades.md).                                                    |
| The setup wizard says the vault key is missing or wrong            | Step 5, then **Check again** on the wizard's vault key step.                                                                                             |
| The app says it could not find its API                             | Keep the Workers named `<prefix>-app` and `<prefix>-api` on the same subdomain, or set the app's `API_BASE_URL` (docs/configuration.md).                 |
| The sign-in page says "This instance's sign-in client is refused." | BuildBase refused the saved client secret (it was rotated, or the auth client was replaced). See "Locked out" below.                                     |
| A save in the wizard or Settings asks you to sign in again         | That change needs a recent sign-in: the app says so, sends you through BuildBase's sign-in and brings you back to the same step; press the button again. |

## Locked out

Once the first admin has signed in, the setup code stops working, and changing BuildBase's details needs a signed-in instance admin. If the saved client secret goes stale (rotated in the BuildBase console), nobody can sign in, so nobody could change it. The sign-in page then says the sign-in client is refused instead of sending you back to BuildBase. To recover:

1. In BuildBase's console, open the web auth client and copy its current client secret (make a new one on its edit sheet if you no longer have it).
2. In the Cloudflare dashboard open Workers & Pages, the API Worker (`<prefix>-api`), Settings, Variables and Secrets, and add a secret named `SETUP_TOKEN` with a long random value of at least 32 characters (for example from `openssl rand -hex 32`; a shorter one is refused). Deploy.
3. Open `https://<your app>/setup?recover=1`, enter that `SETUP_TOKEN` and BuildBase's current details, and press **Test and save**. BuildBase checks them first (the client secret included); nothing is saved if it refuses them.
4. Sign in again, then delete the `SETUP_TOKEN` secret.

`SETUP_TOKEN` reopens only this one change: the sign-in client's id and secret and the organisation API token. It cannot change the BuildBase address or organisation (an instance admin may), claim admin, change the app addresses or anything else, it needs `recover` asked for explicitly, and the change is audited with the actor `setup_token`. Only someone who can set secrets on the API Worker can use it.

## Automated checks and recent sign-in

Some changes need a recent sign-in (saving the webhook secret, the agent client, provider keys, an export): the API only accepts them from a session started by a person's own sign-in within the last few minutes. A session from BuildBase's org-token exchange (`POST /api/v1/public/token/exchange`, what `pnpm e2e:live` and other scripts use) has no sign-in time (`signedInAt` is null), so it can never perform these changes: a script or agent gets `auth.recent_sign_in_required`, and only a person in a browser can do them.
