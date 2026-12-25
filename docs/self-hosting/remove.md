# Remove an instance

Use this to delete a test instance, or an old one before you start again. It deletes everything in Cloudflare that belongs to one prefix. **It cannot be undone:** the database, raw emails, exports and mailbox sign-ins go with it, and unsubscribe links in emails already sent stop working. Never remove an instance that has emailed real people just to start again.

Every command runs from the root of your copy of the repository, with the API token of [README.md](README.md), step 2, in your shell. If the token sees more than one account, also `export CLOUDFLARE_ACCOUNT_ID=<your account id>`. In the commands, `$P` is the prefix to remove:

```bash
P=<prefix>
```

## 1. Look before you delete

See how much the database holds. This changes nothing:

```bash
node scripts/restore-drill.mjs check --database "$P"
```

```bash
pnpm exec wrangler r2 bucket info "$P"
```

If anything is worth keeping, make a copy first ([Keeping a copy for longer than 30 days](../operations/restore.md#keeping-a-copy-for-longer-than-30-days)). Keep the instance's `MASTER_KEY` with that copy: the stored secrets cannot be read without it.

## 2. Stop it

1. If Workers Builds deploys this instance, disconnect the repository first (**Workers & Pages** > the Worker > **Settings** > **Builds**), for `<prefix>-api` and `<prefix>-app`, so a push cannot deploy it again.
2. Detach the API from its queues. Cloudflare can refuse to delete a Worker that still consumes one:

   ```bash
   for q in mail ai send research tracking delivery system dead-letters; do pnpm exec wrangler queues consumer worker remove "$P-$q" "$P-api"; done
   ```

3. Delete both Workers. This also ends the every-minute Cron Trigger and deletes the secrets kept on them:

   ```bash
   pnpm exec wrangler delete "$P-app"
   ```

   ```bash
   pnpm exec wrangler delete "$P-api"
   ```

## 3. Delete what it stored

1. The Workflows, which can stay listed after their Worker is gone:

   ```bash
   for w in sequence research-workflow; do pnpm exec wrangler workflows delete "$P-$w"; done
   ```

2. The queues:

   ```bash
   for q in mail ai send research tracking delivery system dead-letters; do pnpm exec wrangler queues delete "$P-$q"; done
   ```

3. The database (Wrangler asks you to confirm):

   ```bash
   pnpm exec wrangler d1 delete "$P"
   ```

4. The cache:

   ```bash
   pnpm exec wrangler kv namespace delete "$P-cache"
   ```

5. The memory index, if an earlier version made one (`vectorize list` shows it):

   ```bash
   pnpm exec wrangler vectorize delete "$P-memory"
   ```

6. The bucket. Only an empty bucket can be deleted, and Wrangler cannot empty one, so use the dashboard: **R2 Object Storage** > the bucket `<prefix>` > **Settings** > **Empty Bucket**, then **Delete Bucket**.
7. The AI Gateway, if an earlier version made one, also in the dashboard: **AI** > **AI Gateway** > the gateway `<prefix>` > **Settings** > delete it.

The Analytics Engine dataset cannot be deleted; its data expires by itself.

## 4. Outside Cloudflare

- In the BuildBase console, delete the webhook endpoint that points at the removed API, and remove its redirect URL from the auth client.
- In Google Cloud, remove the removed API's redirect address from the OAuth client.
- If you are starting again with another prefix, or in another account, delete `apps/api/wrangler.self-host.jsonc` and `apps/app/wrangler.self-host.jsonc` from your copy: the setup script reads the old prefix from there.

Check that nothing is left: none of `pnpm exec wrangler queues list`, `d1 list`, `kv namespace list`, `r2 bucket list`, `vectorize list` and `workflows list` shows the prefix.

Then start again at [README.md](README.md). Make a new `MASTER_KEY`; do not reuse the old one.
