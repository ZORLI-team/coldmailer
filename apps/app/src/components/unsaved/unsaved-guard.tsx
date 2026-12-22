/**
 * Asks before leaving a page with changes not saved yet (CR-139): a link,
 * the browser's Back or another thread opens a confirmation, and closing or
 * reloading the tab asks the browser's own question. `dirty` is false once
 * the person saves, so the save's own navigation goes through. Another tab
 * of the same screen (CR-153) keeps what was typed, so it is not asked about.
 */
import { useBlocker } from "@tanstack/react-router";
import { ConfirmDialog } from "../confirm-dialog.tsx";
import { uw } from "./messages.ts";

interface Place {
  pathname: string;
  search: object;
}

/** Whether two places are the same screen, on whichever of its tabs. */
function sameScreen(one: Place, other: Place): boolean {
  const without = (search: object) => JSON.stringify({ ...search, tab: undefined });
  return one.pathname === other.pathname && without(one.search) === without(other.search);
}

export function UnsavedGuard({ dirty }: { dirty: boolean }) {
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => dirty && !sameScreen(current, next),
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
