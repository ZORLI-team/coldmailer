# Deploy automatically

Cloudflare can put every change on your `main` branch online by itself, so you do not run a deploy command each time. You set this up once, in about ten minutes.

**After this, merging to `main` changes your live instance, its database included.** Merge only what you have checked.

## Before you start

- Finish the [setup guide](README.md) first. Both Workers must already be online.
- The Workers must be named `zorli-api` and `zorli-app`. Automatic deploys do not work with another prefix, because Cloudflare compares the name with the one in the repository.
- Know whether your repository is public or private. A fork of a public repository is public.

**If it is public**, also have two ids ready. They are in the file `apps/api/wrangler.self-host.jsonc` on the computer you set Zorli up from:

- `database_id`, under `d1_databases`
- `id`, under `kv_namespaces`

## 1. Connect the API

In the Cloudflare dashboard, open **Workers & Pages** > `zorli-api` > **Settings** > **Builds** and press **Connect**. Choose GitHub, allow Cloudflare to see your repository if it asks, and pick the repository. Then fill in:

| Setting | Private repository | Public repository |
| --- | --- | --- |
| Production branch | `main` | `main` |
| Builds for Preview branches (or "non-production branches") | **Off** | **Off** |
| Root directory | `apps/api` | `apps/api` |
| Build command | Leave empty | Leave empty |
| Deploy command | `pnpm run deploy:self-host` | `pnpm run deploy:build` |
| API token | Create new token | Create new token |

Builds for other branches must stay off: every API deploy updates your live database.

Add these under **Build variables and secrets**. They are not the Worker's own **Variables and Secrets**, which is another section:

| Name | Value | Needed for |
| --- | --- | --- |
| `NODE_VERSION` | `22` | Everyone |
| `TURBO_TELEMETRY_DISABLED` | `1` | Everyone |
| `WRANGLER_SEND_METRICS` | `false` | Everyone |
| `SELF_HOST_D1_ID` | Your `database_id` | Public repository |
| `SELF_HOST_KV_ID` | Your KV `id` | Public repository |
| `SELF_HOST_REGION` | The cloud region nearest your database, such as `aws:eu-central-1` | Optional, public repository |

Zorli asks the database many small questions for each click, so the API is fastest when it runs next to it. Without `SELF_HOST_REGION`, Cloudflare picks the place from your traffic, which works less well when few people use your instance. To find the region, open a terminal in `apps/api`, run `npx wrangler d1 execute zorli --remote --json --command "SELECT 1"` and look for `served_by_colo` in the answer: it is the airport code of the city your database is in. Name the cloud region of that city or the nearest one.

## 2. Give the build token two more permissions

The token Cloudflare makes cannot update the database or the queues yet. Open **My Profile** > **API Tokens**, edit the token it just made, and add these **Account** permissions:

- **D1: Edit**
- **Queues: Edit**

## 3. Connect the app

Do the same for `zorli-app`:

| Setting | Private repository | Public repository |
| --- | --- | --- |
| Production branch | `main` | `main` |
| Builds for Preview branches (or "non-production branches") | **Off** | **Off** |
| Root directory | `apps/app` | `apps/app` |
| Build command | `pnpm build` | `pnpm build` |
| Deploy command | `pnpm run deploy:self-host` | `pnpm run deploy` |
| API token | The token from step 2 | The token from step 2 |

Add `NODE_VERSION`, `TURBO_TELEMETRY_DISABLED` and `WRANGLER_SEND_METRICS` as above. The app needs no ids.

## 4. Check that it works

Merge or push a change to `main`. Open each Worker's **Deployments** page. A build should start shortly, and both should end as successful. If a build failed before you finished step 2, retry it from the build's page.

Then open your app and `https://zorli-api.<your subdomain>.workers.dev/health`.

## Run the tests before each deploy

The settings above deploy without running the tests. If your repository runs the project's GitHub checks and you merge only when they pass, that is enough. If you push straight to `main`, set the build commands to `pnpm verify` for the API and `pnpm verify && pnpm build` for the app. Each deploy then takes about ten minutes longer.

## What you still do by hand

A new version sometimes needs a new Cloudflare resource, such as a queue. CHANGELOG.md says so. Run the setup script from that version **before** you merge it to `main` ([upgrades.md](upgrades.md)), or the API's deploy fails.

## When a build fails

A failed build leaves the version that was online in place. Open the build's log and look near the end:

| What the log says | What to do |
| --- | --- |
| `set the build variable SELF_HOST_D1_ID …` or `SELF_HOST_KV_ID …` | The id is missing or mistyped. Add it to the **build** variables in step 1 |
| `this build is for the branch …` | Turn off builds for Preview (non-production) branches |
| `Authentication error` | The token lacks a permission from step 2 |
| A queue, bucket or index that does not exist | Run the setup script ("What you still do by hand") |
| It cannot find `wrangler.self-host.jsonc` | Your repository does not hold the file. Use the public repository's deploy command |

To stop automatic deploys, open the same **Builds** settings and disconnect the repository.
