# Backups and restore

This guide is for the person who runs a Zorli instance: what is backed up, how to put the database back to an earlier minute after a bad migration or a mistaken deletion, and how to practise that with a timed drill. It assumes an instance set up with [docs/self-hosting/README.md](../self-hosting/README.md); every command runs from the root of your copy of the repository.

## What is kept, and how it comes back

| What | Where | Backup | How it comes back |
| --- | --- | --- | --- |
| Everything the app knows: workspaces, mailboxes, contacts, threads and messages, drafts, sequences, settings, the suppression list, the audit and event logs, encrypted secrets | D1 database `<prefix>` | D1 **Time Travel**: always on, nothing to set up, any minute of the last 30 days (Workers Paid; 7 days on Free) | Restore the database to a minute (below) |
| Raw email (`raw/<workspace>/<message>.eml`), data exports (`exports/…`), events older than 30 days (`events/…`), stored pages of company sites (`pages/…`) | R2 bucket `<prefix>` | None: Cloudflare R2 has no object versioning to turn on (the setup script says so) | Not needed in normal use: see "R2" below |
| Each mailbox's sign-in tokens, sync position and send pacing; live inbox connections | Durable Objects of `<prefix>-api` | None | Not touched by a database restore |
| Cache | KV namespace `<prefix>-cache` | None needed | Refills by itself |
| `MASTER_KEY` | Secret on `<prefix>-api` | Your own copy (self-hosting step 5) | Only the same key reads the secrets in a restored database |

### R2

