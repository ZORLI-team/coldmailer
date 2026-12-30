// CR-139: what triage asks of prospects. A not-interested reply closes the
// contact (and the enrolment guard refuses them after), a referral adds the
// person named at the same company with an unchecked address, and a not-now
// reply with a day schedules a follow-up the owner is told about that day.
import { createEvent, getEvent } from "@ce/core/events";
import { createLogger } from "@ce/core/logger";
import { newId, type Id } from "@ce/core/ids";
import {
  accountIntroductions,
  accountRelationships,
  followUps,
  outboxEvents,
  triageResults,
  type ScopedQuery,
} from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { HandlerContext } from "../../events/registry.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { closedContactGuard, dueFollowUps, followUpAt, triageOutcomes } from "./outcomes/index.ts";
import {
  clock,
  contactSetUp,
  db,
  knownPerson,
  peopleOf,
  useContacts,
  useResearch,
} from "./fixtures/contacts.ts";

useResearch();
useContacts();

const logger = createLogger({ correlationId: "cor_test", sink: () => undefined });
const runtime = () => createEventRuntime(env, { now: () => clock.now() });

async function handle(workspaceId: Id<"ws">, payload: Record<string, unknown>) {
  const queries: ScopedQuery<unknown>[] = [];
  const database = db();
  const context: HandlerContext = {
    repository: database.forWorkspace(workspaceId),
    add: (query) => queries.push(query),
    emit: () => undefined,
    followUp: () => {
      throw new Error("not expected");
    },
    logger,
    now: () => clock.now(),
  };
  const event = createEvent(
    getEvent("triage.completed"),
    { workspaceId, correlationId: newId("cor"), payload },
    { now: () => clock.now() },
  );
  await triageOutcomes({ runtime: () => Promise.resolve(runtime()) }).handle(event, context);
  if (queries.length > 0) await database.batch(queries as [ScopedQuery<unknown>]);
}

function triaged(
  ids: { messageId: Id<"msg">; contactId: Id<"ct">; companyId: Id<"co"> },
  intent: string,
  actions: string[],
  followUpOn: string | null = null,
) {
  return {
    ...ids,
    threadId: newId("thr"),
    mailboxId: newId("mbx"),
    intent,
    confidence: 0.9,
    source: "model",
    actions,
    reply: "none",
    resumeOn: null,
    followUpOn,
  };
}

async function setUp() {
  const { workspaceId, companyId } = await contactSetUp();
  const contactId = await knownPerson(workspaceId, companyId, {
    name: "Priya Shah",
    email: "priya@copperleaf.example",
  });
  return { workspaceId, ids: { messageId: newId("msg"), contactId, companyId } };
}

const enrolment = (workspaceId: Id<"ws">, contactId: Id<"ct">) => ({
  workspaceId,
  enrollmentId: newId("enr"),
  sequenceId: "seq",
  mailboxId: newId("mbx"),
  address: "priya@copperleaf.example",
  companyDomain: null,
  contactId,
  companyId: null,
  timeZone: "Europe/London",
  userId: "usr",
  correlationId: "cor",
});

type Named = { name: string | null; email: string | null };

/** The stored reading of the reply, naming whom to write to instead. */
async function read(workspaceId: Id<"ws">, { messageId }: { messageId: string }, referral: Named) {
  await db()
    .forWorkspace(workspaceId)
    .insert(triageResults, {
      messageId,
      threadId: newId("thr"),
      mailboxId: newId("mbx"),
      status: "completed",
      intent: "referral",
      details: {
        questions: [],
        proposedTimes: [],
        returnDate: null,
        referral,
        followUpDate: null,
        language: "en",
      },
      actions: ["stop_contact", "create_referral"],
    });
}

