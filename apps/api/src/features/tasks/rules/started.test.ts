// CR-185: what starts a rule, from the product's own events: a reply an agent
// read, up to the answer that waits for the demo it asked for, and the four
// other starts with the campaign and persona the person was written to for.
import { newId } from "@ce/core/ids";
import type { TaskRuleContent } from "@ce/core/tasks";
import { MS_PER_DAY, MS_PER_HOUR } from "@ce/core/time";
import { campaigns, deadLetters, enrollments, threads } from "@ce/db";
import { describe, expect, it } from "vitest";
import { deliver } from "../../../events/fixtures/messages.ts";
import { draftRows } from "../../drafting/fixtures/drafting.ts";
import { consumer } from "../../inbound/fixtures/inbound.ts";
import { clock } from "../../triage/fixtures/triage.ts";
import {
  ANSWERED,
  conversation,
  pass,
  readAs,
  settle,
  takeWork,
  taskRows,
  theyWrite,
  useReplyTasks,
  type Conversation,
} from "../fixtures/replies.ts";
import { addCompany, addContact, rulesFor, type RuleView } from "../fixtures/rules.ts";
import { answerOf, db, decide, publish, readTask, send, type As } from "../fixtures/tasks-api.ts";

useReplyTasks();

async function switchOn(
  person: As,
  key: string,
  over: Partial<TaskRuleContent> = {},
): Promise<RuleView> {
  const rule = (await rulesFor(person)).find((each) => each.key === key);
  const body = { version: rule?.version ?? 0, on: true, ...over };
  return await answerOf(send("PATCH", `/v1/task-rules/${rule?.id ?? ""}`, person, body));
}

const SHOW_ME = "Sounds good. Can you show me how it would look for us?";
const LINK = "https://demo.example.com/northwind";

/** They ask to see something, an agent reads that, and the rule and drafting do their part. */
async function theyAskToSee(): Promise<Conversation> {
  const talk = await conversation();
  await switchOn(talk.owner, "make_what_they_ask_for");
  await theyWrite(talk, SHOW_ME);
  await readAs(talk, "Interested", { wants_to_see: true });
  return talk;
}

const byKind = async ({ workspaceId }: Conversation) => {
  const rows = await taskRows(workspaceId);
  return {
    demos: rows.filter(({ ruleId }) => ruleId !== null),
    answers: rows.filter(({ title }) => title.startsWith("Answer")),
  };
};

