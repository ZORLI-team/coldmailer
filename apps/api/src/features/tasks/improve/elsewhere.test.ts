// CR-185: what people change after a task is done counts too, where they
// change it: a first email in Review, a label or an answer in the inbox.
import { angleReviews, draftApprovals, drafts } from "@ce/db";
import { describe, expect, it } from "vitest";
import { askNow, typeNow } from "../fixtures/improve.ts";
import { anglesIn, toWriteTo, written } from "../fixtures/first-emails.ts";
import {
  ANSWERED,
  conversation,
  labelOf,
  readAs,
  settle as settleReplies,
  takeWork,
  theyWrite,
  useReplyTasks,
} from "../fixtures/replies.ts";
import { researchedAs, useResearchTasks } from "../fixtures/research.ts";
import { answerOf, clock, db, send, Worker, type As } from "../fixtures/tasks-api.ts";

/** What an agent gets to read for a suggestion about the type `key`. */
async function materialFor(person: As, key: string): Promise<string> {
  await askNow(person, (await typeNow(person, key)).id);
  const { work } = await new Worker(person).ask();
  return work?.material ?? "";
}

describe("work about companies", () => {
  useResearchTasks();

  it("CR-185 an email changed in Review and a company turned down there are cases", async () => {
    const each = await toWriteTo();
    await researchedAs(each, written());
    const [angle] = await anglesIn(each.workspaceId);
    if (angle === undefined) throw new Error("no email was written");
    const { contactId, runId, companyId, personaId, personaVersion, slots } = angle;
    const review = {
      ...{ contactId, runId, companyId, personaId, personaVersion },
      ...{ sequenceId: null, mailboxId: null, enrollmentId: null, groupId: null },
      ...{ reviewedBy: each.person.userId, reviewedAt: clock.now() },
    };
    const repository = db().forWorkspace(each.workspaceId);
    await repository.insert(angleReviews, {
      ...review,
      decision: "approved",
      reason: null,
      edited: true,
      slots: { ...slots, ask: "Is that worth a look?" },
    });
    const email = await materialFor(each.person, "write_first_email");
    expect(email).toContain(
      'ask: "Would it help to see how other studios handle this?" became "Is that worth a look?"',
    );
    expect(email).not.toContain('subject: "');
    await repository.delete(angleReviews);
    await repository.insert(angleReviews, {
      ...review,
      decision: "rejected",
      reason: "not_fit",
      edited: false,
      slots: null,
    });
    expect(await materialFor(each.person, "research_company")).toContain(
      "It was found to fit, and a person said it does not",
    );
  });
});

describe("work on replies", () => {
  useReplyTasks();

  it("CR-185 a label picked anew and an answer changed in the inbox are cases", async () => {
    const talk = await conversation();
    await theyWrite(talk, "Does it work with QuickBooks Online?");
    await readAs(talk, "Question");
    const { worker, task } = await takeWork(talk.owner);
    await worker.result(task, ANSWERED);
    await settleReplies(talk.workspaceId);
    const repository = db().forWorkspace(talk.workspaceId);
    const [draft] = await repository.select(drafts);
    if (draft === undefined) throw new Error("no answer in the inbox");
    await repository.insert(draftApprovals, {
      ...{ id: "evt_1", draftId: draft.id, threadId: draft.threadId, mailboxId: draft.mailboxId },
      ...{ version: 2, draftedVersion: 1, edited: true, state: "sent", approvedBy: "usr_owner" },
      ...{ approvedAt: clock.now(), sendAt: clock.now() },
      diff: [
        { op: "same", text: "Hi Priya," },
        { op: "removed", text: "Would a short call help?" },
        { op: "added", text: "Shall I send a sample?" },
      ],
    });
    const answered = await materialFor(talk.owner, "answer_reply");
    expect(answered).toContain('removed: "Would a short call help?"');
    expect(answered).toContain('added: "Shall I send a sample?"');
    expect(answered).not.toContain("Hi Priya,");
    const { threadId } = await labelOf(talk.workspaceId);
    await answerOf(
      send("PUT", `/v1/threads/${threadId}/intent`, talk.owner, { intent: "interested" }),
    );
    expect(await materialFor(talk.owner, "read_reply")).toContain(
      'label: "Question" became "Interested"',
    );
  });
});
