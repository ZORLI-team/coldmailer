// T-065: deleting a person everywhere (AC-F052-2, AC-F052-3) in the Workers
// pool: their contact and addresses, threads and messages (with the raw
// copies in R2 and the inbox's index and counters), drafts, tracking with
// its labels, enrolments, results, angles, evidence that quotes them and the
// webhook deliveries naming them are gone, and every address is suppressed
// with reason `deleted`, so only its hash is kept. Another person of the
// same company keeps everything. Fake values only.
import {
  companyClaims,
  eq,
  inboxThreads,
  resultCounts,
  resultEnrollments,
  suppressions,
  taskHistory,
  tasks,
  taskLinks,
  taskSkips,
  threadCounters,
  type ScopedTable,
} from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { setBillingOverrides } from "../../platform/billing/index.ts";
import { addressHashOf, isSuppressed } from "../suppression/index.ts";
import {
  auditOf,
  checked,
  eventsOf,
  member,
  mentions,
  provisionedWorkspace,
  send,
  useDataRights,
} from "./fixtures/data-rights.ts";
import { claimedBy, seededCompany, seededPeople, type SeededPerson } from "./fixtures/people.ts";
import { db } from "../mailboxes/fixtures/mailboxes-api.ts";

useDataRights();

const DELETE = "/v1/people/delete";

function termsOf(person: SeededPerson): string[] {
  return [
    person.contactId,
    person.email,
    person.alias,
    person.name,
    person.threadId,
    person.draftId,
    person.enrollmentId,
    person.deliveryId,
    ...person.messageIds,
  ];
}

async function setUp() {
  const { workspaceId } = await provisionedWorkspace();
  const company = await seededCompany(workspaceId);
  const [dana, lee] = await seededPeople(workspaceId, company, ["Dana Okafor", "Lee Park"]);
  if (dana === undefined || lee === undefined) throw new Error("not seeded");
  await claimedBy(workspaceId, company, dana);
  return { workspaceId, as: member(workspaceId), company, dana, lee };
}

