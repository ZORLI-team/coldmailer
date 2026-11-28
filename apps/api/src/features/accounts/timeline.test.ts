// CR-131: a company's timeline, who said what to whom, newest first, across
// every thread and mailbox the reader may read in full: messages (subject
// and snippet), commitments made, kept or dismissed, notes and versions,
// introductions and relationships, attributes set. Paged with a cursor that
// never repeats or skips an entry. Against local D1 and R2 and the fake mail
// servers; fake values only.
import { and, companies, eq, resourceScopes } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  api,
  connectedSmtp,
  db,
  provisionedWorkspace,
  replyFrom,
  settle,
  suggestWith,
  useAccounts,
  writeTo,
} from "./fixtures/accounts.ts";
import { newestFirst } from "./timeline-entries.ts";
import { timelineOf, type TimelineEntry } from "./timeline.ts";

useAccounts();

const OWNER = "usr_owner";

interface Page {
  items: (TimelineEntry & { key: string; at: number; type: string })[];
  next: string | null;
}

async function json<T>(response: Response, status: number): Promise<T> {
  expect(response.status, await response.clone().text()).toBe(status);
  return await response.json<T>();
}

/** A company with mail both ways, kept and dismissed suggestions, a note and its edit. */
async function busyAccount() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  const raj = { name: "Raj Patel", address: `raj@${domain}` };
  const ana = { name: "Ana Lee", address: `ana@${domain}` };
  suggestWith([
    { kind: "discount", text: "the usual discount applies to your first order", value: null },
    { kind: "promise", text: "Setup is on us", value: null },
  ]);
  const sent = await writeTo(
    mailbox,
    raj,
    "Hi Raj,\n\nThe Team plan is $49 per user per month. As agreed, the usual discount applies to your first order. Setup is on us.",
  );
  await replyFrom(mailbox, sent, raj, "Looks fair. Copying Ana, who decides.", [ana]);
  await settle(workspaceId);
  const owner = { workspaceId, userId: OWNER };
  const [firm] = await db()
    .forWorkspace(workspaceId)
    .select(companies, { where: eq(companies.domain, domain) });
  const path = `/v1/companies/${firm?.id ?? ""}`;
  const account = await json<{ suggestions: { id: string; text: string }[] }>(
    await api("GET", `${path}/account`, owner),
    200,
  );
  const [first, second] = account.suggestions;
  await json(
    await api("POST", `${path}/account/suggestions/${first?.id ?? ""}/confirm`, owner, {}),
    200,
  );
  await json(
    await api("POST", `${path}/account/suggestions/${second?.id ?? ""}/dismiss`, owner),
    200,
  );
  const note = await json<{ id: string }>(
    await api("POST", `${path}/account/notes`, owner, { text: "Ana signs off on tools." }),
    201,
  );
  await json(
    await api("PATCH", `${path}/account/notes/${note.id}`, owner, {
      text: "Ana signs off on tools; Raj owns the budget.",
    }),
    200,
  );
  const attribute = await json<{ id: string }>(
    await api("POST", "/v1/attributes", owner, {
      key: "price_quote_currency",
      title: "Quote currency",
      description: "The currency to quote prices in.",
      appliesTo: "company",
      valueType: "text",
    }),
    201,
  );
  await json(
    await api("PUT", `/v1/attributes/values/company/${firm?.id ?? ""}/${attribute.id}`, owner, {
      value: "USD",
    }),
    200,
  );
  return { workspaceId, mailbox, companyId: firm?.id ?? "", path, owner };
}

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
    const walked: string[] = [];
    let cursor: string | undefined;
    for (let pages = 0; pages < 50; pages += 1) {
      const page = await timelineOf(repository, env.BLOBS, {
        companyId: t.companyId,
        mailboxIds,
        cursor,
        limit: 3,
      });
      expect(page.items.length).toBeLessThanOrEqual(3);
      walked.push(...page.items.map((entry) => entry.key));
      if (page.next === null) break;
      cursor = page.next;
    }
    expect(walked).toEqual(whole.items.map((entry) => entry.key));
    expect(new Set(walked).size).toBe(walked.length);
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
