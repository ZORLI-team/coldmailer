/**
 * Approving a draft and undoing it (AC-F030-2): an edited text is saved as
 * a new version first, then that version is approved; the toast that says
 * so offers Undo for as long as the undo window is open, and Undo returns
 * the draft to Needs approval. The toasts are the mutations' own, so they
 * still come when the composer has already moved on to the next state.
 * Saving the edit makes a new version, and the composer starts afresh for
 * it; so the inbox is refreshed only once the approval has settled, and an
 * approval that fails after an edit says so in a toast (CR-139).
 */
import { useApproveDraft, useEditDraft, useUndoDraftApproval } from "@ce/client";
import { toast } from "@ce/ui";
import { useCallback, useRef } from "react";
import { MS_PER_SECOND } from "@ce/core/time";
import { iw } from "./messages.ts";
import { useDraftChanges, useInboxRefresh, type Draft } from "../queries.ts";

export function useDraftActions(draft: Draft) {
  const changes = useDraftChanges();
  const refresh = useInboxRefresh();
  const { id } = draft;

  const undoChange = useUndoDraftApproval({
    onSuccess: () => {
      toast(iw("inbox.composer.undone"));
      return refresh();
    },
  });
  const undo = useCallback(() => {
    undoChange.mutate({ path: { id } });
  }, [undoChange, id]);

  /** Where to go once it is approved, without waiting for the lists (CR-237). */
  const then = useRef<(() => void) | undefined>(undefined);
  const approveChange = useApproveDraft({
    onSuccess: (answer) => {
      const sendAt = answer.draft?.approval?.sendAt ?? Date.now();
      const left = Math.max(0, sendAt - Date.now());
      toast(iw("inbox.composer.approved", { seconds: Math.round(left / MS_PER_SECOND) }), {
        duration: left,
        action: { label: iw("inbox.composer.undo"), onClick: undo },
      });
      then.current?.();
      return refresh();
    },
  });

  // Saved without refreshing: the refresh would start the composer afresh mid-approval.
  const edit = useEditDraft();
  /** Approves the draft; with `text`, saves it as a new version first. `onApproved` runs at once. */
  const approve = useCallback(
    async (text: string | null, onApproved?: () => void) => {
      then.current = onApproved;
      let version = draft.version;
      if (text === null) {
        await approveChange.mutateAsync({ path: { id }, body: { version } });
        return;
      }
      try {
        const edited = await edit.mutateAsync({ path: { id }, body: { version, body: text } });
        version = edited.draft?.version ?? version;
        await approveChange
          .mutateAsync({ path: { id }, body: { version } })
          .catch((error: unknown) => {
            toast(iw("inbox.composer.approveFailedAfterEdit"));
            throw error;
          });
      } finally {
        await refresh();
      }
    },
    [approveChange, edit, id, draft.version, refresh],
  );

  return {
    changes: { ...changes, saveToApprove: edit, approve: approveChange, undo: undoChange },
    approve,
    undo,
  };
}
