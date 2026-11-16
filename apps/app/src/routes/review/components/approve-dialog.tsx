/**
 * "Approve and enrol" (AC-F041-1): the sequence the contact is enrolled in
 * and the mailbox it sends from (until campaigns name both, T-053), and the
 * contact's time zone for the send window when it is not known. The first
 * step waits for the window; nothing is sent from here.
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
  RadioGroup,
  RadioGroupItem,
  toast,
} from "@ce/ui";
import { useId, useState, type SyntheticEvent } from "react";
import { t } from "../../../messages/index.ts";
import { useEnrolChoices, type Decisions, type ReviewItem } from "../queries.ts";
import { Problem } from "./problem.tsx";

export interface ApproveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: ReviewItem;
  /** The edited slot texts, or null when the angle is approved as written. */
  slots: Record<string, string> | null;
  approve: Decisions["approve"];
}

/** One of a few choices as radios (a select's list would open under the dialog's overlay). */
function Choice({
  label,
  value,
  onChange,
  options,
  empty,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { id: string; name: string }[];
  empty: string;
}) {
  const id = useId();
  return (
    <div className="ce-field">
      <span id={id}>{label}</span>
      {options.length === 0 ? (
        <span className="ce-review__muted">{empty}</span>
      ) : (
        <RadioGroup aria-labelledby={id} value={value} onValueChange={onChange}>
          {options.map((option) => (
            <RadioGroupItem key={option.id} value={option.id} label={option.name} />
          ))}
        </RadioGroup>
      )}
    </div>
  );
}

export function ApproveDialog({ open, onOpenChange, item, slots, approve }: ApproveDialogProps) {
  const choices = useEnrolChoices(open);
  const sequences = (choices.sequences.data?.items ?? []).map((each) => ({
    id: each.id,
    name: each.name,
  }));
  const mailboxes = (choices.mailboxes.data?.items ?? [])
    .filter((each) => each.status === "connected")
    .map((each) => ({ id: each.id, name: each.address }));
  const [sequenceId, setSequenceId] = useState("");
  const [mailboxId, setMailboxId] = useState("");
  const [timeZone, setTimeZone] = useState(item.contact.timeZone ?? "");
  const sequence = sequenceId !== "" ? sequenceId : (sequences[0]?.id ?? "");
  const mailbox = mailboxId !== "" ? mailboxId : (mailboxes[0]?.id ?? "");
  const name = item.contact.name ?? item.company.name;

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    approve.mutate(
      {
        path: { contactId: item.contactId },
        body: {
          runId: item.runId,
          sequenceId: sequence,
          mailboxId: mailbox,
          ...(timeZone.trim() === "" ? {} : { timeZone: timeZone.trim() }),
          ...(slots === null ? {} : { slots }),
        },
      },
      {
        onSuccess: () => {
          toast(t("review.approve.done", { name }));
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} aria-label={t("review.approve.title", { name })}>
          <DialogBody>
            <DialogTitle>{t("review.approve.title", { name })}</DialogTitle>
            <DialogDescription>{t("review.approve.text")}</DialogDescription>
            <Choice
              label={t("review.approve.sequence")}
              value={sequence}
              onChange={setSequenceId}
              options={sequences}
              empty={t("review.approve.noSequence")}
            />
            <Choice
              label={t("review.approve.mailbox")}
              value={mailbox}
              onChange={setMailboxId}
              options={mailboxes}
              empty={t("review.approve.noMailbox")}
            />
            <Field label={t("review.approve.timeZone")} hint={t("review.approve.timeZoneHint")}>
              <Input
                value={timeZone}
                spellCheck={false}
                onChange={(event) => {
                  setTimeZone(event.target.value);
                }}
              />
            </Field>
            <Problem error={approve.error} />
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" disabled={approve.isPending}>
                {t("app.cancel")}
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant="primary"
              disabled={approve.isPending || sequence === "" || mailbox === ""}
            >
              {t("review.approve.action")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
