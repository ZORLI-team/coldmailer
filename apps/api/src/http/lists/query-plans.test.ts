// CR-210: an index answers every order and filter the lists offer, starting
// with the workspace, so a page costs about the rows on it. A new list, order
// or filter is added here.
import { env } from "cloudflare:workers";
import { newId } from "@ce/core/ids";
import {
  and,
  angleReviews,
  campaigns,
  companies,
  contactEmails,
  contacts,
  createDatabase,
  deadLetters,
  dncDomains,
  drafts,
  draftVersions,
  enrollments,
  eq,
  fitScores,
  inJsonList,
  isNull,
  lte,
  offers,
  or,
  outboxEvents,
  personPlace,
  placeIsAt,
  sequences,
  tasks,
  threads,
  webhookDeliveries,
  type ScopedTable,
  type SQL,
} from "@ce/db";
import { z } from "@hono/zod-openapi";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../events/fixtures/database.ts";
import { DRAFT_VERSIONS, WAITING_DRAFTS } from "../../features/approval/read.ts";
import { CAMPAIGNS, DNC_DOMAINS } from "../../features/campaigns/store.ts";
import { REJECTED } from "../../features/fit/store.ts";
import { COMPANIES } from "../../features/import/companies.ts";
import { OFFERS } from "../../features/offers/store.ts";
import { companyBeingEmailed, contactBeingEmailed } from "../../features/review/live.ts";
import { REVIEW } from "../../features/review/store.ts";
import { ENROLLMENTS, SEQUENCES } from "../../features/sequences/store.ts";
import { DELIVERIES } from "../../features/webhooks-out/list.ts";
import { DEAD_LETTERS, EVENTS } from "../routes/events/lists.ts";
import { itemFields, listQuery, listRead, type ListDefinition, type ListQuery } from "./index.ts";

const ITEM = itemFields(z.object({ id: z.string() }));
const workspace = createDatabase(env.DB).forWorkspace(newId("ws"));
beforeAll(async () => {
  await migrate(env.DB);
});

interface Case {
  readonly list: ListDefinition;
  readonly table: ScopedTable;
  /** What the route always asks for. */
  readonly always?: SQL;
  /** One value for each filter. */
  readonly filters?: Readonly<Record<string, string | number | readonly string[]>>;
}

const time = "2026-01-01T00:00:00Z";
const CASES: Readonly<Record<string, Case>> = {
  offers: { list: OFFERS, table: offers, filters: { archived: "true" } },
  sequences: { list: SEQUENCES, table: sequences, filters: { archived: "true" } },
  campaigns: {
    list: CAMPAIGNS,
    table: campaigns,
    filters: { status: ["active", "paused"], personaId: newId("prs"), offerId: newId("ofr") },
  },
  "do-not-contact domains": { list: DNC_DOMAINS, table: dncDomains },
  companies: {
    list: COMPANIES,
    table: companies,
    filters: {
      archived: "true",
      q: "copperleaf",
      stage: ["researching", "not_a_fit"],
      industry: "Logistics",
      source: "csv",
      addedSince: 1,
      addedUntil: 2,
    },
  },
  enrolments: {
    list: ENROLLMENTS,
    table: enrollments,
    always: eq(enrollments.sequenceId, "seq_1"),
    filters: { status: "active", mailboxId: newId("mbx") },
  },
  "rejected companies": {
    list: REJECTED,
    table: fitScores,
    always: eq(fitScores.status, "rejected"),
    filters: { personaId: newId("prs") },
  },
  "review queue": {
    list: REVIEW,
    table: fitScores,
    always: eq(fitScores.status, "accepted"),
    filters: { personaId: newId("prs") },
  },
  "waiting drafts": {
    list: WAITING_DRAFTS,
    table: drafts,
    always: eq(drafts.status, "needs_approval"),
    filters: { mailboxId: newId("mbx") },
  },
  "draft versions": {
    list: DRAFT_VERSIONS,
    table: draftVersions,
    always: eq(draftVersions.draftId, "drf_1"),
  },
  "webhook deliveries": {
    list: DELIVERIES,
    table: webhookDeliveries,
    always: eq(webhookDeliveries.endpointId, "whk_1"),
    filters: { status: "failed", eventType: "message.received" },
  },
  events: {
    list: EVENTS,
    table: outboxEvents,
    filters: {
      correlationId: "cor_1",
      subject: "thr_1",
      type: "message.received",
      since: time,
      until: time,
    },
  },
  "dead letters": { list: DEAD_LETTERS, table: deadLetters, filters: { status: "all" } },
};

async function plan({ list, table, always }: Case, given: Record<string, unknown>) {
  const query = z.object(listQuery(list, ITEM)).parse(given) as ListQuery;
  const read = listRead(list, query);
  const { sql, params } = workspace
    .select(table, { ...read, where: and(always, read.where) })
    .toSQL();
  const { results } = await env.DB.prepare(`explain query plan ${sql}`)
    .bind(...params)
    .all<{ detail: string; parent: number }>();
  // Only the list's own steps, not those of a filter's subqueries.
  return results.filter(({ parent }) => parent === 0).map(({ detail }) => detail);
}