describe("when a reply asks to see something", () => {
  it("CR-185 the demo is made and approved first, and the answer is written with it", async () => {
    const talk = await theyAskToSee();
    const { demos, answers } = await byKind(talk);
    expect(demos).toHaveLength(1);
    expect(answers).toHaveLength(1);
    expect(answers[0]).toMatchObject({ status: "blocked", blockedReason: "waits_for_task" });
    // The answer is due in hours, so what it waits for is as urgent.
    expect(demos[0]).toMatchObject({ status: "open", dueAt: answers[0]?.dueAt });

    publish(LINK, "<html><body>Your invoices</body></html>");
    const { worker, task, work } = await takeWork(talk.owner);
    expect(task.id).toBe(demos[0]?.id);
    expect(work.title).toMatch(/^Make what .* asked to see$/);
    expect(work.material).toContain("Can you show me how it would look for us?");
    const made = await worker.result(task, [
      { name: "link", value: LINK },
      { name: "title", value: "Your invoices, on your own page" },
    ]);
    expect(made.code).toBe("task.waiting_for_approval");
    await settle(talk.workspaceId);
    await decide(talk.owner, task.id, "approve");
    await settle(talk.workspaceId);
    await pass(0);

    const answer = await takeWork(talk.owner);
    expect(answer.task.id).toBe(answers[0]?.id);
    expect(answer.work.material).toContain(LINK);
    await answer.worker.result(answer.task, ANSWERED);
    await settle(talk.workspaceId);
    expect(await draftRows(talk.workspaceId)).toMatchObject([{ status: "needs_approval" }]);
  });

  it("CR-185 the answer goes on without a demo that takes too long", async () => {
    const talk = await theyAskToSee();
    const { answers } = await byKind(talk);
    await pass(24 * MS_PER_HOUR);
    expect(await readTask(talk.owner, answers[0]?.id ?? "")).toMatchObject({ status: "open" });
  });

  it("CR-185 when they write again the demo goes on, and the new answer waits for it", async () => {
    const talk = await theyAskToSee();
    const { demos } = await byKind(talk);
    await theyWrite(talk, "And could it show our logo?");
    await readAs(talk, "Question", { wants_to_see: true });
    const now = await byKind(talk);
    expect(now.demos.map(({ id, status }) => ({ id, status }))).toEqual([
      { id: demos[0]?.id, status: "open" },
    ]);
    expect(now.answers.map(({ status }) => status)).toEqual(["cancelled", "blocked"]);
    const waiting = await readTask(talk.owner, now.answers[1]?.id ?? "");
    expect(waiting.waitsFor.map(({ id }) => id)).toEqual([demos[0]?.id]);
  });

  it("CR-185 a reply that asks to see nothing starts nothing", async () => {
    const talk = await conversation();
    await switchOn(talk.owner, "make_what_they_ask_for");
    await theyWrite(talk, "Does it work with QuickBooks Online?");
    await readAs(talk, "Question");
    const { demos, answers } = await byKind(talk);
    expect(demos).toEqual([]);
    expect(answers[0]?.status).toBe("open");
  });

  it("CR-185 someone who asks to stop ends the demo too", async () => {
    const talk = await theyAskToSee();
    await theyWrite(talk, "I would rather you quit writing to our team about this.");
    await readAs(talk, "Unsubscribe");
    const rows = await taskRows(talk.workspaceId);
    expect(rows.filter(({ status }) => status === "open" || status === "blocked")).toEqual([]);
  });
});

