// CR-124: migration 0040 links threads that name no company to the
// workspace's company with the domain of one of their outside addresses,
// the sender first; personal mail domains, other workspaces' companies and
// threads that already name a company are left alone.
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ACCOUNTS = "0040_account_memory";

function company(id: string, workspace: string, domain: string) {
  return env.EMPTY_DB.prepare(
    `insert into companies (id, workspace_id, created_at, updated_at, domain, status, source, added_by)
     values (?, ?, 1, 1, ?, 'new', 'csv', 'usr')`,
  ).bind(id, workspace, domain);
}

function thread(id: string, workspace: string, companyId: string | null) {
  return env.EMPTY_DB.prepare(
    `insert into threads (id, workspace_id, created_at, updated_at, mailbox_id, origin_message_id,
      started_by, subject, subject_key, company_id, last_message_at)
     values (?, ?, 1, 1, 'mbx_1', ?, 'us', 'Hello', 'hello', ?, 1)`,
  ).bind(id, workspace, `msg_${id}`, companyId);
}

function inboxRow(threadId: string, workspace: string) {
  return env.EMPTY_DB.prepare(
    `insert into inbox_threads (thread_id, workspace_id, created_at, updated_at, mailbox_id, subject,
      participants, last_activity_at, message_count, needs_reply)
     values (?, ?, 1, 1, 'mbx_1', 'Hello', '[]', 1, 1, 0)`,
  ).bind(threadId, workspace);
}

function participant(threadId: string, workspace: string, address: string, role: string) {
  return env.EMPTY_DB.prepare(
    `insert into thread_participants (thread_id, workspace_id, created_at, updated_at, mailbox_id,
      address, role) values (?, ?, 1, 1, 'mbx_1', ?, ?)`,
  ).bind(threadId, workspace, address, role);
}

describe("linking existing threads to their company", () => {
  it("CR-124 the migration links threads by their participants' business domain, once", async () => {
    const migrations = env.TEST_MIGRATIONS;
    await applyD1Migrations(
      env.EMPTY_DB,
      migrations.filter((migration) => !migration.name.startsWith(ACCOUNTS)),
    );
    await env.EMPTY_DB.batch([
      company("co_acme", "ws_1", "acme.example"),
      company("co_beta", "ws_1", "beta.example"),
      company("co_mail", "ws_1", "gmail.com"),
      company("co_other", "ws_2", "solo.example"),
      thread("thr_a", "ws_1", null),
      participant("thr_a", "ws_1", "raj@acme.example", "cc"),
      participant("thr_a", "ws_1", "ana@beta.example", "from"),
      inboxRow("thr_a", "ws_1"),
      thread("thr_b", "ws_1", null),
      participant("thr_b", "ws_1", "lee@gmail.com", "to"),
      thread("thr_c", "ws_1", "co_acme"),
      participant("thr_c", "ws_1", "ana@beta.example", "to"),
      thread("thr_d", "ws_1", null),
      participant("thr_d", "ws_1", "kim@solo.example", "to"),
    ]);
    await applyD1Migrations(env.EMPTY_DB, migrations);
    const { results } = await env.EMPTY_DB.prepare(
      "select id, company_id from threads order by id",
    ).all();
    expect(results).toEqual([
      { id: "thr_a", company_id: "co_beta" },
      { id: "thr_b", company_id: null },
      { id: "thr_c", company_id: "co_acme" },
      { id: "thr_d", company_id: null },
    ]);
    const inbox = await env.EMPTY_DB.prepare(
      "select thread_id, company_id from inbox_threads",
    ).all();
    expect(inbox.results).toEqual([{ thread_id: "thr_a", company_id: "co_beta" }]);
  });
});
