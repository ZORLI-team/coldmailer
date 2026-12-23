# Self-hosting Zorli

This guide takes you from a Cloudflare account to a working Zorli of your own, called an **instance**. Plan on about an hour. You copy commands into a terminal, one at a time, and finish in the browser. You do not need to change any code.

## The steps

| Step | What you do | Where |
| --- | --- | --- |
| [1](#1-get-the-code) | Get the code | Your computer |
| [2](#2-make-a-cloudflare-api-token) | Make a Cloudflare API token | Cloudflare, then your terminal |
| [3](#3-create-the-resources) | Create the database, storage and queues | Your terminal |
| [4](#4-deploy) | Put Zorli online | Your terminal |
| [5](#5-set-master_key) | Set the key that encrypts your secrets | Your terminal |
| [6](#6-finish-setup-in-the-browser) | Connect sign-in and become the admin | Your browser, Cloudflare and BuildBase |

## What you need

- A **Cloudflare account** on the **Workers Paid** plan. Also turn on **R2** once: open **R2 Object Storage** in the dashboard and accept the terms.
- A **BuildBase organisation**, which handles sign-in, teams and roles. You must be its owner, or have the owner with you in step 6. [buildbase.md](buildbase.md) covers it.
- **Node.js 22** and **Git** on your computer. The commands are written for macOS and Linux; on Windows, use WSL.
- A **domain** on Cloudflare before you email real prospects. You can set up and test without one.

## 1. Get the code

Fork the repository on GitHub, or copy it into a repository of your own. Then:

```bash
git clone https://github.com/<you>/<your-copy>.git zorli && cd zorli
```

Check the Node.js version. You need version 22, at least 22.23.4:

```bash
node -v
```

If you have another version, install Node.js 22 (with nvm: `nvm install 22 && nvm use 22`). Then install what Zorli needs:

```bash
corepack enable
```

```bash
pnpm install
```

Run every command in this guide from this `zorli` folder.

## 2. Make a Cloudflare API token

The token lets the setup script create things in your account. In the Cloudflare dashboard:

1. Open **My Profile** > **API Tokens** > **Create Token** > **Create Custom Token**.
2. Add these **Account** permissions:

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

3. Under **Account Resources**, choose **Include** and only the account Zorli will live in.
4. Create the token and copy it. Cloudflare shows it once.

Now put it in your terminal. Run this, paste the token and press Enter. Nothing shows while you paste, which is normal:

```bash
read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN
```

Then name your account. Its id is in the dashboard's address, `dash.cloudflare.com/<account id>`:

```bash
export CLOUDFLARE_ACCOUNT_ID=<your account id>
```

If you open a new terminal later, run both commands again: it does not remember them.

Never paste the token into a chat, an issue or a file. The script sends it only to Cloudflare, and never prints or saves it.

## 3. Create the resources

First choose where your data lives. Pick the region nearest your team: `weur` or `eeur` (Europe), `enam` or `wnam` (North America), `apac` (Asia Pacific) or `oc` (Oceania). **The database and storage cannot be moved later.** The commands below use `weur`.

Look at what the script would do. This changes nothing:

```bash
node scripts/setup-cloudflare.mjs --location weur --dry-run
```

It should name your account and list each resource as `would create`. Then create them:

```bash
node scripts/setup-cloudflare.mjs --location weur
```

Each line now says `created`. You can run the script again at any time: it says `exists` for what it finds and makes nothing twice.

To use names other than `zorli-…`, add `--prefix <name>` to the first run. Wherever these guides say `<prefix>`, use yours, or `zorli` if you did not choose one. Keep `zorli` if you want automatic deploys.

What it creates is listed in [reference.md](reference.md#what-is-in-your-cloudflare-account).

### Keep the two settings files

The script writes `wrangler.self-host.jsonc` in `apps/api` and in `apps/app`. They hold the names and ids of your resources, and no secret.

- **If your repository is private**, commit them:

  ```bash
  git add apps/api/wrangler.self-host.jsonc apps/app/wrangler.self-host.jsonc && git commit -m "Self-host configuration" && git push
  ```

- **If it is public** (a fork of a public repository always is), keep them on your computer, so nobody who copies your repository starts from your ids. This stops Git from adding them by accident:

  ```bash
  echo "wrangler.self-host.jsonc" >> .git/info/exclude
  ```

If you lose them, run the script again with the same `--prefix`.

## 4. Deploy

```bash
node scripts/setup-cloudflare.mjs --deploy
```

This takes a few minutes. It prepares the database, puts the API online, then builds the app and puts it online. If a step fails, it stops there and says so; fix the cause and run the same command again.

At the end it prints your app's address, `https://<prefix>-app.<your subdomain>.workers.dev`, and says that `MASTER_KEY` is not set yet. That is the next step.

## 5. Set MASTER_KEY

`MASTER_KEY` encrypts every secret Zorli stores, such as mailbox sign-ins. Make one:

```bash
openssl rand -base64 32
```

**Save it in your password manager now.** If you lose it, the stored secrets cannot be read again. Never change it once Zorli is in use: links in emails you already sent, unsubscribe links included, would stop working.

Then give it to the API. Run this and paste the key when asked:

```bash
pnpm --filter @ce/api exec wrangler secret put MASTER_KEY --config wrangler.self-host.jsonc
```

Check it. This must list `MASTER_KEY`:

```bash
pnpm --filter @ce/api exec wrangler secret list --config wrangler.self-host.jsonc
```

You can also set it in the dashboard: **Workers & Pages** > `<prefix>-api` > **Settings** > **Variables and Secrets** > **Add**. Choose the type **Secret**. The form starts on **Text**, which would let anyone who can open the Worker's settings read the key.

## 6. Finish setup in the browser

1. Open your app's address. It takes you to the setup wizard; press **Start setup**. You can stop at any step and come back later.
2. **Setup code.** This proves that you own the instance. In the Cloudflare dashboard, open **Workers & Pages** > `<prefix>-api` > **Observability** and search for "first-run setup code". Open that log entry and copy the value after `setupCode`, without the quotes. The entry appears only after the setup page has been opened once. Do not share the code: whoever enters it can become the admin.
3. **Vault key.** The wizard checks the `MASTER_KEY` from step 5. If it fails, it says what to do.
4. **Connect BuildBase.** Enter BuildBase's details ([buildbase.md](buildbase.md)); the wizard shows the redirect URL to add to the auth client, with a Copy button, and tests the details with BuildBase before it saves them.
5. **First admin.** Sign in from the same browser to become the instance admin.
6. **Webhook.** Add the webhook the wizard shows in the BuildBase console and save its signing secret. The wizard sets up the workspaces BuildBase already has and shows when BuildBase's last event reached the instance.
7. **AI agents (optional).** Save the BuildBase agent client ([buildbase.md](buildbase.md), section 4), or skip it for now.
8. The finished page tests everything again (**Test all again**) and lists what to do next. It also reminds you to check, in Cloudflare, that `MASTER_KEY` is a secret: the instance cannot see that itself.
9. **AI Gateway.** Open **Settings** > **AI models** > **AI Gateway** and enter your Cloudflare account id and the gateway id `<prefix>` (the script printed both). The built-in AI models work without it; outside model providers need it. Leave the gateway's logging off ([why](reference.md#ai-gateway-logging)).
10. Add the provider apps your team signs in with: [google.md](google.md).

To check that the API is running at any time, open `https://<prefix>-api.<your subdomain>.workers.dev/health`.

## What to do next

| Guide | When you need it |
| --- | --- |
| [google.md](google.md) | To connect Gmail or Google Workspace mailboxes. Other mail hosts connect in the app with SMTP and IMAP and need no setup here |
| [domains.md](domains.md) | Before you email real prospects: your own address for Zorli, and domains to send from |
| [automatic-deploys.md](automatic-deploys.md) | To have Cloudflare put every change online for you |
| [upgrades.md](upgrades.md) | Every time you take a new version |
| [Backups and restore](../operations/restore.md) | To know what is backed up, and to undo a mistake |
| [connect-an-agent.md](connect-an-agent.md) | To let people connect Claude, ChatGPT or Cursor |
| [tracking-domains.md](tracking-domains.md) | To put tracking and unsubscribe links on your customers' own domains |
| [branding.md](branding.md) | To use your own name, logo and colours |
| [remove.md](remove.md) | To delete an instance, or start again from nothing |
| [reference.md](reference.md) | To look up what Zorli creates and how it behaves |

## When something goes wrong

| What you see                                                       | What to do                                                                                                                                               |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Unsupported engine` with a `node` version                       | You are on another Node.js version. Install Node.js 22 (step 1), then run `pnpm install` again.                                                          |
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
