// CR-222: someone with a first email for each of two personas. Each is read
// and decided by its own run, one that was sent does not stand in the way of
// the other, and no email is approved that sending would refuse.
import { newId } from "@ce/core/ids";
import { angles, enrollments, eq, fitScores, messages, researchBriefs, tasks } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  db,
  mailboxFor,
  personaOf,
  send,
  sequenceFor,
  SLOTS,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

interface Item {
  runId: string;
  writtenAt: number;
  edit: { at: number } | null;
  skipped: string | null;
}
type SetUp = Awaited<ReturnType<typeof waitingAngle>>;

const read = async ({ as, contactId }: SetUp, runId?: string) =>
  await (
    await send("GET", `/v1/review/${contactId}${runId === undefined ? "" : `?runId=${runId}`}`, as)
  ).json<Item>();

const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;

/** One person with a waiting email for each of two personas; the later one is newer. */
async function twoEmails() {
  const setUp = await waitingAngle();
  const other = await personaOf(setUp.as, { name: "Operations leads" });
  const later = newId("cor");
  const data = db();
  const workspace = data.forWorkspace(setUp.workspaceId);
  const [[angle], [fit], [brief]] = await Promise.all([
    workspace.select(angles),
    workspace.select(fitScores),
    workspace.select(researchBriefs),
  ]);
  if (angle === undefined || fit === undefined || brief === undefined) throw new Error("no email");
  const ids = { runId: later, personaId: other.id };
  await data.batch([
    workspace.insert(angles, { ...angle, ...ids, writtenAt: angle.writtenAt + 1 }),
    workspace.insert(fitScores, { ...fit, ...ids }),
    workspace.insert(researchBriefs, { ...brief, ...ids, run: 2 }),
  ]);
  const target = {
    sequenceId: await sequenceFor(setUp.as),
    mailboxId: await mailboxFor(setUp.as),
  };
  const approve = (runId: string, slots?: Record<string, string>) =>
    send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, { runId, ...target, slots });
  return { ...setUp, later, approve, workspace };
}

describe("someone with two first emails", () => {
  it("CR-222 each is opened by its run, and without one the newest that waits", async () => {
    const s = await twoEmails();
    expect((await read(s, s.runId)).runId).toBe(s.runId);
    expect((await read(s)).runId).toBe(s.later);
    const body = { runId: s.later, reason: "not_a_fit" };
    await send("POST", `/v1/review/${s.contactId}/reject`, s.as, body);
    expect((await read(s)).runId).toBe(s.runId);
    const edited = await send("PUT", `/v1/review/${s.contactId}/email`, s.as, {
      runId: s.runId,
      slots: { ask: "Could I send you a short example?" },
    });
    expect((await edited.json<Item>()).runId).toBe(s.runId);
  });

  it("CR-222 the second can be approved once the first one's sequence is stopped", async () => {
    const s = await twoEmails();
    expect((await s.approve(s.runId)).status).toBe(200);
    const [running] = await s.workspace.select(enrollments);
    await s.workspace.insert(messages, {
      ...{ id: newId("msg"), mailboxId: running?.mailboxId ?? "", direction: "outbound" },
      ...{ purpose: "cold", status: "sent", idempotencyKey: `${running?.id ?? ""}:1` },
      ...{ attempts: 1, rfcMessageId: "<first@trybrightside.example>", references: [] },
      ...{ subject: "Hello", fromAddress: "sam@trybrightside.example" },
      addresses: { to: [], cc: [] },
    });
    expect(await codeOf(await s.approve(s.later))).toBe("review.already_emailing");
    await send("POST", `/v1/enrollments/${running?.id ?? ""}/stop`, s.as);
    expect((await s.approve(s.later)).status).toBe(200);
  });
});

describe("a first email before approval", () => {
  it("CR-222 is not approved when sending would refuse its length or links", async () => {
    const s = await twoEmails();
    const long = await s.approve(s.runId, { opener: "We help you. ".repeat(40) });
    expect([long.status, await codeOf(long)]).toEqual([422, "template.lint_failed"]);
    expect(await s.workspace.select(enrollments)).toEqual([]);
    expect((await s.approve(s.runId, { opener: SLOTS.opener })).status).toBe(200);
  });

  it("CR-222 is not written over by someone who read an older text", async () => {
    const s = await waitingAngle();
    const { writtenAt } = await read(s);
    const edit = (slots: Record<string, string>, over = {}) =>
      send("PUT", `/v1/review/${s.contactId}/email`, s.as, {
        ...{ runId: s.runId, slots, editedAt: null, writtenAt },
        ...over,
      });
    const first = await (await edit({ ask: "Could I send you an example?" })).json<Item>();
    const late = await edit({ subject: "Your reminder emails" });
    expect([late.status, await codeOf(late)]).toEqual([409, "review.email_changed"]);
    const next = await edit({ subject: "Your reminder emails" }, { editedAt: first.edit?.at });
    expect(next.status).toBe(200);
  });

  it("CR-222 says why an agent would not write it again", async () => {
    const s = await waitingAngle();
    expect((await read(s)).skipped).toBeNull();
    const why = "They closed the studio last month.";
    const template = await send("POST", "/v1/tasks", s.as, {
      ...{ type: "look_something_up", title: "Write to Daniel" },
    });
    const { task } = await template.json<{ task: { id: string } }>();
    await db()
      .forWorkspace(s.workspaceId)
      .update(
        tasks,
        {
          ...{ contactId: s.contactId, runId: s.runId, status: "done" as const },
          answers: { skip: { value: why, sourceUrl: null, quote: null, checked: null } },
          finishedAt: clock.now() + 1000,
        },
        eq(tasks.id, task.id),
      );
    expect((await read(s)).skipped).toBe(why);
  });
});
