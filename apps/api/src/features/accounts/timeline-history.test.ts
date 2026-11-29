// CR-133: the company's timeline shows what was removed (commitments, notes,
// relationships and pending introductions) and each attribute value with
// the one before it, or cleared, with who and when, from the account
// history written in the same batch as the change. A removal from a
// mailbox the reader may not read stays hidden; pages still never repeat or
// skip an entry. Against local D1 and R2 and the fake mail servers; fake
// values only.
import { accountHistory, and, eq, resourceScopes } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { api, db, replyFrom, settle, useAccounts } from "./fixtures/accounts.ts";
import { busyAccount, json, type Page } from "./fixtures/timeline.ts";
import { newestFirst } from "./timeline-entries.ts";
import { timelineOf } from "./timeline.ts";

useAccounts();

interface Account {
  commitments: { id: string; kind: string; text: string; source: string }[];
  relationships: { id: string }[];
  introductions: { name: string; introducedBy: string }[];
  notes: { id: string }[];
}

/** The busy account, with a pending introduction, a manual promise and the attribute changed twice. */
async function changedAccount() {
  const t = await busyAccount();
  await replyFrom(t.mailbox, t.sent, t.raj, "For the contract, talk to James, our lawyer.");
  await settle(t.workspaceId);
  await json(
    await api("POST", `${t.path}/account/commitments`, t.owner, {
      kind: "promise",
      text: "We send a summary every Friday.",
    }),
    201,
  );
  const value = `/v1/attributes/values/company/${t.companyId}/${t.attributeId}`;
  await json(await api("PUT", value, t.owner, { value: "EUR" }), 200);
  return { ...t, value };
}

async function removeEverything(t: Awaited<ReturnType<typeof changedAccount>>) {
  const account = await json<Account>(await api("GET", `${t.path}/account`, t.owner), 200);
  for (const each of account.commitments)
    await json(await api("DELETE", `${t.path}/account/commitments/${each.id}`, t.owner), 200);
  for (const each of account.notes)
    await json(await api("DELETE", `${t.path}/account/notes/${each.id}`, t.owner), 200);
  for (const each of account.relationships)
    await json(await api("DELETE", `${t.path}/account/relationships/${each.id}`, t.owner), 200);
  for (const each of account.introductions)
    await json(
      await api(
        "DELETE",
        `${t.path}/account/introductions/${each.introducedBy}/${each.name}`,
        t.owner,
      ),
      200,
    );
  await json(await api("DELETE", t.value, t.owner), 200);
  return account;
}

const types = (page: Page) => page.items.map((entry) => entry.type);

