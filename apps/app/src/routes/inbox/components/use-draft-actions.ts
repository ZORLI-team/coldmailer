/**
 * Approving a draft and undoing it (AC-F030-2): an edited text is saved as
 * a new version first, then that version is approved; the toast that says
 * so offers Undo for as long as the undo window is open, and Undo returns
 * the draft to Needs approval. The toasts are the mutations' own, so they
 * still come when the composer has already moved on to the next state.
 */
import { useApproveDraft, useUndoDraftApproval } from "@ce/client";
import { toast } from "@ce/ui";
import { useCallback } from "react";
import { t } from "../../../messages/index.ts";
import { useDraftChanges, useInboxRefresh, type Draft } from "../queries.ts";

const MS_PER_SECOND = 1000;

export function useDraftActions(draft: Draft) {
  const changes = useDraftChanges();
  const refresh = useInboxRefresh();
  const { id } = draft;

  const undoChange = useUndoDraftApproval({
    onSuccess: () => {
      toast(t("inbox.composer.undone"));
      return refresh();
    },
  });
  const undo = useCallback(() => {
    undoChange.mutate({ path: { id } });
  }, [undoChange, id]);

  const approveChange = useApproveDraft({
    onSuccess: (answer) => {
      const sendAt = answer.draft?.approval?.sendAt ?? Date.now();
      const left = Math.max(0, sendAt - Date.now());
      toast(t("inbox.composer.approved", { seconds: Math.round(left / MS_PER_SECOND) }), {
        duration: left,
        action: { label: t("inbox.composer.undo"), onClick: undo },
      });
      return refresh();
    },
  });

  const { edit } = changes;
  /** Approves the draft; with `text`, saves it as a new version first. */
  const approve = useCallback(
    async (text: string | null) => {
      let version = draft.version;
      if (text !== null) {
        const edited = await edit.mutateAsync({ path: { id }, body: { version, body: text } });
        version = edited.draft?.version ?? version;
      }
      await approveChange.mutateAsync({ path: { id }, body: { version } });
    },
    [approveChange, edit, id, draft.version],
  );

  return { changes: { ...changes, approve: approveChange, undo: undoChange }, approve, undo };
}
