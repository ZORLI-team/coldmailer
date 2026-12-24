// CR-185: the short reply that goes out first when an answer takes long, in
// the workspace's own words: put up once, approved like any reply, and never
// in the way of the answer itself.
import { and, eq, settings, tasks } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  approvalContext,
  approverFor,
  clock,
  sentReplies,
  untilSent,
} from "../../approval/fixtures/approval.ts";
import { approveDraft } from "../../approval/approve.ts";
import { draftRows } from "../../drafting/fixtures/drafting.ts";
import {
  ANSWERED,
  conversation,
  labelOf,
  pass,
  readAs,
  settle,
  takeWork,
  taskRows,
  theyWrite,
  useReplyTasks,
  type Conversation,
} from "../fixtures/replies.ts";
import { rulesFor } from "../fixtures/rules.ts";
import { answerOf, db, MINUTE, refusedWith, send } from "../fixtures/tasks-api.ts";

useReplyTasks();

const HOLDING =
  "Hi,\n\nThank you for your reply. I am putting this together and will be back soon.";
const QUESTION = "Does it work with QuickBooks Online?";

async function writeOnce(talk: Conversation, holdingReply: string | null): Promise<void> {
  const data = db();
  await data.batch([
    data
      .forWorkspace(talk.workspaceId)
      .update(
        settings,
        { value: { replies: true, holdingReply } },
        eq(settings.section, "agent_work"),
      ),
  ]);
}

const answerTask = async ({ workspaceId }: Conversation) => {
  const row = (await taskRows(workspaceId)).findLast(({ title }) => title.startsWith("Answer"));
  if (row === undefined) throw new Error("no task to answer");
  return row;
};

/** Lets the time pass in which the answer should have been written. */
async function untilLate(talk: Conversation): Promise<void> {
  const { dueAt } = await answerTask(talk);
  await pass((dueAt ?? 0) - clock.now() + MINUTE);
  await settle(talk.workspaceId);
}

async function lateAnswer(text: string | null = HOLDING): Promise<Conversation> {
  const talk = await conversation();
  await writeOnce(talk, text);
  await theyWrite(talk, QUESTION);
  await readAs(talk, "Question");
  await untilLate(talk);
  return talk;
}

const threadDraft = async (talk: Conversation) => {
  const { threadId } = await labelOf(talk.workspaceId);
  const path = `/v1/drafts?threadId=${threadId}`;
  return (await answerOf<{ draft: object | null }>(send("GET", path, talk.owner))).draft;
};

/** A person approves the waiting draft, and it is sent. */
async function sendWaiting(talk: Conversation): Promise<void> {
  const draft = (await draftRows(talk.workspaceId)).find(
    ({ status }) => status === "needs_approval",
  );
  if (draft === undefined) throw new Error("nothing waits for approval");
  const { id: draftId, version } = draft;
  await approveDraft(approvalContext(approverFor(talk.workspaceId)), { draftId, version });
  const { workspaceId, mailbox } = talk;
  expect(await untilSent({ workspaceId, mailbox, draftId, version } as never)).toBe("sent");
  await settle(workspaceId);
}

async function answerNow(talk: Conversation): Promise<void> {
  const { worker, task } = await takeWork(talk.owner);
  await worker.result(task, ANSWERED);
  await settle(talk.workspaceId);
}

