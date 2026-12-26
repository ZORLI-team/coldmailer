/**
 * What can be done with many threads at once (CR-237): labelling them, as the
 * label picker of one does, and taking or giving back those of a shared
 * mailbox. A reply is read before it is approved, so that is not here.
 */
import { useApiClient } from "@ce/client";
import { useSaaSAuth } from "@buildbase/sdk/react";
import { MAILBOXES_SEND_SHARED, THREADS_LABEL } from "@ce/core/permissions";
import { bulkAction, type BulkAction } from "../../../components/bulk/bulk-bar.tsx";
import { useHolds } from "../../../lib/access.ts";
import { useMailboxes } from "../../../lib/mailboxes.ts";
import { useSelection } from "../../../lib/selection.ts";
import type { InboxThread } from "../queries.ts";
import { FINAL } from "./intent-picker.tsx";
import { intentKey, PICKABLE_INTENTS } from "./labels.ts";
import { iw } from "./messages.ts";

export function useInboxBulk(threads: readonly InboxThread[]) {
  const client = useApiClient();
  const labels = useHolds(THREADS_LABEL) !== false;
  const sends = useHolds(MAILBOXES_SEND_SHARED) === true;
  const me = useSaaSAuth().user?.id ?? null;
  const shared = new Set(
    (useMailboxes().data?.items ?? [])
      .filter(({ visibility }) => visibility === "shared")
      .map(({ id }) => id),
  );
  // Only a reply that was read has a label to change.
  const mayLabel = ({ triageStatus }: InboxThread) => labels && triageStatus !== null;
  const mayTake = ({ mailboxId, assignedTo }: InboxThread) =>
    sends && me !== null && assignedTo === null && shared.has(mailboxId);
  const mayGiveBack = ({ mailboxId, assignedTo }: InboxThread) =>
    sends && me !== null && assignedTo === me && shared.has(mailboxId);
  const assign = (userId: string | null) => (thread: InboxThread) =>
    client.call("assignThread", { path: { id: thread.id }, body: { userId } });
  const actions: BulkAction<InboxThread>[] = [
    {
      label: iw("bulk.label"),
      fits: mayLabel,
      changes: PICKABLE_INTENTS.map((intent) => {
        const label = iw(intentKey(intent));
        return {
          label,
          run: ({ id }: InboxThread) =>
            client.call("pickThreadIntent", { path: { id }, body: { intent } }),
          done: (count: number) => iw("bulk.labelled", { count, label }),
          ...(FINAL.has(intent)
            ? {
                confirm: (count: number) => ({
                  title: iw("bulk.labelTitle", { count, label }),
                  text: iw(
                    intent === "unsubscribe"
                      ? "inbox.picker.confirmUnsubscribe"
                      : "inbox.picker.confirmStop",
                  ),
                }),
              }
            : {}),
        };
      }),
    },
    bulkAction<InboxThread>({
      label: iw("inbox.assignee.take"),
      fits: mayTake,
      run: assign(me),
      done: (count) => iw("bulk.taken", { count }),
    }),
    bulkAction<InboxThread>({
      label: iw("inbox.assignee.giveBack"),
      fits: mayGiveBack,
      run: assign(null),
      done: (count) => iw("bulk.givenBack", { count }),
    }),
  ];
  const selection = useSelection(
    threads,
    ({ id }) => id,
    (thread) => mayLabel(thread) || mayTake(thread) || mayGiveBack(thread),
  );
  return { selection, actions };
}
