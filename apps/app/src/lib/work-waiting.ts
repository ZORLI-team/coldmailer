/**
 * What waits for a person right now (CR-150): threads that need a reply,
 * researched first emails to review and tasks an agent cannot finish alone (CR-185). The navigation shows the numbers
 * beside Inbox, Review and Tasks, and Home and a campaign say them in words. Both
 * are the inbox's and Review's own reads (the same query keys), so acting
 * there refreshes them here. A number that is not known, because it is
 * still being read or the role may not, is null and shows as nothing.
 */
import { useCountTasks, useCountThreads, useListReviewQueue, type Schemas } from "@ce/client";
import { useWorkspaceChosen } from "./workspace-chosen.ts";

export interface FirstEmails {
  readonly items: readonly Schemas.ReviewQueueItem[];
  /** More than one page waits, so the number is "at least". */
  readonly more: boolean;
}

export interface WorkWaiting {
  readonly pending: boolean;
  readonly replies: number | null;
  readonly firstEmails: FirstEmails | null;
  readonly tasks: number | null;
}

export function useWorkWaiting(): WorkWaiting {
  const enabled = useWorkspaceChosen();
  const threads = useCountThreads({ query: { view: "all", mailboxId: undefined } }, { enabled });
  const queue = useListReviewQueue({ query: {} }, { enabled });
  const tasks = useCountTasks({}, { enabled });
  return {
    pending: threads.isPending || queue.isPending,
    replies: threads.data?.counts.needs_reply ?? null,
    firstEmails:
      queue.data === undefined
        ? null
        : { items: queue.data.items, more: queue.data.nextCursor !== null },
    tasks: tasks.data?.needsYou ?? null,
  };
}

/** "3", or "50+" when more pages wait. */
export function countWords(count: number, more: boolean): string {
  return more ? `${String(count)}+` : String(count);
}
