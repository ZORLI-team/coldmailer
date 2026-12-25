// T-035: a new message from the prospect outdates a waiting draft, which is
// written again once the message is triaged (AC-F029-4); a reply that ends
// the conversation discards it, and one that says nothing new (an absence
// notice) gives it back as it was. Workers pool, fake mail and model servers.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { deliver } from "../../events/fixtures/messages.ts";
import { consumer, eventOf } from "../inbound/fixtures/inbound.ts";
import { rowsOf } from "../tasks/fixtures/tasks-api.ts";
import {
  companyFacts,
  defineSource,
  draftAnswer,
  draftNow,
  draftRows,
  draftWith,
  eventsOfType,
  labelAs,
  later,
  offerFacts,
  replyTo,
  runHandlers,
  triagedReply,
  useDrafting,
  versionRows,
  type RepliedThread,
} from "./fixtures/drafting.ts";
import type { ScriptedLabel } from "./fixtures/agent.ts";

useDrafting();

async function waitingDraft(): Promise<RepliedThread> {
  defineSource("offer", offerFacts());
  defineSource("company", companyFacts());
  defineSource("scheduling", { bookingLink: "https://cal.example/sam" });
  const replied = await triagedReply();
  draftWith(draftAnswer());
  await draftNow(replied.workspaceId);
  return replied;
}

/** The prospect writes again; the words rules read alone need no `label` from an agent. */
async function writesAgain(replied: RepliedThread, text: string, label?: Partial<ScriptedLabel>) {
  later();
  await replyTo(replied.mailbox, replied.cold, text, { quote: "Hi Priya, thanks." });
  if (label !== undefined) labelAs(label);
  return await runHandlers(replied.workspaceId, ["message.stored"]);
}

describe("outdated drafts", () => {
  it("AC-F029-4 a new message from the prospect marks the waiting draft outdated and it is redrafted", async () => {
    const replied = await waitingDraft();
    const { workspaceId } = replied;
    const [before] = await draftRows(workspaceId);
    expect(before).toMatchObject({ status: "needs_approval", version: 1 });

    const [stored] = await writesAgain(replied, "One more thing: does it also work with Xero?", {
      intent: "question",
      questions: ["Does it work with Xero?"],
    });
    const [outdated] = await draftRows(workspaceId);
    expect(outdated).toMatchObject({ id: before?.id, status: "drafting", version: 1 });
    expect(outdated?.outdatedAt).not.toBeNull();
    const [event] = await eventsOfType(workspaceId, ["draft.outdated"]);
    expect(event?.payload).toEqual({
      draftId: before?.id,
      threadId: before?.threadId,
      mailboxId: before?.mailboxId,
      messageId: stored?.payload.messageId,
      version: 1,
    });
    expect(event?.causationId).toBe(stored?.id);

    draftWith(
      draftAnswer({
        body: "Hi Priya,\n\nYes, it works with Xero as well as QuickBooks Online.\n\nPick a time that suits you: https://cal.example/sam",
        facts: [{ fact: "it works with Xero", label: "F2" }],
      }),
    );
    await draftNow(workspaceId);
    const rows = await draftRows(workspaceId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: before?.id,
      messageId: stored?.payload.messageId,
      intent: "question",
      status: "needs_approval",
      version: 2,
      outdatedAt: null,
    });
    const versions = await versionRows(workspaceId, before?.id ?? "");
    expect(versions.map((each) => [each.version, each.status])).toEqual([
      [1, "passed"],
      [2, "passed"],
    ]);
    const created = await eventsOfType(workspaceId, ["draft.created"]);
    expect(created.map((each) => each.payload)).toEqual([
      expect.objectContaining({ version: 1, cause: "triage" }),
      expect.objectContaining({ version: 2, cause: "redraft" }),
    ]);
  });

  it("AC-F029-4 an unsubscribe discards the waiting draft; an absence notice gives it back as it was", async () => {
    const leaving = await waitingDraft();
    await writesAgain(leaving, "Please take me off your list.");
    expect((await draftRows(leaving.workspaceId))[0]).toMatchObject({ status: "drafting" });
    await draftNow(leaving.workspaceId);
    expect((await draftRows(leaving.workspaceId))[0]).toMatchObject({
      status: "discarded",
      statusReason: "unsubscribe",
      version: 1,
    });

    const away = await waitingDraft();
    await writesAgain(away, "I am out of the office until Monday.", {
      intent: "out_of_office",
      questions: [],
      date: "2026-11-23",
    });
    await draftNow(away.workspaceId);
    const [restored] = await draftRows(away.workspaceId);
    expect(restored).toMatchObject({ status: "needs_approval", version: 1, failedChecks: [] });
    expect(await eventsOfType(away.workspaceId, ["draft.created"])).toHaveLength(1);
  });

  it("AC-F029-4 an older reply triaged late never replaces the draft of a newer one", async () => {
    const replied = await waitingDraft();
    const [first] = await eventsOfType(replied.workspaceId, ["triage.completed"]);
    if (first === undefined) throw new Error("the first reply has no label");
    await writesAgain(replied, "Also, can it send reminders on weekends?", {
      intent: "question",
      questions: ["Can it send reminders on weekends?"],
    });
    draftWith(
      draftAnswer({
        body: "Hi Priya,\n\nGood question. I will check and come back to you.\n\nPick a time here: https://cal.example/sam",
        facts: [],
      }),
    );
    await draftNow(replied.workspaceId);
    const [current] = await draftRows(replied.workspaceId);
    expect(current).toMatchObject({ version: 2, status: "needs_approval" });
    const work = (await rowsOf(replied.workspaceId)).length;
    // The first reply's label arrives again, as a new event (a person re-picking it, say).
    expect(await deliver(consumer(), { ...eventOf(first), id: newId("evt") })).toMatchObject({
      acked: true,
    });
    const [again] = await draftRows(replied.workspaceId);
    expect(again).toMatchObject({ version: 2, messageId: current?.messageId });
    expect(await rowsOf(replied.workspaceId)).toHaveLength(work);
  });
});
