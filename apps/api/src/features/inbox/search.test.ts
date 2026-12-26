// T-034: search (AC-F028-3) through `GET /v1/search`: words over subject,
// people and cleaned text, the from:, to:, mailbox: and company: operators
// as filters, and nothing beyond the mailboxes the member may read.
import { SEARCH_QUERY_MAX_CHARACTERS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_HOUR } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { mailboxOf, T0, team, type Team } from "./fixtures/inbox.ts";
import { consume, storedThread } from "./fixtures/threads.ts";
import { fullTextQuery, parseSearch } from "./search.ts";

const api = useWebhooksApi();

describe("parseSearch", () => {
  it("AC-F028-3 turns operators into filters and words into quoted FTS5 phrases", () => {
    const parsed = parseSearch(
      'QuickBooks from:Priya@Copperleaf.example to:"sam@trybrightside.example" mailbox:sam@x.example company:copperleaf.example note:x',
    );
    expect(parsed).toEqual({
      words: ["quickbooks", "note:x"],
      from: ["priya@copperleaf.example"],
      to: ["sam@trybrightside.example"],
      mailbox: ["sam@x.example"],
      company: ["copperleaf.example"],
    });
    expect(fullTextQuery(parsed, parsed.company)).toBe(
      '"quickbooks"* AND "note:x"* AND sender : "priya@copperleaf.example" AND recipients : "sam@trybrightside.example" AND ({sender recipients} : "copperleaf.example")',
    );
  });

  it("AC-F028-3 CL-SEC-04 typed FTS5 syntax stays text: quotes are doubled, bare symbols dropped", () => {
    const parsed = parseSearch('price" OR body:* NEAR( ) -- ***');
    expect(parsed.words).toEqual(['price"', "or", "near("]);
    expect(fullTextQuery(parsed, [])).toBe('"price"""* AND "or"* AND "near("*');
    expect(fullTextQuery(parseSearch("*** ---"), [])).toBeNull();
  });
});

async function searched(t: Team, user: Team["member"], q: string, extra = "") {
  const response = await t.as(user, `/v1/search?q=${encodeURIComponent(q)}${extra}`);
  expect(response.status, q).toBe(200);
  return (await response.json<{ items: { id: string }[] }>()).items.map((item) => item.id);
}

describe("GET /v1/search", () => {
  it("AC-F028-3 finds threads by words in subject, people and text, with operators as filters", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.member, "shared");
    const other = await mailboxOf(t.workspaceId, t.colleague, "shared");
    const copperleaf = newId("co");
    const priya = await storedThread(
      t.workspaceId,
      shared,
      "Chasing retainer invoices",
      [
        {
          direction: "outbound",
          from: shared.address,
          to: "priya@copperleaf.example",
          at: T0,
          text: "Hi Priya",
        },
        {
          direction: "inbound",
          from: "priya@copperleaf.example",
          to: shared.address,
          at: T0 + MS_PER_HOUR,
          text: "Does it work with QuickBooks Online?",
        },
      ],
      { companyId: copperleaf },
    );
    const daniel = await storedThread(t.workspaceId, other, "Billing at Northwind", [
      {
        direction: "outbound",
        from: other.address,
        to: "daniel@northwind.example",
        at: T0 + 2 * MS_PER_HOUR,
        text: "Do you use Xero or QuickBooks?",
      },
    ]);
    await consume([...priya.matched, ...daniel.matched]);

    expect(await searched(t, t.member, "quickbooks")).toEqual([daniel.threadId, priya.threadId]);
    expect(await searched(t, t.member, "quickbook online")).toEqual([priya.threadId]);
    expect(await searched(t, t.member, "invoices")).toEqual([priya.threadId]);
    expect(await searched(t, t.member, "quickbooks from:priya@copperleaf.example")).toEqual([
      priya.threadId,
    ]);
    expect(await searched(t, t.member, "to:daniel@northwind.example")).toEqual([daniel.threadId]);
    expect(await searched(t, t.member, `quickbooks mailbox:${other.address}`)).toEqual([
      daniel.threadId,
    ]);
    expect(await searched(t, t.member, `quickbooks mailbox:${other.id}`)).toEqual([
      daniel.threadId,
    ]);
    expect(await searched(t, t.member, "company:copperleaf.example")).toEqual([priya.threadId]);
    expect(await searched(t, t.member, `company:${copperleaf}`)).toEqual([priya.threadId]);
    expect(await searched(t, t.member, "mailbox:nobody@example.co")).toEqual([]);
    expect(await searched(t, t.member, "quickbooks", "&filter=needs_reply")).toEqual([
      priya.threadId,
    ]);
    // Typed syntax is searched as words: both "quickbooks" and "or" must appear.
    expect(await searched(t, t.member, 'quickbooks" OR "*')).toEqual([daniel.threadId]);
    expect((await t.as(t.member, "/v1/search?q=")).status).toBe(400);
    // CR-123 API-3: a query too long for the database is refused, not a server error.
    const long = "pricing ".repeat(SEARCH_QUERY_MAX_CHARACTERS / 4);
    expect((await t.as(t.member, `/v1/search?q=${encodeURIComponent(long)}`)).status).toBe(400);
  });

  it("AC-F028-3 CL-SEC-05 never finds threads in mailboxes the member may not read", async () => {
    const t = await team(api);
    const privateBox = await mailboxOf(t.workspaceId, t.colleague, "personal");
    const thread = await storedThread(t.workspaceId, privateBox, "Private pricing", [
      {
        direction: "inbound",
        from: "lena@lumen.co",
        to: privateBox.address,
        at: T0,
        text: "Our pricing question",
      },
    ]);
    await consume(thread.matched);
    expect(await searched(t, t.colleague, "pricing")).toEqual([thread.threadId]);
    expect(await searched(t, t.member, "pricing")).toEqual([]);
    expect(await searched(t, t.member, `pricing mailbox:${privateBox.address}`)).toEqual([]);
    expect(await searched(t, t.admin, "pricing")).toEqual([]);
  });
});