Nothing in Zorli overwrites an object in R2: every raw message is written once under its own message id, an export under its own export id, and a file of older events under its own id. Files of older events go once their events are past `EVENT_RETENTION_DAYS`, and exports after `EXPORT_RETENTION_DAYS`. Otherwise objects leave R2 only when you mean them to: deleting a person removes their raw messages (and, when asked, their companies' stored pages), as data rights require. That is why the missing versioning matters less than it sounds, and why turning on an R2 bucket lock would be wrong here: a lock would stop those deletions.

What follows from it:

- A database restored to an earlier minute finds every raw message it refers to, except those of people deleted since: their messages come back without a body until you delete those people again (below).
- Events that moved from the database to R2 after the restore point (CR-231) are in the restored database again, and move again within a day; the files written the first time are no longer listed, and go once they are 365 days old. Files that expired after the restore point are listed and empty.
- Mail synced after the restore point is still in R2, but the restored database no longer lists it, and the mailbox's sync position (kept in its Durable Object, not in D1) does not go back, so it is not fetched again. Those messages stay out of the inbox; the copies in your mail provider are untouched.
- Data exports made after the restore point are no longer listed; ask for a new one.
- Never empty or delete the bucket by hand: nothing can bring the objects back.

## Check the instance

Put an API token in your shell the way the self-hosting guide does (its token already has **D1: Edit**). When the token sees more than one account, also `export CLOUDFLARE_ACCOUNT_ID=<your account id>`, which both the script and Wrangler read:

```bash
read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN
```

Then read where the database stands. This changes nothing:

```bash
node scripts/restore-drill.mjs check --database zorli
```

It prints the current Time Travel bookmark, how many tables and rows the database holds, and whether the inbox search index is whole (every message indexed and FTS5's own integrity check passing). Use `--database <prefix>` if you chose another prefix; the same goes for every command below.

## Restore the database to an earlier minute

Restoring overwrites the whole database in place: everything written after the restore point is gone, not only the mistake. Read the steps through once before you start. You need about 15 minutes.

1. **Pick the restore point**, a minute just before the mistake, in UTC (for example `2026-11-19T14:05:00Z`). Look up its bookmark to be sure it is within reach:

   ```bash
   pnpm exec wrangler d1 time-travel info zorli --timestamp=2026-11-19T14:05:00Z
   ```

2. **Keep the instance quiet.** Choose a quiet time and ask your team to stop approving drafts and importing until you are done. There is no single switch that holds every send: follow-up steps already due may still go out while you restore, which step 7 checks.

3. **Save what must outlive the restore.** Since the restore point, people may have unsubscribed, bounced or been deleted at their request. The restore would forget those suppressions, so a person who asked never to be emailed again could be emailed, and people deleted since would come back. Save them first:

   ```bash
   node scripts/restore-drill.mjs keep --database zorli --since 2026-11-19T14:05:00Z --out restore-keep.json
   ```

   The file holds address hashes, contact ids and workspace ids, never an address. Keep it private, and delete it when you are done.

4. **Restore.** Wrangler shows the bookmark it restores to and asks you to confirm:

   ```bash
   pnpm exec wrangler d1 time-travel restore zorli --timestamp=2026-11-19T14:05:00Z
   ```

   Note the bookmark it prints under "To undo this operation": restoring to it (`--bookmark=<that bookmark>` instead of `--timestamp`) puts the database back the way it was before this step. Requests that were running at that moment get an error.

5. **Put back what you saved.**

   ```bash
   node scripts/restore-drill.mjs reapply --database zorli --file restore-keep.json
   ```

   It puts every saved suppression back (an address already on the list keeps its first reason), so nobody who opted out is emailed again. It then lists the contacts that were deleted after the restore point and came back with it, with the BuildBase workspace id of each. Delete each again, signed in to the app as an Owner or Admin of that workspace (deleting needs a recent sign-in, so an API key cannot do it). For example, in the browser's developer console on the app's tab:

   ```js
   await fetch("https://<prefix>-api.<your subdomain>.workers.dev/v1/people/delete", {
     method: "POST",
     credentials: "include",
     headers: { "Content-Type": "application/json", "X-Workspace-Id": "<BuildBase workspace id>" },
     body: JSON.stringify({ contactId: "<contact id>" }),
   }).then((response) => response.json());
   ```

   Each answers what was deleted. Their raw messages already left R2 the first time. Deleting the same contact twice changes nothing.

6. **Check the search index**, and rebuild it only if `check` says it is not whole (see below):

   ```bash
   node scripts/restore-drill.mjs check --database zorli
   ```

7. **Look before you go on.** Emails sent after the restore point are no longer recorded in the app. Compare each sending mailbox's Sent folder since the restore point with what the app shows, and stop the enrolments of anyone who already received a step the app now shows as not sent, so nobody gets the same email twice.

8. **Tell your team** they can work again, and delete `restore-keep.json`.

### After a bad migration

A deploy applies migrations before the new API goes live, and stops if one fails, so a failed migration leaves the previous version serving ([upgrades.md](../self-hosting/upgrades.md)). If a migration succeeded but damaged data, roll the API Worker back to its previous version first (**Workers & Pages** > `<prefix>-api` > **Deployments**), then restore the database to the minute before the deploy with the steps above. The rolled-back code matches the restored schema. Fix the migration in a new migration before deploying again: an applied migration is never edited.

## The inbox search index

Search in the inbox runs on an SQLite FTS5 index, `inbox_search`, beside the table `inbox_search_documents`. To keep message text out of the database, the text is put into the index when a message is indexed and then cleared from the table, so the index holds the only searchable copy of each body.

Time Travel restores the index together with everything else, so after a restore it is normally whole. `check` confirms it. When it is not (FTS5's integrity check fails, entries are missing, or the index was dropped, for example after loading an export), rebuild it:

```bash
node scripts/restore-drill.mjs rebuild-search --database zorli
```

This drops the index and its two triggers, makes them again exactly as migration `0011_inbox.sql` does, and indexes every message's subject, sender and recipients again. **Message bodies already cleared from the table cannot be indexed again**: after a rebuild, older messages are found by subject, sender and recipients, and new mail is indexed in full as usual. The command therefore does nothing while the index is whole; `--force` rebuilds anyway.

## The search indexes of companies and people

`companies_search` and `contacts_search` (migration `0082_stored_stages.sql`) find companies and people by a part of their name, address or domain. They hold nothing that is not in the tables `companies` and `contacts`, and Time Travel restores them with everything else. If search misses rows that are there, for example after loading an export, fill them again:

```bash
pnpm exec wrangler d1 execute zorli --remote --command "
INSERT INTO companies_search(companies_search) VALUES ('delete-all');
INSERT INTO companies_search(rowid, words) SELECT rowid, coalesce(name, '') || char(10) || coalesce(domain, '') FROM companies;
INSERT INTO contacts_search(contacts_search) VALUES ('delete-all');
INSERT INTO contacts_search(rowid, words) SELECT rowid, coalesce(name, '') || char(10) || coalesce(email, '') FROM contacts;"
```

## Practise: the restore drill

A drill proves the restore works and how long it takes. It overwrites the database it runs on, so run it on a database nobody is working in: every write made during the drill is rolled back. Never on your team's instance.

Make a drill database once, with the instance's schema:

```bash
pnpm exec wrangler d1 create zorli-drill
```

```bash
for f in packages/db/migrations/*.sql; do pnpm exec wrangler d1 execute zorli-drill --remote --yes --file "$f" || break; done
```

Then run the drill:

```bash
node scripts/restore-drill.mjs drill --database zorli-drill --overwrite zorli-drill
```

An empty drill database restores faster than a full one. For a time that matches your instance, drill on a staging instance that holds data like yours (the project's own staging database is `zorli-staging`).

The name is asked for twice on purpose. The drill:

1. reads every table's row count and the search index's health;
2. notes the current bookmark as the restore point;
3. changes the database after it (it makes a table `restore_drill_marker`);
4. restores the database to the restore point with Time Travel;
5. checks that the change is gone, that every table holds as many rows as before, and that the search index is whole (rebuilding it if not);
6. prints how long each step took and the total, and the bookmark that would undo the restore.

It exits with 0 when the drill passed. The launch gate (G3) records the drill's times. Time Travel allows 10 restores per 10 minutes per database.

## Keeping a copy for longer than 30 days

Time Travel reaches back 30 days. For a longer-lived copy, Wrangler can export the database as SQL, including the search index:

```bash
pnpm exec wrangler d1 export zorli --remote --compatibility sqlite3_cli_only --output zorli-backup.sql
```

An export holds up other database requests while it runs, so take it at a quiet time. Such a file opens with the SQLite command-line tool but cannot be imported into D1 as it is. Loading one into a new D1 database means leaving out the virtual tables `inbox_search`, `companies_search`, `contacts_search`, `companies_terms` and `contacts_terms`, with FTS5's own tables beside the first three (`_data`, `_idx`, `_docsize`, `_config`; keep `inbox_search_documents`) and the triggers on `companies` and `contacts`, and importing the rest. Then run `rebuild-search` above, with the limit on message bodies it describes, make the two other tables and the triggers again with their statements from migration `0082_stored_stages.sql`, fill the two as above, and add `companies_terms` and `contacts_terms` with migration `0087_search_terms.sql`. The export holds every contact's address and message metadata: store it as carefully as the database itself. Restoring from such a file brings back everything deleted since it was made, so re-apply suppressions and deletions as in steps 3 and 5.
