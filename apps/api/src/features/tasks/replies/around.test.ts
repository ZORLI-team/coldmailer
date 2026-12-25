// CR-185: replies as tasks beside everything else that happens to a
// conversation: automatic mail, our own answers, late work, the switch in
// Settings, and the fields a workspace may not take away.
import { getEvent, type EventEnvelope } from "@ce/core/events";
import { autoReply } from "@ce/testing/fixtures/mime";
import { describe, expect, it } from "vitest";
import { draftRows, labelAs, modelCalls } from "../../drafting/fixtures/drafting.ts";
import { clock, later, servers } from "../../triage/fixtures/triage.ts";
import { eventsOfType } from "../../inbound/fixtures/inbound.ts";
import type { HandlerContext } from "../../../events/registry.ts";
import { workLate } from "../../notifications/reply-notices.ts";
import { mayAskToStop, saysAway } from "../../triage/away-words.ts";
import {
  ANSWERED,
  conversation,
  eventOf,
  labelOf,
  letAgentsReply,
  pass,
  readAs,
  settle,
  takeWork,
  taskRows,
  theyWrite,
  useReplyTasks,
  type Conversation,
} from "../fixtures/replies.ts";
import { addTask, db, field, MINUTE, refusedWith, send, typesFor } from "../fixtures/tasks-api.ts";

useReplyTasks();

const QUESTION = "Does it work with QuickBooks Online?";

async function awayMail({ mailbox, cold, workspaceId }: Conversation, text: string) {
  const at = later();
  const mail = autoReply({
    from: cold.to,
    to: mailbox.me,
    subject: cold.subject,
    inReplyTo: cold.rfcMessageId,
    text,
    at,
  });
  await servers.deliver(mailbox.address, mail.raw);
  await mailbox.read();
  await settle(workspaceId);
}

describe("mail that needs no agent", () => {
  it("CR-185 an absence notice pauses them by its words alone, and adds no task", async () => {
    const talk = await conversation();
    await awayMail(talk, "Thank you for your message. I am out of the office this week.");
    expect(await labelOf(talk.workspaceId)).toMatchObject({
      intent: "out_of_office",
      source: "rules",
      actions: ["pause_contact"],
      details: null,
    });
    await awayMail(talk, "Your ticket has been received.");
    expect(await labelOf(talk.workspaceId)).toMatchObject({ intent: "auto_reply" });
    expect(await taskRows(talk.workspaceId)).toEqual([]);
    expect(modelCalls()).toEqual([]);
  });

  it("CR-186 an absence notice that names the day pauses them until then", async () => {
    const talk = await conversation();
    await awayMail(talk, "I am out of the office and back on 14 March 2199.");
    const { details } = await labelOf(talk.workspaceId);
    // A day too far away is not believed.
    expect(details).toBeNull();
    const soon = new Date(clock.now() + 10 * 24 * 60 * MINUTE).toISOString().slice(0, 10);
    await awayMail(talk, `I am out of the office until ${soon}.`);
    expect(await labelOf(talk.workspaceId)).toMatchObject({
      intent: "out_of_office",
      details: { returnDate: soon },
    });
    expect(await taskRows(talk.workspaceId)).toEqual([]);
  });

  it("CR-185 an absence notice leaves the answer to the reply before it as it is", async () => {
    const talk = await conversation();
    await theyWrite(talk, QUESTION);
    await readAs(talk, "Question");
    const { worker, task } = await takeWork(talk.owner);
    await awayMail(talk, "I am on annual leave until Monday.");
    expect((await worker.result(task, ANSWERED)).code).toBe("task.accepted");
    await settle(talk.workspaceId);
    expect(await draftRows(talk.workspaceId)).toMatchObject([{ status: "needs_approval" }]);
  });

  it("CR-185 a plain stop is honoured without an agent", async () => {
    const talk = await conversation();
    await theyWrite(talk, "Please stop emailing me.");
    expect(await labelOf(talk.workspaceId)).toMatchObject({
      intent: "unsubscribe",
      source: "rules",
    });
    expect(await taskRows(talk.workspaceId)).toEqual([]);
  });

  it("CR-185 the word checks know absence notices and hidden requests to stop", () => {
    for (const text of [
      "I am out of office",
      "Ich bin bis Montag im Urlaub",
      "Je suis en congés",
      "Estaré de vacaciones",
    ])
      expect(saysAway("Re: Hello", text), text).toBe(true);
    for (const text of ["We received your request.", "Your parcel left our office"])
      expect(saysAway("Re: Hello", text), text).toBe(false);
    for (const text of [
      "I’d like you to never contact me again",
      "Kindly unsubscribe us",
      "Bitte keine weiteren E-Mails",
      "Merci de me désinscrire",
    ])
      expect(mayAskToStop(text), text).toBe(true);
    expect(mayAskToStop("Sounds good, what does it cost?")).toBe(false);
  });
});