describe("a holding reply", () => {
  it("CR-185 is put up for approval once, in the words the workspace wrote", async () => {
    const talk = await lateAnswer();
    expect(await threadDraft(talk)).toMatchObject({
      holding: true,
      status: "needs_approval",
      body: HOLDING,
      canApprove: true,
    });
    await pass(24 * 60 * MINUTE);
    await settle(talk.workspaceId);
    expect(await draftRows(talk.workspaceId)).toHaveLength(1);
  });

  it("CR-185 leaves the answer to be written after it was sent, and both go out", async () => {
    const talk = await lateAnswer();
    await sendWaiting(talk);
    expect((await answerTask(talk)).status).toBe("open");
    // Nothing is left to do about it, so a person may still write the answer themselves.
    expect(await threadDraft(talk)).toBeNull();
    await answerNow(talk);
    expect(await threadDraft(talk)).toMatchObject({ holding: false, status: "needs_approval" });
    await sendWaiting(talk);
    expect(await sentReplies(talk.workspaceId)).toHaveLength(2);
  });

  it("CR-185 is dropped when the answer comes before anyone approved it", async () => {
    const talk = await lateAnswer();
    await answerNow(talk);
    const rows = await draftRows(talk.workspaceId);
    expect(rows.map(({ isHolding, status }) => ({ isHolding, status }))).toEqual([
      { isHolding: true, status: "discarded" },
      { isHolding: false, status: "needs_approval" },
    ]);
  });

  it("CR-185 is dropped when they write again, and the new message may get one of its own", async () => {
    const talk = await lateAnswer();
    await theyWrite(talk, "Hello?");
    expect(await draftRows(talk.workspaceId)).toMatchObject([{ status: "discarded" }]);
    await readAs(talk, "Question");
    await untilLate(talk);
    expect(await threadDraft(talk)).toMatchObject({ holding: true, status: "needs_approval" });
  });

  it("CR-185 a person who writes the answer themselves after it takes it from the agents", async () => {
    const talk = await lateAnswer();
    await sendWaiting(talk);
    const { threadId } = await labelOf(talk.workspaceId);
    const body = { body: "Hi Priya, yes, it does. Sam" };
    expect((await send("POST", `/v1/threads/${threadId}/draft`, talk.owner, body)).status).toBe(
      201,
    );
    await settle(talk.workspaceId);
    expect((await answerTask(talk)).status).toBe("cancelled");
  });

  it("CR-185 goes out while the answer waits for what a rule asked for", async () => {
    const talk = await conversation();
    await writeOnce(talk, HOLDING);
    const rule = (await rulesFor(talk.owner)).find(({ key }) => key === "make_what_they_ask_for");
    const on = { version: rule?.version, on: true, answerWaitsHours: 168 };
    await answerOf(send("PATCH", `/v1/task-rules/${rule?.id ?? ""}`, talk.owner, on));
    await theyWrite(talk, "Can you show me how it would look?");
    await readAs(talk, "Interested", { wants_to_see: true });
    await untilLate(talk);
    expect(await answerTask(talk)).toMatchObject({ blockedReason: "waits_for_task" });
    expect(await threadDraft(talk)).toMatchObject({ holding: true });
    // It still goes on when the time to wait is over.
    await pass(MINUTE);
    const { wakeAt, id } = await answerTask(talk);
    expect(wakeAt).toBeGreaterThan(clock.now());
    await pass((wakeAt ?? 0) - clock.now());
    const [row] = await db()
      .forWorkspace(talk.workspaceId)
      .select(tasks, { where: and(eq(tasks.id, id), eq(tasks.status, "open")) });
    expect(row).toBeDefined();
  });

  it("CR-185 there is none while the workspace wrote none", async () => {
    const talk = await lateAnswer(null);
    expect(await draftRows(talk.workspaceId)).toEqual([]);
  });

  it("CR-185 its text is plain and short, and old settings read as having none", async () => {
    const { owner } = await conversation();
    const read = await answerOf<{ setting: { value: object; version: number } }>(
      send("GET", "/v1/settings/agent_work", owner),
    );
    expect(read.setting.value).toEqual({ replies: true, research: false, holdingReply: null });
    const { version } = read.setting;
    const save = (holdingReply: string) =>
      send("PUT", "/v1/settings/agent_work", owner, {
        value: { replies: true, holdingReply },
        version,
      });
    for (const text of ["", "Hi {{first_name}}", "x".repeat(501)])
      expect((await refusedWith(save(text), 400)).code).toBe("validation.invalid_input");
    expect((await save(HOLDING)).status).toBe(200);
  });
});