describe("triage outcomes for prospects (CR-139)", () => {
  it("CR-139 a not-interested reply closes the contact, and they cannot be enrolled again", async () => {
    const { workspaceId, ids } = await setUp();
    await closedContactGuard(runtime(), enrolment(workspaceId, ids.contactId));
    await handle(workspaceId, triaged(ids, "not_interested", ["stop_contact", "close_contact"]));
    const { people } = await peopleOf(workspaceId, ids.companyId);
    expect(people.find((person) => person.id === ids.contactId)?.status).toBe("closed");
    await expect(
      closedContactGuard(runtime(), enrolment(workspaceId, ids.contactId)),
    ).rejects.toMatchObject({ code: "contacts.closed" });
  });

  it("CR-139 a referral adds the named person at the company, unchecked, once", async () => {
    const { workspaceId, ids } = await setUp();
    await db()
      .forWorkspace(workspaceId)
      .insert(triageResults, {
        messageId: ids.messageId,
        threadId: newId("thr"),
        mailboxId: newId("mbx"),
        status: "completed",
        intent: "referral",
        details: {
          questions: [],
          proposedTimes: [],
          returnDate: null,
          referral: { name: "Sam Lee", email: "Sam@Copperleaf.example" },
          followUpDate: null,
          language: "en",
        },
        actions: ["stop_contact", "create_referral"],
      });
    const payload = triaged(ids, "referral", ["stop_contact", "create_referral"]);
    await handle(workspaceId, payload);
    await handle(workspaceId, payload);
    const { people, emails } = await peopleOf(workspaceId, ids.companyId);
    const sam = people.filter((person) => person.email === "sam@copperleaf.example");
    expect(sam.map((person) => [person.name, person.status, person.addedBy])).toEqual([
      ["Sam Lee", "new", "triage"],
    ]);
    const email = emails.find((row) => row.address === "sam@copperleaf.example");
    expect(email).toMatchObject({
      source: "referral",
      sourceDetail: ids.contactId,
      status: "unchecked",
      checkedAt: 0,
    });
  });

  it("CR-191 someone named without an address is saved once, with who named them, and never twice", async () => {
    const { workspaceId, ids } = await setUp();
    await read(workspaceId, ids, { name: "Raj Patel", email: null });
    const payload = triaged(ids, "wrong_person", ["stop_contact", "create_referral"]);
    await handle(workspaceId, payload);
    await handle(workspaceId, payload);
    // Somebody else calls them by their first name.
    const second = { ...ids, messageId: newId("msg") };
    await read(workspaceId, second, { name: "Raj", email: null });
    await handle(workspaceId, { ...payload, ...second });
    const named = async () =>
      (await peopleOf(workspaceId, ids.companyId)).people.filter(
        ({ name }) => name === "Raj Patel",
      );
    const [raj, ...others] = await named();
    expect(others).toEqual([]);
    expect(raj).toMatchObject({ email: null, firstName: "Raj", status: "new", addedBy: "triage" });
    expect(await db().forWorkspace(workspaceId).select(accountRelationships)).toMatchObject([
      { kind: "introduced_by", contactId: raj?.id, relatedContactId: ids.contactId },
    ]);

    // Their address comes later: it is theirs, not a second person's.
    const third = { ...ids, messageId: newId("msg") };
    await read(workspaceId, third, { name: "Raj Patel", email: "raj@copperleaf.example" });
    await handle(workspaceId, { ...payload, ...third });
    expect(await named()).toMatchObject([{ id: raj?.id, email: "raj@copperleaf.example" }]);
    const { emails } = await peopleOf(workspaceId, ids.companyId);
    expect(emails.find((row) => row.address === "raj@copperleaf.example")).toMatchObject({
      contactId: raj?.id,
      source: "referral",
      status: "unchecked",
    });
  });

  it("CR-191 a person's label saves whom the fixed rules read in the same message", async () => {
    const { workspaceId, ids } = await setUp();
    const database = db();
    await database.batch([
      database.forWorkspace(workspaceId).insert(accountIntroductions, {
        companyId: ids.companyId,
        name: "Raj",
        nameKey: "raj",
        introducedBy: ids.contactId,
        threadId: null,
        messageId: ids.messageId,
        mailboxId: null,
      }),
    ]);
    await handle(workspaceId, triaged(ids, "referral", ["stop_contact", "create_referral"]));
    const { people } = await peopleOf(workspaceId, ids.companyId);
    expect(people.map(({ name }) => name)).toContain("Raj");
    expect(await database.forWorkspace(workspaceId).select(accountIntroductions)).toEqual([]);
  });

  it("CR-191 a later reply that means something else ends the reminder; an auto-reply does not", async () => {
    const { workspaceId, ids } = await setUp();
    const day = new Date(clock.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const payload = triaged(ids, "not_now", ["stop_contact", "follow_up"], day);
    const waiting = async () =>
      (await db().forInstance().select(followUps)).filter(
        ({ threadId }) => threadId === payload.threadId,
      );
    await handle(workspaceId, payload);
    await handle(workspaceId, { ...payload, intent: "auto_reply", actions: [], followUpOn: null });
    expect(await waiting()).toHaveLength(1);
    const interested = { intent: "interested", actions: ["stop_company"], followUpOn: null };
    await handle(workspaceId, { ...payload, ...interested });
    expect(await waiting()).toEqual([]);
  });

  it("CR-139 a not-now reply with a day is followed up that morning, once", async () => {
    const { workspaceId, ids } = await setUp();
    const day = new Date(clock.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const payload = triaged(ids, "not_now", ["stop_contact", "follow_up"], day);
    await handle(workspaceId, payload);
    const instance = db().forInstance();
    const [row] = await instance.select(followUps);
    expect(row).toMatchObject({ threadId: payload.threadId, dueOn: day, dueAt: followUpAt(day) });
    expect(await dueFollowUps(runtime(), logger)).toBe(0);
    clock.set(followUpAt(day));
    expect(await dueFollowUps(runtime(), logger)).toBe(1);
    expect(await instance.select(followUps)).toEqual([]);
    const events = await db().forWorkspace(workspaceId).select(outboxEvents);
    expect(events.filter((event) => event.type === "follow_up.due")).toHaveLength(1);
  });
});