/** What the owner is told of the newest late work. */
async function lastNotice({ workspaceId }: Conversation) {
  const row = (await eventsOfType(workspaceId, ["task.late"])).at(-1);
  if (row === undefined) throw new Error("nothing is late");
  const repository = db().forWorkspace(workspaceId);
  return await workLate(eventOf(row) as EventEnvelope, { repository } as HandlerContext);
}

describe("work that ends by itself", () => {
  it("CR-185 a person who starts the answer in the inbox takes it from the agents", async () => {
    const talk = await conversation();
    await theyWrite(talk, QUESTION);
    await readAs(talk, "Question");
    const { worker, task } = await takeWork(talk.owner);
    const { threadId } = await labelOf(talk.workspaceId);
    const body = { body: "Hi Priya, yes, it does. Sam" };
    const started = await send("POST", `/v1/threads/${threadId}/draft`, talk.owner, body);
    expect(started.status).toBe(201);
    await settle(talk.workspaceId);
    expect((await worker.result(task, ANSWERED)).code).toBe("task.cancelled");
    expect(await draftRows(talk.workspaceId)).toHaveLength(1);
  });

  it("CR-185 the owner is told once of replies that wait too long, and agents may still do them", async () => {
    const one = await conversation();
    await theyWrite(one, QUESTION);
    await pass(MINUTE);
    expect(await eventsOfType(one.workspaceId, ["task.late"])).toEqual([]);
    await pass(60 * MINUTE);
    await pass(MINUTE);
    const late = await eventsOfType(one.workspaceId, ["task.late"]);
    expect(late).toHaveLength(1);
    expect(getEvent("task.late", 1).schema.safeParse(late[0]?.payload).success).toBe(true);
    // The next one is late within the same hours: it is in the list, not in another notice.
    await theyWrite(one, "Hello?");
    await pass(61 * MINUTE);
    expect(await lastNotice(one)).toBeNull();
    expect((await takeWork(one.owner)).work.material).toContain("Hello?");
    // Hours later they are told again.
    await pass(4 * 60 * MINUTE);
    await theyWrite(one, "Anyone there?");
    await pass(61 * MINUTE);
    expect(await lastNotice(one)).toMatchObject({ kind: "tasks_late" });
  });
});

describe("the switch and the types", () => {
  it("CR-185 the built-in AI reads replies until the workspace says otherwise", async () => {
    const talk = await conversation();
    await letAgentsReply(talk.workspaceId, false);
    labelAs({ intent: "not_interested" });
    await theyWrite(talk, "No thanks, we are happy with what we have.");
    expect(await labelOf(talk.workspaceId)).toMatchObject({ source: "model" });
    expect(await taskRows(talk.workspaceId)).toEqual([]);
  });

  it("CR-185 switching off one type gives that step back to the built-in AI", async () => {
    const talk = await conversation();
    const type = (await typesFor(talk.owner)).find(({ key }) => key === "read_reply");
    const off = { version: type?.version, on: false };
    const changed = await send("PATCH", `/v1/task-types/${type?.id ?? ""}`, talk.owner, off);
    expect(changed.status).toBe(200);
    labelAs({ intent: "question" });
    await theyWrite(talk, QUESTION);
    expect(await labelOf(talk.workspaceId)).toMatchObject({ source: "model" });
    expect((await takeWork(talk.owner)).work.type).toBe("Answer a reply");
  });

  it("CR-185 a workspace changes the guide and adds fields, and keeps what the product reads", async () => {
    const talk = await conversation();
    const type = (await typesFor(talk.owner)).find(({ key }) => key === "read_reply");
    if (type === undefined) throw new Error("the type is missing");
    expect(type).toMatchObject({ addable: false, needed: ["label", "wants_to_see", "summary"] });
    const change = (body: Record<string, unknown>) =>
      send("PATCH", `/v1/task-types/${type.id}`, talk.owner, { version: type.version, ...body });
    const gone = type.fields.filter(({ name }) => name !== "label");
    expect(await refusedWith(change({ fields: gone }), 422)).toMatchObject({
      code: "task_type.field_needed",
      details: { fields: ["label"] },
    });
    const more = [...type.fields, field("budget", { required: false })];
    expect((await change({ fields: more, guide: "Read it twice." })).status).toBe(200);
  });

  it("CR-185 nobody adds these tasks by hand", async () => {
    const { owner } = await conversation();
    const body = { type: "answer_reply", title: "Answer them" };
    expect((await refusedWith(send("POST", "/v1/tasks", owner, body), 422)).code).toBe(
      "task.added_by_product",
    );
    expect((await addTask(owner)).status).toBe("open");
  });
});
