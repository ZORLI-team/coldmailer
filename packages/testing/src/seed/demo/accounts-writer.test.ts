// CR-124: the demo's account memory for Copperleaf Digital: a price and a
// promise told to Priya, a note with its first version, and who is who,
// rewritten (never doubled) when the seed runs again.
import {
  accountCommitments,
  accountNotes,
  accountNoteVersions,
  accountRelationships,
  createDatabase,
} from "@ce/db";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 16);
const now = () => NOW;

describe("the demo account memory", () => {
  it("CR-124 seeds what Copperleaf was told, a note and who is who, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    expect(result.written.at(-1)).toEqual({ writer: "accounts", rows: 6 });
    const workspace = db.forWorkspace(result.workspaceId);
    const priya = result.data.contacts.find((contact) => contact.name === "Priya Raman");
    const told = await workspace.select(accountCommitments);
    expect(told.map((row) => [row.kind, row.contactId])).toEqual([
      ["price", priya?.id],
      ["promise", priya?.id],
    ]);
    expect(told[0]?.value).toEqual({
      type: "price",
      currency: "USD",
      amount: 49,
      period: "user/month",
    });
    expect(await workspace.select(accountNotes)).toHaveLength(1);
    expect(await workspace.select(accountNoteVersions)).toHaveLength(1);
    expect((await workspace.select(accountRelationships)).map((row) => row.kind).sort()).toEqual([
      "introduced_by",
      "reports_to",
    ]);
  });
});
