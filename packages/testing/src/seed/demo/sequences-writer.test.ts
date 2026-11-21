// T-040: the demo's sequence at version 2 (version 1 kept), its enrolments in
// the engine's states, and the team mailboxes the Mailboxes screen shows,
// rewritten (never doubled) when the seed runs again.
import {
  createDatabase,
  enrollments,
  mailboxes,
  resourceScopes,
  sequenceAddresses,
  sequences,
  sequenceSteps,
} from "@ce/db";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { DEMO_ADDRESS_HASHES } from "./sequences-data.ts";
import { seedDemoDatabase } from "./seed.ts";
import { demoSequenceId } from "./sequences-writer.ts";

const NOW = Date.UTC(2026, 10, 15);
const now = () => NOW;

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

describe("demo sequences and mailboxes", () => {
  it("T-040 seeds the sequence at version 2 with seven enrolments in the engine's states, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    // The campaign's own sequence (T-053) sits beside it.
    expect(await workspace.select(sequences)).toMatchObject([
      { name: "Agency finance leads", version: 2 },
      { name: "Agency finance leads, researched", version: 1 },
    ]);
    const steps = (await workspace.select(sequenceSteps)).filter(
      (step) => step.sequenceId === demoSequenceId(),
    );
    expect(steps.filter((step) => step.version === 1)).toHaveLength(2);
    expect(
      steps.filter((step) => step.version === 2).map((step) => [step.position, step.delayDays]),
    ).toEqual([
      [1, 0],
      [2, 3],
      [3, 4],
      [4, 7],
    ]);
    const rows = await workspace.select(enrollments);
    expect(rows.map((row) => row.status).sort()).toEqual([
      "active",
      "active",
      "active",
      "completed",
      "paused",
      "paused",
      "stopped",
    ]);
    expect(rows.find((row) => row.pauseReason === "out_of_office")?.resumeAt).toBeGreaterThan(NOW);
    const hashes = await db.forInstance().select(sequenceAddresses);
    expect(hashes).toHaveLength(rows.length);
    for (const row of rows) expect(row.addressHash).toBe(await sha256(row.address));
    expect(Object.keys(DEMO_ADDRESS_HASHES)).toHaveLength(rows.length);
  });

  it("T-040 seeds a mailbox waiting to be reconnected and one still warming up", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    const addresses = (await workspace.select(mailboxes)).map((row) => row.address).sort();
    expect(addresses).toEqual(["alex@example.com", "founder@example.com", "hello@example.com"]);
    const states = (await workspace.select(resourceScopes))
      .filter((row) => row.resourceType === "mailbox")
      .map((row) => row.state)
      .sort();
    expect(states).toEqual(["active", "active", "awaiting_reconnection"]);
  });
});
