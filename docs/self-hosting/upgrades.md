# Upgrades

A new version of Zorli is new code in the upstream repository. Upgrading means bringing it into your copy, re-running the setup script so any new resource exists, and deploying. Data is never moved by hand: D1 migrations are append-only and every deploy applies the pending ones before the new code goes live.

## Each upgrade

1. **Take the new code.** In your copy, once:

   ```bash
   git remote add upstream https://github.com/<upstream owner>/coldmailer.git
   ```

   Then for each upgrade:

   ```bash
   git fetch upstream && git merge upstream/main
   ```

   ```bash
   pnpm install
   ```

2. **Read what changed.** The upstream CHANGELOG.md lists user-visible changes, including any new variable, permission or console step.

3. **Re-run the setup script** with the same flags you used the first time (`--account-id`, `--location`). It takes your prefix from `apps/api/wrangler.self-host.jsonc`; if that file is not in your copy, pass `--prefix` (the default was `coldmailer` before CR-152, and is `zorli` now). It finds everything that exists, creates only what the new version added, and rewrites both `wrangler.self-host.jsonc` files from the new `wrangler.jsonc` files:

   ```bash
   node scripts/setup-cloudflare.mjs
   ```

   If it stops with "… does not know how to set up yet", the new version uses a kind of resource the script in your copy cannot create: make sure the merge brought the newest `scripts/setup-cloudflare/`, and check the upstream CHANGELOG.md.

4. **Check it** (optional, about ten minutes):

   ```bash
   pnpm verify
   ```

5. **Commit and deploy.** If your repository is private, commit the two rewritten files. If it is public, skip this command: they stay on your computer.

   ```bash
   git add apps/api/wrangler.self-host.jsonc apps/app/wrangler.self-host.jsonc && git commit -m "Upgrade Zorli"
   ```

   Then push:

   ```bash
   git push
   ```

   With [automatic deploys](automatic-deploys.md) on, the push deploys both Workers. Otherwise:

   ```bash
   node scripts/setup-cloudflare.mjs --deploy
   ```

   Either way the API's `deploy:self-host` applies pending D1 migrations to your database first and deploys the new API only if they succeed, then the app is deployed. While migrations run, the previous version keeps serving: they add to the schema, and only the version that removed the built-in AI also deletes tables (CR-186).

6. **Check the instance:** `<api>/health` answers, and the app opens.

## If something goes wrong

- **A migration failed:** nothing was deployed, and the previous version is still serving. No backup is taken when migrations apply, but D1's Time Travel can restore the database to any minute of the last 30 days (`wrangler d1 time-travel`). Fix the cause, then deploy again.
- **The new version misbehaves:** roll the Worker back to its previous version in the dashboard (**Workers & Pages** > the Worker > **Deployments**). Rolling back code does not undo migrations; the previous version still works with the newer schema, because migrations add to it. **One exception:** the version that removed the built-in AI (CR-186) deletes its tables and its Durable Object, so do not roll back past it. To go back, restore the database to before the upgrade with Time Travel as well; the persona chats are gone either way.
- **Never change `MASTER_KEY`** during an upgrade: the stored secrets can only be read with the key they were stored under.