describe("the other starts", () => {
  /** A person at a company, written to by a campaign for one persona, whose sequence ended. */
  async function written() {
    const talk = await conversation();
    const { workspaceId } = talk;
    // The email that went out opens its conversation.
    await settle(workspaceId);
    const companyId = await addCompany(workspaceId, "Northwind");
    const contactId = await addContact(workspaceId, companyId, "Priya Shah");
    const [personaId, sequenceId] = [newId("prs"), newId("seq")];
    const [campaignId, enrollmentId] = [newId("cmp"), newId("enr")];
    const repository = db().forWorkspace(workspaceId);
    await repository.insert(campaigns, {
      ...{ id: campaignId, name: "Studios", personaId, personaVersion: 1, sequenceId },
      ...{ subjects: [], status: "active" as const, createdBy: "test", updatedBy: "test" },
    });
    await repository.insert(enrollments, {
      ...{ id: enrollmentId, sequenceId, sequenceVersion: 1, mailboxId: talk.mailbox.mailboxId },
      ...{ address: "priya@northwind.example", addressHash: "hash", contactId, companyId },
      ...{
        timeZone: "Europe/London",
        values: { data: {}, ai: {} },
        status: "completed" as const,
        stepsSent: 3,
      },
      ...{ rfcMessageIds: [], repliesSeenAt: 0, sendAttempts: 0, enrolledBy: "test" },
    });
    return { ...talk, companyId, contactId, personaId, campaignId, sequenceId, enrollmentId };
  }

  async function happens(
    { workspaceId }: Conversation,
    type: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const event = {
      ...{ id: newId("evt"), type, version: 1, occurredAt: clock.now(), workspaceId },
      ...{ subject: "test:1", actor: null, correlationId: newId("cor"), causationId: null },
      payload,
    };
    expect(await deliver(consumer(), event)).toMatchObject({ acked: true });
    const failed = await db().forWorkspace(workspaceId).select(deadLetters);
    const rules = failed.filter(({ handler }) =>
      ["tasks.rules_run", "event_router"].includes(handler),
    );
    expect(rules.map(({ errorCode, errorMessage }) => [errorCode, errorMessage])).toEqual([]);
  }

  it("CR-185 a company that fits its persona starts one, and one that does not starts none", async () => {
    const talk = await written();
    const { companyId, personaId } = talk;
    const types = await answerOf<{ items: { id: string; key: string }[] }>(
      send("GET", "/v1/task-types", talk.owner),
    );
    const typeId = types.items.find(({ key }) => key === "make_something")?.id;
    const step = { typeId, title: "Make a sample for {company}", details: "", after: [] };
    await switchOn(talk.owner, "prepare_a_meeting", {
      start: "company_fits",
      personaIds: [personaId],
      steps: [{ ...step, userId: null, forProspect: true }] as TaskRuleContent["steps"],
    });
    const scored = {
      ...{ companyId, personaId, personaVersion: 1, runId: null, source: "person" },
      ...{ score: null, threshold: 60, rule: null },
    };
    await happens(talk, "company.scored", { ...scored, status: "rejected" });
    expect(await taskRows(talk.workspaceId)).toEqual([]);
    await happens(talk, "company.scored", { ...scored, status: "accepted" });
    await happens(talk, "company.scored", { ...scored, status: "accepted" });
    expect(await taskRows(talk.workspaceId)).toMatchObject([
      { title: "Make a sample for Northwind", companyId, needsApproval: true },
    ]);
  });

  it("CR-185 a booked meeting names the person and the day, for the campaign asked for", async () => {
    const talk = await written();
    const { companyId, contactId, campaignId } = talk;
    await switchOn(talk.owner, "prepare_a_meeting", { campaignIds: [campaignId] });
    await happens(talk, "meeting.booked", {
      ...{ meetingId: newId("mtg"), provider: "calcom", contactId, companyId: null },
      startsAt: Date.UTC(2027, 0, 14, 9),
    });
    const [task] = await taskRows(talk.workspaceId);
    expect(task).toMatchObject({ title: "Prepare for the meeting with Priya Shah", companyId });
    expect(task?.details).toContain("booked a meeting for 2027-01-14");
  });

  it("CR-185 a follow-up day starts one that only the mailbox's readers see", async () => {
    const talk = await written();
    await switchOn(talk.owner, "check_before_follow_up");
    const [thread] = await db().forWorkspace(talk.workspaceId).select(threads);
    await happens(talk, "follow_up.due", {
      ...{ threadId: thread?.id, mailboxId: talk.mailbox.mailboxId, messageId: newId("msg") },
      ...{ contactId: talk.contactId, dueOn: "2027-02-01" },
    });
    expect(await taskRows(talk.workspaceId)).toMatchObject([
      { title: "Look for news at Northwind", mailboxId: talk.mailbox.mailboxId },
    ]);
  });

  const ended = ({ enrollmentId, sequenceId, mailbox }: Awaited<ReturnType<typeof written>>) => ({
    ...{ enrollmentId, sequenceId, mailboxId: mailbox.mailboxId, stepsSent: 3 },
  });

  it("CR-185 when nobody answered a week after the last email, someone else is suggested", async () => {
    const talk = await written();
    await switchOn(talk.owner, "find_someone_else");
    await happens(talk, "enrollment.completed", ended(talk));
    await pass(7 * MS_PER_DAY);
    expect(await taskRows(talk.workspaceId)).toMatchObject([
      { title: "Find someone else at Northwind", blockedReason: "suggested", needsPerson: true },
    ]);
  });

  it("CR-185 an answer in that week ends it before it starts", async () => {
    const talk = await written();
    const { workspaceId, contactId } = talk;
    await switchOn(talk.owner, "find_someone_else");
    await happens(talk, "enrollment.completed", ended(talk));
    await theyWrite(talk, "Sorry for the late answer. What does it cost?");
    await db().forWorkspace(workspaceId).update(threads, { contactId });
    await readAs(talk, "Question");
    await pass(7 * MS_PER_DAY);
    const [task] = (await taskRows(workspaceId)).filter(({ ruleId }) => ruleId !== null);
    expect(task?.status).toBe("cancelled");
    const { history } = await readTask(talk.owner, task?.id ?? "");
    expect(history.at(-1)?.data).toEqual({ why: "they_answered" });
  });
});
