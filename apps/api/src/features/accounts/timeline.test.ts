// CR-131: a company's timeline, who said what to whom, newest first, across
// every thread and mailbox the reader may read in full: messages (subject
// and snippet), commitments made, kept or dismissed, notes and versions,
// introductions and relationships, attributes set. Paged with a cursor that
// never repeats or skips an entry. Against local D1 and R2 and the fake mail
// servers; fake values only.
import { and, eq, resourceScopes } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { api, db, useAccounts } from "./fixtures/accounts.ts";
import { busyAccount, json, type Page } from "./fixtures/timeline.ts";
import { newestFirst } from "./timeline-entries.ts";
import { timelineOf } from "./timeline.ts";

useAccounts();

describe("a company's timeline", () => {
  it("CR-131 lists every kind of entry newest first, with the thread to open", async () => {
    const t = await busyAccount();
    const page = await json<Page>(await api("GET", `${t.path}/timeline`, t.owner), 200);
    const types = page.items.map((entry) => entry.type);
    for (const type of [
      "message",
      "commitment_made",
      "commitment_kept",
      "commitment_dismissed",
      "note_added",
      "note_edited",
      "relationship_added",
      "attribute_set",
    ])
      expect(types).toContain(type);
    expect(page.items.find((entry) => entry.type === "attribute_set")).toMatchObject({
      attribute: { key: "price_quote_currency", title: "Quote currency" },
      value: "USD",
    });
    expect([...page.items].sort(newestFirst)).toEqual(page.items);
    const outbound = page.items.find(
      (entry) => entry.type === "message" && entry.direction === "outbound",
    );
    expect(outbound).toMatchObject({ subject: "Supplier payments" });
    if (outbound?.type !== "message") throw new Error("no message");
    expect(outbound.snippet).toContain("The Team plan is $49");
    expect(outbound.threadId).toMatch(/^thr_/);
    const reply = page.items.find(
      (entry) => entry.type === "message" && entry.direction === "inbound",
    );
    expect(reply).toMatchObject({ snippet: "Looks fair. Copying Ana, who decides." });
    expect(page.items.find((entry) => entry.type === "relationship_added")).toMatchObject({
      kind: "introduced_by",
      person: "Ana Lee",
      related: "Raj Patel",
    });
    expect(page.next).toBeNull();
  });

  it("CR-131 pages with a cursor that never repeats or skips an entry", async () => {
    const t = await busyAccount();
    const repository = db().forWorkspace(t.workspaceId);
    const mailboxIds = [t.mailbox.mailboxId];
    const whole = await timelineOf(repository, env.BLOBS, {
      companyId: t.companyId,
      mailboxIds,
      limit: 100,
    });
    // Messages are read a page at a time: a page of one meets every boundary.
    for (const limit of [1, 3]) {
      const walked: string[] = [];
      let cursor: string | undefined;
      for (let pages = 0; pages < 50; pages += 1) {
        const page = await timelineOf(repository, env.BLOBS, {
          companyId: t.companyId,
          mailboxIds,
          cursor,
          limit,
        });
        expect(page.items.length).toBeLessThanOrEqual(limit);
        walked.push(...page.items.map((entry) => entry.key));
        if (page.next === null) break;
        cursor = page.next;
      }
      expect(walked).toEqual(whole.items.map((entry) => entry.key));
      expect(new Set(walked).size).toBe(walked.length);
    }
    const refused = await api("GET", `${t.path}/timeline?cursor=nonsense`, t.owner);
    expect(refused.status).toBe(400);
  });

  it("CR-131 respects mailbox read permissions as the account does", async () => {
    const t = await busyAccount();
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
    // Notes are everyone's who may see the company; what came from the private mailbox is not.
    expect(theirs.items.map((entry) => entry.type).sort()).toEqual([
      "attribute_set",
      "note_added",
      "note_edited",
    ]);
    const mine = await json<Page>(await api("GET", `${t.path}/timeline`, t.owner), 200);
    expect(mine.items.length).toBeGreaterThan(theirs.items.length);
    const missing = await api(
      "GET",
      "/v1/companies/co_01JC0000000000000000000000/timeline",
      t.owner,
    );
    expect(missing.status).toBe(404);
  });
});
