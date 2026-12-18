/**
 * Asks before leaving a page with changes not saved yet (CR-139): a link,
 * the browser's Back or another thread opens a confirmation, and closing or
 * reloading the tab asks the browser's own question. `dirty` is false once
 * the person saves, so the save's own navigation goes through.
 */
import { useBlocker } from "@tanstack/react-router";
import { ConfirmDialog } from "../confirm-dialog.tsx";
import { uw } from "./messages.ts";

export function UnsavedGuard({ dirty }: { dirty: boolean }) {
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: dirty,
    withResolver: true,
  });
  return (
    <ConfirmDialog
      open={blocker.status === "blocked"}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.();
      }}
      title={uw("unsaved.title")}
      text={uw("unsaved.text")}
      confirmLabel={uw("unsaved.leave")}
      caution
      onConfirm={() => {
        blocker.proceed?.();
      }}
    />
  );
}