describe("the timeline's history", () => {
  it("CR-133 shows each removal and each attribute value with the one before, with who and when, newest first", async () => {
    const t = await changedAccount();
    const account = await removeEverything(t);
    expect(account.introductions).toMatchObject([{ name: "James" }]);
    const page = await json<Page>(await api("GET", `${t.path}/timeline`, t.owner), 200);
    expect([...page.items].sort(newestFirst)).toEqual(page.items);
    for (const type of [
      "commitment_removed",
      "note_removed",
      "relationship_removed",
      "introduction_removed",
      "attribute_cleared",
    ])
      expect(types(page)).toContain(type);
    const removed = page.items.filter((entry) => entry.type === "commitment_removed");
    expect(removed.map((entry) => ("text" in entry ? entry.text : "")).sort()).toEqual(
      account.commitments.map((each) => each.text).sort(),
    );
    expect(removed.every((entry) => entry.by === "usr_owner")).toBe(true);
    expect(page.items.find((entry) => entry.type === "note_removed")).toMatchObject({
      version: 2,
      text: "Ana signs off on tools; Raj owns the budget.",
      by: "usr_owner",
    });
    expect(page.items.find((entry) => entry.type === "relationship_removed")).toMatchObject({
      kind: "introduced_by",
      person: "Ana Lee",
      related: "Raj Patel",
    });
    expect(page.items.find((entry) => entry.type === "introduction_removed")).toMatchObject({
      name: "James",
      introducedBy: "Raj Patel",
    });
    // USD, then EUR (replacing USD), then cleared: each value once, newest first.
    const values = page.items.filter(
      (entry) => entry.type === "attribute_set" || entry.type === "attribute_cleared",
    );
    expect(
      values.map((entry) => [
        entry.type,
        "value" in entry ? entry.value : null,
        "previous" in entry ? entry.previous : undefined,
      ]),
    ).toEqual([
      ["attribute_cleared", null, "EUR"],
      ["attribute_set", "EUR", "USD"],
      ["attribute_set", "USD", null],
    ]);
    // What they removed is no longer listed; the removal is.
    expect(types(page)).not.toContain("relationship_added");
    expect(types(page)).not.toContain("note_edited");
  });

  it("CR-133 keeps a removal from a private mailbox from those who could not read it", async () => {
    const t = await changedAccount();
    const account = await removeEverything(t);
    await db()
      .forWorkspace(t.workspaceId)
      .update(
        resourceScopes,
        { scope: "personal" },
        and(
          eq(resourceScopes.resourceType, "mailbox"),
          eq(resourceScopes.resourceId, t.mailbox.mailboxId),
        ),
      );
    const colleague = { workspaceId: t.workspaceId, userId: "usr_colleague" };
    const theirs = await json<Page>(await api("GET", `${t.path}/timeline`, colleague), 200);
    // The manual promise, the note and the attribute are everyone's; what was read from mail is not.
    const removed = theirs.items.filter((entry) => entry.type === "commitment_removed");
    expect(removed.map((entry) => ("text" in entry ? entry.text : ""))).toEqual([
      "We send a summary every Friday.",
    ]);
    expect(types(theirs)).toContain("note_removed");
    expect(types(theirs)).toContain("attribute_cleared");
    expect(types(theirs)).not.toContain("relationship_removed");
    expect(types(theirs)).not.toContain("introduction_removed");
    const mine = await json<Page>(await api("GET", `${t.path}/timeline`, t.owner), 200);
    expect(mine.items.filter((entry) => entry.type === "commitment_removed").length).toBe(
      account.commitments.length,
    );
    expect(account.commitments.length).toBeGreaterThan(removed.length);
  });

  it("CR-133 pages through the history with the rest, never repeating or skipping an entry", async () => {
    const t = await changedAccount();
    await removeEverything(t);
    const repository = db().forWorkspace(t.workspaceId);
    const input = { companyId: t.companyId, mailboxIds: [t.mailbox.mailboxId] };
    const whole = await timelineOf(repository, env.BLOBS, { ...input, limit: 100 });
    expect(whole.items.filter((entry) => entry.key.startsWith("hist:")).length).toBeGreaterThan(5);
    const walked: string[] = [];
    let cursor: string | undefined;
    for (let pages = 0; pages < 50; pages += 1) {
      const page = await timelineOf(repository, env.BLOBS, { ...input, cursor, limit: 2 });
      walked.push(...page.items.map((entry) => entry.key));
      if (page.next === null) break;
      cursor = page.next;
    }
    expect(walked).toEqual(whole.items.map((entry) => entry.key));
    expect(new Set(walked).size).toBe(walked.length);
  });

  it("CR-133 records each removal once, in the batch that makes it, and not a value saved unchanged", async () => {
    const t = await changedAccount();
    await json(await api("PUT", t.value, t.owner, { value: "EUR" }), 200);
    const account = await json<Account>(await api("GET", `${t.path}/account`, t.owner), 200);
    const [first] = account.commitments;
    await json(
      await api("DELETE", `${t.path}/account/commitments/${first?.id ?? ""}`, t.owner),
      200,
    );
    const again = await api("DELETE", `${t.path}/account/commitments/${first?.id ?? ""}`, t.owner);
    expect(again.status).toBe(404);
    const rows = await db().forWorkspace(t.workspaceId).select(accountHistory);
    expect(rows.filter((row) => row.kind === "commitment_removed")).toHaveLength(1);
    // USD set, then EUR; saving EUR again changes nothing.
    expect(
      rows
        .filter((row) => row.kind === "attribute_changed")
        .sort((a, b) => a.seq - b.seq)
        .map((row) => [row.beforeValue, row.afterValue]),
    ).toEqual([
      [null, "USD"],
      ["USD", "EUR"],
    ]);
  });
});
