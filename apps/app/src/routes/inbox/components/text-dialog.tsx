/**
 * A dialog that asks for one piece of text before an action: a saved view's
 * name, or what a rewrite should change. The action names its verb.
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
  Field,
  Input,
  Textarea,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../messages/index.ts";

export interface TextDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  text: string;
  label: string;
  submitLabel: string;
  onSubmit: (value: string) => void;
  /** A longer answer gets a text area. */
  multiline?: boolean;
  maxLength: number;
  busy?: boolean;
}

export function TextDialog({
  open,
  onOpenChange,
  title,
  text,
  label,
  submitLabel,
  onSubmit,
  multiline = false,
  maxLength,
  busy = false,
}: TextDialogProps) {
  const [value, setValue] = useState("");
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    // The dialog is portalled out of the page, but React still passes its
    // submit up the component tree: inside the composer's form it would also
    // run the composer's submit, which approves the draft (CR-138).
    event.stopPropagation();
    const trimmed = value.trim();
    if (trimmed !== "") onSubmit(trimmed);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setValue("");
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <form onSubmit={submit} aria-label={title}>
          <DialogBody>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{text}</DialogDescription>
            <Field label={label}>
              {multiline ? (
                <Textarea
                  value={value}
                  maxLength={maxLength}
                  rows={3}
                  onChange={(event) => {
                    setValue(event.target.value);
                  }}
                />
              ) : (
                <Input
                  value={value}
                  maxLength={maxLength}
                  onChange={(event) => {
                    setValue(event.target.value);
                  }}
                />
              )}
            </Field>
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" disabled={busy}>
                {t("app.cancel")}
              </Button>
            </DialogClose>
            <Button
              busy={busy}
              type="submit"
              variant="primary"
              disabled={busy || value.trim() === ""}
            >
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