describe("deleting a person", () => {
  it("CL-SEC-01 AC-F052-3 needs data.export and a recent sign-in", async () => {
    const { as, dana } = await setUp();
    checked.length = 0;
    expect(
      (await send("POST", DELETE, { ...as, deny: "data.export" }, { email: dana.email })).status,
    ).toBe(403);
    expect((await send("POST", DELETE, { ...as, stale: true }, { email: dana.email })).status).toBe(
      403,
    );
    expect(checked).toContain("data.export");
    expect((await send("POST", DELETE, as, {})).status).toBe(400);
    expect(
      (await send("POST", DELETE, as, { contactId: "ct_01JAAAAAAAAAAAAAAAAAAAAAAA" })).status,
    ).toBe(404);
  });

  it("AC-F052-2 removes the contact, messages, evidence, tracking and drafts everywhere and keeps only the suppression hash", async () => {
    const { workspaceId, as, dana, lee } = await setUp();
    expect(await mentions(workspaceId, termsOf(dana))).not.toEqual([]);
    const response = await send("POST", DELETE, as, { email: dana.alias.toUpperCase() });
    expect(response.status, await response.clone().text()).toBe(200);
    expect(await response.json()).toMatchObject({
      contacts: 1,
      addresses: 2,
      suppressed: 2,
      threads: 1,
      messages: 2,
      drafts: 1,
      enrollments: 1,
      trackingEvents: 1,
      webhookDeliveries: 1,
    });
    // Nothing in any table names them any more, in the workspace or the instance; the event
    // log keeps ids and hashes only, never their addresses or name.
    expect(await mentions(workspaceId, termsOf(dana))).toEqual([]);
    expect(
      await mentions(workspaceId, [dana.email, dana.alias, dana.name], { eventLog: true }),
    ).toEqual([]);
    // Their raw messages left R2.
    for (const id of dana.messageIds)
      expect(await env.BLOBS.get(`raw/${workspaceId}/${id}.eml`)).toBeNull();
    // Only the hash of each address is kept, on the instance's suppression list.
    for (const address of [dana.email, dana.alias]) {
      const [row] = await db()
        .forInstance()
        .select(suppressions, {
          where: eq(suppressions.addressHash, await addressHashOf(address)),
        });
      expect(row).toMatchObject({ reason: "deleted", sourceWorkspaceId: workspaceId });
    }
    // CR-185: Lee's three tasks stay (one asks an agent for the answer to them), with their
    // history; nothing is left of the others. A task that waited for one of them stays too,
    // without the link, and is due to go on.
    const rowsLeft = async (table: ScopedTable) =>
      (await db().forWorkspace(workspaceId).select(table)).length;
    expect([await rowsLeft(tasks), await rowsLeft(taskHistory), await rowsLeft(taskSkips)]).toEqual(
      [5, 3, 1],
    );
    expect(await rowsLeft(taskLinks)).toBe(1);
    const waiting = await db()
      .forWorkspace(workspaceId)
      .select(tasks, { where: eq(tasks.status, "blocked") });
    expect(waiting.map(({ wakeAt }) => wakeAt).sort()).toEqual([0, null]);
    // The company claim their enrolment made stays, without the link.
    const [claim] = await db().forWorkspace(workspaceId).select(companyClaims);
    expect(claim?.enrollmentId).toBeNull();
    // Lee keeps everything.
    const kept = await mentions(workspaceId, termsOf(lee));
    for (const table of [
      "contacts",
      "messages",
      "threads",
      "drafts",
      "tracking_events",
      "evidence",
      "enrollments",
      "inbox_search_documents",
      "webhook_deliveries",
    ])
      expect(
        kept.some((hit) => hit.startsWith(`${table}:`)),
        table,
      ).toBe(true);
    for (const id of lee.messageIds)
      expect(await env.BLOBS.get(`raw/${workspaceId}/${id}.eml`)).not.toBeNull();
  });

  it("AC-F052-2 the inbox counts only what is left: the deleted thread leaves its counters", async () => {
    const { workspaceId, as, dana, lee } = await setUp();
    const counts = async () =>
      Object.fromEntries(
        (await db().forWorkspace(workspaceId).select(threadCounters))
          .filter((row) => row.count !== 0)
          .map((row) => [row.counter, row.count]),
      );
    expect(await counts()).toMatchObject({ all: 2, interested: 2 });
    expect((await send("POST", DELETE, as, { contactId: dana.contactId })).status).toBe(200);
    expect(await counts()).toEqual({ all: 1, interested: 1, needs_reply: 1 });
    const rows = await db().forWorkspace(workspaceId).select(inboxThreads);
    expect(rows.map((row) => row.threadId)).toEqual([lee.threadId]);
  });

  it("CR-163 AC-F052-2 a subject line only they were sent leaves the results; one others got stays", async () => {
    const { workspaceId, as, dana, lee } = await setUp();
    const database = db();
    const workspace = database.forWorkspace(workspaceId);
    const lines = async () =>
      (await workspace.select(resultCounts))
        .map((row) => row.label)
        .filter((label) => label !== null);
    expect(await lines()).toHaveLength(2);
    expect((await send("POST", DELETE, as, { email: dana.email })).status).toBe(200);
    expect(await lines()).toEqual([`${lee.name}, a question`]);

    const [left] = await workspace.select(resultEnrollments);
    await database.batch([
      workspace.insert(resultEnrollments, {
        enrollmentId: "enr_01JAAAAAAAAAAAAAAAAAAAAAAA",
        sequenceId: left?.sequenceId ?? "",
        contactId: "ct_01JAAAAAAAAAAAAAAAAAAAAAAB",
        companyId: left?.companyId ?? "",
        replied: false,
        positive: false,
        unsubscribed: false,
        enrolledAt: 1,
        subjectKey: left?.subjectKey ?? null,
      }),
    ]);
    expect((await send("POST", DELETE, as, { email: lee.email })).status).toBe(200);
    expect(await lines()).toEqual([`${lee.name}, a question`]);
  });

  it("AC-F052-3 the deletion is audited and announced with hashes and counts only", async () => {
    const { workspaceId, as, dana } = await setUp();
    expect((await send("POST", DELETE, as, { email: dana.email })).status).toBe(200);
    const [audit] = await auditOf(workspaceId, "person.deleted");
    expect(audit).toMatchObject({
      actor: as.userId,
      subject: `person:${await addressHashOf(dana.email)}`,
    });
    const [event] = await eventsOf(workspaceId, "person.deleted");
    expect(event?.payload).toMatchObject({ contactIds: [dana.contactId], threads: 1, messages: 2 });
    expect(JSON.stringify([audit, event])).not.toContain(dana.email);
  });

  it("AC-F052-2 an address the workspace never wrote to is still suppressed, and deleting again changes nothing", async () => {
    const { workspaceId, as, dana } = await setUp();
    const stranger = "nobody@unknown.example";
    const first = await send("POST", DELETE, as, { email: stranger });
    expect(await first.json()).toMatchObject({
      contacts: 0,
      addresses: 1,
      suppressed: 1,
      threads: 0,
    });
    expect((await send("POST", DELETE, as, { email: dana.email })).status).toBe(200);
    const again = await send("POST", DELETE, as, { email: dana.email });
    expect(await again.json()).toMatchObject({
      contacts: 0,
      suppressed: 0,
      threads: 0,
      messages: 0,
    });
    expect(await mentions(workspaceId, termsOf(dana))).toEqual([]);
  });

  it("CR-123 SEC-5 in hosted mode an address the workspace never held is not suppressed for everyone", async () => {
    const previous = setBillingOverrides({ mode: "hosted" });
    try {
      const { as } = await setUp();
      const answer = await send("POST", DELETE, as, { email: "someone@rival-target.example" });
      expect(answer.status).toBe(200);
      expect(await answer.json()).toMatchObject({ contacts: 0, suppressed: 0 });
      expect(await isSuppressed(db(), "someone@rival-target.example")).toBe(false);
    } finally {
      setBillingOverrides(previous);
    }
  });

  it("AC-F052-2 deletes the stored pages of their company's site only when asked", async () => {
    const { as, company, dana, lee } = await setUp();
    const page = `pages/${company.domain}/${"a".repeat(64)}.html`;
    await env.BLOBS.put(page, "<html>Team: Dana Okafor</html>");
    expect(await (await send("POST", DELETE, as, { email: lee.email })).json()).toMatchObject({
      pages: 0,
    });
    expect(await env.BLOBS.get(page)).not.toBeNull();
    const response = await send("POST", DELETE, as, { email: dana.email, researchPages: true });
    expect(await response.json()).toMatchObject({ pages: 1 });
    expect(await env.BLOBS.get(page)).toBeNull();
  });
});
