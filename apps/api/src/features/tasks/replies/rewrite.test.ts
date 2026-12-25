// CR-186: a person asks for a draft to be written again, or for one that is
// not there, and an agent does it; and what our own answers promised is
// named by the agent that reads the next reply. No model is asked.
import { accountCommitmentSuggestions, companies, draftVersions, eq, threads } from "@ce/db";
import { describe, expect, it } from "vitest";
import { draftRows, modelCalls } from "../../drafting/fixtures/drafting.ts";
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
  type Conversation,
} from "../fixtures/replies.ts";
import { sendWaiting } from "../fixtures/send-waiting.ts";
import { answerOf, db, refusedWith, send } from "../fixtures/tasks-api.ts";

useReplyTasks();

const QUESTION = "Does it work with QuickBooks Online?";
const SHORTER = [
  { name: "answer", value: "Hi Priya,\n\nYes, it does. A short call? https://cal.example/sam" },
  { name: "facts", value: [{ fact: "It works with QuickBooks Online", label: "F2" }] },
];

interface DraftSeen {
  id: string;
  version: number;
  status: string;
  body: string | null;
  rewriting: { taskId: string; instruction: string } | null;
}

/** A conversation whose answer an agent wrote and nobody approved yet. */
async function drafted(): Promise<{ talk: Conversation; draftId: string }> {
  const talk = await conversation();
  await theyWrite(talk, QUESTION);
  await readAs(talk, "Question");
  const { worker, task } = await takeWork(talk.owner);
  await worker.result(task, ANSWERED);
  await settle(talk.workspaceId);
  const [draft] = await draftRows(talk.workspaceId);
  return { talk, draftId: draft?.id ?? "" };
}

const seenBy = async ({ owner }: Conversation, draftId: string) =>
  (await answerOf<{ draft: DraftSeen }>(send("GET", `/v1/drafts/${draftId}`, owner))).draft;

const rewrite = ({ owner }: Conversation, draftId: string, instruction: string, version = 1) =>
  send("POST", `/v1/drafts/${draftId}/rewrite`, owner, { version, instruction });

const edit = ({ owner }: Conversation, draftId: string, body: string) =>
  send("PUT", `/v1/drafts/${draftId}/body`, owner, { version: 1, body });