describe("query plans (CR-210)", () => {
  it.each(Object.entries(CASES))("%s are read in order from an index", async (_name, given) => {
    const { list, filters = {} } = given;
    // A filter without a value here is one nobody has checked.
    expect(Object.keys(filters)).toEqual(Object.keys(list.filters));
    const asked = Object.entries(filters).map(([name, value]) => ({ [name]: value }));
    for (const sort of Object.keys(list.sorts).flatMap((name) => [name, `-${name}`]))
      for (const filter of [{}, ...asked]) {
        const [first = "", ...rest] = await plan(given, { ...filter, sort });
        const which = JSON.stringify({ sort, ...filter });
        expect(first, which).toMatch(/^SEARCH \w+ USING (COVERING )?INDEX \w+ \(workspace_id=\?/);
        // Rows of one time may still be put in order by their id.
        expect(
          rest.filter((line) => line.endsWith("USE TEMP B-TREE FOR ORDER BY")),
          which,
        ).toEqual([]);
      }
  });

  it("companies by name go straight to the cursor's place", async () => {
    const read = listRead(
      COMPANIES,
      z.object(listQuery(COMPANIES, ITEM)).parse({ sort: "name", limit: 1 }),
    );
    const { nextCursor } = read.pageOf([
      { id: "co_1", name: null, domain: "acme.example" },
      { id: "co_2", name: "Birch", domain: "birch.example" },
    ]);
    const lines = await plan(
      { list: COMPANIES, table: companies },
      { sort: "name", cursor: nextCursor },
    );
    expect(lines[0]).toBe(
      "SEARCH companies USING INDEX companies_workspace_name (workspace_id=? AND <expr>>?)",
    );
  });
});

/** What SQLite does for one read, without table statistics, as on a new instance. */
async function steps(query: { toSQL(): { sql: string; params: unknown[] } }): Promise<string[]> {
  const { sql, params } = query.toSQL();
  const { results } = await env.DB.prepare(`explain query plan ${sql}`)
    .bind(...params)
    .all<{ detail: string }>();
  return results.map(({ detail }) => detail);
}

/** The steps that read all of the workspace's rows of a table, or all of one status. */
const wide = (lines: readonly string[], table: string) =>
  lines.filter((line) =>
    new RegExp(
      `^(SCAN|SEARCH) ${table}\\b(?!.*workspace_id=\\? AND (?!status=)|.*\\((id|rowid)=)`,
    ).test(line),
  );

describe("a person's and a company's rows (CR-229)", () => {
  it("a person's place reads that person's enrolments and tasks, not everybody's", async () => {
    const lines = await steps(
      workspace.select(contacts, {
        where: placeIsAt(personPlace(), "replied"),
        orderBy: [contacts.id],
        limit: 1,
      }),
    );
    expect(lines.filter((line) => line.endsWith("(workspace_id=? AND status=?)"))).toEqual([]);
    expect(lines.filter((line) => line.includes("run_id>?"))).toEqual([]);
  });

  it("the review queue looks a company's and a person's running emails up", async () => {
    const lines = [
      ...(await steps(workspace.select(companies, { where: companyBeingEmailed(workspace) }))),
      ...(await steps(workspace.select(contacts, { where: contactBeingEmailed(workspace) }))),
    ];
    const lookups = lines.filter((line) => line.includes(" enrollments "));
    expect(lookups).toHaveLength(4);
    expect(wide(lookups, "enrollments")).toEqual([]);
  });

  it.each([
    [
      "contact_emails",
      workspace.select(contactEmails, { where: inJsonList(contactEmails.contactId, ["ctc_1"]) }),
    ],
    ["threads", workspace.select(threads, { where: eq(threads.contactId, "ctc_1") })],
    [
      "angle_reviews",
      workspace.select(angleReviews, { where: eq(angleReviews.enrollmentId, "enr_1") }),
    ],
    [
      "enrollments",
      workspace.select(enrollments, { where: inJsonList(enrollments.companyId, ["co_1"]) }),
    ],
    [
      "tasks",
      workspace.select(tasks, {
        where: and(
          inJsonList(tasks.id, ["tsk_1"]),
          or(isNull(tasks.mailboxId), eq(tasks.mailboxId, "mbx_1")),
        ),
      }),
    ],
    [
      "tasks",
      workspace.select(tasks, { where: lte(tasks.wakeAt, 1), orderBy: [tasks.wakeAt], limit: 1 }),
    ],
    ["tasks", workspace.select(tasks, { where: eq(tasks.messageId, "msg_1") })],
    [
      "webhook_deliveries",
      workspace.select(webhookDeliveries, {
        where: and(eq(webhookDeliveries.eventId, "evt_1"), isNull(webhookDeliveries.replayOf)),
      }),
    ],
  ])("%s are looked up by an index on what is asked", async (table, query) => {
    expect(wide(await steps(query), table)).toEqual([]);
  });
});
