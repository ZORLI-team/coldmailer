// AC-F004-4: the committed migrations apply cleanly from empty on local D1.
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const TABLES = [
  "audit_log",
  "data_keys",
  "dead_letters",
  "mailbox_app_links",
  "mailbox_credentials",
  "mailbox_syncs",
  "mailboxes",
  "messages",
  "model_profiles",
  "model_spend",
  "model_usage",
  "outbox_events",
  "processed_events",
  "provider_app_refresh_failures",
  "provider_apps",
  "resource_scopes",
  "sending_domain_rechecks",
  "sending_domains",
  "settings",
  "signatures",
  "suppressions",
  "templates",
  "thread_participants",
  "threads",
  "triage_results",
  "vault_entries",
];

async function tableNames(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare(
      "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name",
    )
    .all<{ name: string }>();
  return results.map((row) => row.name);
}

describe("migrations on local D1", () => {
  it("AC-F004-4 apply cleanly from an empty database, once", async () => {
    expect(await tableNames(env.EMPTY_DB)).toEqual([]);
    await applyD1Migrations(env.EMPTY_DB, env.TEST_MIGRATIONS);
    expect(await tableNames(env.EMPTY_DB)).toEqual(["d1_migrations", ...TABLES].sort());
    await applyD1Migrations(env.EMPTY_DB, env.TEST_MIGRATIONS);
    const applied = await env.EMPTY_DB.prepare("select name from d1_migrations").all<{
      name: string;
    }>();
    expect(applied.results.map((row) => row.name)).toEqual([
      "0001_base.sql",
      "0002_ownership.sql",
      "0003_provider_apps.sql",
      "0004_mailboxes.sql",
      "0005_sending_domains.sql",
      "0006_suppressions.sql",
      "0007_messages.sql",
      "0008_threads.sql",
      "0009_models.sql",
      "0010_triage.sql",
    ]);
  });

  it("AC-F004-4 every table has an index starting with workspace_id (CL-DATA-02)", async () => {
    await applyD1Migrations(env.EMPTY_DB, env.TEST_MIGRATIONS);
    for (const table of TABLES) {
      const indexes = await env.EMPTY_DB.prepare(
        `select name from pragma_index_list('${table}')`,
      ).all<{ name: string }>();
      const leading = await Promise.all(
        indexes.results.map(async ({ name }) => {
          const columns = await env.EMPTY_DB.prepare(
            `select name from pragma_index_info('${name}') order by seqno`,
          ).all<{ name: string }>();
          return columns.results[0]?.name;
        }),
      );
      expect(leading, table).toContain("workspace_id");
    }
  });
});
