// CR-124, end to end at the API: we quote the manager a price, the manager
// copies in the CEO, we write to the CEO in a new thread, and the CEO asks
// what it costs. The CEO's reply draft reads what the manager was told
// (layer 11 and our last message to the manager), and a draft that quotes a
// different price needs a look; one that keeps the price passes. Against
// local D1 and R2, the fake mail servers and the fake model server.
import { getEvent } from "@ce/core/events";
import { describe, expect, it } from "vitest";
import { OWNER, takeWork } from "../tasks/fixtures/replies.ts";
import {
  connectedSmtp,
  defineSource,
  draftRows,
  draftWith,
  labelAs,
  offerFacts,
  provisionedWorkspace,
  replyFrom,
  runHandlers,
  settle,
  threadsOf,
  useAccounts,
  writeTo,
} from "./fixtures/accounts.ts";

useAccounts();

const QUESTION = "What would it cost for our team of 20?";

const quiet = (body: string) => ({ body, facts: [] });

/** The manager quoted, the CEO copied in and written to, and the CEO's question triaged. */
async function managerThenCeo() {
  defineSource("offer", {
    ...offerFacts(),
    pricingPublished: true,
    facts: [{ id: "fact-1", kind: "pricing", text: "Priced per user, monthly or yearly." }],
  });
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  const raj = { name: "Raj Patel", address: `raj@${domain}` };
  const ana = { name: "Ana Lee", address: `ana@${domain}` };

  const toRaj = await writeTo(
    mailbox,
    raj,
    "Hi Raj,\n\nThe Team plan is $49 per user per month, billed monthly.\n\nWorth a short call?",
  );
  await replyFrom(mailbox, toRaj, raj, "Looks fair. Ana decides on tools; copying her.", [ana]);
  labelAs({ intent: "referral", questions: [] });
  await runHandlers(workspaceId, ["message.stored"]);
  draftWith(quiet("Thanks Raj, I will write to Ana."));
  await runHandlers(workspaceId, ["triage.completed"]);
  await settle(workspaceId);

  const toAna = await writeTo(
    mailbox,
    ana,
    "Hi Ana,\n\nRaj suggested I write about how your team chases invoices.",
    "Invoices at Acme",
  );
  await replyFrom(mailbox, toAna, ana, QUESTION);
  labelAs({ intent: "question", questions: [QUESTION] });
  await runHandlers(workspaceId, ["message.stored"]);
  await settle(workspaceId);
  return { workspaceId, raj, ana };
}

async function anaDraft(workspaceId: Parameters<typeof draftRows>[0]) {
  const threads = await threadsOf(workspaceId);
  const anaThread = threads.find((thread) => thread.subject.includes("Invoices"));
  const drafts = await draftRows(workspaceId);
  return { anaThread, threads, draft: drafts.find((row) => row.threadId === anaThread?.id) };
}

describe("the manager-then-CEO pricing scenario", () => {
  it("CR-124 whoever answers the CEO reads the manager's price, and one that quotes another is sent back", async () => {
    const { workspaceId } = await managerThenCeo();
    await runHandlers(workspaceId, ["triage.completed"]);
    const { anaThread, threads } = await anaDraft(workspaceId);
    expect(new Set(threads.map((thread) => thread.companyId)).size).toBe(1);
    expect(anaThread?.companyId).not.toBeNull();

    // The answer to Raj was the only other one, and it is done.
    const { worker, task, work } = await takeWork({ workspaceId, userId: OWNER });
    expect(work.material).toContain("## 11 Account");
    expect(work.material).toMatch(/A1 \[price\] [^\n]*, to <untrusted label="to">\nRaj Patel/);
    expect(work.material).toContain("The Team plan is $49 per user per month, billed monthly.");
    expect(work.material).toContain("Raj Patel introduced Ana Lee");
    expect(work.material).toContain("Last we sent:");
    expect(work.material).toContain("Never quote a different price");
    const outcome = await worker.result(task, [
      {
        name: "answer",
        value: "Hi Ana,\n\nFor 20 people the Team plan is $59 per user per month.",
      },
    ]);
    expect(outcome).toMatchObject({
      code: "task.result_needs_fixing",
      fields: [
        // An amount with no source, and a price that is not the one the company was given.
        { name: "answer", code: "breaks_rule", sent: "59" },
        {
          name: "answer",
          code: "breaks_rule",
          sent: "USD 59 per user/month; already said: USD 49 per user/month",
        },
      ],
    });
    expect((await anaDraft(workspaceId)).draft).toBeUndefined();
  });

  it("CR-124 a CEO draft that keeps the manager's price passes and waits for approval", async () => {
    const { workspaceId } = await managerThenCeo();
    draftWith(quiet("Hi Ana,\n\nAs I mentioned to Raj, the Team plan is $49 per user per month."));
    const handled = await runHandlers(workspaceId, ["triage.completed"]);
    expect(handled.map((event) => event.type)).toContain(getEvent("triage.completed").type);
    const { draft } = await anaDraft(workspaceId);
    expect(draft).toMatchObject({ status: "needs_approval", failedChecks: [] });
  });
});
