/**
 * Writing a reply's draft again on a person's words (CR-186): "shorter",
 * "mention the QuickBooks sync". A task asks an agent for it while the
 * draft stays as it is, so the person can still edit, approve or discard
 * it; the new version takes its place only if they did none of these.
 */
import { TASK_ANSWER_REPLY_HOURS } from "@ce/core/constants";
import { quoteUntrusted } from "@ce/core/models";
import { ANSWER_REPLY, UNFINISHED_TASK_STATUSES } from "@ce/core/tasks";
import {
  and,
  desc,
  draftVersions,
  drafts,
  eq,
  inArray,
  isNotNull,
  tasks,
  threads,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { addWorkingHours } from "../../approval/working-hours.ts";
import type { Generation } from "../../drafting/generate.ts";
import type { DraftingContext } from "../../drafting/context/layers.ts";
import { latestVersionOf, writeRun, type DraftBasis } from "../../drafting/store.ts";
import type { TaskContext, TaskRow } from "../context.ts";
import { createTask, type CreatedTask } from "../create.ts";
import type { HandlerBatch } from "./apply.ts";
import { cancelTasks } from "./list.ts";

type DraftRow = Row<typeof drafts>;

/** The states a draft can be written again in. */
const REWRITABLE: readonly string[] = ["needs_input", "needs_approval"];

export const isRewritable = ({ status, isHolding }: DraftRow): boolean =>
  // The holding reply is the workspace's own words: it is changed in the settings.
  REWRITABLE.includes(status) && !isHolding;

const rewritesOf = ({ messageId }: DraftRow) =>
  and(eq(tasks.messageId, messageId), isNotNull(tasks.rewrite));

/** Asks an agent to write the draft again; a request made before for it is given up. */
export async function askToRewrite(
  context: TaskContext,
  draft: DraftRow,
  { instruction, by }: { instruction: string; by: string },
): Promise<CreatedTask> {
  const { repository, runtime } = context;
  const [thread] = await repository.select(threads, {
    where: eq(threads.id, draft.threadId),
    limit: 1,
  });
  await cancelTasks(context, rewritesOf(draft), "asked_again");
  return await createTask(
    context,
    { userId: by, mailboxIds: [draft.mailboxId] },
    {
      type: ANSWER_REPLY,
      title: `Write the answer again: ${thread?.subject ?? ""}`,
      details: [
        "A person read the draft in the material and wants it changed. Write the whole answer again, with this change:",
        instruction,
      ].join("\n"),
      threadId: draft.threadId,
      messageId: draft.messageId,
      rewrite: { draftId: draft.id, version: draft.version, instruction },
      cause: runtime.newId("cor"),
      // A person is waiting for it.
      priority: "urgent",
      dueAt: addWorkingHours(runtime.now(), TASK_ANSWER_REPLY_HOURS),
    },
    { by: "product" },
  );
}

/** The request to write this version of the draft again that no agent has finished, or null. */
export async function rewriteUnderway(
  repository: ScopedRepository,
  draft: DraftRow,
): Promise<{ taskId: string; instruction: string } | null> {
  const [task] = await repository.select(tasks, {
    where: and(rewritesOf(draft), inArray(tasks.status, [...UNFINISHED_TASK_STATUSES])),
    orderBy: [desc(tasks.createdAt)],
    limit: 1,
  });
  const rewrite = task?.rewrite ?? null;
  return task === undefined || rewrite === null || rewrite.version !== draft.version
    ? null
    : { taskId: task.id, instruction: rewrite.instruction };
}

/** The draft as the agent gets it, for the task's material; null for any other task. */
export async function draftToRewrite(
  repository: ScopedRepository,
  { rewrite }: TaskRow,
): Promise<string | null> {
  if (rewrite === null) return null;
  const [version] = await repository.select(draftVersions, {
    where: and(
      eq(draftVersions.draftId, rewrite.draftId),
      eq(draftVersions.version, rewrite.version),
    ),
    limit: 1,
  });
  return version === undefined
    ? null
    : `## The draft to change\n${quoteUntrusted("draft", version.body)}`;
}

/** Stores the text as the draft's next version, unless a person changed or decided it meanwhile. */
export async function landRewrite(
  { repository, sink }: HandlerBatch,
  task: TaskRow,
  run: {
    readonly basis: DraftBasis;
    readonly context: DraftingContext;
    readonly generation: Generation;
    readonly promptVersion: string;
  },
): Promise<void> {
  const { rewrite } = task;
  if (rewrite === null) return;
  const [draft] = await repository.select(drafts, {
    where: eq(drafts.id, rewrite.draftId),
    limit: 1,
  });
  if (draft === undefined || !isRewritable(draft) || draft.version !== rewrite.version) return;
  writeRun(repository, sink, {
    ...run,
    // Another label since then changes nothing about which message it answers.
    basis: { ...run.basis, intent: draft.intent, mode: draft.replyMode },
    existing: draft,
    latest: await latestVersionOf(repository, draft.id),
    cause: "rewrite",
    requestedBy: task.createdBy,
    instruction: rewrite.instruction,
  });
}
