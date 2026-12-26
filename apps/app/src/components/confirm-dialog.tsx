/**
 * Asks before an action that changes something: says exactly what happens,
 * offers the safe choice first and names the committing one with its verb
 * (design/system/components/Dialog). Restyled from the admin-dashboard's.
 */
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@ce/ui";
import type { ReactNode } from "react";
import { t } from "../messages/index.ts";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  text: ReactNode;
  confirmLabel: ReactNode;
  onConfirm: () => void;
  /** For changes that stop or remove something. */
  caution?: boolean;
  busy?: boolean;
  /** Why the last try did not work, said where the person pressed. */
  problem?: ReactNode;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  text,
  confirmLabel,
  onConfirm,
  caution = false,
  busy = false,
  problem,
}: ConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{text}</DialogDescription>
          {problem}
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button disabled={busy}>{t("app.cancel")}</Button>
          </DialogClose>
          <Button
            busy={busy}
            variant={caution ? "caution" : "primary"}
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
