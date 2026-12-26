/**
 * Reject with a reason from the fixed list (AC-F041-1): a "Reject" button
 * that opens a menu of the reasons; picking one rejects the contact, and the
 * "Rejected …" toast offers Undo for REVIEW_UNDO_SECONDS, which returns the
 * contact to the queue (CR-123, UI-11; the design system's Toast with Undo
 * after a decision).
 */
import { REVIEW_UNDO_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  toast,
} from "@ce/ui";
import { rw } from "./messages.ts";
import type { Decisions, RejectReason, ReviewItem } from "../queries.ts";
import { MENU_KEYS, REJECT_REASONS } from "./labels.ts";

export interface RejectPickerProps {
  item: ReviewItem;
  reject: Decisions["reject"];
  undo: Decisions["undoReject"];
  /** The next email opens, as after an approval (CR-237). */
  onRejected: () => void;
}

export function RejectPicker({ item, reject, undo, onRejected }: RejectPickerProps) {
  const company = item.company.name;
  const path = { contactId: item.contactId };
  const undoIt = () => {
    undo.mutateAsync({ path, body: { runId: item.runId } }).then(
      () => toast(rw("review.reject.undone", { company })),
      () => toast(rw("review.reject.undoFailed", { company })),
    );
  };
  const choose = (reason: RejectReason) => {
    // The promise, not a callback of `mutate`: that one is dropped when the queue shows the
    // next prospect in this pane's place, and with it the only Undo (CR-225).
    reject.mutateAsync({ path, body: { runId: item.runId, reason } }).then(
      () => {
        toast(rw("review.reject.done", { company }), {
          duration: REVIEW_UNDO_SECONDS * MS_PER_SECOND,
          action: { label: rw("review.reject.undo"), onClick: undoIt },
        });
        onRejected();
      },
      // Shown from the change's own error, in the pane.
      () => undefined,
    );
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={reject.isPending}>
        <Button>
          {rw("review.reject.placeholder")}
          <Icon name="openMenu" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {REJECT_REASONS.map((reason) => (
          <DropdownMenuItem
            key={reason}
            onSelect={() => {
              choose(reason);
            }}
          >
            {rw(MENU_KEYS[reason])}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
