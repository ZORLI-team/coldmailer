// CR-196: someone showed interest, got our answer and went quiet. After a
// few days an agent writes one short message, which a person approves; it is
// never written when they, or we, wrote since, or when mail may not go.
import { NUDGE_AFTER_DAYS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { eq, followUps, mailboxSyncs, meetings, triageResults } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import { dueFollowUps, followUpAt } from "../../contacts/outcomes/index.ts";
import { draftRows } from "../../drafting/fixtures/drafting.ts";
import { clock } from "../../triage/fixtures/triage.ts";
import {
  ANSWERED,
  conversation,
  readAs,
  settle,
  takeWork,
  taskRows,
  theyWrite,
  useReplyTasks,
  type Conversation,
} from "../fixtures/replies.ts";
import { sendWaiting } from "../fixtures/send-waiting.ts";
import { db, switchOff } from "../fixtures/tasks-api.ts";
import { quietDay } from "./quiet.ts";

useReplyTasks();

const NUDGE = [
  {
    name: "answer",
    value: "Hi Priya,\n\nIt also works with Xero and Zoho Books. Which one do you use?",
  },
  { name: "facts", value: [{ fact: "It works with Xero and Zoho Books", label: "F2" }] },
];

/** The prospect wrote, an agent answered and a person sent it. */
async function answered(label = "Question"): Promise<Conversation> {
  const talk = await conversation();
  await theyWrite(talk, "Does it work with QuickBooks Online?");
  await readAs(talk, label);
  const { worker, task } = await takeWork(talk.owner);
  await worker.result(task, ANSWERED);
  await settle(talk.workspaceId);
  await sendWaiting(talk);
  return talk;
}

const waitOf = async ({ workspaceId }: Conversation) =>
  (
    await db()
      .forInstance()
      .select(followUps, { where: eq(followUps.threadWorkspaceId, workspaceId) })
  )[0];

/** The day comes; the inbox was read just before, unless `read` is false. */
async function dayComes(talk: Conversation, { read = true } = {}): Promise<void> {
  const wait = await waitOf(talk);
  if (wait === undefined) throw new Error("nobody waits");
  clock.set(wait.dueAt);
  const database = db();
  await database.batch([
    database
      .forWorkspace(talk.workspaceId)
      .update(
        mailboxSyncs,
        { lastReadAt: read ? clock.now() : 0 },
        eq(mailboxSyncs.mailboxId, wait.mailboxId),
      ),
  ]);
  const runtime = createEventRuntime(env, { now: () => clock.now() });
  await dueFollowUps(runtime, createLogger({ correlationId: "cor_test", sink: () => undefined }));
  await settle(talk.workspaceId);
}

const openTasks = async ({ workspaceId }: Conversation) =>
  (await taskRows(workspaceId)).filter(({ status }) => status === "open");

describe("someone who showed interest and went quiet", () => {
  it("CR-196 gets one short message after NUDGE_AFTER_DAYS, once a person approves it", async () => {
    const talk = await answered();
    const wait = await waitOf(talk);
    expect(wait).toMatchObject({ kind: "quiet" });
    expect(followUpAt(wait?.dueOn ?? "") - clock.now()).toBeGreaterThan(
      (NUDGE_AFTER_DAYS - 1) * 86_400_000,
    );
    await dayComes(talk);
    const { worker, task, work } = await takeWork(talk.owner);
    expect(work.type).toBe("Nudge someone who went quiet");
    expect(work.material).toContain("did not answer");
    expect(work.material).toContain("QuickBooks Online?");
    expect((await worker.result(task, NUDGE)).code).toBe("task.accepted");
    await settle(talk.workspaceId);
    expect(await draftRows(talk.workspaceId)).toMatchObject([
      { status: "sent", isNudge: false },
      { status: "needs_approval", isNudge: true, replyMode: "short" },
    ]);
    await sendWaiting(talk);
    expect((await draftRows(talk.workspaceId)).map(({ status }) => status)).toEqual([
      "sent",
      "sent",
    ]);
    // Still quiet after it: there is no second one.
    expect(await waitOf(talk)).toBeUndefined();
  });

  it("CR-196 is left alone when they said not now or something else that is no interest", async () => {
    const talk = await answered("Objection");
    expect(await waitOf(talk)).toBeUndefined();
  });

  it("CR-196 their word ends the wait, and a nudge written but not sent", async () => {
    const talk = await answered();
    await dayComes(talk);
    const { worker, task } = await takeWork(talk.owner);
    await worker.result(task, NUDGE);
    await settle(talk.workspaceId);
    await theyWrite(talk, "Sorry, busy week. What about Sage?");
    await readAs(talk, "Question");
    const nudge = (await draftRows(talk.workspaceId)).find(({ isNudge }) => isNudge);
    expect(nudge).toMatchObject({ status: "discarded", statusReason: "superseded" });
    expect(await openTasks(talk)).toHaveLength(1);
  });

  it("CR-196 is not nudged when a meeting is booked or another label was picked meanwhile", async () => {
    const met = await answered();
    await db()
      .forWorkspace(met.workspaceId)
      .insert(meetings, {
        id: newId("mtg"),
        connectionId: newId("bkc"),
        provider: "calcom",
        externalId: "booking-1",
        address: met.cold.to.address,
        contactId: null,
        companyId: null,
        startsAt: null,
        status: "booked",
        bookedAt: clock.now(),
        cancelledAt: null,
      });
    await dayComes(met);
    expect(await openTasks(met)).toEqual([]);

    const closed = await answered();
    await db()
      .forWorkspace(closed.workspaceId)
      .update(
        triageResults,
        { intent: "not_interested" },
        eq(triageResults.workspaceId, closed.workspaceId),
      );
    await dayComes(closed);
    expect(await openTasks(closed)).toEqual([]);
    expect(await waitOf(closed)).toBeUndefined();
  });

  it("CR-196 waits longer while the inbox is not read: their answer may be there", async () => {
    const talk = await answered();
    await dayComes(talk, { read: false });
    expect(await openTasks(talk)).toEqual([]);
    expect((await waitOf(talk))?.dueAt).toBeGreaterThan(clock.now());
    await dayComes(talk);
    expect(await openTasks(talk)).toHaveLength(1);
  });

  it("CR-196 gets none with the task type switched off", async () => {
    const talk = await answered();
    await switchOff(talk.owner, "nudge_quiet");
    await dayComes(talk);
    expect(await openTasks(talk)).toEqual([]);
  });

  it("CR-196 a weekend moves the day to Monday", () => {
    // Tuesday and 4 days is Saturday; Wednesday and 4 days is Sunday.
    expect(quietDay(Date.parse("2027-01-05T10:00:00Z"))).toBe("2027-01-11");
    expect(quietDay(Date.parse("2027-01-06T10:00:00Z"))).toBe("2027-01-11");
    expect(quietDay(Date.parse("2027-01-07T10:00:00Z"))).toBe("2027-01-11");
  });
});
