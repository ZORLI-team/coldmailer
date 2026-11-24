// CR-123 DATA-1: migration 0034 stops the later copies of a live enrolment a
// race left behind (the earliest keeps going), then the database refuses a
// second running or waiting enrolment of one address.
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const LIVE = "0034_enrollments_live_address";

function row(id: string, address: string, status: string, createdAt: number) {
  return env.EMPTY_DB.prepare(
    `insert into enrollments (id, workspace_id, created_at, updated_at, sequence_id, sequence_version,
      mailbox_id, address, address_hash, time_zone, slot_values, status, steps_sent, rfc_message_ids,
      replies_seen_at, send_attempts, enrolled_by)
     values (?, 'ws_1', ?, ?, 'seq_1', 1, 'mbx_1', ?, 'hash', 'UTC', '{}', ?, 0, '[]', 0, 0, 'usr')`,
  ).bind(id, createdAt, createdAt, address, status);
}

describe("one live enrolment per address", () => {
  it("CR-123 DATA-1 the migration keeps the earliest live copy and the index refuses another", async () => {
    const migrations = env.TEST_MIGRATIONS;
    await applyD1Migrations(
      env.EMPTY_DB,
      migrations.filter((migration) => !migration.name.startsWith(LIVE)),
    );
    await env.EMPTY_DB.batch([
      row("enr_a", "x@example.com", "active", 1),
      row("enr_b", "x@example.com", "paused", 2),
      row("enr_c", "x@example.com", "stopped", 0),
      row("enr_d", "z@example.com", "active", 5),
    ]);
    await applyD1Migrations(env.EMPTY_DB, migrations);
    const { results } = await env.EMPTY_DB.prepare(
      "select id, status, stop_reason from enrollments order by id",
    ).all();
    expect(results).toEqual([
      { id: "enr_a", status: "active", stop_reason: null },
      { id: "enr_b", status: "stopped", stop_reason: "not_started" },
      { id: "enr_c", status: "stopped", stop_reason: null },
      { id: "enr_d", status: "active", stop_reason: null },
    ]);
    await expect(row("enr_e", "x@example.com", "active", 9).run()).rejects.toThrow(/UNIQUE/);
    await row("enr_f", "x@example.com", "completed", 9).run();
  });
});
