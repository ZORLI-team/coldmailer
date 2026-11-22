/**
 * Reject with a reason from the fixed list (AC-F041-1): a "Reject" button
 * that opens a menu of the reasons; picking one rejects the contact, and the
 * "Rejected …" toast offers Undo for REVIEW_UNDO_SECONDS, which returns the
 * contact to the queue (CR-123, UI-11; the design system's Toast with Undo
 * after a decision).
 */
import { REVIEW_UNDO_SECONDS } from "@ce/core/constants";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  toast,
} from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { Decisions, RejectReason, ReviewItem } from "../queries.ts";
import { MENU_KEYS, REJECT_REASONS } from "./labels.ts";

export interface RejectPickerProps {
  item: ReviewItem;
  reject: Decisions["reject"];
  undo: Decisions["undoReject"];
}

export function RejectPicker({ item, reject, undo }: RejectPickerProps) {
  const company = item.company.name;
  const path = { contactId: item.contactId };
  const undoIt = () => {
    undo.mutate(
      { path, body: { runId: item.runId } },
      {
        onSuccess: () => toast(t("review.reject.undone", { company })),
        onError: () => toast(t("review.reject.undoFailed", { company })),
      },
    );
  };
  const choose = (reason: RejectReason) => {
    reject.mutate(
      { path, body: { runId: item.runId, reason } },
      {
        onSuccess: () =>
          toast(t("review.reject.done", { company }), {
            duration: REVIEW_UNDO_SECONDS * 1000,
            action: { label: t("review.reject.undo"), onClick: undoIt },
          }),
      },
    );
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={reject.isPending}>
        <Button>
          {t("review.reject.placeholder")}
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
            {t(MENU_KEYS[reason])}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
