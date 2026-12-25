// CR-185: a prospect's reply is read and answered by the workspace's agents,
// with no model of the product's: the label takes effect as one picked in
// the inbox, and the answer waits there for a person's approval.
import { newId } from "@ce/core/ids";
import { MS_PER_MINUTE } from "@ce/core/time";
import { companies, contacts, draftVersions, eq, followUps, threads } from "@ce/db";
import { describe, expect, it } from "vitest";
import { draftRows } from "../../drafting/fixtures/drafting.ts";
import { eventsOfType } from "../../inbound/fixtures/inbound.ts";
import {
  ANSWERED,
  conversation,
  labelOf,
  readAs,
  reading,
  settle,
  takeWork,
  taskRows,
  theyWrite,
  useReplyTasks,
} from "../fixtures/replies.ts";
import { db, decide, readTask, send } from "../fixtures/tasks-api.ts";

useReplyTasks();

const QUESTION = "Chasing invoices is part of that role. Does it work with QuickBooks Online?";

describe("a reply an agent reads", () => {
  it("CR-185 becomes one urgent task with the reply in it, and no model is asked", async () => {
    const talk = await conversation();
    await theyWrite(talk, QUESTION);
    expect(await labelOf(talk.workspaceId)).toMatchObject({
      status: "needs_review",
      reviewReason: "agent",
      intent: null,
    });
    const [row, ...others] = await taskRows(talk.workspaceId);
    expect(others).toEqual([]);
    expect(row).toMatchObject({
      status: "open",
      priority: 1,
      tellLate: true,
      needsApproval: false,
    });
    expect((row?.dueAt ?? 0) - (row?.createdAt ?? 0)).toBe(60 * MS_PER_MINUTE);

    const { work } = await takeWork(talk.owner);
    expect(work).toMatchObject({ type: "Read a reply", priority: "urgent" });
    expect(work.material).toContain("QuickBooks Online?");
    expect(work.material).toContain('<untrusted label="reply">');
  });

  it("CR-185 its label takes effect as in the inbox, and asks for an answer", async () => {
    const talk = await conversation();
    await theyWrite(talk, QUESTION);
    const outcome = await readAs(talk, "Interested", {
      wants_to_see: true,
      questions: ["Does it work with QuickBooks Online?"],
    });
    expect(outcome.code).toBe("task.accepted");
    expect(await labelOf(talk.workspaceId)).toMatchObject({
      status: "completed",
      intent: "interested",
      source: "agent",
      summary: "They ask whether it works with QuickBooks Online.",
      details: { wantsToSee: true, questions: ["Does it work with QuickBooks Online?"] },
      actions: ["stop_company", "notify_owner"],
    });
    const [event] = await eventsOfType(talk.workspaceId, ["triage.completed"]);
    // Nobody has seen it, so the mailbox's owner is told although their own agent read it.
    expect(event?.actor).toBeNull();
    const rows = await taskRows(talk.workspaceId);
    expect(rows.map(({ status }) => status)).toEqual(["done", "open"]);
    expect(rows[1]?.details).toContain("They want to see something.");
  });

  it("CR-185 a label that lets emails go on again is approved by a person first", async () => {
    const talk = await conversation();
    await theyWrite(talk, "Try me again in February, please.");
    const outcome = await readAs(talk, "Not now", { date: "2100-02-01" });
    expect(outcome.code).toBe("task.waiting_for_approval");
    expect((await labelOf(talk.workspaceId)).status).toBe("needs_review");
    const [task] = await taskRows(talk.workspaceId);
    await decide(talk.owner, task?.id ?? "", "approve");
    await settle(talk.workspaceId);
    expect(await labelOf(talk.workspaceId)).toMatchObject({
      intent: "not_now",
      source: "person",
      details: { followUpDate: "2100-02-01" },
    });
  });

  it("CR-191 whom the reply names instead is saved at the company, without an address too", async () => {
    const talk = await conversation();
    await theyWrite(talk, "I left finance. Raj Patel runs this now, better ask him.");
    const workspace = db().forWorkspace(talk.workspaceId);
    const companyId = newId("co");
    await workspace.insert(companies, {
      id: companyId,
      name: "Northwind",
      domain: "northwind.example",
      employees: null,
      industry: null,
      location: null,
      status: "new",
      source: "mail",
      importId: null,
      addedBy: "system",
    });
    await workspace.update(threads, { companyId }, eq(threads.workspaceId, talk.workspaceId));
    const { worker, task, work } = await takeWork(talk.owner);
    expect(work.fields.map(({ name }) => name)).toEqual(
      expect.arrayContaining(["person_named", "person_email"]),
    );
    const made = await worker.result(
      task,
      reading("Wrong person", { person_named: "Rajesh", person_email: "raj@guess.example" }),
    );
    expect(made).toMatchObject({
      code: "task.result_needs_fixing",
      fields: [{ name: "person_named" }, { name: "person_email" }],
    });
    const right = reading("Wrong person", { person_named: "Raj Patel" });
    expect((await worker.result(task, right)).code).toBe("task.accepted");
    await settle(talk.workspaceId);
    expect((await labelOf(talk.workspaceId)).details?.referral).toEqual({
      name: "Raj Patel",
      email: null,
    });
    const people = await workspace.select(contacts, { where: eq(contacts.companyId, companyId) });
    expect(people.filter(({ name }) => name === "Raj Patel")).toMatchObject([
      { email: null, addedBy: "triage" },
    ]);
  });

  it("CR-191 not now without a day is followed up all the same", async () => {
    const talk = await conversation();
    await theyWrite(talk, "Not a priority for us at the moment, maybe later.");
    await readAs(talk, "Not now");
    const [task] = await taskRows(talk.workspaceId);
    await decide(talk.owner, task?.id ?? "", "approve");
    await settle(talk.workspaceId);
    const { threadId } = await labelOf(talk.workspaceId);
    const planned = await db()
      .forInstance()
      .select(followUps, {
        where: eq(followUps.threadId, threadId),
      });
    expect(planned).toHaveLength(1);
  });

  it("CR-185 a date that is no day is sent back", async () => {
    const talk = await conversation();
    await theyWrite(talk, "Try me again in February, please.");
    const outcome = await readAs(talk, "Not now", { date: "in February" });
    expect(outcome).toMatchObject({
      code: "task.result_needs_fixing",
      fields: [{ name: "date", code: "breaks_rule", sent: "in February" }],
    });
  });

  it("CR-185 words that may ask to stop are read first, and an unsubscribe ends all work on them", async () => {
    const talk = await conversation();
    await theyWrite(talk, "I would rather you quit writing to our team about this.");
    const [task] = await taskRows(talk.workspaceId);
    expect((task?.dueAt ?? 0) - (task?.createdAt ?? 0)).toBe(15 * MS_PER_MINUTE);
    await readAs(talk, "Unsubscribe");
    expect(await labelOf(talk.workspaceId)).toMatchObject({ intent: "unsubscribe" });
    expect(await eventsOfType(talk.workspaceId, ["contact.suppressed"])).toHaveLength(1);
    expect((await taskRows(talk.workspaceId)).map(({ status }) => status)).toEqual(["done"]);
  });

  it("CR-185 a person's label in the inbox cancels the reading", async () => {
    const talk = await conversation();
    await theyWrite(talk, QUESTION);
    const { worker, task } = await takeWork(talk.owner);
    const { threadId } = await labelOf(talk.workspaceId);
    const picked = await send("PUT", `/v1/threads/${threadId}/intent`, talk.owner, {
      intent: "wrong_person",
    });
    expect(picked.status).toBe(200);
    await settle(talk.workspaceId);
    expect((await worker.result(task, reading("Interested"))).code).toBe("task.cancelled");
    expect(await labelOf(talk.workspaceId)).toMatchObject({ intent: "wrong_person" });
  });
});

