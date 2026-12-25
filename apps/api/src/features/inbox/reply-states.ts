/**
 * Where the answer to each thread stands (CR-204), for the thread list: with
 * an agent, waiting for a person, or approved and about to leave. Without
 * it a thread that an agent is answering looks like one nobody took up.
 */
import { UNFINISHED_TASK_STATUSES } from "@ce/core/tasks";
import { and, drafts, inArray, inJsonList, tasks, type ScopedRepository } from "@ce/db";

/** What a person has to act on comes first, when a thread has more than one draft. */
export const REPLY_STATES = Object.freeze([
  "needs_approval",
  "needs_input",
  "sending",
  "with_agent",
] as const);
export type ReplyState = (typeof REPLY_STATES)[number];

const OF_DRAFT = Object.freeze({
  needs_approval: "needs_approval",
  needs_input: "needs_input",
  approved: "sending",
  sending: "sending",
  drafting: "with_agent",
} as const satisfies Readonly<Record<string, ReplyState>>);
type OpenDraft = keyof typeof OF_DRAFT;

export async function replyStates(
  workspace: ScopedRepository,
  threadIds: readonly string[],
): Promise<ReadonlyMap<string, ReplyState>> {
  if (threadIds.length === 0) return new Map();
  const [open, asked] = await Promise.all([
    workspace.select(drafts, {
      where: and(
        inJsonList(drafts.threadId, threadIds),
        inArray(drafts.status, Object.keys(OF_DRAFT) as OpenDraft[]),
      ),
    }),
    workspace.select(tasks, {
      where: and(
        inJsonList(tasks.threadId, threadIds),
        inArray(tasks.status, [...UNFINISHED_TASK_STATUSES]),
      ),
    }),
  ]);
  const found: { threadId: string | null; state: ReplyState }[] = [
    ...open.map(({ threadId, status }) => ({ threadId, state: OF_DRAFT[status as OpenDraft] })),
    ...asked
      .filter(({ needsPerson }) => !needsPerson)
      .map(({ threadId }) => ({ threadId, state: "with_agent" as const })),
  ];
  const states = new Map<string, ReplyState>();
  for (const state of [...REPLY_STATES].reverse())
    for (const each of found)
      if (each.state === state && each.threadId !== null) states.set(each.threadId, state);
  return states;
}
