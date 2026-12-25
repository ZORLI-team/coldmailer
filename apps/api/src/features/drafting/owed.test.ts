// CR-139: an absence notice (or automatic reply) newer than a real reply
// does not cost that reply its draft, whichever is triaged first; and an
// out-of-office never turns a draft waiting for input into an approvable one.
import { describe, expect, it } from "vitest";
import {
  companyFacts,
  defineSource,
  draftAnswer,
  draftNow,
  draftRows,
  draftWith,
  labelAs,
  later,
  offerFacts,
  replyTo,
  runHandlers,
  triagedReply,
  useDrafting,
} from "./fixtures/drafting.ts";

useDrafting();

const AWAY = { intent: "out_of_office", questions: [], date: "2026-11-23" };

function withLayers() {
  defineSource("offer", offerFacts());
  defineSource("company", companyFacts());
  defineSource("scheduling", { bookingLink: "https://cal.example/sam" });
}

describe("owed replies", () => {
  it("CR-139 a real reply is drafted when an absence notice arrives before its drafting runs", async () => {
    withLayers();
    const replied = await triagedReply();
    later();
    await replyTo(replied.mailbox, replied.cold, "I am out of the office until Monday.", {
      quote: "Hi Priya, thanks.",
    });
    // The real reply's drafting runs while the notice still waits for triage: it stands aside.
    await draftNow(replied.workspaceId);
    expect(await draftRows(replied.workspaceId)).toEqual([]);
    labelAs(AWAY);
    await runHandlers(replied.workspaceId, ["message.stored"]);
    draftWith(draftAnswer());
    await draftNow(replied.workspaceId);
    const rows = await draftRows(replied.workspaceId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ intent: "interested", status: "needs_approval" });
  });

  it("CR-139 a real reply triaged after an absence notice was triaged is drafted at once", async () => {
    withLayers();
    const replied = await triagedReply();
    later();
    await replyTo(replied.mailbox, replied.cold, "I am out of the office until Monday.", {
      quote: "Hi Priya, thanks.",
    });
    labelAs(AWAY);
    await runHandlers(replied.workspaceId, ["message.stored"]);
    draftWith(draftAnswer());
    await draftNow(replied.workspaceId);
    const rows = await draftRows(replied.workspaceId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ intent: "interested", status: "needs_approval" });
  });

  it("CR-139 an absence notice gives a draft waiting for input back as waiting for input", async () => {
    withLayers();
    const replied = await triagedReply();
    draftWith(draftAnswer());
    await draftNow(replied.workspaceId);
    // A new question; the offer changes while it is written, so its answer waits for input.
    later();
    await replyTo(replied.mailbox, replied.cold, "Does it work with Xero too?", {
      quote: "Hi Priya, thanks.",
    });
    labelAs({ intent: "question", questions: ["Does it work with Xero?"] });
    await runHandlers(replied.workspaceId, ["message.stored"]);
    draftWith(draftAnswer(), () => {
      defineSource("offer", { ...offerFacts(), facts: [] });
    });
    await draftNow(replied.workspaceId);
    const [waiting] = await draftRows(replied.workspaceId);
    expect(waiting).toMatchObject({
      status: "needs_input",
      version: 2,
      statusReason: "check_failed",
    });
    later();
    await replyTo(replied.mailbox, replied.cold, "I am out of the office until Monday.", {
      quote: "Hi Priya, thanks.",
    });
    labelAs(AWAY);
    await runHandlers(replied.workspaceId, ["message.stored"]);
    await draftNow(replied.workspaceId);
    expect((await draftRows(replied.workspaceId))[0]).toMatchObject({
      status: "needs_input",
      statusReason: waiting?.statusReason,
    });
  });
});