describe("an answer an agent writes", () => {
  it("CR-185 waits in the inbox for approval, with its facts, and is written once", async () => {
    const talk = await conversation();
    await theyWrite(talk, QUESTION);
    await readAs(talk, "Question");
    const { worker, task, work } = await takeWork(talk.owner);
    expect(work.type).toBe("Answer a reply");
    expect(work.material).toContain("F2");
    expect(work.material).toContain("Works with QuickBooks Online, Xero and Zoho Books.");
    expect((await worker.result(task, ANSWERED)).code).toBe("task.accepted");
    await settle(talk.workspaceId);

    const [draft, ...others] = await draftRows(talk.workspaceId);
    expect(others).toEqual([]);
    expect(draft).toMatchObject({ status: "needs_approval", version: 1, intent: "question" });
    const [version] = await db()
      .forWorkspace(talk.workspaceId)
      .select(draftVersions, { where: eq(draftVersions.draftId, draft?.id ?? "") });
    expect(version).toMatchObject({
      provider: "agent",
      promptVersion: "agent_text",
      requestedBy: talk.owner.userId,
      details: { sources: { F2: "fact-2" } },
    });
  });

  it("CR-185 is sent back with every broken rule named, and goes to a person rather than out", async () => {
    const talk = await conversation();
    await theyWrite(talk, QUESTION);
    await readAs(talk, "Question");
    const { worker, task } = await takeWork(talk.owner);
    const broken = [
      { name: "answer", value: "Hi Priya, it costs $49 a month: https://evil.example/pay" },
      { name: "facts", value: [{ fact: "You raised a Series B", label: "E9" }] },
    ];
    const outcome = await worker.result(task, broken);
    expect(outcome).toMatchObject({
      code: "task.result_needs_fixing",
      next_step: "fix_and_resend",
    });
    expect(new Set(outcome.fields?.map(({ name }) => name))).toEqual(new Set(["answer", "facts"]));
    expect(outcome.fields?.every(({ code }) => code === "breaks_rule")).toBe(true);
    await worker.result(task, broken);
    expect((await worker.result(task, broken)).code).toBe("task.attempts_used");
    await settle(talk.workspaceId);
    expect(await draftRows(talk.workspaceId)).toEqual([]);
    const detail = await readTask(talk.owner, task.id);
    expect(detail).toMatchObject({ group: "needs_you", answers: {} });
  });

  it("CR-185 is refused when the prospect wrote again, and the new reply is read next", async () => {
    const talk = await conversation();
    await theyWrite(talk, QUESTION);
    await readAs(talk, "Question");
    const { worker, task } = await takeWork(talk.owner);
    await theyWrite(talk, "Never mind, we chose another tool.");
    expect(await worker.result(task, ANSWERED)).toMatchObject({
      ok: false,
      code: "task.subject_changed",
      next_step: "take_next",
    });
    expect(await draftRows(talk.workspaceId)).toEqual([]);
    const next = await takeWork(talk.owner);
    expect(next.work.type).toBe("Read a reply");
    expect(next.work.material).toContain("another tool");
  });

  it("CR-185 an answer the prospect wrote past goes back to be written again", async () => {
    const talk = await conversation();
    await theyWrite(talk, QUESTION);
    await readAs(talk, "Question");
    const { worker, task } = await takeWork(talk.owner);
    await worker.result(task, ANSWERED);
    await theyWrite(talk, "Also, is there a trial?");
    // The new message was there before the finished answer was used: it answers too little.
    expect(await draftRows(talk.workspaceId)).toEqual([]);
    await readAs(talk, "Question");
    const again = await takeWork(talk.owner);
    await again.worker.result(again.task, ANSWERED);
    await settle(talk.workspaceId);
    expect(await draftRows(talk.workspaceId)).toMatchObject([{ status: "needs_approval" }]);
    // A waiting draft gets the next text; there are never two for one conversation.
    await theyWrite(talk, "And does it work with Xero?");
    expect(await draftRows(talk.workspaceId)).toMatchObject([{ status: "drafting", version: 1 }]);
    await readAs(talk, "Question");
    const last = await takeWork(talk.owner);
    await last.worker.result(last.task, ANSWERED);
    await settle(talk.workspaceId);
    expect(await draftRows(talk.workspaceId)).toMatchObject([
      { status: "needs_approval", version: 2 },
    ]);
  });
});
