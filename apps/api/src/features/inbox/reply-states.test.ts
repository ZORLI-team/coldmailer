// CR-204: the thread list says where each answer stands, so a thread that an
// agent is on never looks like one nobody took up.
import { drafts, tasks, threads } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  ANSWERED,
  conversation,
  readAs,
  settle,
  takeWork,
  theyWrite,
  useReplyTasks,
} from "../tasks/fixtures/replies.ts";
import { db } from "../tasks/fixtures/tasks-api.ts";
import { replyStates } from "./reply-states.ts";

useReplyTasks();

describe("where the answer to a thread stands (CR-204)", () => {
  it("CR-204 is with an agent, then needs approval, then sends, then is nowhere", async () => {
    const talk = await conversation();
    const workspace = db().forWorkspace(talk.workspaceId);
    const state = async () => {
      const all = await workspace.select(threads);
      return [
        ...(
          await replyStates(
            workspace,
            all.map(({ id }) => id),
          )
        ).values(),
      ];
    };
    expect(await state()).toEqual([]);

    await theyWrite(talk, "Chasing invoices is part of that role. Does it work with QuickBooks?");
    expect(await state()).toEqual(["with_agent"]);
    await readAs(talk, "Interested");
    const { worker, task } = await takeWork(talk.owner);
    expect(await state()).toEqual(["with_agent"]);
    await worker.result(task, ANSWERED);
    await settle(talk.workspaceId);
    expect(await state()).toEqual(["needs_approval"]);

    await workspace.update(tasks, { status: "done", needsPerson: false });
    await workspace.update(drafts, { status: "needs_input" });
    expect(await state()).toEqual(["needs_input"]);
    await workspace.update(drafts, { status: "approved" });
    expect(await state()).toEqual(["sending"]);
    await workspace.update(drafts, { status: "sent" });
    expect(await state()).toEqual([]);
  });

  it("CR-204 no thread has no state", async () => {
    const { workspaceId } = await conversation();
    expect((await replyStates(db().forWorkspace(workspaceId), [])).size).toBe(0);
  });
});