describe("a draft a person wants written again", () => {
  it("CR-186 stays as it is until an agent wrote it again, with the person's words", async () => {
    const { talk, draftId } = await drafted();
    const asked = await answerOf<{ draft: DraftSeen }>(rewrite(talk, draftId, "Make it shorter."));
    expect(asked.draft).toMatchObject({
      status: "needs_approval",
      version: 1,
      rewriting: { instruction: "Make it shorter." },
    });

    const { worker, task, work } = await takeWork(talk.owner);
    expect(work.priority).toBe("urgent");
    expect(work.details).toContain("Make it shorter.");
    expect(work.material).toContain("## The draft to change");
    expect(work.material).toContain("Would a short call help?");
    expect((await worker.result(task, SHORTER)).code).toBe("task.accepted");
    await settle(talk.workspaceId);

    expect(await seenBy(talk, draftId)).toMatchObject({
      status: "needs_approval",
      version: 2,
      body: SHORTER[0]?.value,
      rewriting: null,
    });
    const versions = await db()
      .forWorkspace(talk.workspaceId)
      .select(draftVersions, { where: eq(draftVersions.version, 2) });
    expect(versions).toMatchObject([
      { provider: "agent", instruction: "Make it shorter.", requestedBy: talk.owner.userId },
    ]);
    expect(modelCalls()).toEqual([]);
  });

  it("CR-186 keeps the person's own edit when the agent is slower", async () => {
    const { talk, draftId } = await drafted();
    await rewrite(talk, draftId, "Make it shorter.");
    const { worker, task } = await takeWork(talk.owner);
    expect((await edit(talk, draftId, "Hi Priya, yes. Sam")).status).toBe(200);
    expect((await seenBy(talk, draftId)).rewriting).toBeNull();
    await worker.result(task, SHORTER);
    await settle(talk.workspaceId);
    expect(await seenBy(talk, draftId)).toMatchObject({ version: 2, body: "Hi Priya, yes. Sam" });
  });

  it("CR-186 asked twice, only the last words count", async () => {
    const { talk, draftId } = await drafted();
    await rewrite(talk, draftId, "Make it shorter.");
    await rewrite(talk, draftId, "Name the price list.");
    expect((await seenBy(talk, draftId)).rewriting?.instruction).toBe("Name the price list.");
    const asked = (await taskRows(talk.workspaceId)).filter((row) => row.rewrite !== null);
    expect(asked.map(({ status }) => status).sort()).toEqual(["cancelled", "open"]);
    const { work } = await takeWork(talk.owner);
    expect(work.details).toContain("Name the price list.");
  });

  it("CR-186 is refused once it is approved, and when another version was seen", async () => {
    const { talk, draftId } = await drafted();
    expect((await refusedWith(rewrite(talk, draftId, "Shorter.", 7), 409)).code).toBe(
      "approval.version_changed",
    );
    await sendWaiting(talk);
    expect((await refusedWith(rewrite(talk, draftId, "Shorter."), 409)).code).toBe(
      "drafting.not_rewritable",
    );
  });

  it("CR-186 an agent that asks for a draft is told to write the text itself", async () => {
    const talk = await conversation();
    await theyWrite(talk, QUESTION);
    await readAs(talk, "Question");
    const { threadId } = await labelOf(talk.workspaceId);
    const path = `/v1/threads/${threadId}/draft`;
    const refused = await refusedWith(send("POST", path, talk.owner, {}), 409);
    expect(refused.code).toBe("approval.text_needed");
    expect((await send("POST", path, talk.owner, { body: "Hi, yes. Sam" })).status).toBe(201);
  });
});

describe("what our answers promised", () => {
  const PROMISE = "The onboarding session is on us, as we discussed.";

  /** We answered with a promise, and they write again. */
  async function promised(): Promise<{ talk: Conversation; companyId: string }> {
    const { talk, draftId } = await drafted();
    const repository = db().forWorkspace(talk.workspaceId);
    const companyId = "co_01J00000000000000000000001";
    await repository.insert(companies, {
      ...{ id: companyId, name: "Acme", domain: "acme.example", status: "new", source: "mail" },
      ...{ employees: null, industry: null, location: null, importId: null },
      addedBy: talk.owner.userId,
    });
    await repository.update(threads, { companyId }, eq(threads.workspaceId, talk.workspaceId));
    await edit(talk, draftId, `Hi Priya, yes, it does. ${PROMISE} Sam`);
    await sendWaiting(talk);
    await theyWrite(talk, "Great, thank you.");
    return { talk, companyId };
  }

  it("CR-186 are asked for once we answered, and wait on the account for a person", async () => {
    const { talk, companyId } = await promised();
    const { worker, task, work } = await takeWork(talk.owner);
    expect(work.fields.map(({ name }) => name)).toContain("our_promises");
    const said = (words: string, kind = "promise") =>
      reading("Interested", { our_promises: [{ said: words, kind }] });
    expect(await worker.result(task, said("I will send a contract.", "gift"))).toMatchObject({
      code: "task.result_needs_fixing",
      fields: [{ name: "our_promises" }, { name: "our_promises" }],
    });
    expect((await worker.result(task, said(PROMISE))).code).toBe("task.accepted");
    await settle(talk.workspaceId);
    const kept = await db().forWorkspace(talk.workspaceId).select(accountCommitmentSuggestions);
    expect(kept).toMatchObject([
      { companyId, kind: "promise", text: PROMISE, origin: "agent", status: "suggested" },
    ]);
    expect(modelCalls()).toEqual([]);
  });

  it("CR-186 are not asked for while only the campaign's own email went out", async () => {
    const talk = await conversation();
    await theyWrite(talk, QUESTION);
    const { work } = await takeWork(talk.owner);
    expect(work.fields.map(({ name }) => name)).not.toContain("our_promises");
  });
});
