/**
 * Asks before leaving a page with changes not saved yet (CR-139): a link,
 * the browser's Back or another thread opens a confirmation, and closing or
 * reloading the tab asks the browser's own question. `dirty` is false once
 * the person saves, so the save's own navigation goes through. Another tab
 * of the same screen (CR-153) keeps what was typed, so it is not asked about.
 */
import { useBlocker } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { askBeforeLeaving } from "../../lib/leaving.ts";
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
  // A workspace switch is no navigation, so it asks through lib/leaving.ts (CR-225).
  const [answer, setAnswer] = useState<((leave: boolean) => void) | null>(null);
  useEffect(() => {
    if (!dirty) return undefined;
    return askBeforeLeaving(
      () =>
        new Promise((resolve) => {
          setAnswer(() => resolve);
        }),
    );
  }, [dirty]);
  const settle = (leave: boolean) => {
    answer?.(leave);
    setAnswer(null);
  };
  return (
    <ConfirmDialog
      open={blocker.status === "blocked" || answer !== null}
      onOpenChange={(open) => {
        if (open) return;
        blocker.reset?.();
        settle(false);
      }}
      title={uw("unsaved.title")}
      text={uw("unsaved.text")}
      confirmLabel={uw("unsaved.leave")}
      caution
      onConfirm={() => {
        blocker.proceed?.();
        settle(true);
      }}
    />
  );
}
