// CR-139: what triage asks of prospects. A not-interested reply closes the
// contact (and the enrolment guard refuses them after), a referral adds the
// person named at the same company with an unchecked address, and a not-now
// reply with a day schedules a follow-up the owner is told about that day.
import { createEvent, getEvent } from "@ce/core/events";
import { createLogger } from "@ce/core/logger";
import { newId, type Id } from "@ce/core/ids";
import { followUps, outboxEvents, triageResults, type ScopedQuery } from "@ce/db";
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
  userId: "usr",
  correlationId: "cor",
});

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
