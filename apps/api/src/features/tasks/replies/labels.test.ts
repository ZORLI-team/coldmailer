// CR-221: the answer follows the label: none is written for a reply that
// asks for none, and a corrected label asks for it again.
import { expect, it } from "vitest";
import { draftRows } from "../../drafting/fixtures/drafting.ts";
import {
  ANSWERED,
  conversation,
  labelOf,
  readAs,
  settle,
  takeWork,
  taskRows,
  theyWrite,
  useReplyTasks,
  type Conversation,
} from "../fixtures/replies.ts";
import { send } from "../fixtures/tasks-api.ts";

useReplyTasks();

async function relabel(talk: Conversation, intent: string): Promise<void> {
  const { threadId } = await labelOf(talk.workspaceId);
  const path = `/v1/threads/${threadId}/intent`;
  expect((await send("PUT", path, talk.owner, { intent })).status).toBe(200);
  await settle(talk.workspaceId);
}

const answersOf = async ({ workspaceId }: Conversation) =>
  (await taskRows(workspaceId))
    .filter(({ title }) => title.startsWith("Answer"))
    .map(({ status }) => status);

it("CR-221 a label that asks for no answer ends the task to write one", async () => {
  const talk = await conversation();
  await theyWrite(talk, "Does it work with QuickBooks Online?");
  await readAs(talk, "Question");
  expect(await answersOf(talk)).toEqual(["open"]);
  await relabel(talk, "not_interested");
  expect(await answersOf(talk)).toEqual(["cancelled"]);
  await relabel(talk, "question");
  expect(await answersOf(talk)).toEqual(["cancelled", "open"]);
  const { worker, task } = await takeWork(talk.owner);
  await worker.result(task, ANSWERED);
  await settle(talk.workspaceId);
  expect(await draftRows(talk.workspaceId)).toMatchObject([{ status: "needs_approval" }]);
});
