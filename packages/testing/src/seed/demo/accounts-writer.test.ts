// CR-124: the demo's account memory for Copperleaf Digital: a price and a
// promise told to Priya, a note with its first version, and who is who
// (with a name Priya gave that is no contact yet, CR-130),
// rewritten (never doubled) when the seed runs again. CR-127: the demo's
// attributes beside them. CR-133: its account history.
import {
  accountCommitmentSuggestions,
  accountHistory,
  accountCommitments,
  accountIntroductions,
  accountNotes,
  accountNoteVersions,
  accountRelationships,
  attributeDefinitions,
  attributeValues,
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
    expect(result.written.at(-1)).toEqual({ writer: "accounts", rows: 19 });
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
    expect(await workspace.select(accountNotes)).toMatchObject([{ version: 2 }]);
    expect(await workspace.select(accountNoteVersions)).toHaveLength(2);
    expect((await workspace.select(accountRelationships)).map((row) => row.kind).sort()).toEqual([
      "introduced_by",
      "reports_to",
    ]);
    const named = await workspace.select(accountIntroductions);
    expect(named.map((row) => [row.name, row.introducedBy])).toEqual([["Sofia", priya?.id]]);
  });

  it("CR-131 seeds a suggestion waiting from the first email to Priya, and one dismissed, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    const priya = result.data.contacts.find((contact) => contact.name === "Priya Raman");
    const thread = result.data.threads.find((each) => each.contactId === priya?.id);
    const rows = await workspace.select(accountCommitmentSuggestions);
    expect(rows.map((row) => [row.status, row.kind, row.threadId]).sort()).toEqual([
      ["dismissed", "promise", thread?.id],
      ["suggested", "discount", thread?.id],
    ]);
    expect(rows.every((row) => row.messageId === thread?.messages[0]?.id)).toBe(true);
  });

  it("CR-127 seeds a company, a contact and a member attribute with their values, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    const definitions = await workspace.select(attributeDefinitions);
    expect(definitions.map((row) => [row.appliesTo, row.key]).sort()).toEqual([
      ["company", "price_quote_currency"],
      ["contact", "preferred_meeting_length_minutes"],
      ["member", "calendar_link"],
    ]);
    const priya = result.data.contacts.find((contact) => contact.name === "Priya Raman");
    const values = await workspace.select(attributeValues);
    expect(values.map((row) => [row.appliesTo, row.value]).sort()).toEqual([
      ["company", "USD"],
      ["contact", 30],
      ["member", "https://cal.example/founder"],
    ]);
    expect(values.find((row) => row.appliesTo === "contact")?.entityId).toBe(priya?.id);
  });

  it("CR-133 seeds the quote currency's earlier value and a removed promise, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const rows = await db.forWorkspace(result.workspaceId).select(accountHistory);
    expect(
      rows
        .map((row) => [row.kind, row.beforeValue, row.afterValue, row.changedAt])
        .sort((a, b) => Number(a[3]) - Number(b[3]))
        .map((row) => row.slice(0, 3)),
    ).toEqual([
      ["attribute_changed", null, "GBP"],
      ["attribute_changed", "GBP", "USD"],
      ["commitment_removed", null, null],
    ]);
  });
});
